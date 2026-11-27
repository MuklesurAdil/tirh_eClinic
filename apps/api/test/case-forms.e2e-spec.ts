import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { STARTER_CASE_FORM, type CaseFormDefinition } from '@eclinic/shared';
import {
  auth,
  createAdmin,
  createPatient,
  createTestApp,
  delegate,
  loginSuper,
  prisma,
  resetDatabase,
  selfRecordId,
  setupClinic,
  startVisit,
  type ClinicFixture,
  type PatientFixture,
} from './harness';

const ANSWERS = { chief_complaint: 'Throbbing headache since monsoon', thermal: 'chilly', fears: ['dark', 'heights'] };

describe('case-taking forms', () => {
  let app: INestApplication;
  let superToken: string;
  let a: ClinicFixture;
  let b: ClinicFixture;
  let meera: PatientFixture;
  let recordId: string;
  let templateId: string;

  const server = () => app.getHttpServer();
  const get = (path: string, token: string) => request(server()).get(path).set(auth(token));
  const post = (path: string, token: string, body: object = {}) => request(server()).post(path).set(auth(token)).send(body);
  const put = (path: string, token: string, body: object) => request(server()).put(path).set(auth(token)).send(body);
  const fill = (visitId: string, answers: object, token = a.doctorToken, id = templateId) =>
    put(`/visits/${visitId}/case-forms/${id}`, token, { answers });

  async function createTemplate(token: string, clinicId: string, name: string, schema: object = STARTER_CASE_FORM) {
    return post('/case-forms/templates', token, { clinicId, name, description: 'Test form', schema });
  }

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(app);
    superToken = await loginSuper(app);
    a = await setupClinic(app, superToken, 'a');
    b = await setupClinic(app, superToken, 'b');
    meera = await createPatient(app, '9830051111', 'Meera Ghosh');
    recordId = await selfRecordId(app, meera);
    const created = await createTemplate(a.doctorToken, a.clinicId, 'Classical case taking');
    expect(created.status).toBe(201);
    templateId = created.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('templates', () => {
    it('starts as version 1, served from the built-in homoeopathy starter', async () => {
      const starter = await get('/case-forms/starter', a.doctorToken);
      expect(starter.status).toBe(200);
      expect(starter.body.schema).toEqual(STARTER_CASE_FORM);

      const detail = await get(`/case-forms/templates/${templateId}`, a.doctorToken);
      expect(detail.status).toBe(200);
      expect(detail.body).toMatchObject({ currentVersion: 1, version: 1, isActive: true, clinicId: a.clinicId });
      expect(detail.body.schema.sections[0].id).toBe('presenting');
      expect(detail.body.versions).toHaveLength(1);
    });

    it('keeps templates per clinic and refuses duplicate names within one', async () => {
      const duplicate = await createTemplate(a.doctorToken, a.clinicId, 'Classical case taking');
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.code).toBe('TEMPLATE_EXISTS');
      const sameNameElsewhere = await createTemplate(b.doctorToken, b.clinicId, 'Classical case taking');
      expect(sameNameElsewhere.status).toBe(201);

      expect((await get(`/case-forms/templates?clinicId=${a.clinicId}`, a.doctorToken)).body).toHaveLength(1);
      expect((await get(`/case-forms/templates?clinicId=${a.clinicId}`, b.doctorToken)).status).toBe(403);
      expect((await get(`/case-forms/templates/${templateId}`, b.doctorToken)).status).toBe(403);
      expect((await createTemplate(b.doctorToken, a.clinicId, 'Intruder')).status).toBe(403);
      expect((await put(`/case-forms/templates/${templateId}`, b.doctorToken, { name: 'Hijack' })).status).toBe(403);
    });

    it('lets a doctor build and edit forms, while staff and patients cannot, and an admin can only read', async () => {
      const adminToken = await createAdmin(app, superToken);
      expect((await get(`/case-forms/templates?clinicId=${a.clinicId}`, adminToken)).status).toBe(200);
      expect((await get(`/case-forms/templates/${templateId}`, adminToken)).status).toBe(200);
      expect((await createTemplate(adminToken, a.clinicId, 'By admin')).status).toBe(403);
      expect((await put(`/case-forms/templates/${templateId}`, adminToken, { name: 'Edited' })).status).toBe(403);

      expect((await get(`/case-forms/templates?clinicId=${a.clinicId}`, a.staffToken)).status).toBe(403);
      expect((await createTemplate(a.staffToken, a.clinicId, 'By staff')).status).toBe(403);
      expect((await get(`/case-forms/templates?clinicId=${a.clinicId}`, meera.token)).status).toBe(403);
    });

    it('rejects a malformed definition with the reason', async () => {
      const response = await createTemplate(a.doctorToken, a.clinicId, 'Broken', {
        sections: [{ id: 'one', title: 'One', fields: [{ id: 'pick', type: 'select', label: 'Pick', options: [{ value: 'x', label: 'X' }] }] }],
      });
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('versioning', () => {
    const extended = (): CaseFormDefinition => ({
      sections: [
        ...STARTER_CASE_FORM.sections,
        { id: 'extra', title: 'Extra', fields: [{ id: 'mood_today', type: 'text', label: 'Mood today' }] },
      ],
    });

    it('saves a change to the fields as a new version and leaves earlier versions readable', async () => {
      const updated = await put(`/case-forms/templates/${templateId}`, a.doctorToken, { schema: extended() });
      expect(updated.status).toBe(200);
      expect(updated.body.currentVersion).toBe(2);

      const latest = await get(`/case-forms/templates/${templateId}`, a.doctorToken);
      expect(latest.body.version).toBe(2);
      expect(latest.body.schema.sections).toHaveLength(STARTER_CASE_FORM.sections.length + 1);
      expect(latest.body.versions.map((item: { version: number }) => item.version)).toEqual([2, 1]);
      const first = await get(`/case-forms/templates/${templateId}?version=1`, a.doctorToken);
      expect(first.body.schema.sections).toHaveLength(STARTER_CASE_FORM.sections.length);
      expect((await get(`/case-forms/templates/${templateId}?version=9`, a.doctorToken)).status).toBe(404);
    });

    it('does not create a version when only the name changes or the same definition is sent again', async () => {
      await put(`/case-forms/templates/${templateId}`, a.doctorToken, { name: 'Renamed form' });
      await put(`/case-forms/templates/${templateId}`, a.doctorToken, { schema: STARTER_CASE_FORM });
      const detail = await get(`/case-forms/templates/${templateId}`, a.doctorToken);
      expect(detail.body).toMatchObject({ name: 'Renamed form', currentVersion: 1 });
      expect(detail.body.versions).toHaveLength(1);
    });

    it('keeps each submission on the version it was filled against', async () => {
      const oldVisit = await startVisit(app, a.doctorToken, recordId, a.clinicId);
      expect((await fill(oldVisit, ANSWERS)).body.version).toBe(1);

      await put(`/case-forms/templates/${templateId}`, a.doctorToken, { schema: extended() });

      const stillV1 = await get(`/visits/${oldVisit}/case-forms`, a.doctorToken);
      expect(stillV1.body[0].version).toBe(1);
      expect(stillV1.body[0].schema.sections.some((section: { id: string }) => section.id === 'extra')).toBe(false);
      // Correcting the old answers stays on version 1, so the new field is not accepted there.
      const onOld = await fill(oldVisit, { ...ANSWERS, mood_today: 'calm' });
      expect(onOld.status).toBe(400);
      expect(onOld.body.errors.fieldErrors.mood_today).toEqual(['Unknown field']);

      const newVisit = await startVisit(app, a.doctorToken, recordId, a.clinicId);
      const onNew = await fill(newVisit, { ...ANSWERS, mood_today: 'calm' });
      expect(onNew.status).toBe(200);
      expect(onNew.body.version).toBe(2);
    });

    it('switches a form off for new visits but still lets existing answers be corrected', async () => {
      const visit = await startVisit(app, a.doctorToken, recordId, a.clinicId);
      await fill(visit, ANSWERS);
      await put(`/case-forms/templates/${templateId}`, a.doctorToken, { isActive: false });

      const another = await startVisit(app, a.doctorToken, recordId, a.clinicId);
      const blocked = await fill(another, ANSWERS);
      expect(blocked.status).toBe(409);
      expect(blocked.body.code).toBe('TEMPLATE_INACTIVE');
      expect((await fill(visit, { ...ANSWERS, thermal: 'hot' })).status).toBe(200);
    });
  });

  describe('answers', () => {
    let visitId: string;

    beforeEach(async () => {
      visitId = await startVisit(app, a.doctorToken, recordId, a.clinicId);
    });

    it('stores answers against the visit, encrypted, and returns them with the form they were filled on', async () => {
      const saved = await fill(visitId, ANSWERS);
      expect(saved.status).toBe(200);
      expect(saved.body).toMatchObject({ visitId, templateId, version: 1, answers: ANSWERS, submittedByName: 'Dr a' });

      const raw = await prisma(app).$queryRaw<Array<{ answersEncrypted: string }>>`
        SELECT "answersEncrypted" FROM case_form_submissions WHERE "visitId" = ${visitId}`;
      expect(raw).toHaveLength(1);
      expect(raw[0].answersEncrypted).not.toContain('headache');
      expect(raw[0].answersEncrypted).not.toContain('chilly');

      const listed = await get(`/visits/${visitId}/case-forms`, a.doctorToken);
      expect(listed.body).toHaveLength(1);
      expect(listed.body[0].answers).toEqual(ANSWERS);
      expect(listed.body[0].schema.sections[0].id).toBe('presenting');
    });

    it('updates the same submission instead of adding another', async () => {
      await fill(visitId, ANSWERS);
      await fill(visitId, { ...ANSWERS, thermal: 'hot' });
      const listed = await get(`/visits/${visitId}/case-forms`, a.doctorToken);
      expect(listed.body).toHaveLength(1);
      expect(listed.body[0].answers.thermal).toBe('hot');
    });

    it('validates against the form and reports each field', async () => {
      const missing = await fill(visitId, { thermal: 'chilly' });
      expect(missing.status).toBe(400);
      expect(missing.body.code).toBe('VALIDATION_ERROR');
      expect(missing.body.errors.fieldErrors.chief_complaint).toEqual(['Required']);

      const badChoice = await fill(visitId, { ...ANSWERS, thermal: 'lukewarm', fears: ['spiders'] });
      expect(Object.keys(badChoice.body.errors.fieldErrors).sort()).toEqual(['fears', 'thermal']);
      const unknown = await fill(visitId, { ...ANSWERS, surprise: 'x' });
      expect(unknown.body.errors.fieldErrors.surprise).toEqual(['Unknown field']);
      expect((await get(`/visits/${visitId}/case-forms`, a.doctorToken)).body).toEqual([]);
    });

    it('keeps answers inside the clinic and away from staff who cannot write, patients, and other doctors', async () => {
      await fill(visitId, ANSWERS);

      expect((await get(`/visits/${visitId}/case-forms`, b.doctorToken)).status).toBe(404);
      expect((await fill(visitId, ANSWERS, b.doctorToken)).status).toBe(404);
      expect((await get(`/visits/${visitId}/case-forms`, meera.token)).status).toBe(403);
      expect((await fill(visitId, ANSWERS, meera.token)).status).toBe(403);

      expect((await get(`/visits/${visitId}/case-forms`, a.staffToken)).body.code).toBe('RECORDS_NOT_DELEGATED');
      await delegate(app, a.doctorToken, a.staffId, ['RECORDS_EDIT']);
      expect((await get(`/visits/${visitId}/case-forms`, a.staffToken)).status).toBe(200);
      expect((await fill(visitId, ANSWERS, a.staffToken)).status).toBe(403);
    });

    it('refuses a form from a different clinic', async () => {
      const other = await createTemplate(b.doctorToken, b.clinicId, 'Other clinic form');
      const response = await fill(visitId, ANSWERS, a.doctorToken, other.body.id);
      expect(response.status).toBe(404);
      expect(response.body.code).toBe('TEMPLATE_NOT_FOUND');
    });

    it('audits submissions and views without writing the answers', async () => {
      await fill(visitId, ANSWERS);
      await get(`/visits/${visitId}/case-forms`, a.doctorToken);
      const actions = (await prisma(app).auditLog.findMany({ where: { actorId: a.doctorId } })).map((entry) => entry.action);
      expect(actions).toEqual(expect.arrayContaining(['CASEFORM_TEMPLATE_CREATE', 'CASEFORM_SUBMIT', 'CASEFORM_VIEW']));
      expect(JSON.stringify(await prisma(app).auditLog.findMany())).not.toContain('monsoon');
    });

    it('shows the form in the timeline to the clinic only', async () => {
      await fill(visitId, ANSWERS);
      const clinic = await get(`/records/${recordId}/timeline`, a.doctorToken);
      const event = clinic.body.events.find((item: { type: string }) => item.type === 'CASE_FORM');
      expect(event.data).toMatchObject({ visitId, templateName: 'Classical case taking', version: 1 });
      expect(event.data).not.toHaveProperty('answers');
      const patient = await get(`/records/${recordId}/timeline`, meera.token);
      expect(patient.body.events.some((item: { type: string }) => item.type === 'CASE_FORM')).toBe(false);
    });
  });
});
