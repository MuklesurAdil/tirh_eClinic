import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDaysToDate, todayInIst } from '@eclinic/shared';
import { auth, createAdmin, createTestApp, loginSuper, publishAvailability, resetDatabase, setupClinic } from './harness';

describe('embeddable booking', () => {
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

  it('publishes a clinic card and slots without a login, and hides a clinic that is not bookable', async () => {
    const superToken = await loginSuper(app);
    const clinic = await setupClinic(app, superToken, 'embed');
    expect((await request(server()).get(`/clinics/${clinic.clinicId}/public`)).status).toBe(404);

    await publishAvailability(app, clinic.doctorToken, clinic.clinicId);
    const card = await request(server()).get(`/clinics/${clinic.clinicId}/public`);
    expect(card.status).toBe(200);
    expect(card.body.name).toBe('Clinic embed');
    expect(card.body.doctorName).toContain('Dr');
    expect(card.body.owner).toBeUndefined();

    const day = addDaysToDate(todayInIst(), 1);
    const slots = await request(server()).get('/appointments/public-slots').query({ clinicId: clinic.clinicId, date: day });
    expect(slots.status).toBe(200);
    expect(slots.body.slots.length).toBeGreaterThan(0);
    expect(slots.body.slots.some((slot: { available: boolean }) => slot.available)).toBe(true);

    const admin = await createAdmin(app, superToken);
    const closed = await request(server())
      .put(`/clinics/${clinic.clinicId}/plan`)
      .set(auth(admin))
      .send({ modules: { appointments: false, queue: true, records: true, consult: true, billing: true }, smsQuota: null });
    expect(closed.status).toBe(200);
    expect((await request(server()).get(`/clinics/${clinic.clinicId}/public`)).status).toBe(404);
    expect((await request(server()).get('/appointments/public-slots').query({ clinicId: clinic.clinicId, date: day })).status).toBe(404);
  });
});