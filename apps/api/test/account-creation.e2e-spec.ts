import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { activateAccount, auth, createTestApp, loginSuper, prisma, resetDatabase } from './harness';

describe('account creation rules', () => {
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

  it('enforces who can create each role and blocks staff creation without the grant', async () => {
    const superToken = await loginSuper(app);
    const server = app.getHttpServer();

    const admin = await request(server)
      .post('/users')
      .set(auth(superToken))
      .send({ role: 'ADMIN', name: 'Platform Admin', email: 'admin@test.local' });
    expect(admin.status).toBe(201);
    const adminToken = await activateAccount(app, 'admin@test.local', admin.body.temporaryPassword);

    const doctor = await request(server).post('/users').set(auth(adminToken)).send({
      role: 'DOCTOR',
      name: 'Dr Anita Sen',
      email: 'anita@test.local',
      mobile: '9830000101',
    });
    expect(doctor.status).toBe(201);

    expect(
      (await request(server).post('/users').set(auth(adminToken)).send({ role: 'ADMIN', name: 'Other Admin', email: 'other@test.local' })).status,
    ).toBe(403);
    expect(
      (await request(server).post('/users').set(auth(superToken)).send({ role: 'SUPER_ADMIN', name: 'Another', email: 'root@test.local' })).status,
    ).toBe(403);
    expect(
      (await request(server).post('/users').set(auth(superToken)).send({ role: 'PATIENT', name: 'Pat', mobile: '9830000199' })).status,
    ).toBe(403);

    const clinic = await request(server)
      .post('/clinics')
      .set(auth(superToken))
      .send({ name: 'TIRH Kolkata', ownerId: doctor.body.user.id });
    expect(clinic.status).toBe(201);

    const doctorToken = await activateAccount(app, 'anita@test.local', doctor.body.temporaryPassword);
    const denied = await request(server).post('/users').set(auth(doctorToken)).send({
      role: 'STAFF',
      name: 'Riya Nandi',
      email: 'riya@test.local',
      clinicId: clinic.body.id,
    });
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('STAFF_PERMISSION_REQUIRED');

    expect(
      (await request(server).post(`/users/${doctor.body.user.id}/permissions/can-create-staff`).set(auth(adminToken))).status,
    ).toBe(200);
    const staff = await request(server).post('/users').set(auth(doctorToken)).send({
      role: 'STAFF',
      name: 'Riya Nandi',
      email: 'riya@test.local',
      clinicId: clinic.body.id,
    });
    expect(staff.status).toBe(201);
    expect(staff.body.user.clinicIds).toEqual([clinic.body.id]);
    expect(typeof staff.body.temporaryPassword).toBe('string');

    expect(
      (await request(server).post('/users').set(auth(doctorToken)).send({ role: 'DOCTOR', name: 'Dr Other', email: 'other-doctor@test.local' })).status,
    ).toBe(403);

    const staffToken = await activateAccount(app, 'riya@test.local', staff.body.temporaryPassword);
    expect(
      (
        await request(server).post('/users').set(auth(staffToken)).send({
          role: 'STAFF',
          name: 'Nope',
          email: 'nope@test.local',
          clinicId: clinic.body.id,
        })
      ).status,
    ).toBe(403);

    const freshDoctor = await request(server)
      .post('/users')
      .set(auth(superToken))
      .send({ role: 'DOCTOR', name: 'Dr Rahul Das', email: 'rahul@test.local' });
    const tempLogin = await request(server)
      .post('/auth/login')
      .send({ identifier: 'rahul@test.local', password: freshDoctor.body.temporaryPassword });
    expect(tempLogin.status).toBe(200);
    const mustChange = await request(server).get('/clinics').set(auth(tempLogin.body.accessToken));
    expect(mustChange.status).toBe(403);
    expect(mustChange.body.code).toBe('MUST_CHANGE_PASSWORD');

    const logs = await prisma(app).auditLog.findMany();
    expect(JSON.stringify(logs)).not.toContain(freshDoctor.body.temporaryPassword);
    expect(logs.some((log) => log.action === 'USER_CREATE')).toBe(true);
    await expect(prisma(app).$executeRawUnsafe('DELETE FROM audit_logs')).rejects.toThrow();
  });
});
