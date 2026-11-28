import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDaysToDate, istToUtc, todayInIst, utcToIst } from '@eclinic/shared';
import { ReminderService } from '../src/appointments/reminder.service';
import {
  auth,
  createPatient,
  createTestApp,
  loginSuper,
  prisma,
  publishAvailability,
  resetDatabase,
  setupClinic,
  sms,
  type ClinicFixture,
  type PatientFixture,
} from './harness';

const TEN = 10 * 60;
const TEN_THIRTY = TEN + 30;

describe('appointments', () => {
  let app: INestApplication;
  let superToken: string;
  let a: ClinicFixture;
  let b: ClinicFixture;
  let meera: PatientFixture;
  let imran: PatientFixture;
  let date: string;

  const slotAt = (minutes: number, day = date) => istToUtc(day, minutes).toISOString();
  const server = () => app.getHttpServer();
  const book = (token: string, startsAt: string, clinicId = a.clinicId, extra: object = {}) =>
    request(server()).post('/appointments').set(auth(token)).send({ clinicId, startsAt, ...extra });

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(app);
    superToken = await loginSuper(app);
    a = await setupClinic(app, superToken, 'a');
    b = await setupClinic(app, superToken, 'b');
    await publishAvailability(app, a.doctorToken, a.clinicId);
    await publishAvailability(app, b.doctorToken, b.clinicId);
    meera = await createPatient(app, '9830021111', 'Meera Ghosh');
    imran = await createPatient(app, '9830022222', 'Imran Ali');
    date = addDaysToDate(todayInIst(), 3);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('slots and timezone', () => {
    it('generates slots on the clinic grid and returns them as UTC instants', async () => {
      const response = await request(server()).get('/appointments/slots').query({ clinicId: a.clinicId, date }).set(auth(meera.token));
      expect(response.status).toBe(200);
      expect(response.body.timeZone).toBe('Asia/Kolkata');
      expect(response.body.slots.map((slot: { startsAt: string }) => slot.startsAt)).toEqual([
        slotAt(600),
        slotAt(630),
        slotAt(660),
        slotAt(690),
      ]);
      expect(response.body.slots[0].startsAt).toBe(`${date}T04:30:00.000Z`);
      expect(response.body.slots.every((slot: { available: boolean }) => slot.available)).toBe(true);
    });

    it('stores the booked time in UTC and marks the slot unavailable', async () => {
      const booked = await book(meera.token, slotAt(TEN));
      expect(booked.status).toBe(201);
      expect(booked.body.startsAt).toBe(`${date}T04:30:00.000Z`);

      const row = await prisma(app).appointment.findFirstOrThrow();
      expect(row.startsAt.toISOString()).toBe(`${date}T04:30:00.000Z`);

      const slots = await request(server()).get('/appointments/slots').query({ clinicId: a.clinicId, date }).set(auth(imran.token));
      expect(slots.body.slots[0].available).toBe(false);
      expect(slots.body.slots[1].available).toBe(true);
    });

    it('rejects times off the grid, in the past, and too far ahead', async () => {
      expect((await book(meera.token, slotAt(TEN + 15))).body.code).toBe('INVALID_SLOT');
      expect((await book(meera.token, slotAt(TEN, addDaysToDate(todayInIst(), -1)))).body.code).toBe('SLOT_IN_PAST');
      expect((await book(meera.token, slotAt(TEN, addDaysToDate(todayInIst(), 90)))).body.code).toBe('SLOT_TOO_FAR');
      expect((await book(meera.token, 'not-a-date')).status).toBe(400);
    });

    it('requires sign-in and limits staff to their own clinic', async () => {
      expect((await request(server()).get('/appointments/slots').query({ clinicId: a.clinicId, date })).status).toBe(401);
      const cross = await request(server()).get('/appointments/slots').query({ clinicId: a.clinicId, date }).set(auth(b.staffToken));
      expect(cross.status).toBe(403);
      expect(cross.body.code).toBe('CROSS_CLINIC');
    });
  });

  describe('booking', () => {
    it('confirms a patient booking by SMS through the provider', async () => {
      const booked = await book(meera.token, slotAt(TEN));
      expect(booked.status).toBe(201);
      expect(booked.body.status).toBe('BOOKED');

      const message = sms(app).messages.find((item) => item.to === meera.mobile);
      expect(message?.message).toContain('Clinic a');
      expect(message?.message).toContain('confirmed');
      expect(message?.message).toMatch(/10:00\s?am/i);
      expect(message?.message).toContain('IST');
    });

    it('does not let two patients take the same slot', async () => {
      expect((await book(meera.token, slotAt(TEN))).status).toBe(201);
      const second = await book(imran.token, slotAt(TEN));
      expect(second.status).toBe(409);
      expect(second.body.code).toBe('SLOT_TAKEN');
    });

    it('allows exactly one booking when many patients race for the same slot', async () => {
      const racers = await Promise.all(
        ['9830023001', '9830023002', '9830023003', '9830023004', '9830023005', '9830023006'].map((mobile) =>
          createPatient(app, mobile),
        ),
      );
      const results = await Promise.all(racers.map((patient) => book(patient.token, slotAt(TEN_THIRTY))));

      expect(results.filter((result) => result.status === 201)).toHaveLength(1);
      const losers = results.filter((result) => result.status !== 201);
      expect(losers).toHaveLength(5);
      expect(losers.every((result) => result.status === 409 && result.body.code === 'SLOT_TAKEN')).toBe(true);
      expect(await prisma(app).appointment.count({ where: { status: 'BOOKED' } })).toBe(1);
    });

    it('is backed by a database constraint that ignores cancelled rows', async () => {
      const db = prisma(app);
      const data = {
        clinicId: a.clinicId,
        doctorId: a.doctorId,
        patientId: meera.id,
        startsAt: new Date(slotAt(TEN)),
        endsAt: new Date(slotAt(TEN_THIRTY)),
        createdById: meera.id,
      };
      const first = await db.appointment.create({ data });
      await expect(db.appointment.create({ data: { ...data, patientId: imran.id } })).rejects.toMatchObject({ code: 'P2002' });
      await db.appointment.update({ where: { id: first.id }, data: { status: 'CANCELLED' } });
      await expect(db.appointment.create({ data: { ...data, patientId: imran.id } })).resolves.toBeDefined();
    });

    it('stops one patient holding two bookings at the same time', async () => {
      expect((await book(meera.token, slotAt(TEN))).status).toBe(201);
      const busy = await book(meera.token, slotAt(TEN), b.clinicId);
      expect(busy.status).toBe(409);
      expect(busy.body.code).toBe('PATIENT_BUSY');
    });

    it('lets staff book for a patient they look up by mobile, and nobody else', async () => {
      const found = await request(server()).get('/patients/lookup').query({ mobile: '98300 21111' }).set(auth(a.staffToken));
      expect(found.status).toBe(200);
      expect(found.body).toMatchObject({ id: meera.id, name: 'Meera Ghosh', mobile: meera.mobile });
      expect(found.body.records).toHaveLength(1);
      expect(found.body.records[0]).toMatchObject({ kind: 'SELF', name: 'Meera Ghosh' });
      expect((await request(server()).get('/patients/lookup').query({ mobile: '9999999999' }).set(auth(a.staffToken))).status).toBe(404);
      expect((await request(server()).get('/patients/lookup').query({ mobile: '9830021111' }).set(auth(meera.token))).status).toBe(403);
      // Admins may look a patient up to open the record read-only; the lookup is audited.
      expect((await request(server()).get('/patients/lookup').query({ mobile: '9830021111' }).set(auth(superToken))).status).toBe(200);

      const lookupAudit = await prisma(app).auditLog.findFirst({ where: { action: 'PATIENT_LOOKUP', actorId: a.staffId } });
      expect(lookupAudit?.entityId).toBe(meera.id);

      const booked = await book(a.staffToken, slotAt(TEN), a.clinicId, { patientId: meera.id });
      expect(booked.status).toBe(201);
      expect(booked.body.patient.id).toBe(meera.id);
      expect((await book(a.staffToken, slotAt(TEN_THIRTY))).body.code).toBe('PATIENT_REQUIRED');

      const crossClinic = await book(b.staffToken, slotAt(TEN_THIRTY), a.clinicId, { patientId: meera.id });
      expect(crossClinic.status).toBe(403);
      expect(crossClinic.body.code).toBe('CROSS_CLINIC');
      expect((await book(superToken, slotAt(TEN_THIRTY), a.clinicId, { patientId: meera.id })).status).toBe(403);

      const forOther = await book(meera.token, slotAt(TEN_THIRTY), a.clinicId, { patientId: imran.id });
      expect(forOther.status).toBe(403);
      expect(forOther.body.code).toBe('PATIENT_SELF_ONLY');
    });

    it('does not take bookings for an inactive clinic', async () => {
      await request(server()).patch(`/clinics/${a.clinicId}`).set(auth(superToken)).send({ isActive: false });
      expect((await book(meera.token, slotAt(TEN))).status).toBe(404);
      expect((await book(a.staffToken, slotAt(TEN), a.clinicId, { patientId: meera.id })).body.code).toBe('CLINIC_INACTIVE');
    });
  });

  describe('reschedule and cancel', () => {
    it('moves a booking, frees the old slot, and confirms by SMS', async () => {
      const booked = await book(meera.token, slotAt(TEN));
      const moved = await request(server())
        .patch(`/appointments/${booked.body.id}/reschedule`)
        .set(auth(meera.token))
        .send({ startsAt: slotAt(660) });
      expect(moved.status).toBe(200);
      expect(moved.body.startsAt).toBe(slotAt(660));

      expect((await book(imran.token, slotAt(TEN))).status).toBe(201);
      expect(sms(app).messages.some((item) => item.to === meera.mobile && item.message.includes('moved to'))).toBe(true);

      const same = await request(server())
        .patch(`/appointments/${booked.body.id}/reschedule`)
        .set(auth(meera.token))
        .send({ startsAt: slotAt(660) });
      expect(same.body.code).toBe('SAME_SLOT');
      const taken = await request(server())
        .patch(`/appointments/${booked.body.id}/reschedule`)
        .set(auth(meera.token))
        .send({ startsAt: slotAt(TEN) });
      expect(taken.status).toBe(409);
      expect(taken.body.code).toBe('SLOT_TAKEN');
    });

    it('keeps a patient away from another patient booking', async () => {
      const booked = await book(meera.token, slotAt(TEN));
      const reschedule = await request(server())
        .patch(`/appointments/${booked.body.id}/reschedule`)
        .set(auth(imran.token))
        .send({ startsAt: slotAt(660) });
      expect(reschedule.status).toBe(404);
      expect((await request(server()).post(`/appointments/${booked.body.id}/cancel`).set(auth(imran.token))).status).toBe(404);
    });

    it('cancels a booking, frees the slot, and does not cancel twice', async () => {
      const booked = await book(meera.token, slotAt(TEN));
      const cancelled = await request(server()).post(`/appointments/${booked.body.id}/cancel`).set(auth(meera.token));
      expect(cancelled.status).toBe(200);
      expect(cancelled.body.status).toBe('CANCELLED');
      expect(sms(app).messages.some((item) => item.to === meera.mobile && item.message.includes('cancelled'))).toBe(true);

      expect((await request(server()).post(`/appointments/${booked.body.id}/cancel`).set(auth(meera.token))).body.code).toBe('NOT_BOOKED');
      expect((await book(imran.token, slotAt(TEN))).status).toBe(201);
    });

    it('limits staff changes to their own clinic', async () => {
      const booked = await book(meera.token, slotAt(TEN));
      const cross = await request(server()).post(`/appointments/${booked.body.id}/cancel`).set(auth(b.staffToken));
      expect(cross.status).toBe(403);
      expect(cross.body.code).toBe('CROSS_CLINIC');
      expect(
        (await request(server()).patch(`/appointments/${booked.body.id}/reschedule`).set(auth(b.doctorToken)).send({ startsAt: slotAt(660) })).status,
      ).toBe(403);
      expect((await request(server()).post(`/appointments/${booked.body.id}/cancel`).set(auth(superToken))).status).toBe(403);

      const own = await request(server()).post(`/appointments/${booked.body.id}/cancel`).set(auth(a.staffToken));
      expect(own.status).toBe(200);
      const audit = await prisma(app).auditLog.findFirst({ where: { action: 'APPOINTMENT_CANCEL', actorId: a.staffId } });
      expect(audit?.clinicId).toBe(a.clinicId);
    });
  });

  describe('no-show', () => {
    it('keeps same-day bookings active after the slot time, and marks yesterday as NO_SHOW', async () => {
      const db = prisma(app);
      const today = todayInIst();
      const minutesAgo = Math.max(0, utcToIst(new Date()).minutes - 60);
      const earlierToday = istToUtc(today, minutesAgo);
      const sameDay = await db.appointment.create({
        data: {
          clinicId: a.clinicId,
          doctorId: a.doctorId,
          patientId: meera.id,
          startsAt: earlierToday,
          endsAt: new Date(earlierToday.getTime() + 30 * 60_000),
          createdById: meera.id,
        },
      });
      const yesterdayStart = istToUtc(addDaysToDate(today, -1), TEN);
      const yesterday = await db.appointment.create({
        data: {
          clinicId: a.clinicId,
          doctorId: a.doctorId,
          patientId: imran.id,
          startsAt: yesterdayStart,
          endsAt: new Date(yesterdayStart.getTime() + 30 * 60_000),
          createdById: imran.id,
        },
      });

      const list = await request(server())
        .get('/appointments')
        .query({ from: addDaysToDate(todayInIst(), -1), to: addDaysToDate(todayInIst(), 1) })
        .set(auth(a.doctorToken));
      expect(list.status).toBe(200);
      expect(list.body.find((item: { id: string }) => item.id === sameDay.id)?.status).toBe('BOOKED');
      expect(list.body.find((item: { id: string }) => item.id === yesterday.id)?.status).toBe('NO_SHOW');

      const cancelSameDay = await request(server()).post(`/appointments/${sameDay.id}/cancel`).set(auth(meera.token));
      expect(cancelSameDay.status).toBe(200);

      const joinYesterday = await request(server())
        .post('/consultations/join')
        .set(auth(imran.token))
        .send({ appointmentId: yesterday.id });
      expect(joinYesterday.status).toBe(404);
    });
  });

  describe('listing', () => {
    it('shows each role only what its scope allows, and audits admin views', async () => {
      await book(meera.token, slotAt(TEN));
      await book(imran.token, slotAt(TEN), b.clinicId);
      const range = { from: date, to: date };

      const mine = await request(server()).get('/appointments').query(range).set(auth(meera.token));
      expect(mine.body).toHaveLength(1);
      expect(mine.body[0].clinicName).toBe('Clinic a');

      const staffA = await request(server()).get('/appointments').query(range).set(auth(a.staffToken));
      expect(staffA.body.map((row: { patient: { id: string } }) => row.patient.id)).toEqual([meera.id]);
      const doctorB = await request(server()).get('/appointments').query(range).set(auth(b.doctorToken));
      expect(doctorB.body.map((row: { patient: { id: string } }) => row.patient.id)).toEqual([imran.id]);

      const crossClinic = await request(server()).get('/appointments').query({ ...range, clinicId: a.clinicId }).set(auth(b.staffToken));
      expect(crossClinic.status).toBe(403);

      const all = await request(server()).get('/appointments').query(range).set(auth(superToken));
      expect(all.body).toHaveLength(2);
      const viewed = await prisma(app).auditLog.findFirst({ where: { action: 'APPOINTMENT_LIST_VIEW' } });
      expect(viewed).not.toBeNull();
      expect(await prisma(app).auditLog.count({ where: { action: 'APPOINTMENT_LIST_VIEW' } })).toBe(1);

      expect((await request(server()).get('/appointments').query({ from: date, to: addDaysToDate(date, 200) }).set(auth(meera.token))).body.code).toBe('INVALID_RANGE');
    });
  });

  describe('reminders', () => {
    it('sends one reminder for a booking in the next 24 hours and never repeats it', async () => {
      const db = prisma(app);
      const soon = new Date(Date.now() + 2 * 60 * 60 * 1000);
      const later = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
      const base = { clinicId: a.clinicId, doctorId: a.doctorId, createdById: meera.id };
      await db.appointment.create({
        data: { ...base, patientId: meera.id, startsAt: soon, endsAt: new Date(soon.getTime() + 30 * 60_000) },
      });
      await db.appointment.create({
        data: { ...base, patientId: imran.id, startsAt: later, endsAt: new Date(later.getTime() + 30 * 60_000) },
      });
      const cancelledStart = new Date(Date.now() + 5 * 60 * 60 * 1000);
      await db.appointment.create({
        data: {
          ...base,
          patientId: imran.id,
          status: 'CANCELLED',
          startsAt: cancelledStart,
          endsAt: new Date(cancelledStart.getTime() + 30 * 60_000),
        },
      });
      sms(app).clear();

      const reminders = app.get(ReminderService);
      expect(await reminders.runOnce()).toBe(1);
      expect(sms(app).messages).toHaveLength(1);
      expect(sms(app).messages[0].to).toBe(meera.mobile);
      expect(sms(app).messages[0].message).toContain('Reminder');
      expect(await reminders.runOnce()).toBe(0);
      expect(sms(app).messages).toHaveLength(1);

      const claimed = await db.appointment.findFirstOrThrow({ where: { patientId: meera.id } });
      expect(claimed.reminderSentAt).not.toBeNull();
    });
  });
});
