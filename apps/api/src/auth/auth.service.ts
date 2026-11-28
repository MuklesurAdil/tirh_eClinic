import { createHash, randomBytes, randomInt } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Gender } from '@prisma/client';
import {
  PATIENT_REGISTRATION_CONSENT,
  normalizeIndianMobile,
  type ChangePasswordInput,
  type FirstLoginPasswordInput,
  type LoginInput,
  type OtpRequestInput,
  type OtpVerifyInput,
  type RegisterInput,
  type ResetPasswordInput,
  type RoleName,
} from '@eclinic/shared';
import { encryptString, hashOtp, hashPassword, otpMatches, verifyPassword } from '../common/crypto';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { linkImportedPatients } from '../records/imported-patient-link';
import type { SmsProvider } from '../sms/sms-provider';
import { SMS_PROVIDER } from '../sms/sms-provider';
import { env, otpTtlSeconds } from '../config/env';
import { toPublicUser, userAccessInclude, type PublicUser, type UserWithAccess } from '../users/user.mapper';

type TokenPayload = { purpose?: string; mobile?: string; sub?: string; sid?: string };

const PATIENT_REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const STAFF_REFRESH_MS = 12 * 60 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;
const OTP_MAX_SENDS = 4;

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyHash = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hashPassword('not-a-real-password');
  }

  async login(dto: LoginInput, meta: RequestMeta) {
    const identifier = this.parseIdentifier(dto.identifier);
    meta.hint.action = 'LOGIN_FAILURE';
    if (!identifier) {
      await verifyPassword(this.dummyHash, dto.password);
      throw new UnauthorizedException({ message: 'Invalid email, mobile, or password', code: 'INVALID_CREDENTIALS' });
    }

    const user = await this.prisma.user.findFirst({
      where: identifier.email ? { email: identifier.email } : { mobile: identifier.mobile },
      include: userAccessInclude,
    });
    if (!user) {
      await verifyPassword(this.dummyHash, dto.password);
      throw new UnauthorizedException({ message: 'Invalid email, mobile, or password', code: 'INVALID_CREDENTIALS' });
    }

    meta.hint.actorId = user.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = user.id;
    await this.assertNotLocked(user, meta);
    const matches = await verifyPassword(user.passwordHash, dto.password);
    if (!matches) await this.recordFailedPassword(user.id, user.failedLoginAttempts, meta);
    if (!user.isActive) {
      throw new UnauthorizedException({ message: 'This account is inactive', code: 'ACCOUNT_INACTIVE' });
    }
    if (user.approvalStatus === 'PENDING') {
      throw new UnauthorizedException({
        message: 'This account is waiting for approval',
        code: 'ACCOUNT_PENDING',
      });
    }
    if (user.approvalStatus === 'REJECTED') {
      throw new UnauthorizedException({
        message: 'This account request was rejected',
        code: 'ACCOUNT_REJECTED',
      });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
    meta.hint.action = 'LOGIN_SUCCESS';
    return this.startSession(user, meta);
  }

  async requestOtp(dto: OtpRequestInput, meta: RequestMeta) {
    const mobile = this.requireMobile(dto.mobile);
    meta.hint.action = 'OTP_REQUEST';
    const user = await this.prisma.user.findUnique({ where: { mobile } });
    if (user) {
      meta.hint.actorId = user.id;
      meta.hint.entityType = 'User';
      meta.hint.entityId = user.id;
    }

    if (dto.purpose === 'REGISTER' && user) {
      throw new ConflictException({ message: 'This mobile number is already registered', code: 'MOBILE_IN_USE' });
    }
    if (dto.purpose !== 'REGISTER' && !user) {
      return { message: 'If this mobile number can receive a code, it has been sent' };
    }

    const windowStart = new Date(Date.now() - 60 * 60 * 1000);
    await this.prisma.otpChallenge.deleteMany({ where: { createdAt: { lt: windowStart } } });
    const count = await this.prisma.otpChallenge.count({
      where: { purpose: dto.purpose, mobile, createdAt: { gte: windowStart } },
    });
    if (count >= OTP_MAX_SENDS) {
      throw new HttpException(
        { message: 'You have reached the OTP resend limit. Try again in an hour.', code: 'OTP_RESEND_LIMIT' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const code = String(randomInt(100000, 1000000));
    const ttl = otpTtlSeconds();
    await this.prisma.otpChallenge.create({
      data: {
        purpose: dto.purpose,
        mobile,
        codeHash: hashOtp(dto.purpose, mobile, code),
        expiresAt: new Date(Date.now() + ttl * 1000),
      },
    });
    await this.sms.send({
      to: mobile,
      message: `Your TIRH eClinic verification code is ${code}. It expires in 5 minutes. Do not share this code.`,
    });
    return {
      message: dto.purpose === 'REGISTER' ? 'Verification code sent' : 'If this mobile number can receive a code, it has been sent',
      ...(env.OTP_DEBUG ? { devOtp: code } : {}),
    };
  }

  async verifyOtp(dto: OtpVerifyInput, meta: RequestMeta) {
    const mobile = this.requireMobile(dto.mobile);
    meta.hint.action = 'OTP_VERIFY_FAILURE';
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { purpose: dto.purpose, mobile, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException({ message: 'The verification code has expired', code: 'OTP_EXPIRED' });
    }
    if (!otpMatches(challenge.codeHash, hashOtp(dto.purpose, mobile, dto.code))) {
      throw new UnauthorizedException({ message: 'The verification code is incorrect', code: 'OTP_INVALID' });
    }
    await this.prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
    meta.hint.action = 'OTP_VERIFY_SUCCESS';

    if (dto.purpose === 'REGISTER') {
      return { registrationToken: this.jwt.sign({ purpose: 'register', mobile }, { subject: mobile, expiresIn: '10m' }) };
    }
    if (dto.purpose === 'RESET_PASSWORD') {
      const user = await this.prisma.user.findUnique({ where: { mobile } });
      if (!user) throw new UnauthorizedException({ message: 'The verification code is incorrect', code: 'OTP_INVALID' });
      meta.hint.actorId = user.id;
      meta.hint.entityId = user.id;
      meta.hint.entityType = 'User';
      return { resetToken: this.jwt.sign({ purpose: 'reset', mobile }, { subject: user.id, expiresIn: '10m' }) };
    }

    const user = await this.prisma.user.findFirst({ where: { mobile }, include: userAccessInclude });
    if (!user || !user.isActive) {
      throw new UnauthorizedException({ message: 'The verification code is incorrect', code: 'OTP_INVALID' });
    }
    if (user.approvalStatus === 'PENDING') {
      throw new UnauthorizedException({ message: 'This account is waiting for approval', code: 'ACCOUNT_PENDING' });
    }
    if (user.approvalStatus === 'REJECTED') {
      throw new UnauthorizedException({ message: 'This account request was rejected', code: 'ACCOUNT_REJECTED' });
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null } });
    meta.hint.actorId = user.id;
    meta.hint.action = 'LOGIN_SUCCESS';
    return this.startSession(user, meta);
  }

  async register(dto: RegisterInput, meta: RequestMeta) {
    meta.hint.action = 'PATIENT_REGISTER';
    const payload = this.readPurposeToken(dto.registrationToken, 'register');
    const mobile = payload.mobile;
    if (!mobile) throw new UnauthorizedException({ message: 'Registration has expired', code: 'TOKEN_EXPIRED' });
    const existing = await this.prisma.user.findUnique({ where: { mobile } });
    if (existing) throw new ConflictException({ message: 'This mobile number is already registered', code: 'MOBILE_IN_USE' });

    const role = await this.prisma.role.findUniqueOrThrow({ where: { name: 'PATIENT' } });
    const dob = dto.dateOfBirth?.trim() || null;
    const user = await this.prisma.user.create({
      data: {
        roleId: role.id,
        name: dto.name.trim(),
        email: blankEmail(dto.email),
        mobile,
        passwordHash: await hashPassword(dto.password),
        dateOfBirth: dob ? new Date(`${dob}T00:00:00.000Z`) : null,
        ageYears: dob ? ageFromDob(dob) : dto.ageYears ?? null,
        gender: dto.gender as Gender,
        addressEncrypted: dto.address?.trim() ? encryptString(dto.address.trim()) : null,
        mustChangePassword: false,
      },
      include: userAccessInclude,
    });
    await this.prisma.consent.create({
      data: {
        userId: user.id,
        purpose: PATIENT_REGISTRATION_CONSENT.purpose,
        version: PATIENT_REGISTRATION_CONSENT.version,
        statement: PATIENT_REGISTRATION_CONSENT.statement,
        accepted: true,
        ip: meta.ip,
      },
    });
    await linkImportedPatients(this.prisma, user.id);
    await this.sms.send({
      to: mobile,
      message: 'Your TIRH eClinic account is ready. You can sign in with this mobile number.',
    });
    meta.hint.actorId = user.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = user.id;
    meta.hint.action = 'PATIENT_REGISTER';
    return this.startSession(user, meta);
  }

  async resetPassword(dto: ResetPasswordInput, meta: RequestMeta) {
    meta.hint.action = 'PASSWORD_RESET';
    const payload = this.readPurposeToken(dto.resetToken, 'reset');
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !payload.mobile || user.mobile !== payload.mobile) {
      throw new UnauthorizedException({ message: 'Password reset has expired', code: 'TOKEN_EXPIRED' });
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(dto.password),
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    await this.revokeAllSessions(user.id);
    meta.hint.actorId = user.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = user.id;
    return { message: 'Password updated. Sign in with the new password.' };
  }

  async changePassword(userId: string, sessionId: string, dto: ChangePasswordInput, meta: RequestMeta) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    meta.hint.action = 'PASSWORD_CHANGE';
    meta.hint.actorId = user.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = user.id;
    const matches = await verifyPassword(user.passwordHash, dto.currentPassword);
    if (!matches) throw new UnauthorizedException({ message: 'Current password is incorrect', code: 'INVALID_CREDENTIALS' });
    if (await verifyPassword(user.passwordHash, dto.newPassword)) {
      throw new BadRequestException({ message: 'Choose a different password', code: 'PASSWORD_REUSED' });
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(dto.newPassword), mustChangePassword: false, failedLoginAttempts: 0, lockedUntil: null },
    });
    await this.revokeOtherSessions(user.id, sessionId);
    return { message: 'Password updated' };
  }

  async completeFirstLogin(userId: string, sessionId: string, dto: FirstLoginPasswordInput, meta: RequestMeta) {
    const user = await this.prisma.user.findFirstOrThrow({ where: { id: userId }, include: userAccessInclude });
    meta.hint.actorId = user.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = user.id;
    meta.hint.action = 'FIRST_LOGIN_PASSWORD_CHANGE';
    if (!user.mustChangePassword) {
      throw new BadRequestException({ message: 'Password was already changed', code: 'PASSWORD_ALREADY_SET' });
    }
    if (await verifyPassword(user.passwordHash, dto.newPassword)) {
      throw new BadRequestException({ message: 'Choose a different password', code: 'PASSWORD_REUSED' });
    }
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(dto.newPassword), mustChangePassword: false, failedLoginAttempts: 0, lockedUntil: null },
      include: userAccessInclude,
    });
    await this.revokeOtherSessions(user.id, sessionId);
    const accessToken = this.jwt.sign({ purpose: 'access', sid: sessionId }, { subject: user.id, expiresIn: '15m' });
    return { accessToken, expiresIn: 15 * 60, mustChangePassword: false, user: toPublicUser(updated) };
  }

  async refresh(refreshToken: string | undefined, meta: RequestMeta) {
    meta.hint.action = 'REFRESH_FAILURE';
    if (!refreshToken) throw new UnauthorizedException({ message: 'Sign in again', code: 'UNAUTHENTICATED' });
    const hash = createHash('sha256').update(refreshToken).digest('hex');
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: hash },
      include: { user: { include: userAccessInclude } },
    });
    if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
      if (session?.revokedAt) await this.revokeAllSessions(session.userId);
      throw new UnauthorizedException({ message: 'Sign in again', code: 'UNAUTHENTICATED' });
    }
    if (session.revokedAt) {
      await this.revokeAllSessions(session.userId);
      throw new UnauthorizedException({ message: 'Sign in again', code: 'UNAUTHENTICATED' });
    }
    const role = session.user.role.name as RoleName;
    if (role !== 'PATIENT' && Date.now() - session.lastActivityAt.getTime() > Number(process.env.IDLE_TIMEOUT_MS ?? 15 * 60 * 1000)) {
      await this.prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException({ message: 'Session timed out', code: 'IDLE_TIMEOUT' });
    }
    const claimed = await this.prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count === 0) {
      await this.revokeAllSessions(session.userId);
      throw new UnauthorizedException({ message: 'Sign in again', code: 'UNAUTHENTICATED' });
    }
    const nextSession = await this.createSession(session.user, meta);
    await this.prisma.session.update({ where: { id: session.id }, data: { replacedById: nextSession.session.id } });
    meta.hint.action = 'REFRESH_SUCCESS';
    meta.hint.actorId = session.user.id;
    meta.hint.entityType = 'Session';
    meta.hint.entityId = nextSession.session.id;
    return this.tokenResponse(session.user, nextSession);
  }

  async logout(userId: string, sessionId: string, meta: RequestMeta) {
    meta.hint.action = 'LOGOUT';
    meta.hint.actorId = userId;
    meta.hint.entityType = 'Session';
    meta.hint.entityId = sessionId;
    await this.prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
    return { message: 'Signed out' };
  }

  private async startSession(user: UserWithAccess, meta: RequestMeta) {
    const opened = await this.createSession(user, meta);
    meta.hint.entityType = 'Session';
    meta.hint.entityId = opened.session.id;
    meta.hint.actorId = user.id;
    return this.tokenResponse(user, opened);
  }

  private async createSession(user: UserWithAccess, meta: RequestMeta) {
    const refreshToken = randomBytes(32).toString('base64url');
    const refreshTokenHash = createHash('sha256').update(refreshToken).digest('hex');
    const ttl = user.role.name === 'PATIENT' ? PATIENT_REFRESH_MS : STAFF_REFRESH_MS;
    const session = await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash,
        expiresAt: new Date(Date.now() + ttl),
        ip: meta.ip,
        userAgent: meta.userAgent,
        lastActivityAt: new Date(),
      },
    });
    return { session, refreshToken };
  }

  private tokenResponse(user: UserWithAccess, opened: { session: { id: string; expiresAt: Date }; refreshToken: string }) {
    const accessToken = this.jwt.sign({ purpose: 'access', sid: opened.session.id }, { subject: user.id, expiresIn: '15m' });
    const publicUser = toPublicUser(user);
    return {
      accessToken,
      refreshToken: opened.refreshToken,
      refreshExpiresAt: opened.session.expiresAt.toISOString(),
      expiresIn: 15 * 60,
      mustChangePassword: user.mustChangePassword,
      user: publicUser,
    };
  }

  private async assertNotLocked(user: UserWithAccess, meta: RequestMeta) {
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      meta.hint.action = 'LOGIN_LOCKED';
      throw new HttpException(
        { message: 'Account locked after repeated sign-in attempts. Try again in 15 minutes.', code: 'ACCOUNT_LOCKED' },
        423,
      );
    }
    if (user.lockedUntil && user.lockedUntil <= new Date()) {
      await this.prisma.user.update({ where: { id: user.id }, data: { lockedUntil: null, failedLoginAttempts: 0 } });
      user.failedLoginAttempts = 0;
    }
  }

  private async recordFailedPassword(userId: string, previousAttempts: number, meta: RequestMeta): Promise<never> {
    const attempts = previousAttempts + 1;
    const locked = attempts >= 5;
    await this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginAttempts: attempts, lockedUntil: locked ? new Date(Date.now() + LOCK_MS) : null },
    });
    meta.hint.action = locked ? 'LOGIN_LOCKED' : 'LOGIN_FAILURE';
    if (locked) {
      throw new HttpException(
        { message: 'Account locked after repeated sign-in attempts. Try again in 15 minutes.', code: 'ACCOUNT_LOCKED' },
        423,
      );
    }
    throw new UnauthorizedException({ message: 'Invalid email, mobile, or password', code: 'INVALID_CREDENTIALS' });
  }

  private readPurposeToken(token: string, purpose: 'register' | 'reset'): TokenPayload {
    try {
      const payload = this.jwt.verify<TokenPayload>(token);
      if (payload.purpose !== purpose) throw new Error('purpose');
      return payload;
    } catch {
      throw new UnauthorizedException({ message: 'This step has expired. Start again.', code: 'TOKEN_EXPIRED' });
    }
  }

  private parseIdentifier(identifier: string): { email?: string; mobile?: string } | null {
    const trimmed = identifier.trim();
    if (trimmed.includes('@')) return { email: trimmed.toLowerCase() };
    const mobile = normalizeIndianMobile(trimmed);
    return mobile ? { mobile } : null;
  }

  private requireMobile(input: string): string {
    const mobile = normalizeIndianMobile(input);
    if (!mobile) throw new BadRequestException({ message: 'Enter a valid Indian mobile number', code: 'INVALID_MOBILE' });
    return mobile;
  }

  private revokeAllSessions(userId: string) {
    return this.prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private revokeOtherSessions(userId: string, sessionId: string) {
    return this.prisma.session.updateMany({
      where: { userId, revokedAt: null, id: { not: sessionId } },
      data: { revokedAt: new Date() },
    });
  }
}

function blankEmail(value?: string): string | null {
  const trimmed = value?.trim().toLowerCase();
  return trimmed ? trimmed : null;
}

function ageFromDob(isoDate: string): number {
  const dob = new Date(`${isoDate}T00:00:00.000Z`);
  const today = new Date();
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const month = today.getUTCMonth() - dob.getUTCMonth();
  if (month < 0 || (month === 0 && today.getUTCDate() < dob.getUTCDate())) age -= 1;
  return age;
}

export type AuthSessionResponse = {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
  expiresIn: number;
  mustChangePassword: boolean;
  user: PublicUser;
};
