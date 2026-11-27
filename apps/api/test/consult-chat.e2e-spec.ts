import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  auth,
  createAdmin,
  createPatient,
  createTestApp,
  loginSuper,
  pathOf,
  prisma,
  publishAvailability,
  resetDatabase,
  setupClinic,
} from './harness';

const PDF = Buffer.from('%PDF-1.4 consult note');

describe('In-consult chat (FR-11)', () => {
  let app: INestApplication;
  const server = () => app.getHttpServer();

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
  });

  async function admittedConsult() {
    const superToken = await loginSuper(app);
    const clinic = await setupClinic(app, superToken, 'chat');
    const other = await setupClinic(app, superToken, 'other');
    await publishAvailability(app, clinic.doctorToken, clinic.clinicId);
    const patient = await createPatient(app, '9830099101', 'Chat Patient');
    const from = new Date();
    from.setUTCDate(from.getUTCDate() + 1);
    const day = from.toISOString().slice(0, 10);
    const slots = await request(server()).get('/appointments/slots').query({ clinicId: clinic.clinicId, date: day }).set(auth(patient.token));
    expect(slots.status).toBe(200);
    const booked = await request(server()).post('/appointments').set(auth(patient.token)).send({ clinicId: clinic.clinicId, startsAt: slots.body.slots[0].startsAt });
    expect(booked.status).toBe(201);
    const waiting = await request(server()).post('/consultations/join').set(auth(patient.token)).send({ appointmentId: booked.body.id });
    expect(waiting.status).toBe(201);
    return { superToken, clinic, other, patient, consultationId: waiting.body.id as string };
  }

  it('lets the doctor and patient exchange a message and a file, and keeps everyone else out', async () => {
    const { superToken, clinic, other, patient, consultationId } = await admittedConsult();
    const adminToken = await createAdmin(app, superToken);

    const tooEarly = await request(server()).post(`/consultations/${consultationId}/messages`).set(auth(patient.token)).send({ body: 'Hello before admit' });
    expect(tooEarly.status).toBe(409);
    expect(tooEarly.body.code).toBe('CONSULT_NOT_LIVE');

    const admitted = await request(server()).post(`/consultations/${consultationId}/admit`).set(auth(clinic.doctorToken));
    expect(admitted.status).toBe(201);

    const sent = await request(server()).post(`/consultations/${consultationId}/messages`).set(auth(patient.token)).send({ body: 'The pain is on the left' });
    expect(sent.status).toBe(201);
    expect(sent.body.body).toBe('The pain is on the left');
    expect(sent.body.senderName).toBe('Chat Patient');

    const declared = await request(server())
      .post(`/consultations/${consultationId}/files`)
      .set(auth(clinic.doctorToken))
      .send({ fileName: 'knee.pdf', contentType: 'application/pdf', sizeBytes: PDF.length });
    expect(declared.status).toBe(201);
    const stored = await request(server()).put(pathOf(declared.body.upload.url)).set('Content-Type', 'application/pdf').send(PDF);
    expect(stored.status).toBe(200);
    const shared = await request(server())
      .post(`/consultations/${consultationId}/files/${declared.body.attachment.id}/complete`)
      .set(auth(clinic.doctorToken));
    expect(shared.status).toBe(201);
    expect(shared.body.attachment.fileName).toBe('knee.pdf');
    expect(shared.body.body).toBe('');

    const thread = await request(server()).get(`/consultations/${consultationId}/messages`).set(auth(clinic.doctorToken));
    expect(thread.status).toBe(200);
    expect(thread.body.map((row: { body: string }) => row.body)).toEqual(['The pain is on the left', '']);
    expect(JSON.stringify(thread.body)).not.toContain('bodyEncrypted');

    const onRecord = await request(server()).get(`/records/${admitted.body.recordId}/attachments`).set(auth(clinic.doctorToken));
    expect(onRecord.status).toBe(200);
    expect(onRecord.body.some((row: { fileName: string }) => row.fileName === 'knee.pdf')).toBe(true);

    expect((await request(server()).get(`/consultations/${consultationId}/messages`).set(auth(adminToken))).status).toBe(200);
    expect((await request(server()).post(`/consultations/${consultationId}/messages`).set(auth(adminToken)).send({ body: 'No' })).status).toBe(403);
    expect((await request(server()).get(`/consultations/${consultationId}/messages`).set(auth(clinic.staffToken))).status).toBe(403);
    expect((await request(server()).get(`/consultations/${consultationId}/messages`).set(auth(other.doctorToken))).status).toBe(403);

    const ended = await request(server()).post(`/consultations/${consultationId}/end`).set(auth(clinic.doctorToken));
    expect(ended.status).toBe(201);
    const after = await request(server()).post(`/consultations/${consultationId}/messages`).set(auth(patient.token)).send({ body: 'Still here' });
    expect(after.status).toBe(409);
    expect((await request(server()).get(`/consultations/${consultationId}/messages`).set(auth(patient.token))).body).toHaveLength(2);

    const audit = await prisma(app).auditLog.findMany({ where: { action: { in: ['CONSULT_MESSAGE', 'CONSULT_CHAT_VIEW', 'CONSULT_FILE_UPLOAD'] } } });
    expect(audit.map((row) => row.action).sort()).toEqual(expect.arrayContaining(['CONSULT_MESSAGE', 'CONSULT_CHAT_VIEW', 'CONSULT_FILE_UPLOAD']));
    expect(JSON.stringify(audit)).not.toContain('The pain is on the left');
  });
});