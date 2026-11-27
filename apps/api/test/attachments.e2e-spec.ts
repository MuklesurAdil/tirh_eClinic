import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDaysToDate, istToUtc, todayInIst } from '@eclinic/shared';
import {
  auth,
  createPatient,
  createTestApp,
  delegate,
  loginSuper,
  pathOf,
  prisma,
  publishAvailability,
  resetDatabase,
  selfRecordId,
  setupClinic,
  startVisit,
  type ClinicFixture,
  type PatientFixture,
} from './harness';

const PDF = Buffer.from('%PDF-1.4 test report body');

describe('file attachments', () => {
  let app: INestApplication;
  let superToken: string;
  let a: ClinicFixture;
  let b: ClinicFixture;
  let meera: PatientFixture;
  let recordId: string;

  const server = () => app.getHttpServer();
  const post = (path: string, token: string, body: object = {}) => request(server()).post(path).set(auth(token)).send(body);
  const get = (path: string, token: string) => request(server()).get(path).set(auth(token));
  const declare = (token: string, overrides: object = {}) =>
    post(`/records/${recordId}/attachments`, token, {
      clinicId: a.clinicId,
      kind: 'REPORT',
      fileName: 'blood-test.pdf',
      contentType: 'application/pdf',
      sizeBytes: PDF.length,
      ...overrides,
    });
  const send = (upload: { url: string; headers: Record<string, string> }, bytes: Buffer, contentType = 'application/pdf') =>
    request(server()).put(pathOf(upload.url)).set('Content-Type', contentType).send(bytes);

  /** Declare, upload, and confirm one file. */
  async function uploadFile(token: string, overrides: object = {}, bytes = PDF) {
    const declared = await declare(token, { sizeBytes: bytes.length, ...overrides });
    expect(declared.status).toBe(201);
    const stored = await send(declared.body.upload, bytes);
    expect(stored.status).toBe(200);
    const done = await post(`/attachments/${declared.body.attachment.id}/complete`, token);
    expect(done.status).toBe(200);
    return done.body as { id: string; status: string };
  }

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(app);
    superToken = await loginSuper(app);
    a = await setupClinic(app, superToken, 'a');
    b = await setupClinic(app, superToken, 'b');
    await publishAvailability(app, a.doctorToken, a.clinicId);
    meera = await createPatient(app, '9830041111', 'Meera Ghosh');
    recordId = await selfRecordId(app, meera);
    const booked = await post('/appointments', meera.token, {
      clinicId: a.clinicId,
      startsAt: istToUtc(addDaysToDate(todayInIst(), 2), 10 * 60).toISOString(),
    });
    expect(booked.status).toBe(201);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('patient pre-consult upload', () => {
    it('uploads on a signed URL, confirms it, and lets the clinic download it on another signed URL', async () => {
      const file = await uploadFile(meera.token);
      expect(file.status).toBe('READY');

      const list = await get(`/records/${recordId}/attachments`, a.doctorToken);
      expect(list.status).toBe(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0]).toMatchObject({
        kind: 'REPORT',
        fileName: 'blood-test.pdf',
        uploadedByRole: 'PATIENT',
        uploadedByName: 'Meera Ghosh',
      });
      expect(list.body[0]).not.toHaveProperty('storageKey');

      const link = await get(`/attachments/${file.id}/download`, a.doctorToken);
      expect(link.status).toBe(200);
      expect(link.body.expiresInSeconds).toBeLessThanOrEqual(300);
      const fetched = await request(server()).get(pathOf(link.body.url)).buffer(true).parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });
      expect(fetched.status).toBe(200);
      expect(Buffer.from(fetched.body).equals(PDF)).toBe(true);
      expect(fetched.headers['content-type']).toContain('application/pdf');
      expect(fetched.headers['content-disposition']).toContain('attachment');
      expect(fetched.headers['content-disposition']).toContain('blood-test.pdf');
    });

    it('lets the patient see and download their own files', async () => {
      const file = await uploadFile(meera.token);
      expect((await get(`/records/${recordId}/attachments`, meera.token)).body).toHaveLength(1);
      expect((await get(`/attachments/${file.id}/download`, meera.token)).status).toBe(200);
    });

    it('requires a booked appointment at that clinic and limits the kinds a patient can send', async () => {
      const noAppointment = await declare(meera.token, { clinicId: b.clinicId });
      expect(noAppointment.status).toBe(403);
      expect(noAppointment.body.code).toBe('NO_APPOINTMENT');

      const consent = await declare(meera.token, { kind: 'CONSENT' });
      expect(consent.status).toBe(403);
      expect(consent.body.code).toBe('KIND_NOT_ALLOWED');

      const visitId = await startVisit(app, a.doctorToken, recordId, a.clinicId);
      const onVisit = await declare(meera.token, { visitId });
      expect(onVisit.status).toBe(403);
      expect(onVisit.body.code).toBe('VISIT_NOT_ALLOWED');
    });

    it('rejects unsafe or oversized files before any upload', async () => {
      expect((await declare(meera.token, { contentType: 'text/html', fileName: 'x.html' })).status).toBe(400);
      expect((await declare(meera.token, { contentType: 'image/svg+xml', fileName: 'x.svg' })).status).toBe(400);
      expect((await declare(meera.token, { sizeBytes: 11 * 1024 * 1024 })).status).toBe(400);
      expect((await declare(meera.token, { sizeBytes: 0 })).status).toBe(400);
    });

    it('keeps another patient out of the record', async () => {
      const imran = await createPatient(app, '9830042222', 'Imran Ali');
      expect((await declare(imran.token)).status).toBe(404);
    });
  });

  describe('upload integrity', () => {
    it('refuses bytes that do not match the declared size and never confirms them', async () => {
      const declared = await declare(meera.token, { sizeBytes: 50 });
      const short = await send(declared.body.upload, Buffer.from('too short'));
      expect(short.status).toBe(400);
      expect(short.body.code).toBe('UPLOAD_SIZE_MISMATCH');
      const done = await post(`/attachments/${declared.body.attachment.id}/complete`, meera.token);
      expect(done.status).toBe(400);
      expect(done.body.code).toBe('UPLOAD_MISSING');

      const big = await declare(meera.token, { sizeBytes: 5 });
      const long = await send(big.body.upload, Buffer.from('this is much longer than five bytes'));
      expect(long.status).toBe(413);
    });

    it('refuses a different content type than the one that was signed', async () => {
      const declared = await declare(meera.token);
      const wrong = await send(declared.body.upload, PDF, 'image/png');
      expect(wrong.status).toBe(400);
      expect(wrong.body.code).toBe('CONTENT_TYPE_MISMATCH');
    });

    it('refuses tampered or foreign links', async () => {
      const declared = await declare(meera.token);
      const path = pathOf(declared.body.upload.url);
      const tampered = `${path.slice(0, -4)}AAAA`;
      expect((await request(server()).put(tampered).set('Content-Type', 'application/pdf').send(PDF)).status).toBe(403);
      expect((await request(server()).put('/storage/local/not-a-token').set('Content-Type', 'application/pdf').send(PDF)).status).toBe(403);

      // An upload link cannot be used to read, and a download link cannot be used to write.
      await send(declared.body.upload, PDF);
      expect((await request(server()).get(path)).status).toBe(403);
      await post(`/attachments/${declared.body.attachment.id}/complete`, meera.token);
      const link = await get(`/attachments/${declared.body.attachment.id}/download`, meera.token);
      expect((await request(server()).put(pathOf(link.body.url)).set('Content-Type', 'application/pdf').send(PDF)).status).toBe(403);
    });

    it('only lets the uploader confirm, and confirming twice is harmless', async () => {
      const declared = await declare(meera.token);
      await send(declared.body.upload, PDF);
      expect((await post(`/attachments/${declared.body.attachment.id}/complete`, a.doctorToken)).status).toBe(404);
      expect((await post(`/attachments/${declared.body.attachment.id}/complete`, meera.token)).status).toBe(200);
      expect((await post(`/attachments/${declared.body.attachment.id}/complete`, meera.token)).status).toBe(200);
    });

    it('hides files that were never confirmed', async () => {
      await declare(meera.token);
      expect((await get(`/records/${recordId}/attachments`, a.doctorToken)).body).toEqual([]);
    });

    it('cleans the file name and never writes it into the storage key', async () => {
      const declared = await declare(meera.token, { fileName: '../../etc/passwd' });
      expect(declared.body.attachment.fileName).not.toContain('/');
      const row = await prisma(app).attachment.findUniqueOrThrow({ where: { id: declared.body.attachment.id } });
      expect(row.storageKey).toMatch(/^clinics\/[^/]+\/records\/[^/]+\/[0-9a-f-]{36}$/);
    });
  });

  describe('clinic files and scope', () => {
    it('lets staff upload only with the edit delegation, and attach files to a visit', async () => {
      const visitId = await startVisit(app, a.doctorToken, recordId, a.clinicId);
      const closed = await declare(a.staffToken, { kind: 'CONSENT', visitId });
      expect(closed.status).toBe(403);
      expect(closed.body.code).toBe('RECORDS_NOT_DELEGATED');

      await delegate(app, a.doctorToken, a.staffId, ['RECORDS_VIEW']);
      expect((await declare(a.staffToken, { kind: 'CONSENT', visitId })).status).toBe(403);

      await delegate(app, a.doctorToken, a.staffId, ['RECORDS_EDIT']);
      const file = await uploadFile(a.staffToken, { kind: 'CONSENT', visitId });
      const list = await get(`/records/${recordId}/attachments`, a.doctorToken);
      expect(list.body.find((item: { id: string }) => item.id === file.id)).toMatchObject({ kind: 'CONSENT', visitId });
    });

    it('rejects a visit from another record or clinic', async () => {
      const otherVisit = await startVisit(
        app,
        a.doctorToken,
        await selfRecordId(app, await createPatient(app, '9830043333', 'Kabita Roy')),
        a.clinicId,
      );
      const response = await declare(a.doctorToken, { visitId: otherVisit });
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('VISIT_MISMATCH');
    });

    it('keeps another clinic from listing or downloading', async () => {
      const file = await uploadFile(meera.token);
      expect((await get(`/records/${recordId}/attachments`, b.doctorToken)).body).toEqual([]);
      expect((await get(`/attachments/${file.id}/download`, b.doctorToken)).status).toBe(404);
      expect((await get(`/attachments/${file.id}/download`, b.staffToken)).status).toBe(403);
      const into = await declare(b.doctorToken, { clinicId: a.clinicId });
      expect(into.status).toBe(403);
      expect(into.body.code).toBe('CROSS_CLINIC');
    });

    it('logs a download without writing the signed URL into the audit trail', async () => {
      const file = await uploadFile(meera.token);
      const link = await get(`/attachments/${file.id}/download`, a.doctorToken);
      expect(link.status).toBe(200);
      const entry = await prisma(app).auditLog.findFirst({ where: { action: 'ATTACHMENT_DOWNLOAD', actorId: a.doctorId } });
      expect(entry).toMatchObject({ entityType: 'Attachment', entityId: file.id, clinicId: a.clinicId });
      // The signed URL is a credential and must not be written to the audit log.
      expect(JSON.stringify(await prisma(app).auditLog.findMany())).not.toContain('/storage/local/');
    });
  });

  describe('removing files', () => {
    it('lets the patient remove their own upload, which then disappears and cannot be downloaded', async () => {
      const file = await uploadFile(meera.token);
      const removed = await request(server()).delete(`/attachments/${file.id}`).set(auth(meera.token));
      expect(removed.status).toBe(200);
      expect((await get(`/records/${recordId}/attachments`, meera.token)).body).toEqual([]);
      expect((await get(`/attachments/${file.id}/download`, a.doctorToken)).status).toBe(404);
      const audit = await prisma(app).auditLog.findFirst({ where: { action: 'ATTACHMENT_DELETE', entityId: file.id } });
      expect(audit).not.toBeNull();
    });

    it('lets the owning doctor remove a file, but not staff who did not upload it', async () => {
      await delegate(app, a.doctorToken, a.staffId, ['RECORDS_EDIT']);
      const file = await uploadFile(meera.token);
      const byStaff = await request(server()).delete(`/attachments/${file.id}`).set(auth(a.staffToken));
      expect(byStaff.status).toBe(403);
      const byDoctor = await request(server()).delete(`/attachments/${file.id}`).set(auth(a.doctorToken));
      expect(byDoctor.status).toBe(200);
    });
  });
});
