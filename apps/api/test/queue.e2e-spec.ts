import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  auth,
  createPatient,
  createTestApp,
  loginSuper,
  prisma,
  resetDatabase,
  setupClinic,
  type ClinicFixture,
  type PatientFixture,
} from './harness';

describe('walk-in queue', () => {
  let app: INestApplication;
  let superToken: string;
  let a: ClinicFixture;
  let b: ClinicFixture;
  let meera: PatientFixture;

  const server = () => app.getHttpServer();
  const issue = (token: string, clinicId: string, body: object) =>
    request(server()).post(`/queue/clinics/${clinicId}/tokens`).set(auth(token)).send(body);
  const snapshot = (token: string, clinicId: string) =>
    request(server()).get(`/queue/clinics/${clinicId}`).set(auth(token));
  const callNext = (token: string, clinicId: string) =>
    request(server()).post(`/queue/clinics/${clinicId}/call-next`).set(auth(token));

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(app);
    superToken = await loginSuper(app);
    a = await setupClinic(app, superToken, 'a');
    b = await setupClinic(app, superToken, 'b');
    meera = await createPatient(app, '9830031111', 'Meera Ghosh');
  });

  afterAll(async () => {
    await app.close();
  });

  it('numbers tokens in order per clinic and day', async () => {
    const first = await issue(a.staffToken, a.clinicId, { walkInName: 'Walk In One', walkInMobile: '98300 31234' });
    const second = await issue(a.doctorToken, a.clinicId, { walkInName: 'Walk In Two' });
    const registered = await issue(a.staffToken, a.clinicId, { patientId: meera.id });
    const otherClinic = await issue(b.staffToken, b.clinicId, { walkInName: 'Elsewhere' });

    expect([first.status, second.status, registered.status]).toEqual([201, 201, 201]);
    expect([first.body.number, second.body.number, registered.body.number]).toEqual([1, 2, 3]);
    expect(registered.body.name).toBe('Meera Ghosh');
    expect(registered.body.isRegisteredPatient).toBe(true);
    expect(otherClinic.body.number).toBe(1);

    const stored = await prisma(app).queueToken.findFirstOrThrow({ where: { number: 1, clinicId: a.clinicId } });
    expect(stored.walkInMobile).toBe('+919830031234');
  });

  it('validates the token request', async () => {
    expect((await issue(a.staffToken, a.clinicId, {})).status).toBe(400);
    const badMobile = await issue(a.staffToken, a.clinicId, { walkInName: 'Someone', walkInMobile: '12345' });
    expect(badMobile.status).toBe(400);
    expect(badMobile.body.code).toBe('INVALID_MOBILE');
    expect((await issue(a.staffToken, a.clinicId, { patientId: 'missing' })).body.code).toBe('PATIENT_NOT_FOUND');
  });

  it('never repeats a token number when several are issued at once', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, index) => issue(a.staffToken, a.clinicId, { walkInName: `Walk In ${index + 10}` })),
    );
    expect(results.every((result) => result.status === 201)).toBe(true);
    expect(results.map((result) => result.body.number).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('calls the next patient, finishes the previous one, and handles skip and complete', async () => {
    const tokens = [];
    for (const name of ['One', 'Two', 'Three', 'Four']) {
      tokens.push((await issue(a.staffToken, a.clinicId, { walkInName: name })).body);
    }

    const first = await callNext(a.staffToken, a.clinicId);
    expect(first.status).toBe(200);
    expect(first.body.nowServing.number).toBe(1);
    expect(first.body.next.number).toBe(2);
    expect(first.body.next.estimatedWaitMinutes).toBe(15);
    expect(first.body.tokens.find((token: { number: number }) => token.number === 4).estimatedWaitMinutes).toBe(45);
    expect(first.body.waitingCount).toBe(3);

    const second = await callNext(a.doctorToken, a.clinicId);
    expect(second.body.nowServing.number).toBe(2);
    expect(second.body.tokens.find((token: { number: number }) => token.number === 1).status).toBe('DONE');

    const skipped = await request(server()).post(`/queue/tokens/${tokens[2].id}/skip`).set(auth(a.staffToken));
    expect(skipped.status).toBe(200);
    expect(skipped.body.tokens.find((token: { number: number }) => token.number === 3).status).toBe('SKIPPED');
    expect((await request(server()).post(`/queue/tokens/${tokens[2].id}/skip`).set(auth(a.staffToken))).body.code).toBe('INVALID_STATE');

    const completed = await request(server()).post(`/queue/tokens/${tokens[1].id}/complete`).set(auth(a.doctorToken));
    expect(completed.body.nowServing).toBeNull();
    expect((await request(server()).post(`/queue/tokens/${tokens[0].id}/complete`).set(auth(a.doctorToken))).body.code).toBe('INVALID_STATE');

    const last = await callNext(a.staffToken, a.clinicId);
    expect(last.body.nowServing.number).toBe(4);
    expect(last.body.next).toBeNull();
    const empty = await callNext(a.staffToken, a.clinicId);
    expect(empty.body.nowServing).toBeNull();
    expect(empty.body.waitingCount).toBe(0);

    const audit = await prisma(app).auditLog.findFirst({ where: { action: 'QUEUE_CALL_NEXT', actorId: a.staffId } });
    expect(audit?.clinicId).toBe(a.clinicId);
  });

  it('keeps other clinics, patients, and admins out of queue changes', async () => {
    const token = (await issue(a.staffToken, a.clinicId, { walkInName: 'One' })).body;

    const cross = await issue(b.staffToken, a.clinicId, { walkInName: 'Intruder' });
    expect(cross.status).toBe(403);
    expect(cross.body.code).toBe('CROSS_CLINIC');
    expect((await callNext(b.doctorToken, a.clinicId)).status).toBe(403);
    expect((await snapshot(b.staffToken, a.clinicId)).status).toBe(403);
    expect((await request(server()).post(`/queue/tokens/${token.id}/skip`).set(auth(b.staffToken))).status).toBe(403);

    expect((await snapshot(meera.token, a.clinicId)).status).toBe(403);
    expect((await issue(meera.token, a.clinicId, { walkInName: 'Me' })).status).toBe(403);
    expect((await issue(superToken, a.clinicId, { walkInName: 'Admin' })).status).toBe(403);
    expect((await callNext(superToken, a.clinicId)).status).toBe(403);
    expect((await snapshot(a.staffToken, 'missing')).status).toBe(404);
  });

  it('lets admins watch a queue read-only and records the view', async () => {
    await issue(a.staffToken, a.clinicId, { walkInName: 'One' });
    const view = await snapshot(superToken, a.clinicId);
    expect(view.status).toBe(200);
    expect(view.body.tokens).toHaveLength(1);
    const audit = await prisma(app).auditLog.findFirst({ where: { action: 'QUEUE_VIEW', clinicId: a.clinicId } });
    expect(audit).not.toBeNull();
    await snapshot(a.staffToken, a.clinicId);
    expect(await prisma(app).auditLog.count({ where: { action: 'QUEUE_VIEW' } })).toBe(1);
  });

  it('shows token numbers on a public waiting-room board and hides names', async () => {
    await issue(a.staffToken, a.clinicId, { walkInName: 'Private Name' });
    await callNext(a.staffToken, a.clinicId);
    await issue(a.staffToken, a.clinicId, { walkInName: 'Also Private' });

    const board = await request(server()).get(`/queue/board/${a.clinicId}`);
    expect(board.status).toBe(200);
    expect(board.body.nowServing).toBe(1);
    expect(board.body.next).toBe(2);
    expect(board.body.estimatedWaitMinutes).toBe(15);
    expect(JSON.stringify(board.body)).not.toContain('Private');
    expect((await request(server()).get('/queue/board/missing')).status).toBe(404);
  });
});
