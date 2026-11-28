import { rm } from 'fs/promises';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/common/crypto';
import { configureApp } from '../src/main';
import { PrismaService } from '../src/prisma/prisma.service';
import { MockSmsProvider } from '../src/sms/mock-sms.provider';

export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  await configureApp(app);
  await app.init();
  return app;
}

export async function resetDatabase(app: INestApplication): Promise<void> {
  const prisma = app.get(PrismaService);
  app.get(MockSmsProvider).clear();
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE audit_logs, consents, sessions, user_permissions, queue_tokens, prescription_items, prescriptions, prescription_templates, doctor_favourite_medicines, clinic_medicines, type_medicines, medicine_catalog, consultation_messages, consultations, case_form_submissions, case_form_template_versions, case_form_templates, attachments, vitals, allergies, visits, appointments, patient_import_rows, patient_imports, imported_patients, patient_records, doctor_availability, clinic_members, clinics, users, otp_challenges RESTART IDENTITY CASCADE',
  );
  await rm(process.env.STORAGE_LOCAL_DIR ?? '/tmp/eclinic-test-storage', { recursive: true, force: true });
  process.env.OTP_TTL_SECONDS = '300';
}

export function sms(app: INestApplication): MockSmsProvider {
  return app.get(MockSmsProvider);
}

export function prisma(app: INestApplication): PrismaService {
  return app.get(PrismaService);
}

export async function loginSuper(app: INestApplication): Promise<string> {
  const db = prisma(app);
  const role = await db.role.findUniqueOrThrow({ where: { name: 'SUPER_ADMIN' } });
  await db.user.create({
    data: {
      roleId: role.id,
      name: 'Super Admin',
      email: 'super@test.local',
      passwordHash: await hashPassword('SuperPass!234'),
      mustChangePassword: false,
    },
  });
  const response = await request(app.getHttpServer()).post('/auth/login').send({
    identifier: 'super@test.local',
    password: 'SuperPass!234',
  });
  expect(response.status).toBe(200);
  return response.body.accessToken as string;
}

export async function activateAccount(app: INestApplication, identifier: string, temporaryPassword: string): Promise<string> {
  const login = await request(app.getHttpServer()).post('/auth/login').send({ identifier, password: temporaryPassword });
  expect(login.status).toBe(200);
  const changed = await request(app.getHttpServer())
    .post('/auth/first-login/password')
    .set('Authorization', `Bearer ${login.body.accessToken}`)
    .send({ newPassword: 'UpdatedPass!234' });
  expect(changed.status).toBe(200);
  return changed.body.accessToken as string;
}

export function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export const ALL_DAYS_WINDOWS = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  start: '10:00',
  end: '12:00',
  slotMinutes: 30,
}));

export type ClinicFixture = {
  doctorId: string;
  doctorToken: string;
  clinicId: string;
  staffId: string;
  staffToken: string;
};

let clinicPhoneSeq = 9800000000;

