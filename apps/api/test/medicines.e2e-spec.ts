import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  auth,
  createOwnedClinic,
  createTestApp,
  defaultClinicTypeId,
  loginSuper,
  prisma,
  resetDatabase,
  setupClinic,
} from './harness';

describe('medicines catalogue', () => {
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

  it('lets Super Admin edit a type medicine and push to one clinic or all of a type', async () => {
    const superToken = await loginSuper(app);
    const server = app.getHttpServer();
    const clinicTypeId = await defaultClinicTypeId(app);

    const created = await request(server)
      .post(`/medicines/types/${clinicTypeId}`)
      .set(auth(superToken))
      .send({ name: 'Arnica montana', potency: '30C', dosage: '4 pills' });
    expect(created.status).toBe(201);
    expect(created.body.name).toBe('Arnica montana');

    const renamed = await request(server)
      .patch(`/medicines/types/items/${created.body.id}`)
      .set(auth(superToken))
      .send({ name: 'Arnica Montana' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe('Arnica Montana');

    const search = await request(server)
      .get(`/medicines/types/${clinicTypeId}`)
      .query({ q: 'Arnica' })
      .set(auth(superToken));
    expect(search.status).toBe(200);
    expect(search.body).toHaveLength(1);
    expect(search.body[0].name).toBe('Arnica Montana');

    const a = await setupClinic(app, superToken, 'med-a');
    const doctorB = await request(server).post('/users').set(auth(superToken)).send({
      role: 'DOCTOR',
      name: 'Dr med-b',
      email: 'doctor-med-b@test.local',
    });
    expect(doctorB.status).toBe(201);
    const clinicB = await createOwnedClinic(app, superToken, 'Clinic med-b', doctorB.body.user.id, 'med-b');

    const pushOne = await request(server)
      .post(`/medicines/types/${clinicTypeId}/push`)
      .set(auth(superToken))
      .send({ clinicId: a.clinicId });
    expect(pushOne.status).toBe(201);
    expect(pushOne.body.clinics).toBe(1);
    expect(pushOne.body.created).toBeGreaterThanOrEqual(1);
    expect(pushOne.body.clinicNames).toEqual(expect.arrayContaining([expect.any(String)]));

    const clinicAList = await request(server).get(`/medicines/clinics/${a.clinicId}`).set(auth(a.doctorToken));
    expect(clinicAList.status).toBe(200);
    expect(clinicAList.body.some((row: { name: string }) => row.name === 'Arnica Montana')).toBe(true);

    const clinicBBefore = await request(server).get(`/medicines/clinics/${clinicB.id}`).set(auth(superToken));
    expect(clinicBBefore.status).toBe(200);
    expect(clinicBBefore.body.some((row: { name: string }) => row.name === 'Arnica Montana')).toBe(false);

    const pushAll = await request(server)
      .post(`/medicines/types/${clinicTypeId}/push`)
      .set(auth(superToken))
      .send({});
    expect(pushAll.status).toBe(201);
    expect(pushAll.body.clinics).toBeGreaterThanOrEqual(2);

    const clinicBAfter = await request(server).get(`/medicines/clinics/${clinicB.id}`).set(auth(superToken));
    expect(clinicBAfter.status).toBe(200);
    expect(clinicBAfter.body.some((row: { name: string }) => row.name === 'Arnica Montana')).toBe(true);

    const clinicMed = clinicAList.body.find((row: { name: string }) => row.name === 'Arnica Montana');
    const clinicRename = await request(server)
      .patch(`/medicines/clinics/items/${clinicMed.id}`)
      .set(auth(a.doctorToken))
      .send({ name: 'Arnica montana clinic' });
    expect(clinicRename.status).toBe(200);
    expect(clinicRename.body.name).toBe('Arnica montana clinic');
  });

  it('rejects push to a clinic of a different eClinic type', async () => {
    const superToken = await loginSuper(app);
    const server = app.getHttpServer();
    const homeoTypeId = await defaultClinicTypeId(app);

    const otherType = await request(server)
      .post('/clinic-types')
      .set(auth(superToken))
      .send({ name: 'Other Type Med' });
    expect(otherType.status).toBe(201);

    await request(server)
      .post(`/medicines/types/${homeoTypeId}`)
      .set(auth(superToken))
      .send({ name: 'Nux vomica', potency: '200C' });

    const clinic = await setupClinic(app, superToken, 'wrong-type');
    await prisma(app).clinic.update({
      where: { id: clinic.clinicId },
      data: { clinicTypeId: otherType.body.id },
    });

    const push = await request(server)
      .post(`/medicines/types/${homeoTypeId}/push`)
      .set(auth(superToken))
      .send({ clinicId: clinic.clinicId });
    expect(push.status).toBe(400);
    expect(push.body.code).toBe('CLINIC_TYPE_MISMATCH');
  });
});
