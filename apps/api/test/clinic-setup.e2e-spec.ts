import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  ALL_DAYS_WINDOWS,
  auth,
  createPatient,
  createTestApp,
  loginSuper,
  prisma,
  publishAvailability,
  resetDatabase,
  setupClinic,
  type ClinicFixture,
} from './harness';

describe('clinic profile, fee, and availability', () => {
  let app: INestApplication;
  let superToken: string;
  let a: ClinicFixture;
  let b: ClinicFixture;

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(app);
    superToken = await loginSuper(app);
    a = await setupClinic(app, superToken, 'a');
    b = await setupClinic(app, superToken, 'b');
  });

  afterAll(async () => {
    await app.close();
  });

  it('lets only the owning doctor set the consultation fee', async () => {
    const server = app.getHttpServer();
    const url = `/clinics/${a.clinicId}/consultation-fee`;

    const set = await request(server).put(url).set(auth(a.doctorToken)).send({ feePaise: 50000 });
    expect(set.status).toBe(200);
    expect(set.body.consultationFeePaise).toBe(50000);
    expect((await prisma(app).clinic.findUniqueOrThrow({ where: { id: a.clinicId } })).consultationFeePaise).toBe(50000);

    const otherDoctor = await request(server).put(url).set(auth(b.doctorToken)).send({ feePaise: 1 });
    expect(otherDoctor.status).toBe(403);
    expect(otherDoctor.body.code).toBe('CROSS_CLINIC');
    expect((await request(server).put(url).set(auth(a.staffToken)).send({ feePaise: 1 })).status).toBe(403);
    expect((await request(server).put(url).set(auth(superToken)).send({ feePaise: 1 })).status).toBe(403);
    expect((await request(server).put(url).set(auth(a.doctorToken)).send({ feePaise: -5 })).status).toBe(400);
    expect((await request(server).put(url).set(auth(a.doctorToken)).send({ feePaise: 99.5 })).status).toBe(400);

    const audit = await prisma(app).auditLog.findFirst({ where: { action: 'CLINIC_FEE_SET', clinicId: a.clinicId } });
    expect(audit?.actorId).toBe(a.doctorId);
  });

  it('updates the clinic profile for the owner and admins, not for others', async () => {
    const server = app.getHttpServer();
    const url = `/clinics/${a.clinicId}/profile`;
    const body = {
      address: '12 Park Street, Kolkata',
      specialities: ['Homoeopathy', ' Homoeopathy ', 'Paediatrics'],
      timings: [{ weekday: 1, open: '10:00', close: '18:00' }],
      logoUrl: 'https://example.com/logo.png',
    };

    const updated = await request(server).patch(url).set(auth(a.doctorToken)).send(body);
    expect(updated.status).toBe(200);
    expect(updated.body.address).toBe('12 Park Street, Kolkata');
    expect(updated.body.specialities).toEqual(['Homoeopathy', 'Paediatrics']);
    expect(updated.body.timings).toEqual(body.timings);
    expect(updated.body.logoUrl).toBe('https://example.com/logo.png');

    expect((await request(server).patch(url).set(auth(superToken)).send({ address: 'Head office' })).status).toBe(200);
    expect((await request(server).patch(url).set(auth(a.staffToken)).send({ address: 'x' })).status).toBe(403);
    const otherDoctor = await request(server).patch(url).set(auth(b.doctorToken)).send({ address: 'x' });
    expect(otherDoctor.status).toBe(403);
    expect(otherDoctor.body.code).toBe('CROSS_CLINIC');

    expect((await request(server).patch(url).set(auth(a.doctorToken)).send({ logoUrl: 'http://example.com/a.png' })).status).toBe(400);
    expect(
      (await request(server).patch(url).set(auth(a.doctorToken)).send({ timings: [{ weekday: 1, open: '18:00', close: '10:00' }] })).status,
    ).toBe(400);

    const cleared = await request(server).patch(url).set(auth(a.doctorToken)).send({ logoUrl: '', timings: null });
    expect(cleared.body.logoUrl).toBeNull();
    expect(cleared.body.timings).toBeNull();

    const staffView = await request(server).get(`/clinics/${a.clinicId}`).set(auth(a.staffToken));
    expect(staffView.body.address).toBe('Head office');
  });

  it('stores weekly availability, rejects overlaps, and hides it from other clinics', async () => {
    const server = app.getHttpServer();
    const url = `/clinics/${a.clinicId}/availability`;

    const overlapping = await request(server)
      .put(url)
      .set(auth(a.doctorToken))
      .send({
        windows: [
          { weekday: 1, start: '10:00', end: '12:00', slotMinutes: 30 },
          { weekday: 1, start: '11:30', end: '13:00', slotMinutes: 30 },
        ],
      });
    expect(overlapping.status).toBe(400);

    const set = await request(server)
      .put(url)
      .set(auth(a.doctorToken))
      .send({
        windows: [
          { weekday: 1, start: '17:00', end: '19:00', slotMinutes: 20 },
          { weekday: 1, start: '09:00', end: '12:00', slotMinutes: 30 },
        ],
      });
    expect(set.status).toBe(200);
    expect(set.body.windows.map((window: { start: string }) => window.start)).toEqual(['09:00', '17:00']);

    const staffRead = await request(server).get(url).set(auth(a.staffToken));
    expect(staffRead.status).toBe(200);
    expect(staffRead.body.windows).toHaveLength(2);
    expect((await request(server).put(url).set(auth(a.staffToken)).send({ windows: [] })).status).toBe(403);
    expect((await request(server).get(url).set(auth(b.staffToken))).status).toBe(403);
    expect((await request(server).put(url).set(auth(b.doctorToken)).send({ windows: [] })).status).toBe(403);

    const replaced = await request(server).put(url).set(auth(a.doctorToken)).send({ windows: [] });
    expect(replaced.body.windows).toEqual([]);
  });

  it('lists only active clinics with a schedule for patients, without owner contact data', async () => {
    const server = app.getHttpServer();
    const patient = await createPatient(app, '9830011111');
    await request(server).put(`/clinics/${a.clinicId}/consultation-fee`).set(auth(a.doctorToken)).send({ feePaise: 60000 });
    await publishAvailability(app, a.doctorToken, a.clinicId, ALL_DAYS_WINDOWS);

    const listed = await request(server).get('/clinics/bookable').set(auth(patient.token));
    expect(listed.status).toBe(200);
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0]).toMatchObject({ id: a.clinicId, name: 'Clinic a', doctorName: 'Dr a', consultationFeePaise: 60000 });
    expect(JSON.stringify(listed.body)).not.toContain('doctor-a@test.local');

    await request(server).patch(`/clinics/${a.clinicId}`).set(auth(superToken)).send({ isActive: false });
    expect((await request(server).get('/clinics/bookable').set(auth(patient.token))).body).toEqual([]);
    expect((await request(server).get('/clinics/bookable')).status).toBe(401);
  });
});