export async function defaultClinicTypeId(app: INestApplication): Promise<string> {
  const type = await prisma(app).clinicType.findFirstOrThrow({
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
  return type.id;
}

/** Creates a clinic with a manager, then assigns an existing approved doctor as owner. */
export async function createOwnedClinic(
  app: INestApplication,
  superToken: string,
  name: string,
  ownerId: string,
  label = 'x',
) {
  const server = app.getHttpServer();
  clinicPhoneSeq += 1;
  const phone = `9${String(clinicPhoneSeq).slice(-9)}`;
  const clinicTypeId = await defaultClinicTypeId(app);
  const created = await request(server)
    .post('/clinics')
    .set(auth(superToken))
    .send({
      name,
      clinicTypeId,
      address: '12 Test Road, Kolkata',
      email: `clinic-${label}@test.local`,
      phone,
      managerName: `Manager ${label}`,
      managerEmail: `manager-${label}@test.local`,
      managerMobile: phone,
    });
  expect(created.status).toBe(201);
  const clinicId = created.body.clinic.id as string;
  const assigned = await request(server)
    .patch(`/clinics/${clinicId}`)
    .set(auth(superToken))
    .send({ ownerId });
  expect(assigned.status).toBe(200);
  return { ...created.body, id: clinicId, clinic: assigned.body };
}

/** A doctor who owns one clinic, plus one staff member in that clinic. */
export async function setupClinic(app: INestApplication, superToken: string, label: string): Promise<ClinicFixture> {
  const server = app.getHttpServer();
  const doctorEmail = `doctor-${label}@test.local`;
  const doctor = await request(server).post('/users').set(auth(superToken)).send({
    role: 'DOCTOR',
    name: `Dr ${label}`,
    email: doctorEmail,
  });
  expect(doctor.status).toBe(201);
  const clinic = await createOwnedClinic(app, superToken, `Clinic ${label}`, doctor.body.user.id, label);
  const staffEmail = `staff-${label}@test.local`;
  const staff = await request(server).post('/users').set(auth(superToken)).send({
    role: 'STAFF',
    name: `Staff ${label}`,
    email: staffEmail,
    clinicId: clinic.id,
  });
  expect(staff.status).toBe(201);
  return {
    doctorId: doctor.body.user.id,
    doctorToken: await activateAccount(app, doctorEmail, doctor.body.temporaryPassword),
    clinicId: clinic.id,
    staffId: staff.body.user.id,
    staffToken: await activateAccount(app, staffEmail, staff.body.temporaryPassword),
  };
}

export async function publishAvailability(
  app: INestApplication,
  doctorToken: string,
  clinicId: string,
  windows = ALL_DAYS_WINDOWS,
) {
  const response = await request(app.getHttpServer())
    .put(`/clinics/${clinicId}/availability`)
    .set(auth(doctorToken))
    .send({ windows });
  expect(response.status).toBe(200);
  return response;
}

export type PatientFixture = { id: string; mobile: string; token: string };

export async function createPatient(app: INestApplication, national: string, name = `Patient ${national}`): Promise<PatientFixture> {
  const db = prisma(app);
  const role = await db.role.findUniqueOrThrow({ where: { name: 'PATIENT' } });
  const mobile = `+91${national}`;
  const user = await db.user.create({
    data: { roleId: role.id, name, mobile, passwordHash: await hashPassword('PatientPass!234') },
  });
  const login = await request(app.getHttpServer()).post('/auth/login').send({ identifier: mobile, password: 'PatientPass!234' });
  expect(login.status).toBe(200);
  return { id: user.id, mobile, token: login.body.accessToken as string };
}

export async function createAdmin(app: INestApplication, superToken: string): Promise<string> {
  const created = await request(app.getHttpServer())
    .post('/users')
    .set(auth(superToken))
    .send({ role: 'ADMIN', name: 'Admin One', email: 'admin-one@test.local' });
  expect(created.status).toBe(201);
  return activateAccount(app, 'admin-one@test.local', created.body.temporaryPassword);
}

/** The id of a patient's own record. It is created on first use. */
export async function selfRecordId(app: INestApplication, patient: PatientFixture): Promise<string> {
  const response = await request(app.getHttpServer()).get('/records').set(auth(patient.token));
  expect(response.status).toBe(200);
  return response.body[0].id as string;
}

export async function addDependent(
  app: INestApplication,
  patient: PatientFixture,
  name = 'Aarav Ghosh',
): Promise<{ id: string; name: string }> {
  const response = await request(app.getHttpServer())
    .post('/records/dependents')
    .set(auth(patient.token))
    .send({ name, dateOfBirth: '2016-05-04', gender: 'MALE', relationship: 'CHILD' });
  expect(response.status).toBe(201);
  return { id: response.body.id as string, name };
}

export async function startVisit(
  app: INestApplication,
  doctorToken: string,
  recordId: string,
  clinicId: string,
  extra: { chiefComplaint?: string; notes?: string } = {},
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post(`/records/${recordId}/visits`)
    .set(auth(doctorToken))
    .send({ clinicId, chiefComplaint: extra.chiefComplaint ?? 'Recurring headache', notes: extra.notes ?? 'Worse in the afternoon' });
  expect(response.status).toBe(201);
  return response.body.id as string;
}

/** Gives a staff member exactly the listed record permissions. */
export async function delegate(
  app: INestApplication,
  doctorToken: string,
  staffId: string,
  permissions: Array<'RECORDS_VIEW' | 'RECORDS_EDIT' | 'BILLING'>,
) {
  return request(app.getHttpServer())
    .put(`/users/${staffId}/staff-permissions`)
    .set(auth(doctorToken))
    .send({ permissions });
}

/** The path and query of a signed URL, so supertest can call it on the in-process server. */
export function pathOf(signedUrl: string): string {
  const parsed = new URL(signedUrl);
  return `${parsed.pathname}${parsed.search}`;
}
