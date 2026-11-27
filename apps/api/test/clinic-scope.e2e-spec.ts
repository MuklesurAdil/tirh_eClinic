import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { activateAccount, auth, createTestApp, loginSuper, resetDatabase } from './harness';

describe('clinic scope', () => {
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

  it('hides clinics the caller does not belong to', async () => {
    const superToken = await loginSuper(app);
    const server = app.getHttpServer();
    const anita = await request(server).post('/users').set(auth(superToken)).send({
      role: 'DOCTOR',
      name: 'Dr Anita Sen',
      email: 'anita@test.local',
    });
    const rahul = await request(server).post('/users').set(auth(superToken)).send({
      role: 'DOCTOR',
      name: 'Dr Rahul Das',
      email: 'rahul@test.local',
    });
    const kolkata = await request(server).post('/clinics').set(auth(superToken)).send({ name: 'TIRH Kolkata', ownerId: anita.body.user.id });
    const howrah = await request(server).post('/clinics').set(auth(superToken)).send({ name: 'TIRH Howrah', ownerId: anita.body.user.id });
    const delhi = await request(server).post('/clinics').set(auth(superToken)).send({ name: 'TIRH Delhi', ownerId: rahul.body.user.id });

    await request(server).post(`/users/${anita.body.user.id}/permissions/can-create-staff`).set(auth(superToken));
    const anitaToken = await activateAccount(app, 'anita@test.local', anita.body.temporaryPassword);
    const staff = await request(server).post('/users').set(auth(anitaToken)).send({
      role: 'STAFF',
      name: 'Riya Nandi',
      email: 'riya@test.local',
      clinicId: kolkata.body.id,
    });
    const staffToken = await activateAccount(app, 'riya@test.local', staff.body.temporaryPassword);
    const rahulToken = await activateAccount(app, 'rahul@test.local', rahul.body.temporaryPassword);

    const anitaClinics = await request(server).get('/clinics').set(auth(anitaToken));
    expect(anitaClinics.body.map((clinic: { id: string }) => clinic.id).sort()).toEqual([howrah.body.id, kolkata.body.id].sort());

    const staffClinics = await request(server).get('/clinics').set(auth(staffToken));
    expect(staffClinics.body).toHaveLength(1);
    expect(staffClinics.body[0].id).toBe(kolkata.body.id);

    const crossStaff = await request(server).get(`/clinics/${howrah.body.id}`).set(auth(staffToken));
    expect(crossStaff.status).toBe(403);
    expect(crossStaff.body.code).toBe('CROSS_CLINIC');

    const crossDoctor = await request(server).get(`/clinics/${delhi.body.id}`).set(auth(anitaToken));
    expect(crossDoctor.status).toBe(403);

    const adminView = await request(server).get(`/clinics/${delhi.body.id}`).set(auth(superToken));
    expect(adminView.status).toBe(200);
    expect((await request(server).get('/clinics').set(auth(rahulToken))).body.map((clinic: { name: string }) => clinic.name)).toEqual(['TIRH Delhi']);
  });
});
