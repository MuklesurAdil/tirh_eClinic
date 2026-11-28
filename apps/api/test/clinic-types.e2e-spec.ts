import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { auth, createTestApp, defaultClinicTypeId, loginSuper, resetDatabase } from './harness';

describe('clinic types', () => {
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

  it('lets Super Admin add a clinic type and requires it when creating a clinic', async () => {
    const superToken = await loginSuper(app);
    const server = app.getHttpServer();

    const listed = await request(server).get('/clinic-types').set(auth(superToken));
    expect(listed.status).toBe(200);
    expect(listed.body.some((row: { name: string }) => row.name === 'Homoeopathy')).toBe(true);
    expect(listed.body.some((row: { name: string }) => row.name === 'Real Homoeopathy')).toBe(true);

    const createdType = await request(server)
      .post('/clinic-types')
      .set(auth(superToken))
      .send({ name: 'Integrative Care' });
    expect(createdType.status).toBe(201);
    expect(createdType.body.name).toBe('Integrative Care');

    const missingType = await request(server)
      .post('/clinics')
      .set(auth(superToken))
      .send({
        name: 'Needs Type Clinic',
        address: '12 Test Road, Kolkata',
        email: 'needs-type@test.local',
        phone: '9830099001',
        managerName: 'Manager Needs',
        managerEmail: 'manager.needs@test.local',
        managerMobile: '9830099002',
      });
    expect(missingType.status).toBe(400);

    const clinicTypeId = await defaultClinicTypeId(app);
    const createdClinic = await request(server)
      .post('/clinics')
      .set(auth(superToken))
      .send({
        name: 'Typed Clinic',
        clinicTypeId,
        address: '12 Test Road, Kolkata',
        email: 'typed@test.local',
        phone: '9830099003',
        managerName: 'Manager Typed',
        managerEmail: 'manager.typed@test.local',
        managerMobile: '9830099004',
      });
    expect(createdClinic.status).toBe(201);
    expect(createdClinic.body.clinic.clinicTypeId).toBe(clinicTypeId);
    expect(createdClinic.body.clinic.clinicType.name).toBeTruthy();
  });
});
