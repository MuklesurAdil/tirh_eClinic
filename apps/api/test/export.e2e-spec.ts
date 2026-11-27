import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { auth, createAdmin, createPatient, createTestApp, loginSuper, prisma, resetDatabase, selfRecordId, setupClinic, startVisit } from './harness';

describe('Clinic data export (Phase 7)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
  });

  it('gives the owning doctor a readable copy and hides secrets', async () => {
    const superToken = await loginSuper(app);
    const clinic = await setupClinic(app, superToken, 'p7');
    const other = await setupClinic(app, superToken, 'p7b');
    const patient = await createPatient(app, '9840033301', 'Export Patient');
    const recordId = await selfRecordId(app, patient);
    await startVisit(app, clinic.doctorToken, recordId, clinic.clinicId, { notes: 'Worse in the afternoon' });

    const exported = await request(app.getHttpServer()).get(`/clinics/${clinic.clinicId}/export`).set(auth(clinic.doctorToken));
    expect(exported.status).toBe(200);
    expect(exported.body.clinic.name).toBe('Clinic p7');
    expect(exported.body.visits[0].notes).toBe('Worse in the afternoon');
    expect(exported.body.patients[0].name).toBe('Export Patient');
    const raw = JSON.stringify(exported.body);
    expect(raw).not.toContain('passwordHash');
    expect(raw).not.toContain('refreshToken');

    const staff = await request(app.getHttpServer()).get(`/clinics/${clinic.clinicId}/export`).set(auth(clinic.staffToken));
    expect(staff.status).toBe(403);

    const stranger = await request(app.getHttpServer()).get(`/clinics/${clinic.clinicId}/export`).set(auth(other.doctorToken));
    expect(stranger.status).toBe(403);

    const token = await createAdmin(app, superToken);
    const asAdmin = await request(app.getHttpServer()).get(`/clinics/${clinic.clinicId}/export`).set(auth(token));
    expect(asAdmin.status).toBe(200);
    const viewed = await prisma(app).auditLog.findFirst({ where: { action: 'CLINIC_DATA_EXPORT', clinicId: clinic.clinicId } });
    expect(viewed).toBeTruthy();
  });
});
