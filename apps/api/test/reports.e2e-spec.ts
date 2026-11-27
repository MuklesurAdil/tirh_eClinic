import { INestApplication } from '@nestjs/common';
import { addDaysToDate, istToUtc, todayInIst } from '@eclinic/shared';
import request from 'supertest';
import { MockEmailProvider } from '../src/email/mock-email.provider';
import { ReportsService } from '../src/reports/reports.service';
import {
  ALL_DAYS_WINDOWS,
  auth,
  createAdmin,
  createPatient,
  createTestApp,
  loginSuper,
  prisma,
  publishAvailability,
  resetDatabase,
  setupClinic,
  sms,
} from './harness';

describe('Reports and clinic plan (Phase 6)', () => {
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
  });

  const modulesOn = { appointments: true, queue: true, records: true, consult: true, billing: true };

  async function book(token: string, clinicId: string, slot: number) {
    const day = addDaysToDate(todayInIst(), 1);
    const slots = await request(server()).get('/appointments/slots').query({ clinicId, date: day }).set(auth(token));
    expect(slots.status).toBe(200);
    const booked = await request(server())
      .post('/appointments')
      .set(auth(token))
      .send({ clinicId, startsAt: slots.body.slots[slot].startsAt });
    expect(booked.status).toBe(201);
    return booked.body as { id: string };
  }

  it('counts visits, collections, attendance, and emails the report once', async () => {
    const superToken = await loginSuper(app);
    const adminToken = await createAdmin(app, superToken);
    const clinic = await setupClinic(app, superToken, 'p6');
    await publishAvailability(app, clinic.doctorToken, clinic.clinicId, ALL_DAYS_WINDOWS);
    await request(server()).put(`/clinics/${clinic.clinicId}/consultation-fee`).set(auth(clinic.doctorToken)).send({ feePaise: 50000 });

    const attendedPatient = await createPatient(app, '9840022201');
    const missedPatient = await createPatient(app, '9840022202');
    const quietPatient = await createPatient(app, '9840022203');
    const attended = await book(attendedPatient.token, clinic.clinicId, 0);
    const missed = await book(missedPatient.token, clinic.clinicId, 1);

    const yesterday = addDaysToDate(todayInIst(), -1);
    const attendedAt = istToUtc(yesterday, 10 * 60);
    const missedAt = istToUtc(yesterday, 11 * 60);
    const db = prisma(app);
    await db.appointment.update({
      where: { id: attended.id },
      data: { startsAt: attendedAt, endsAt: new Date(attendedAt.getTime() + 30 * 60_000) },
    });
    await db.appointment.update({
      where: { id: missed.id },
      data: { startsAt: missedAt, endsAt: new Date(missedAt.getTime() + 30 * 60_000) },
    });

    const attendedRecord = (await request(server()).get('/records').set(auth(attendedPatient.token))).body[0].id as string;
    const visit = await request(server())
      .post(`/records/${attendedRecord}/visits`)
      .set(auth(clinic.doctorToken))
      .send({ clinicId: clinic.clinicId, appointmentId: attended.id, chiefComplaint: 'Cough' });
    expect(visit.status).toBe(201);
    const earlier = await request(server())
      .post(`/records/${attendedRecord}/visits`)
      .set(auth(clinic.doctorToken))
      .send({ clinicId: clinic.clinicId, chiefComplaint: 'Earlier cough' });
    expect(earlier.status).toBe(201);
    await db.visit.update({
      where: { id: earlier.body.id },
      data: { visitedAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000) },
    });

    const quietRecord = (await request(server()).get('/records').set(auth(quietPatient.token))).body[0].id as string;
    const oldVisit = await request(server())
      .post(`/records/${quietRecord}/visits`)
      .set(auth(clinic.doctorToken))
      .send({ clinicId: clinic.clinicId, chiefComplaint: 'Old cough' });
    expect(oldVisit.status).toBe(201);
    await db.visit.update({
      where: { id: oldVisit.body.id },
      data: { visitedAt: new Date(Date.now() - 120 * 24 * 60 * 60 * 1000) },
    });

    const invoice = await request(server()).post('/invoices').set(auth(clinic.doctorToken)).send({ appointmentId: attended.id });
    expect(invoice.status).toBe(201);
    const paid = await request(server())
      .post(`/invoices/${invoice.body.id}/payments`)
      .set(auth(clinic.doctorToken))
      .send({ mode: 'CASH', amountPaise: 50000 });
    expect(paid.status).toBe(201);

    const from = addDaysToDate(todayInIst(), -7);
    const to = todayInIst();
    const query = { clinicId: clinic.clinicId, from, to };
    const report = await request(server()).get('/reports/clinic').query(query).set(auth(clinic.doctorToken));
    expect(report.status).toBe(200);
    expect(report.body).toMatchObject({
      visits: 1,
      revenuePaise: 50000,
      attended: 1,
      noShows: 1,
      cancelled: 0,
      newPatients: 0,
      returningPatients: 1,
      inactivePatients: 1,
    });

    const staff = await request(server()).get('/reports/clinic').query(query).set(auth(clinic.staffToken));
    expect(staff.status).toBe(403);

    const exported = await request(server()).get('/reports/clinic/export').query(query).set(auth(clinic.doctorToken));
    expect(exported.status).toBe(200);
    expect(Buffer.from(exported.body.base64, 'base64').toString('utf8')).toContain('Clinic p6');

    const emailed = await request(server()).post('/reports/clinic/email').query(query).set(auth(clinic.doctorToken));
    expect(emailed.status).toBe(201);
    const mailbox = app.get(MockEmailProvider);
    expect(mailbox.messages.some((message) => message.to === 'doctor-p6@test.local')).toBe(true);

    mailbox.clear();
    const reports = app.get(ReportsService);
    expect(await reports.sendScheduled()).toBe(1);
    expect(mailbox.messages).toHaveLength(1);
    expect(mailbox.messages[0]?.subject).toContain('Daily clinic report');
    expect(await reports.sendScheduled()).toBe(0);
    expect(mailbox.messages).toHaveLength(1);

    const platform = await request(server()).get('/reports/platform').set(auth(adminToken));
    expect(platform.status).toBe(200);
    expect(platform.body.clinics).toBeGreaterThanOrEqual(1);
    expect(platform.body.doctors).toBeGreaterThanOrEqual(1);
    expect(platform.body.activeUsers30d).toBeGreaterThanOrEqual(1);
    const doctorPlatform = await request(server()).get('/reports/platform').set(auth(clinic.doctorToken));
    expect(doctorPlatform.status).toBe(403);
    const viewed = await db.auditLog.findFirst({ where: { action: 'PLATFORM_REPORT_VIEW', actorId: { not: null } } });
    expect(viewed).toBeTruthy();

    const sheet = await request(server()).get('/reports/platform/export').set(auth(adminToken));
    expect(Buffer.from(sheet.body.base64, 'base64').toString('utf8')).toContain('Clinics');
  });

  it('lets an admin switch a module off and cap SMS', async () => {
    const superToken = await loginSuper(app);
    const adminToken = await createAdmin(app, superToken);
    const clinic = await setupClinic(app, superToken, 'p6b');
    await publishAvailability(app, clinic.doctorToken, clinic.clinicId, ALL_DAYS_WINDOWS);
    const patient = await createPatient(app, '9840022211');
    const day = addDaysToDate(todayInIst(), 1);
    const slots = await request(server()).get('/appointments/slots').query({ clinicId: clinic.clinicId, date: day }).set(auth(patient.token));
    expect(slots.status).toBe(200);
    const startsAt = slots.body.slots[0].startsAt as string;

    const plan = await request(server())
      .put(`/clinics/${clinic.clinicId}/plan`)
      .set(auth(adminToken))
      .send({ modules: { ...modulesOn, appointments: false }, smsQuota: null });
    expect(plan.status).toBe(200);
    expect(plan.body.modules.appointments).toBe(false);

    const blocked = await request(server()).post('/appointments').set(auth(patient.token)).send({ clinicId: clinic.clinicId, startsAt });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('MODULE_DISABLED');

    const adminList = await request(server()).get('/appointments').query({ clinicId: clinic.clinicId }).set(auth(adminToken));
    expect(adminList.status).toBe(200);

    const capped = await request(server())
      .put(`/clinics/${clinic.clinicId}/plan`)
      .set(auth(adminToken))
      .send({ modules: modulesOn, smsQuota: 0 });
    expect(capped.status).toBe(200);
    sms(app).clear();
    const booked = await request(server()).post('/appointments').set(auth(patient.token)).send({ clinicId: clinic.clinicId, startsAt });
    expect(booked.status).toBe(201);
    expect(sms(app).messages.filter((message) => message.to === patient.mobile)).toHaveLength(0);
  });
});
