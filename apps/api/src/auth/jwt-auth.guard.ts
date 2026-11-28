import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IDLE_TIMEOUT_ROLES, type RoleName } from '@eclinic/shared';
import type { Request } from 'express';
import { idleTimeoutMs } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from './auth.types';
import { IS_PUBLIC } from '../common/auth.decorators';

type AccessPayload = { purpose?: string; sid?: string; sub?: string };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException({ message: 'Sign in again', code: 'UNAUTHENTICATED' });
    }

    let payload: AccessPayload;
    try {
      payload = this.jwt.verify<AccessPayload>(header.slice(7).trim());
    } catch {
      throw new UnauthorizedException({ message: 'Sign in again', code: 'UNAUTHENTICATED' });
    }
    if (payload.purpose !== 'access' || !payload.sid || !payload.sub) {
      throw new UnauthorizedException({ message: 'Sign in again', code: 'UNAUTHENTICATED' });
    }

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      include: {
        user: {
          include: {
            role: true,
            permissions: { where: { revokedAt: null }, include: { permission: true } },
          },
        },
      },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || session.userId !== payload.sub) {
      throw new UnauthorizedException({ message: 'Sign in again', code: 'UNAUTHENTICATED' });
    }
    if (!session.user.isActive) {
      throw new UnauthorizedException({ message: 'This account is inactive', code: 'ACCOUNT_INACTIVE' });
    }
    if (session.user.approvalStatus !== 'APPROVED') {
      throw new UnauthorizedException({
        message:
          session.user.approvalStatus === 'PENDING'
            ? 'This account is waiting for approval'
            : 'This account request was rejected',
        code: session.user.approvalStatus === 'PENDING' ? 'ACCOUNT_PENDING' : 'ACCOUNT_REJECTED',
      });
    }

    const role = session.user.role.name as RoleName;
    if (IDLE_TIMEOUT_ROLES.includes(role) && Date.now() - session.lastActivityAt.getTime() > idleTimeoutMs()) {
      await this.prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException({ message: 'Session timed out', code: 'IDLE_TIMEOUT' });
    }

    await this.prisma.session.update({ where: { id: session.id }, data: { lastActivityAt: new Date() } });
    const user: AuthenticatedUser = {
      id: session.user.id,
      role,
      sessionId: session.id,
      mustChangePassword: session.user.mustChangePassword,
      permissions: session.user.permissions.map((item) => item.permission.key),
      email: session.user.email,
      mobile: session.user.mobile,
      name: session.user.name,
      isClinicManager: session.user.isClinicManager,
      approvalStatus: session.user.approvalStatus,
    };
    request.user = user;
    return true;
  }
}
