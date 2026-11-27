import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PATIENT_REGISTRATION_CONSENT } from '@eclinic/shared';
import { auth, createTestApp, loginSuper, prisma, resetDatabase, sms } from './harness';

describe('OTP, registration, and lockout', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  async function registerPatient(mobile = '9830001111') {
    const server = app.getHttpServer();
    const requested = await request(server).post('/auth/otp/request').send({ mobile, purpose: 'REGISTER' });
    expect(requested.status).toBe(200);
    const code = sms(app).lastCodeFor(`+91${mobile}`);
    expect(code).toMatch(/^\d{6}$/);
    const verified = await request(server).post('/auth/otp/verify').send({ mobile, code, purpose: 'REGISTER' });
    expect(verified.status).toBe(200);
    const registered = await request(server).post('/auth/register').send({
      registrationToken: verified.body.registrationToken,
      password: 'PatientPass!234',
      name: 'Meera Ghosh',
      dateOfBirth: '1990-04-12',
      gender: 'FEMALE',
      address: '12 Lake Road',
      consentAccepted: true,
    });
    expect(registered.status).toBe(201);
    return { registered, mobile: `+91${mobile}` };
  }

  it('registers a patient only after OTP and stores consent', async () => {
    const { registered, mobile } = await registerPatient();
    expect(registered.body.user.role).toBe('PATIENT');
    const row = await prisma(app).consent.findFirstOrThrow();
    expect(row.accepted).toBe(true);
    expect(row.version).toBe(PATIENT_REGISTRATION_CONSENT.version);
    expect(row.statement).toBe(PATIENT_REGISTRATION_CONSENT.statement);
    const user = await prisma(app).user.findUniqueOrThrow({ where: { mobile } });
    expect(user.addressEncrypted).not.toContain('Lake Road');
    expect(user.passwordHash).not.toContain('PatientPass!234');

    const me = await request(app.getHttpServer()).get('/users/me').set(auth(registered.body.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.address).toBe('12 Lake Road');
    expect((await request(app.getHttpServer()).post('/users').set(auth(registered.body.accessToken)).send({ role: 'DOCTOR', name: 'Nope', email: 'nope@test.local' })).status).toBe(403);
  });

  it('allows the first code and three resends, then blocks the next', async () => {
    const server = app.getHttpServer();
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await request(server).post('/auth/otp/request').send({ mobile: '9830002222', purpose: 'REGISTER' });
      expect(response.status).toBe(200);
    }
    const blocked = await request(server).post('/auth/otp/request').send({ mobile: '9830002222', purpose: 'REGISTER' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('OTP_RESEND_LIMIT');
  });

  it('rejects an expired OTP', async () => {
    process.env.OTP_TTL_SECONDS = '1';
    const server = app.getHttpServer();
    const requested = await request(server).post('/auth/otp/request').send({ mobile: '9830003333', purpose: 'REGISTER' });
    expect(requested.status).toBe(200);
    const code = sms(app).lastCodeFor('+919830003333');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const verified = await request(server).post('/auth/otp/verify').send({ mobile: '9830003333', code, purpose: 'REGISTER' });
    expect(verified.status).toBe(401);
    expect(verified.body.code).toBe('OTP_EXPIRED');
  });

  it('locks the account for 15 minutes after five failed passwords', async () => {
    const { mobile } = await registerPatient('9830004444');
    const server = app.getHttpServer();
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const failed = await request(server).post('/auth/login').send({ identifier: mobile, password: 'wrong-password' });
      expect(failed.status).toBe(401);
    }
    const fifth = await request(server).post('/auth/login').send({ identifier: mobile, password: 'wrong-password' });
    expect(fifth.status).toBe(423);
    expect(fifth.body.code).toBe('ACCOUNT_LOCKED');
    const correct = await request(server).post('/auth/login').send({ identifier: mobile, password: 'PatientPass!234' });
    expect(correct.status).toBe(423);
    const user = await prisma(app).user.findUniqueOrThrow({ where: { mobile } });
    expect(user.lockedUntil).not.toBeNull();
    const remaining = (user.lockedUntil as Date).getTime() - Date.now();
    expect(remaining).toBeGreaterThan(14 * 60 * 1000);
    expect(remaining).toBeLessThanOrEqual(15 * 60 * 1000);
  });

  it('resets the failure count after a successful password login', async () => {
    const { mobile } = await registerPatient('9830005555');
    const server = app.getHttpServer();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await request(server).post('/auth/login').send({ identifier: mobile, password: 'wrong-password' });
    }
    const success = await request(server).post('/auth/login').send({ identifier: mobile, password: 'PatientPass!234' });
    expect(success.status).toBe(200);
    const user = await prisma(app).user.findUniqueOrThrow({ where: { mobile } });
    expect(user.failedLoginAttempts).toBe(0);
    expect(user.lockedUntil).toBeNull();
  });

  it('revokes other sessions when a password is reset with OTP', async () => {
    const { registered, mobile } = await registerPatient('9830006666');
    const server = app.getHttpServer();
    const requested = await request(server).post('/auth/otp/request').send({ mobile, purpose: 'RESET_PASSWORD' });
    expect(requested.status).toBe(200);
    const code = sms(app).lastCodeFor(mobile);
    const verified = await request(server).post('/auth/otp/verify').send({ mobile, code, purpose: 'RESET_PASSWORD' });
    expect(verified.status).toBe(200);
    const reset = await request(server).post('/auth/reset-password').send({ resetToken: verified.body.resetToken, password: 'NewPatient!234' });
    expect(reset.status).toBe(200);
    const oldRefresh = await request(server).post('/auth/refresh').send({ refreshToken: registered.body.refreshToken });
    expect(oldRefresh.status).toBe(401);
    const login = await request(server).post('/auth/login').send({ identifier: mobile, password: 'NewPatient!234' });
    expect(login.status).toBe(200);
  });

  it('signs a patient in with OTP and times out an idle staff session', async () => {
    const { mobile } = await registerPatient('9830007777');
    const server = app.getHttpServer();
    const requested = await request(server).post('/auth/otp/request').send({ mobile, purpose: 'LOGIN' });
    expect(requested.status).toBe(200);
    const code = sms(app).lastCodeFor(mobile);
    const verified = await request(server).post('/auth/otp/verify').send({ mobile, code, purpose: 'LOGIN' });
    expect(verified.status).toBe(200);
    const db = prisma(app);
    const patient = await db.user.findUniqueOrThrow({ where: { mobile } });
    await db.session.updateMany({
      where: { userId: patient.id },
      data: { lastActivityAt: new Date(Date.now() - 30 * 60 * 1000) },
    });
    const stillValid = await request(server).get('/users/me').set(auth(verified.body.accessToken));
    expect(stillValid.status).toBe(200);

    const superToken = await loginSuper(app);
    const superUser = await db.user.findUniqueOrThrow({ where: { email: 'super@test.local' } });
    await db.session.updateMany({
      where: { userId: superUser.id },
      data: { lastActivityAt: new Date(Date.now() - 30 * 60 * 1000) },
    });
    const timedOut = await request(server).get('/users/me').set(auth(superToken));
    expect(timedOut.status).toBe(401);
    expect(timedOut.body.code).toBe('IDLE_TIMEOUT');
  });
});
