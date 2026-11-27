import { INestApplication } from '@nestjs/common';
import { todayInIst } from '@eclinic/shared';
import request from 'supertest';
import {
  ALL_DAYS_WINDOWS,
  auth,
  createAdmin,
  createPatient,
  createTestApp,
  delegate,
  loginSuper,
  pathOf,
  prisma,
  publishAvailability,
  resetDatabase,
  setupClinic,
} from './harness';

describe('Billing (Phase 5)', () => {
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

  async function book(token: string, clinicId: string, slot = 0) {
    const from = new Date();
    from.setUTCDate(from.getUTCDate() + 1);
    const day = from.toISOString().slice(0, 10);
    const slots = await request(server()).get('/appointments/slots').query({ clinicId, date: day }).set(auth(token));
    expect(slots.status).toBe(200);
    const booked = await request(server())
      .post('/appointments')
      .set(auth(token))
      .send({ clinicId, startsAt: slots.body.slots[slot].startsAt });
    expect(booked.status).toBe(201);
    return booked.body as { id: string };
  }

  it('invoices the clinic fee, accepts part payments, and issues a receipt', async () => {
    const superToken = await loginSuper(app);
    const clinic = await setupClinic(app, superToken, 'p5');
    await publishAvailability(app, clinic.doctorToken, clinic.clinicId, ALL_DAYS_WINDOWS);
    const patient = await createPatient(app, '9840011111');
    const other = await createPatient(app, '9840011112');
    const appointment = await book(patient.token, clinic.clinicId);

    const missingFee = await request(server())
      .post('/invoices')
      .set(auth(clinic.doctorToken))
      .send({ appointmentId: appointment.id });
    expect(missingFee.status).toBe(400);
    expect(missingFee.body.code).toBe('FEE_NOT_SET');

    await request(server())
      .put(`/clinics/${clinic.clinicId}/consultation-fee`)
      .set(auth(clinic.doctorToken))
      .send({ feePaise: 50000 });

    const denied = await request(server())
      .post('/invoices')
      .set(auth(clinic.staffToken))
      .send({ appointmentId: appointment.id });
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('BILLING_NOT_DELEGATED');

    const granted = await delegate(app, clinic.doctorToken, clinic.staffId, ['BILLING']);
    expect(granted.status).toBe(200);

    const created = await request(server())
      .post('/invoices')
      .set(auth(clinic.doctorToken))
      .send({ appointmentId: appointment.id });
    expect(created.status).toBe(201);
    expect(created.body.feePaise).toBe(50000);
    expect(created.body.duePaise).toBe(50000);
    expect(created.body.status).toBe('OPEN');

    const again = await request(server())
      .post('/invoices')
      .set(auth(clinic.doctorToken))
      .send({ appointmentId: appointment.id });
    expect(again.status).toBe(409);

    const partial = await request(server())
      .post(`/invoices/${created.body.id}/payments`)
      .set(auth(clinic.staffToken))
      .send({ mode: 'CASH', amountPaise: 20000 });
    expect(partial.status).toBe(201);
    expect(partial.body.status).toBe('PARTIAL');
    expect(partial.body.duePaise).toBe(30000);
    expect(partial.body.hasReceipt).toBe(true);

    const tooMuch = await request(server())
      .post(`/invoices/${created.body.id}/payments`)
      .set(auth(clinic.staffToken))
      .send({ mode: 'CARD', amountPaise: 40000 });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.code).toBe('PAYMENT_EXCEEDS_DUE');

    const settled = await request(server())
      .post(`/invoices/${created.body.id}/payments`)
      .set(auth(clinic.staffToken))
      .send({ mode: 'UPI', amountPaise: 30000, reference: 'UPI123' });
    expect(settled.status).toBe(201);
    expect(settled.body.status).toBe('PAID');
    expect(settled.body.duePaise).toBe(0);

    const receipt = await request(server()).get(`/invoices/${created.body.id}/receipt`).set(auth(patient.token));
    expect(receipt.status).toBe(200);
    const pdf = await request(server()).get(pathOf(receipt.body.url)).buffer(true).parse((res, callback) => {
      const data: Buffer[] = [];
      res.on('data', (chunk) => data.push(chunk as Buffer));
      res.on('end', () => callback(null, Buffer.concat(data)));
    });
    expect(pdf.status).toBe(200);
    expect(Buffer.from(pdf.body).slice(0, 5).toString()).toBe('%PDF-');

    const own = await request(server()).get('/invoices').set(auth(patient.token));
    expect(own.status).toBe(200);
    expect(own.body).toHaveLength(1);

    const hidden = await request(server()).get(`/invoices/${created.body.id}`).set(auth(other.token));
    expect(hidden.status).toBe(404);

    const second = await book(patient.token, clinic.clinicId, 1);
    const onlineInvoice = await request(server())
      .post('/invoices')
      .set(auth(clinic.staffToken))
      .send({ appointmentId: second.id });
    expect(onlineInvoice.status).toBe(201);
    const online = await request(server())
      .post(`/invoices/${onlineInvoice.body.id}/pay-online`)
      .set(auth(patient.token))
      .send({});
    expect(online.status).toBe(201);
    expect(online.body.status).toBe('PAID');
    expect(online.body.payments[0].mode).toBe('ONLINE');

    const summary = await request(server())
      .get('/billing/collections')
      .query({ clinicId: clinic.clinicId, date: todayInIst() })
      .set(auth(clinic.staffToken));
    expect(summary.status).toBe(200);
    expect(summary.body.totalPaise).toBe(100000);
    expect(summary.body.byMode.CASH).toBe(20000);
    expect(summary.body.byMode.UPI).toBe(30000);
    expect(summary.body.byMode.ONLINE).toBe(50000);
    expect(summary.body.count).toBe(3);

    const admin = await createAdmin(app, superToken);
    const viewed = await request(server()).get('/invoices').query({ clinicId: clinic.clinicId }).set(auth(admin));
    expect(viewed.status).toBe(200);
    const audit = await prisma(app).auditLog.findFirst({ where: { action: 'INVOICE_LIST_VIEW', actorId: { not: null } } });
    expect(audit?.clinicId).toBe(clinic.clinicId);

    const adminWrite = await request(server())
      .post(`/invoices/${created.body.id}/payments`)
      .set(auth(admin))
      .send({ mode: 'CASH', amountPaise: 100 });
    expect(adminWrite.status).toBe(403);
  });
});
