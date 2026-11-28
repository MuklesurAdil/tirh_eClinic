import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  activateAccount,
  auth,
  createPatient,
  createTestApp,
  defaultClinicTypeId,
  loginSuper,
  prisma,
  resetDatabase,
  selfRecordId,
  setupClinic,
} from './harness';

describe('clinic manager, approvals, share, and lookup', () => {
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

  it('creates a clinic with a manager and requires approval for doctor and staff requests', async () => {
    const superToken = await loginSuper(app);
    const server = app.getHttpServer();

    const clinicTypeId = await defaultClinicTypeId(app);
    const created = await request(server)
      .post('/clinics')
      .set(auth(superToken))
      .send({
        name: 'New Howrah Clinic',
        clinicTypeId,
        address: '45 Station Road, Howrah',
        email: 'howrah@clinic.test',
        phone: '9830011001',
        managerName: 'Clinic Manager',
        managerEmail: 'manager.howrah@test.local',
        managerMobile: '9830011002',
      });
    expect(created.status).toBe(201);
    expect(created.body.clinic.ownerId).toBeNull();
    expect(created.body.manager.isClinicManager).toBe(true);
    expect(typeof created.body.temporaryPassword).toBe('string');

    const managerToken = await activateAccount(app, 'manager.howrah@test.local', created.body.temporaryPassword);
    const clinicId = created.body.clinic.id as string;

    const doctorRequest = await request(server)
      .post(`/clinics/${clinicId}/account-requests`)
      .set(auth(managerToken))
      .send({ role: 'DOCTOR', name: 'Dr Pending', email: 'pending.doc@test.local' });
    expect(doctorRequest.status).toBe(201);
    expect(doctorRequest.body.user.approvalStatus).toBe('PENDING');
    expect(doctorRequest.body.temporaryPassword).toBeUndefined();

    const pendingLogin = await request(server)
      .post('/auth/login')
      .send({ identifier: 'pending.doc@test.local', password: 'anything-long' });
    expect(pendingLogin.status).toBe(401);
    // Password is unusable; wrong password still returns INVALID_CREDENTIALS before approval codes.
    expect(['INVALID_CREDENTIALS', 'ACCOUNT_PENDING']).toContain(pendingLogin.body.code);

    const approved = await request(server)
      .post(`/users/${doctorRequest.body.user.id}/approval`)
      .set(auth(superToken))
      .send({ decision: 'APPROVE' });
    expect(approved.status).toBe(200);
    expect(approved.body.user.approvalStatus).toBe('APPROVED');
    expect(typeof approved.body.temporaryPassword).toBe('string');

    const clinic = await prisma(app).clinic.findUniqueOrThrow({ where: { id: clinicId } });
    expect(clinic.ownerId).toBe(doctorRequest.body.user.id);

    await activateAccount(app, 'pending.doc@test.local', approved.body.temporaryPassword);

    const secondDoctor = await request(server)
      .post(`/clinics/${clinicId}/account-requests`)
      .set(auth(managerToken))
      .send({ role: 'DOCTOR', name: 'Dr Two', email: 'two.doc@test.local' });
    expect(secondDoctor.status).toBe(409);
    expect(secondDoctor.body.code).toBe('DOCTOR_ALREADY_ASSIGNED');

    const staffRequest = await request(server)
      .post(`/clinics/${clinicId}/account-requests`)
      .set(auth(managerToken))
      .send({ role: 'STAFF', name: 'Staff Pending', email: 'pending.staff@test.local' });
    expect(staffRequest.status).toBe(201);

    const rejected = await request(server)
      .post(`/users/${staffRequest.body.user.id}/approval`)
      .set(auth(superToken))
      .send({ decision: 'REJECT' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.user.approvalStatus).toBe('REJECTED');
  });

  it('shares prescriptions across clinics when enabled and lets admin look up by mobile', async () => {
    const superToken = await loginSuper(app);
    const server = app.getHttpServer();
    const a = await setupClinic(app, superToken, 'share-a');
    const b = await setupClinic(app, superToken, 'share-b');
    const patient = await createPatient(app, '9830099001');
    const recordId = await selfRecordId(app, patient);

    await request(server)
      .put(`/clinics/${a.clinicId}/share-prescriptions`)
      .set(auth(a.doctorToken))
      .send({ sharePrescriptions: true })
      .expect(200);

    const visit = await prisma(app).visit.create({
      data: {
        clinicId: a.clinicId,
        recordId,
        doctorId: a.doctorId,
        chiefComplaintEncrypted: 'sealed',
      },
    });
    const rx = await prisma(app).prescription.create({
      data: {
        clinicId: a.clinicId,
        visitId: visit.id,
        recordId,
        doctorId: a.doctorId,
        status: 'ISSUED',
        issuedAt: new Date(),
        doctorRegistrationNumber: 'WB-1',
        pdfStorageKey: `clinics/${a.clinicId}/prescriptions/test.pdf`,
        items: {
          create: [{ sortOrder: 0, medicineName: 'Arnica', dosage: '3 pills', potency: '30C' }],
        },
      },
    });

    const list = await request(server).get(`/records/${recordId}/prescriptions`).set(auth(b.doctorToken));
    expect(list.status).toBe(200);
    expect(list.body.some((item: { id: string; shared?: boolean }) => item.id === rx.id && item.shared)).toBe(true);

    await request(server)
      .put(`/clinics/${a.clinicId}/share-prescriptions`)
      .set(auth(superToken))
      .send({ sharePrescriptions: false })
      .expect(200);

    const hidden = await request(server).get(`/records/${recordId}/prescriptions`).set(auth(b.doctorToken));
    expect(hidden.body.some((item: { id: string }) => item.id === rx.id)).toBe(false);

    const lookup = await request(server)
      .post('/prescriptions/lookup')
      .set(auth(superToken))
      .send({ mobile: '9830099001' });
    expect(lookup.status).toBe(200);
    expect(lookup.body.some((item: { id: string }) => item.id === rx.id)).toBe(true);
  });
});
