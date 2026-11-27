import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { STARTER_MEDICINES } from '@eclinic/shared';
import {
  ALL_DAYS_WINDOWS,
  auth,
  createPatient,
  createTestApp,
  loginSuper,
  pathOf,
  prisma,
  resetDatabase,
  setupClinic,
  sms,
} from './harness';

describe('Consultations and prescriptions (Phase 4)', () => {
  let app: INestApplication;
  let server: () => ReturnType<INestApplication['getHttpServer']>;

  beforeAll(async () => {
    app = await createTestApp();
    server = () => app.getHttpServer();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
    const db = prisma(app);
    for (const name of ['Arnica montana', 'Nux vomica', 'Pulsatilla', ...STARTER_MEDICINES.slice(0, 3)]) {
      await db.medicineCatalog.upsert({ where: { name }, update: {}, create: { name } });
    }
  });

  async function bookSlot(patientToken: string, clinicId: string, startsAt: string) {
    const booked = await request(server()).post('/appointments').set(auth(patientToken)).send({ clinicId, startsAt });
    expect(booked.status).toBe(201);
    return booked.body as { id: string; record: { id: string } };
  }

  it('runs a waiting-room admit flow and issues a prescription with PDF and SMS', async () => {
    const superToken = await loginSuper(app);
    const clinic = await setupClinic(app, superToken, 'p4');
    await request(server())
      .put(`/clinics/${clinic.clinicId}/availability`)
      .set(auth(clinic.doctorToken))
      .send({ windows: ALL_DAYS_WINDOWS });
    await request(server())
      .patch('/users/me')
      .set(auth(clinic.doctorToken))
      .send({ registrationNumber: 'CCH/TEST/001' });

    const patient = await createPatient(app, '9830011111');
    const from = new Date();
    from.setUTCDate(from.getUTCDate() + 1);
    const day = from.toISOString().slice(0, 10);
    const slots = await request(server())
      .get('/appointments/slots')
      .query({ clinicId: clinic.clinicId, date: day })
      .set(auth(patient.token));
    expect(slots.status).toBe(200);
    const startsAt = slots.body.slots[0].startsAt as string;
    const appointment = await bookSlot(patient.token, clinic.clinicId, startsAt);

    const waiting = await request(server())
      .post('/consultations/join')
      .set(auth(patient.token))
      .send({ appointmentId: appointment.id });
    expect(waiting.status).toBe(201);
    expect(waiting.body.status).toBe('WAITING');

    const list = await request(server())
      .get('/consultations/waiting')
      .query({ clinicId: clinic.clinicId })
      .set(auth(clinic.doctorToken));
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);

    const admitted = await request(server())
      .post(`/consultations/${waiting.body.id}/admit`)
      .set(auth(clinic.doctorToken));
    expect(admitted.status).toBe(201);
    expect(admitted.body.status).toBe('IN_PROGRESS');
    expect(admitted.body.visitId).toBeTruthy();
    expect(admitted.body.video.driver).toBe('mock');

    const patientView = await request(server()).get(`/consultations/${waiting.body.id}`).set(auth(patient.token));
    expect(patientView.status).toBe(200);
    expect(patientView.body.video.token).toBeTruthy();

    const search = await request(server()).get('/medicines/search').query({ q: 'Arn' }).set(auth(clinic.doctorToken));
    expect(search.status).toBe(200);
    expect(search.body.catalog.some((item: { medicineName: string }) => item.medicineName.includes('Arnica'))).toBe(true);

    const fav = await request(server())
      .post('/medicines/favourites')
      .set(auth(clinic.doctorToken))
      .send({ medicineName: 'Arnica montana', potency: '30C', dosage: '4 pills' });
    expect(fav.status).toBe(201);

    const rx = await request(server())
      .post('/prescriptions')
      .set(auth(clinic.doctorToken))
      .send({
        visitId: admitted.body.visitId,
        notes: 'Rest and avoid cold drinks',
        issue: true,
        items: [{ medicineName: 'Arnica montana', potency: '30C', dosage: '4 pills thrice daily', duration: '7 days' }],
      });
    expect(rx.status).toBe(201);
    expect(rx.body.status).toBe('ISSUED');
    expect(rx.body.doctorRegistrationNumber).toBe('CCH/TEST/001');
    expect(rx.body.hasPdf).toBe(true);
    expect(rx.body.notes).toBe('Rest and avoid cold drinks');

    const download = await request(server()).get(`/prescriptions/${rx.body.id}/download`).set(auth(patient.token));
    expect(download.status).toBe(200);
    expect(download.body.url).toContain('/storage/local/');
    // The signed URL must not leak clinical text into the response body.
    expect(JSON.stringify(download.body)).not.toMatch(/Rest and avoid/);

    const logs = await prisma(app).auditLog.findMany({ where: { entityId: rx.body.id }, orderBy: { createdAt: 'asc' } });
    expect(logs.some((row) => row.action === 'PRESCRIPTION_ISSUE')).toBe(true);
    expect(JSON.stringify(logs)).not.toMatch(/Rest and avoid/);

    const pdf = await request(server()).get(pathOf(download.body.url)).buffer(true).parse((res, callback) => {
      const data: Buffer[] = [];
      res.on('data', (chunk) => data.push(chunk as Buffer));
      res.on('end', () => callback(null, Buffer.concat(data)));
    });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toMatch(/pdf/);
    expect(Buffer.isBuffer(pdf.body) || pdf.body.length > 100).toBeTruthy();

    sms(app).clear();
    const sent = await request(server()).post(`/prescriptions/${rx.body.id}/sms`).set(auth(clinic.doctorToken));
    expect(sent.status).toBe(201);
    expect(sms(app).messages.some((message) => message.to.includes('9830011111') && message.message.includes(rx.body.id))).toBe(true);

    const timeline = await request(server()).get(`/records/${appointment.record.id}/timeline`).set(auth(patient.token));
    expect(timeline.status).toBe(200);
    expect(timeline.body.events.some((event: { type: string }) => event.type === 'PRESCRIPTION')).toBe(true);

    const ended = await request(server()).post(`/consultations/${waiting.body.id}/end`).set(auth(clinic.doctorToken));
    expect(ended.status).toBe(201);
    expect(ended.body.status).toBe('ENDED');
  });

  it('refuses to issue a prescription without a registration number', async () => {
    const superToken = await loginSuper(app);
    const clinic = await setupClinic(app, superToken, 'p4b');
    await request(server())
      .put(`/clinics/${clinic.clinicId}/availability`)
      .set(auth(clinic.doctorToken))
      .send({ windows: ALL_DAYS_WINDOWS });

    const patient = await createPatient(app, '9830012222');
    const from = new Date();
    from.setUTCDate(from.getUTCDate() + 1);
    const day = from.toISOString().slice(0, 10);
    const slots = await request(server())
      .get('/appointments/slots')
      .query({ clinicId: clinic.clinicId, date: day })
      .set(auth(patient.token));
    expect(slots.status).toBe(200);
    const appointment = await bookSlot(patient.token, clinic.clinicId, slots.body.slots[0].startsAt);

    const waiting = await request(server())
      .post('/consultations/join')
      .set(auth(patient.token))
      .send({ appointmentId: appointment.id });
    const admitted = await request(server())
      .post(`/consultations/${waiting.body.id}/admit`)
      .set(auth(clinic.doctorToken));

    const refused = await request(server())
      .post('/prescriptions')
      .set(auth(clinic.doctorToken))
      .send({
        visitId: admitted.body.visitId,
        issue: true,
        items: [{ medicineName: 'Nux vomica', dosage: '4 pills' }],
      });
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe('REGISTRATION_REQUIRED');
  });

  it('keeps staff out of the waiting room and video', async () => {
    const superToken = await loginSuper(app);
    const clinic = await setupClinic(app, superToken, 'p4c');
    const denied = await request(server())
      .get('/consultations/waiting')
      .query({ clinicId: clinic.clinicId })
      .set(auth(clinic.staffToken));
    expect(denied.status).toBe(403);
  });
});
