import type { INestApplication } from '@nestjs/common';
import ExcelJS from 'exceljs';
import request from 'supertest';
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
} from './harness';

async function workbook(rows: unknown[][]): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Patients');
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await book.xlsx.writeBuffer());
}

const header = ['name', 'mobile', 'dateOfBirth', 'age', 'gender', 'email', 'address'];

describe('patient spreadsheet import', () => {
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

  it('saves valid rows, reports rejected ones, and does not create a login', async () => {
    const superToken = await loginSuper(app);
    const clinic = await setupClinic(app, superToken, 'import');
    const existing = await createPatient(app, '9810011111', 'Already Here');
    expect(existing.mobile).toBe('+919810011111');
    const file = await workbook([
      header,
      ['Secret Import Person', '9810022222', '1992-03-03', '', 'female', 'secret@example.com', '99 Hidden Gali'],
      ['Bad Mobile', '12345', '', '40', 'male', '', ''],
      ['Already Here', '9810011111', '', '30', '', '', ''],
      ['Secret Import Person', '9810022222', '', '', '', '', ''],
    ]);

    const imported = await request(server())
      .post(`/clinics/${clinic.clinicId}/patient-imports`)
      .set(auth(clinic.doctorToken))
      .attach('file', file, 'patients.xlsx');
    expect(imported.status).toBe(200);
    expect(imported.body).toMatchObject({ accepted: 1, rejected: 3 });
    expect(imported.body.rows[0]).toMatchObject({ status: 'ACCEPTED', name: 'Secret Import Person', mobile: '+919810022222' });
    expect(imported.body.rows[1].errors).toContain('INVALID_MOBILE');
    expect(imported.body.rows[2].errors).toContain('ALREADY_REGISTERED');
    expect(imported.body.rows[3].errors).toContain('DUPLICATE_IN_FILE');

    const login = await request(server()).post('/auth/login').send({ identifier: '+919810022222', password: 'PatientPass!234' });
    expect(login.status).toBe(401);

    const stored = await prisma(app).importedPatient.findFirstOrThrow({ where: { mobile: '+919810022222' } });
    expect(stored.addressEncrypted).not.toContain('Hidden Gali');

    const directory = await request(server()).get(`/clinics/${clinic.clinicId}/imported-patients`).set(auth(clinic.doctorToken));
    expect(directory.body).toEqual([
      expect.objectContaining({ name: 'Secret Import Person', mobile: '+919810022222', registered: false }),
    ]);

    const again = await request(server())
      .post(`/clinics/${clinic.clinicId}/patient-imports`)
      .set(auth(clinic.doctorToken))
      .attach('file', await workbook([header, ['Secret Import Person', '9810022222', '', '33', '', '', '']]), 'again.xlsx');
    expect(again.body.rows[0].errors).toContain('ALREADY_IMPORTED');

    const patient = await createPatient(app, '9810022222', 'Secret Import Person');
    await selfRecordId(app, patient);
    const linked = await request(server()).get(`/clinics/${clinic.clinicId}/imported-patients`).set(auth(clinic.doctorToken));
    expect(linked.body[0].registered).toBe(true);

    const audit = await prisma(app).auditLog.findMany({ where: { action: 'PATIENT_IMPORT' } });
    expect(JSON.stringify(audit)).not.toContain('Hidden Gali');
    expect(JSON.stringify(audit)).not.toContain('Secret Import Person');
  });

  it('lets delegated staff import, and keeps other clinics and switched-off records closed', async () => {
    const superToken = await loginSuper(app);
    const clinic = await setupClinic(app, superToken, 'import-staff');
    const other = await setupClinic(app, superToken, 'import-other');
    const file = await workbook([header, ['Riya Patient', '9810033333', '', '28', 'female', '', '']]);

    const denied = await request(server())
      .post(`/clinics/${clinic.clinicId}/patient-imports`)
      .set(auth(clinic.staffToken))
      .attach('file', file, 'patients.xlsx');
    expect(denied.status).toBe(403);

    await delegate(app, clinic.doctorToken, clinic.staffId, ['RECORDS_EDIT']);
    const allowed = await request(server())
      .post(`/clinics/${clinic.clinicId}/patient-imports`)
      .set(auth(clinic.staffToken))
      .attach('file', file, 'patients.xlsx');
    expect(allowed.status).toBe(200);
    expect(allowed.body.accepted).toBe(1);

    const crossed = await request(server())
      .post(`/clinics/${clinic.clinicId}/patient-imports`)
      .set(auth(other.doctorToken))
      .attach('file', file, 'patients.xlsx');
    expect(crossed.status).toBe(403);

    const admin = await createAdmin(app, superToken);
    const viewed = await request(server()).get(`/clinics/${clinic.clinicId}/imported-patients`).set(auth(admin));
    expect(viewed.status).toBe(200);
    const adminUpload = await request(server())
      .post(`/clinics/${clinic.clinicId}/patient-imports`)
      .set(auth(admin))
      .attach('file', file, 'patients.xlsx');
    expect(adminUpload.status).toBe(403);

    const template = await request(server()).get(`/clinics/${clinic.clinicId}/patient-imports/template`).set(auth(clinic.doctorToken));
    expect(template.status).toBe(200);
    expect(template.headers['content-type']).toContain('spreadsheetml');

    await request(server())
      .put(`/clinics/${clinic.clinicId}/plan`)
      .set(auth(admin))
      .send({ modules: { appointments: true, queue: true, records: false, consult: true, billing: true }, smsQuota: null });
    const closed = await request(server())
      .post(`/clinics/${clinic.clinicId}/patient-imports`)
      .set(auth(clinic.doctorToken))
      .attach('file', file, 'patients.xlsx');
    expect(closed.status).toBe(403);
    expect(closed.body.code).toBe('MODULE_DISABLED');
  });
});
