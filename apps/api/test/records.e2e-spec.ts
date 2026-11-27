import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDaysToDate, istToUtc, todayInIst } from '@eclinic/shared';
import {
  addDependent,
  auth,
  createAdmin,
  createPatient,
  createTestApp,
  delegate,
  loginSuper,
  prisma,
  publishAvailability,
  resetDatabase,
  selfRecordId,
  setupClinic,
  startVisit,
  type ClinicFixture,
  type PatientFixture,
} from './harness';

const NOTE = 'secret-note-about-migraine';

describe('patient records', () => {
  let app: INestApplication;
  let superToken: string;
  let a: ClinicFixture;
  let b: ClinicFixture;
  let meera: PatientFixture;
  let imran: PatientFixture;
  let recordId: string;

  const server = () => app.getHttpServer();
  const get = (path: string, token: string) => request(server()).get(path).set(auth(token));
  const post = (path: string, token: string, body: object = {}) => request(server()).post(path).set(auth(token)).send(body);

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(app);
    superToken = await loginSuper(app);
    a = await setupClinic(app, superToken, 'a');
    b = await setupClinic(app, superToken, 'b');
    meera = await createPatient(app, '9830031111', 'Meera Ghosh');
    imran = await createPatient(app, '9830032222', 'Imran Ali');
    recordId = await selfRecordId(app, meera);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('self record and dependents', () => {
    it('gives every patient one self record that reads its identity from the account', async () => {
      const response = await get('/records', meera.token);
      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(1);
      expect(response.body[0]).toMatchObject({ kind: 'SELF', name: 'Meera Ghosh', mobile: meera.mobile });
      const again = await get('/records', meera.token);
      expect(again.body[0].id).toBe(response.body[0].id);
    });

    it('lets a patient add dependents with separate records, and keeps them private to the account', async () => {
      const child = await addDependent(app, meera);
      const list = await get('/records', meera.token);
      expect(list.body.map((record: { kind: string }) => record.kind)).toEqual(['SELF', 'DEPENDENT']);
      expect(list.body[1]).toMatchObject({ name: 'Aarav Ghosh', relationship: 'CHILD', mobile: meera.mobile });
      expect(child.id).not.toBe(recordId);

      expect((await get(`/records/${child.id}`, imran.token)).status).toBe(404);
      const upload = await post(`/records/${recordId}/attachments`, imran.token, {
        clinicId: a.clinicId,
        kind: 'REPORT',
        fileName: 'x.pdf',
        contentType: 'application/pdf',
        sizeBytes: 10,
      });
      expect(upload.status).toBe(404);
    });

    it('limits dependents and validates their details', async () => {
      const future = await post('/records/dependents', meera.token, {
        name: 'Future Child',
        dateOfBirth: '2999-01-01',
        gender: 'MALE',
        relationship: 'CHILD',
      });
      expect(future.status).toBe(400);
      for (let index = 0; index < 10; index += 1) await addDependent(app, meera, `Child ${index + 1}`);
      const extra = await post('/records/dependents', meera.token, {
        name: 'One too many',
        dateOfBirth: '2016-05-04',
        gender: 'FEMALE',
        relationship: 'CHILD',
      });
      expect(extra.status).toBe(409);
      expect(extra.body.code).toBe('DEPENDENT_LIMIT');
    });

    it('lets a patient edit blood group and birth details, but not the account name', async () => {
      const updated = await request(server())
        .patch(`/records/${recordId}`)
        .set(auth(meera.token))
        .send({ bloodGroup: 'B+', dateOfBirth: '1990-04-12', gender: 'FEMALE' });
      expect(updated.status).toBe(200);
      expect(updated.body).toMatchObject({ bloodGroup: 'B+', dateOfBirth: '1990-04-12', gender: 'FEMALE' });
      const renamed = await request(server()).patch(`/records/${recordId}`).set(auth(meera.token)).send({ name: 'Someone Else' });
      expect(renamed.status).toBe(400);
      expect(renamed.body.code).toBe('NAME_NOT_EDITABLE');
    });

    it('returns a patient\'s records to staff who look them up by mobile', async () => {
      const child = await addDependent(app, meera);
      const found = await get(`/patients/lookup?mobile=${encodeURIComponent(meera.mobile)}`, a.staffToken);
      expect(found.status).toBe(200);
      expect(found.body.records.map((record: { id: string }) => record.id)).toEqual([recordId, child.id]);
    });
  });

  describe('booking for a family member', () => {
    beforeEach(async () => {
      await publishAvailability(app, a.doctorToken, a.clinicId);
      await publishAvailability(app, b.doctorToken, b.clinicId);
    });

    const slot = istToUtc(addDaysToDate(todayInIst(), 2), 10 * 60).toISOString();

    it('books a visit against the dependent and blocks the same person twice, not the family', async () => {
      const child = await addDependent(app, meera);
      const forChild = await post('/appointments', meera.token, { clinicId: a.clinicId, startsAt: slot, recordId: child.id });
      expect(forChild.status).toBe(201);
      expect(forChild.body.record).toMatchObject({ id: child.id, kind: 'DEPENDENT', name: 'Aarav Ghosh' });

      const sameChildElsewhere = await post('/appointments', meera.token, { clinicId: b.clinicId, startsAt: slot, recordId: child.id });
      expect(sameChildElsewhere.status).toBe(409);
      expect(sameChildElsewhere.body.code).toBe('PATIENT_BUSY');

      const mother = await post('/appointments', meera.token, { clinicId: b.clinicId, startsAt: slot });
      expect(mother.status).toBe(201);
      expect(mother.body.record).toMatchObject({ id: recordId, kind: 'SELF', name: 'Meera Ghosh' });
    });

    it('rejects a record that belongs to another account', async () => {
      const child = await addDependent(app, meera);
      const response = await post('/appointments', imran.token, { clinicId: a.clinicId, startsAt: slot, recordId: child.id });
      expect(response.status).toBe(404);
      expect(response.body.code).toBe('RECORD_NOT_FOUND');
    });
  });

  describe('visits, vitals, and allergies', () => {
    it('stores visit notes encrypted and shows them to the clinic but not to the patient', async () => {
      const visitId = await startVisit(app, a.doctorToken, recordId, a.clinicId, { notes: NOTE });
      const raw = await prisma(app).$queryRaw<Array<{ notesEncrypted: string; chiefComplaintEncrypted: string }>>`
        SELECT "notesEncrypted", "chiefComplaintEncrypted" FROM visits WHERE id = ${visitId}`;
      expect(raw[0].notesEncrypted).toBeTruthy();
      expect(raw[0].notesEncrypted).not.toContain('migraine');
      expect(raw[0].chiefComplaintEncrypted).not.toContain('headache');

      const doctorView = await get(`/visits/${visitId}`, a.doctorToken);
      expect(doctorView.status).toBe(200);
      expect(doctorView.body.notes).toBe(NOTE);

      const patientList = await get(`/records/${recordId}/visits`, meera.token);
      expect(patientList.status).toBe(200);
      expect(patientList.body).toHaveLength(1);
      expect(patientList.body[0]).not.toHaveProperty('notes');
      expect(patientList.body[0]).not.toHaveProperty('chiefComplaint');
      expect(patientList.body[0].doctorName).toBe('Dr a');
      expect((await get(`/visits/${visitId}`, meera.token)).status).toBe(403);
    });

    it('lets only the doctor write visit notes, and updates them', async () => {
      const visitId = await startVisit(app, a.doctorToken, recordId, a.clinicId);
      await delegate(app, a.doctorToken, a.staffId, ['RECORDS_EDIT']);
      const byStaff = await post(`/records/${recordId}/visits`, a.staffToken, { clinicId: a.clinicId, chiefComplaint: 'x' });
      expect(byStaff.status).toBe(403);
      const staffPatch = await request(server()).patch(`/visits/${visitId}`).set(auth(a.staffToken)).send({ notes: 'edited' });
      expect(staffPatch.status).toBe(403);

      const updated = await request(server()).patch(`/visits/${visitId}`).set(auth(a.doctorToken)).send({ notes: 'Updated note' });
      expect(updated.status).toBe(200);
      expect(updated.body.notes).toBe('Updated note');
    });

    it('validates vitals and records them with the person who took them', async () => {
      const onlySystolic = await post(`/records/${recordId}/vitals`, a.doctorToken, { clinicId: a.clinicId, systolic: 120 });
      expect(onlySystolic.status).toBe(400);
      const inverted = await post(`/records/${recordId}/vitals`, a.doctorToken, { clinicId: a.clinicId, systolic: 70, diastolic: 120 });
      expect(inverted.status).toBe(400);
      const empty = await post(`/records/${recordId}/vitals`, a.doctorToken, { clinicId: a.clinicId });
      expect(empty.status).toBe(400);

      const ok = await post(`/records/${recordId}/vitals`, a.doctorToken, {
        clinicId: a.clinicId,
        weightKg: 62.5,
        temperatureC: 37.2,
        pulseBpm: 78,
        systolic: 118,
        diastolic: 76,
      });
      expect(ok.status).toBe(201);
      expect(ok.body).toMatchObject({ weightKg: 62.5, systolic: 118, recordedByName: 'Dr a' });
      const list = await get(`/records/${recordId}/vitals`, meera.token);
      expect(list.body).toHaveLength(1);
    });

    it('stores allergies encrypted and lets them be marked resolved', async () => {
      const created = await post(`/records/${recordId}/allergies`, a.doctorToken, {
        clinicId: a.clinicId,
        substance: 'Penicillin',
        reaction: 'Rash and swelling',
        severity: 'SEVERE',
      });
      expect(created.status).toBe(201);
      const raw = await prisma(app).$queryRaw<Array<{ substanceEncrypted: string }>>`
        SELECT "substanceEncrypted" FROM allergies WHERE id = ${created.body.id}`;
      expect(raw[0].substanceEncrypted).not.toContain('Penicillin');

      const list = await get(`/records/${recordId}/allergies`, a.doctorToken);
      expect(list.body[0]).toMatchObject({ substance: 'Penicillin', severity: 'SEVERE', resolvedAt: null });
      const resolved = await post(`/records/${recordId}/allergies/${created.body.id}/resolve`, a.doctorToken);
      expect(resolved.status).toBe(200);
      expect(resolved.body.resolvedAt).not.toBeNull();
    });
  });

  describe('clinic scope', () => {
    it('shows each clinic only its own rows and blocks writes into another clinic', async () => {
      const visitId = await startVisit(app, a.doctorToken, recordId, a.clinicId, { notes: NOTE });
      await post(`/records/${recordId}/vitals`, a.doctorToken, { clinicId: a.clinicId, pulseBpm: 80 });

      expect((await get(`/records/${recordId}/visits`, b.doctorToken)).body).toEqual([]);
      expect((await get(`/records/${recordId}/vitals`, b.doctorToken)).body).toEqual([]);
      expect((await get(`/records/${recordId}/timeline`, b.doctorToken)).body.events).toEqual([]);
      const probe = await get(`/visits/${visitId}`, b.doctorToken);
      expect(probe.status).toBe(404);

      const intoOther = await post(`/records/${recordId}/visits`, b.doctorToken, { clinicId: a.clinicId, chiefComplaint: 'x' });
      expect(intoOther.status).toBe(403);
      expect(intoOther.body.code).toBe('CROSS_CLINIC');
      const askingForOther = await get(`/records/${recordId}/visits?clinicId=${a.clinicId}`, b.doctorToken);
      expect(askingForOther.status).toBe(403);
    });

    it('lets one doctor own a record view across two of their clinics', async () => {
      const second = await request(server())
        .post('/clinics')
        .set(auth(superToken))
        .send({ name: 'Clinic a2', ownerId: a.doctorId });
      expect(second.status).toBe(201);
      await startVisit(app, a.doctorToken, recordId, a.clinicId);
      await startVisit(app, a.doctorToken, recordId, second.body.id);
      const visits = await get(`/records/${recordId}/visits`, a.doctorToken);
      expect(visits.body).toHaveLength(2);
      const narrowed = await get(`/records/${recordId}/visits?clinicId=${second.body.id}`, a.doctorToken);
      expect(narrowed.body).toHaveLength(1);
    });
  });

  describe('staff delegation', () => {
    it('keeps records closed to staff until the doctor delegates, and opens them step by step', async () => {
      const closed = await get(`/records/${recordId}`, a.staffToken);
      expect(closed.status).toBe(403);
      expect(closed.body.code).toBe('RECORDS_NOT_DELEGATED');

      const viewOnly = await delegate(app, a.doctorToken, a.staffId, ['RECORDS_VIEW']);
      expect(viewOnly.status).toBe(200);
      expect(viewOnly.body.permissions).toEqual(['RECORDS_VIEW']);
      expect((await get(`/records/${recordId}`, a.staffToken)).status).toBe(200);
      const blocked = await post(`/records/${recordId}/vitals`, a.staffToken, { clinicId: a.clinicId, pulseBpm: 70 });
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe('RECORDS_NOT_DELEGATED');

      const editing = await delegate(app, a.doctorToken, a.staffId, ['RECORDS_EDIT']);
      expect([...editing.body.permissions].sort()).toEqual(['RECORDS_EDIT', 'RECORDS_VIEW']);
      const allowed = await post(`/records/${recordId}/vitals`, a.staffToken, { clinicId: a.clinicId, pulseBpm: 70 });
      expect(allowed.status).toBe(201);

      const revoked = await delegate(app, a.doctorToken, a.staffId, []);
      expect(revoked.body.permissions).toEqual([]);
      expect((await get(`/records/${recordId}`, a.staffToken)).status).toBe(403);
    });

    it('keeps staff inside their own clinic even when delegated', async () => {
      await delegate(app, a.doctorToken, a.staffId, ['RECORDS_EDIT']);
      await startVisit(app, b.doctorToken, recordId, b.clinicId, { notes: NOTE });
      expect((await get(`/records/${recordId}/visits`, a.staffToken)).body).toEqual([]);
      const into = await post(`/records/${recordId}/vitals`, a.staffToken, { clinicId: b.clinicId, pulseBpm: 70 });
      expect(into.status).toBe(403);
      expect(into.body.code).toBe('CROSS_CLINIC');
    });

    it('lets only the clinic\'s own doctor or an admin delegate', async () => {
      const other = await delegate(app, b.doctorToken, a.staffId, ['RECORDS_VIEW']);
      expect(other.status).toBe(403);
      const byStaff = await delegate(app, a.staffToken, a.staffId, ['RECORDS_VIEW']);
      expect(byStaff.status).toBe(403);
      const byPatient = await delegate(app, meera.token, a.staffId, ['RECORDS_VIEW']);
      expect(byPatient.status).toBe(403);
      const notStaff = await delegate(app, superToken, a.doctorId, ['RECORDS_VIEW']);
      expect(notStaff.status).toBe(400);
      const bySuper = await delegate(app, superToken, a.staffId, ['RECORDS_VIEW']);
      expect(bySuper.status).toBe(200);
    });

    it('lists a clinic\'s staff with their delegated permissions', async () => {
      await delegate(app, a.doctorToken, a.staffId, ['RECORDS_VIEW']);
      const list = await get(`/users/clinic-staff?clinicId=${a.clinicId}`, a.doctorToken);
      expect(list.status).toBe(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0].permissions).toEqual(['RECORDS_VIEW']);
      expect((await get(`/users/clinic-staff?clinicId=${a.clinicId}`, b.doctorToken)).status).toBe(403);
    });
  });

  describe('admin and audit', () => {
    it('gives an admin read-only access and writes an audit entry for each clinical view', async () => {
      const adminToken = await createAdmin(app, superToken);
      const visitId = await startVisit(app, a.doctorToken, recordId, a.clinicId, { notes: NOTE });

      const view = await get(`/records/${recordId}`, adminToken);
      expect(view.status).toBe(200);
      expect(view.body.access.canEdit).toBe(false);
      expect((await get(`/visits/${visitId}`, adminToken)).status).toBe(200);
      expect((await get(`/records/${recordId}/timeline`, adminToken)).status).toBe(200);

      expect((await post(`/records/${recordId}/vitals`, adminToken, { clinicId: a.clinicId, pulseBpm: 70 })).status).toBe(403);
      expect((await post(`/records/${recordId}/visits`, adminToken, { clinicId: a.clinicId, chiefComplaint: 'x' })).status).toBe(403);

      const admin = await prisma(app).user.findFirstOrThrow({ where: { email: 'admin-one@test.local' } });
      const entries = await prisma(app).auditLog.findMany({ where: { actorId: admin.id }, orderBy: { createdAt: 'asc' } });
      const actions = entries.map((entry) => entry.action);
      expect(actions).toEqual(expect.arrayContaining(['RECORD_VIEW', 'VISIT_VIEW', 'TIMELINE_VIEW']));
      const visitView = entries.find((entry) => entry.action === 'VISIT_VIEW');
      expect(visitView).toMatchObject({ entityType: 'Visit', entityId: visitId, clinicId: a.clinicId });
      expect(visitView?.ip).toBeTruthy();
    });

    it('audits record views by clinic staff and patients, without writing note text', async () => {
      const visitId = await startVisit(app, a.doctorToken, recordId, a.clinicId, { notes: NOTE });
      await get(`/visits/${visitId}`, a.doctorToken);
      await get(`/records/${recordId}`, meera.token);
      await get(`/records/${recordId}/timeline`, meera.token);

      const doctorEntry = await prisma(app).auditLog.findFirst({ where: { actorId: a.doctorId, action: 'VISIT_VIEW' } });
      expect(doctorEntry).toMatchObject({ entityId: visitId, clinicId: a.clinicId });
      const patientEntries = await prisma(app).auditLog.findMany({ where: { actorId: meera.id } });
      expect(patientEntries.map((entry) => entry.action)).toEqual(expect.arrayContaining(['RECORD_VIEW', 'TIMELINE_VIEW']));

      const everything = JSON.stringify(await prisma(app).auditLog.findMany());
      expect(everything).not.toContain('migraine');
      expect(everything).not.toContain('Recurring headache');
    });

    it('audits creates and updates of clinical rows', async () => {
      const visitId = await startVisit(app, a.doctorToken, recordId, a.clinicId);
      await request(server()).patch(`/visits/${visitId}`).set(auth(a.doctorToken)).send({ notes: 'again' });
      await post(`/records/${recordId}/vitals`, a.doctorToken, { clinicId: a.clinicId, pulseBpm: 70 });
      const actions = (await prisma(app).auditLog.findMany({ where: { actorId: a.doctorId } })).map((entry) => entry.action);
      expect(actions).toEqual(expect.arrayContaining(['VISIT_CREATE', 'VISIT_UPDATE', 'VITALS_CREATE']));
    });
  });

  describe('timeline', () => {
    it('merges visits, vitals, allergies, and files newest first, and hides notes from the patient', async () => {
      const visitId = await startVisit(app, a.doctorToken, recordId, a.clinicId, { notes: NOTE });
      await post(`/records/${recordId}/vitals`, a.doctorToken, { clinicId: a.clinicId, pulseBpm: 80 });
      await post(`/records/${recordId}/allergies`, a.doctorToken, { clinicId: a.clinicId, substance: 'Dust', severity: 'MILD' });

      const doctor = await get(`/records/${recordId}/timeline`, a.doctorToken);
      expect(doctor.status).toBe(200);
      expect(doctor.body.events.map((event: { type: string }) => event.type)).toEqual(['ALLERGY', 'VITALS', 'VISIT']);
      const stamps: string[] = doctor.body.events.map((event: { at: string }) => event.at);
      expect([...stamps].sort().reverse()).toEqual(stamps);
      expect(doctor.body.events[2].data).toMatchObject({ id: visitId, notes: NOTE });

      const patient = await get(`/records/${recordId}/timeline`, meera.token);
      const visitEvent = patient.body.events.find((event: { type: string }) => event.type === 'VISIT');
      expect(visitEvent.data).not.toHaveProperty('notes');
      expect(JSON.stringify(patient.body)).not.toContain('migraine');
    });

    it('pages with a limit and a cursor', async () => {
      for (let index = 0; index < 3; index += 1) {
        await post(`/records/${recordId}/vitals`, a.doctorToken, { clinicId: a.clinicId, pulseBpm: 70 + index });
      }
      const first = await get(`/records/${recordId}/timeline?limit=2`, a.doctorToken);
      expect(first.body.events).toHaveLength(2);
      expect(first.body.nextBefore).toBeTruthy();
      const second = await get(
        `/records/${recordId}/timeline?limit=2&before=${encodeURIComponent(first.body.nextBefore)}`,
        a.doctorToken,
      );
      expect(second.body.events).toHaveLength(1);
      expect(second.body.nextBefore).toBeNull();
    });
  });
});
