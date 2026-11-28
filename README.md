# TIRH eClinic

Multi-tenant clinic and teleconsultation platform for The Institute of Real Homoeopathy. Phase 1 covers the monorepo, authentication, users, clinics, permissions, and the audit log. Phase 2 adds clinic setup, appointments, and the walk-in queue. Phase 3 adds patient records and the homoeopathy EMR. Phase 4 adds teleconsultation and e-prescription. Phase 5 adds consultation invoices, part payment, and receipts. Phase 6 adds clinic and platform reports. Phase 7 hardens the release: rate limits, backups, clinic data export, and browser tests. Phase 8 adds in-consult chat and file sharing. Phase 9 adds an embeddable booking page and a waiting-room screen with an estimated wait. Phase 10 adds a spreadsheet import for patients a clinic already knows.

## Phase 2: clinic setup, appointments, queue

- Clinic profile (address, specialities, opening hours, logo link), the per-clinic consultation fee (owning doctor only, stored in paise), and weekly availability per doctor.
- Slots are generated from the availability windows. Booking, rescheduling, and cancelling are open to the patient, staff, and doctor. Admin and Super Admin see appointments read-only, and every such view is audited.
- Double booking is blocked twice: a per-doctor transaction lock and a partial unique index on `(doctorId, startsAt)` for booked appointments.
- Times are stored in UTC and shown in Asia/Kolkata.
- Booking, reschedule, and cancel send an SMS through the mock `SmsProvider`. A reminder goes out within 24 hours of the start. The API checks every minute from inside the process.
- Walk-in queue with token numbers per clinic per day, a live view that refreshes every 5 seconds, and a next-patient screen.

| Endpoint | Roles |
| --- | --- |
| `GET /clinics/bookable` | all |
| `PATCH /clinics/:id/profile` | Super Admin, Admin, owning Doctor |
| `PUT /clinics/:id/consultation-fee` | owning Doctor |
| `GET`, `PUT /clinics/:id/availability` | read: Super Admin, Admin, Doctor, Staff. write: Super Admin, Admin, Doctor |
| `GET /appointments/slots`, `GET /appointments` | all |
| `POST /appointments`, `PATCH /appointments/:id/reschedule`, `POST /appointments/:id/cancel` | Doctor, Staff, Patient |
| `GET /patients/lookup?mobile=` | Super Admin, Admin, Doctor, Staff (audited; returns the patient's records so a booking or record can be chosen) |
| `GET /queue/clinics/:clinicId` | Super Admin, Admin, Doctor, Staff |
| `POST /queue/clinics/:clinicId/tokens`, `.../call-next`, `POST /queue/tokens/:id/complete`, `.../skip` | Doctor, Staff |

The seed gives each clinic an address, a fee, and availability.

## Phase 3: patient records and homoeopathy EMR

- One `PatientRecord` per person. A patient account has its own record and up to 10 dependents under the same mobile number, each with a separate record. Appointments can be booked for any of them.
- Per record: profile (blood group, date of birth, gender), allergies, vitals, visits with notes, files, and a merged history timeline. Every clinical row carries a `clinicId` and every query is limited to the caller's clinics. A row in another clinic is reported as missing.
- **Who sees what.** Patients see their own records, but not visit notes or case-form answers. Admin and Super Admin read everything, read-only, and every view is audited. A doctor has full access in the clinics they own. Staff have nothing until the clinic's doctor (or an admin) delegates `RECORDS_VIEW` (read) or `RECORDS_EDIT` (add vitals, allergies, files; includes view) from the clinic settings page. Staff can never write visit notes or case forms.
- **Case-taking forms.** Each clinic owns templates made of sections and fields (text, long text, number, date, yes/no, choose one, choose many). A change to the fields saves a new immutable version. Answers are stored per visit against the version they were filled on, so old answers keep their original fields. A starter classical homoeopathy form is seeded for every clinic and offered in the builder at `/clinics/:id/forms`.
- **Files** go to S3-compatible storage on signed URLs, and the API never proxies the bytes in production. The flow is: `POST /records/:id/attachments` declares the file and returns a signed upload URL, the browser PUTs the bytes, `POST /attachments/:id/complete` checks the size, and `GET /attachments/:id/download` returns a short-lived download URL. PDF, JPEG, PNG and WebP up to 10 MB. Patients can upload reports before a consult, but only for a clinic where that person has a booked appointment, and never onto a visit.
- Notes, allergies and case-form answers are encrypted at rest (AES-256-GCM). Signed URLs, notes and answers are never written to the audit log.

| Endpoint | Roles |
| --- | --- |
| `GET /records`, `POST /records/dependents`, `PATCH /records/:id` | Patient |
| `GET /records/:id`, `.../timeline`, `.../vitals`, `.../allergies`, `.../visits`, `.../attachments` | all (scoped as above) |
| `POST /records/:id/vitals`, `POST /records/:id/allergies`, `POST .../allergies/:allergyId/resolve` | Doctor, Staff with `RECORDS_EDIT` |
| `POST /records/:id/visits`, `PATCH /visits/:id`, `PUT /visits/:id/case-forms/:templateId` | Doctor |
| `GET /visits/:id`, `GET /visits/:id/case-forms` | Super Admin, Admin, Doctor, Staff with `RECORDS_VIEW` |
| `POST /records/:id/attachments`, `POST /attachments/:id/complete` | Doctor, Staff with `RECORDS_EDIT`, Patient |
| `GET /attachments/:id/download` | all (scoped as above) |
| `DELETE /attachments/:id` | the uploader, or a Doctor |
| `GET /case-forms/starter`, `POST`, `PUT /case-forms/templates` | Doctor |
| `GET /case-forms/templates`, `.../:id` | Super Admin, Admin, Doctor |
| `GET /users/clinic-staff?clinicId=`, `PUT /users/:id/staff-permissions` | Super Admin, Admin, owning Doctor |

### File storage

`STORAGE_DRIVER=local` (default) writes to `STORAGE_LOCAL_DIR` through HMAC-signed `/storage/local/:token` URLs, for development and tests only. Production rejects it. For any S3-compatible service set `STORAGE_DRIVER=s3` with `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` and `S3_FORCE_PATH_STYLE` (see `.env.example`). The bucket must stay private and its CORS rule must allow `PUT` and `GET` from the web origin, with the `Content-Type` header allowed. The S3 driver has not yet been run against a real bucket.

## Phase 4: teleconsultation and e-prescription

- Patient joins a waiting room from a booked appointment (`POST /consultations/join`). The doctor sees waiting patients per clinic and admits them, which opens a video room and creates a visit if needed.
- Video goes through a `VideoProvider` interface. `VIDEO_DRIVER=local` is browser WebRTC with signalling through the API (STUN only). `mock` is for tests. A real vendor plugs in later behind the same interface — never hard-code one.
- E-prescription on a visit: medicine search across the seeded catalog, the doctor's favourites, and recently used remedies; dosage, potency, notes; issue requires the doctor's registration number (set on Account and snapshotted onto the prescription). PDF is generated on the clinic letterhead (`pdf-lib`) and stored via the storage provider. Patient can download; doctor can SMS a link (`WEB_PUBLIC_URL`).
- Issued prescriptions appear on the patient timeline.

| Endpoint | Roles |
| --- | --- |
| `POST /consultations/join` | Patient |
| `GET /consultations/waiting?clinicId=` | Doctor |
| `GET /consultations/:id`, `POST .../admit`, `POST .../end` | Doctor / Patient (as scoped) |
| `GET`, `POST /consultations/:id/signal` | Doctor, Patient (local WebRTC) |
| `GET /consultations/:id/messages` | Doctor, Patient, Admin, Super Admin |
| `POST /consultations/:id/messages` | Doctor, Patient, while the consult is in progress |
| `POST /consultations/:id/files`, `POST .../complete` | Doctor, Patient, while the consult is in progress |
| `GET /medicines/search`, `favourites`, `recent` | Doctor |
| `POST /prescriptions`, `PATCH`, `POST .../issue`, `POST .../sms` | Doctor |
| `GET /prescriptions/:id`, `.../download` | scoped roles including Patient |
| `GET /visits/:visitId/prescriptions`, `GET /records/:recordId/prescriptions` | scoped |
| `PATCH /users/me` | Doctor (registration number) |

## Phase 8: in-consult chat and file sharing

- While a consultation is in progress, the doctor and the patient can send messages. The text is encrypted at rest and is not written to the audit log.
- Either of them can share a PDF or image. The file is stored through the storage provider, linked to the consultation, and also saved on the patient record. Admin and Super Admin can read the thread. Staff cannot. Chat closes when the consultation ends; the history stays readable.

| Endpoint | Roles |
| --- | --- |
| `GET /consultations/:id/messages` | Doctor, Patient, Admin, Super Admin |
| `POST /consultations/:id/messages` | Doctor, Patient |
| `POST /consultations/:id/files`, `POST .../files/:attachmentId/complete` | Doctor, Patient |

## Phase 9: embeddable booking and waiting-room screen

- A clinic with a published schedule has a public booking page at `/embed/:clinicId`. It shows open slots without a login. Booking still requires a patient account: sign in with a code on the page, or register and return there. The existing booking sends the SMS confirmation.
- Clinic settings shows that page, a waiting-room screen link, and an iframe snippet for the clinic's own website.
- The queue estimates the wait from today's finished visits, or from the slot length when none have finished yet. The public screen at `/board/:clinicId` shows token numbers only.

| Endpoint | Roles |
| --- | --- |
| `GET /clinics/:id/public` | public |
| `GET /appointments/public-slots` | public |
| `GET /queue/board/:clinicId` | public |

## Phase 10: patient spreadsheet import

- A doctor, or staff with record editing, uploads an Excel workbook or CSV of existing patients for one clinic. The first row names the columns (`name` and `mobile` are required). Up to 500 rows.
- Invalid rows stay in a validation report. Accepted people are stored for that clinic only. This does not create a login or a password. When that mobile number later registers, the imported row is marked registered and linked to the new record.
- Admin and Super Admin can read the directory and the report. Addresses are encrypted. The audit log records the import, not the names or the file contents.

| Endpoint | Roles |
| --- | --- |
| `GET /clinics/:id/patient-imports/template` | Doctor, Staff, Admin, Super Admin |
| `POST /clinics/:id/patient-imports` | Doctor, Staff with `RECORDS_EDIT` |
| `GET /clinics/:id/patient-imports`, `GET /clinics/:id/patient-imports/:importId` | Doctor, Staff with record access, Admin, Super Admin |
| `GET /clinics/:id/imported-patients` | Doctor, Staff with record access, Admin, Super Admin |

## Phase 5: billing

- Creating an invoice for a booked appointment copies that clinic's consultation fee. One invoice per appointment.
- The desk can record several payments on one invoice (cash, card, UPI). The balance stays due until it reaches zero. A receipt PDF is stored after each payment and can be downloaded by the patient and the clinic.
- Staff can invoice and collect only after the doctor grants `BILLING`. Admin and Super Admin see invoices and the daily collection summary, read-only, and those views are audited.
- Patients see their own invoices and can pay the balance online. Online payment goes through `PaymentProvider`; the only driver is `mock`, which captures immediately. A gateway plugs in behind the same interface later.

| Endpoint | Roles |
| --- | --- |
| `POST /invoices` | Doctor, Staff with `BILLING` |
| `GET /invoices`, `GET /invoices/:id` | scoped, including Patient |
| `POST /invoices/:id/payments` | Doctor, Staff with `BILLING` |
| `POST /invoices/:id/pay-online` | Patient |
| `GET /invoices/:id/receipt` | scoped |
| `GET /billing/collections?clinicId=&date=` | Doctor, Staff with `BILLING`, Admin, Super Admin |

## Phase 6: reports and platform admin

- A doctor's home page shows a clinic report for a date range: visits, money collected, attended appointments, no-shows (booked, start time passed, no visit), cancellations, new and returning patients, and patients with no visit in 90 days and no future booking.
- Admin and Super Admin see the same clinic report for any clinic, plus a platform report: clinics, doctors, users by role, and users active in the last 30 days. Those views are audited.
- Both reports download as an Excel spreadsheet. "Email this report" sends it to the owning doctor through `EmailProvider` (mock only). Once a day the API emails each clinic yesterday's report; a second run the same day does not send again.
- Admin can switch appointments, queue, records, video consult, and billing off per clinic. Doctor, staff, and patients are then blocked from that area. Admin and Super Admin are not. A monthly SMS quota (empty means unlimited) stops appointment and prescription texts when it is used up. Sign-in codes are not counted.

| Endpoint | Roles |
| --- | --- |
| `GET /reports/clinic`, `GET .../export` | Doctor, Admin, Super Admin |
| `POST /reports/clinic/email` | Doctor, Admin, Super Admin |
| `GET /reports/platform`, `GET .../export` | Admin, Super Admin |
| `PUT /clinics/:id/plan` | Admin, Super Admin |

## Phase 7: hardening and release

- Auth routes are rate limited more tightly than the rest of the API: login 10/minute, OTP send 5/minute, registration and password reset 5/minute, token refresh 30/minute. Other routes share a limit of 60/minute. Health checks are not counted. OpenAPI is served in development only.
- `node scripts/backup.mjs` writes a Postgres dump. `CONFIRM_RESTORE=yes node scripts/restore.mjs <file>` restores one. Schedule the backup several times a day.
- The owning doctor, an admin, or a super admin can download one clinic as JSON from clinic settings (`GET /clinics/:id/export`). Notes are readable in that file. Passwords and sign-in codes are not included. The download is audited.
- The security checklist is `docs/security-checklist.md`. How to deploy, back up, and restore is `docs/deployment.md`.
- Playwright covers clinic onboarding, patient registration, OTP sign-in, booking, consultation, prescription, and billing. It uses the local test database, not Supabase.

| Endpoint | Roles |
| --- | --- |
| `GET /clinics/:id/export` | owning Doctor, Admin, Super Admin |

## Temporary host on Render

The repo includes [`render.yaml`](render.yaml) for a free-tier demo (API + web + Postgres).

1. Push `main` to GitHub.
2. Open [Render Blueprints](https://dashboard.render.com/blueprints/new), connect `MuklesurAdil/tirh_eClinic`, and apply the Blueprint.
3. Wait for both services to finish building. URLs look like:
   - Web: `https://tirh-eclinic-web.onrender.com`
   - API: `https://tirh-eclinic-api.onrender.com`
4. Sign in with the seed accounts below. With `OTP_DEBUG=true`, OTP responses include `devOtp`.

Free services sleep after idle time; the first hit after sleep can take about a minute. Free Postgres expires after 30 days. This demo uses local file storage — not for real patient data.

## Run locally

```bash
cp .env.example .env
npm install
docker compose up -d postgres
npm run db:migrate
npm run build -w @eclinic/shared
npm run seed
npm run dev
```

Web: http://localhost:3000  
API: http://localhost:3001  
OpenAPI: http://localhost:3001/docs

`docker compose up` also builds and starts the API and web containers. The browser calls the API at `http://localhost:3001`.

The API reads `DATABASE_URL` from `.env`. On this machine that is the Eclinic Supabase project (`elewtnravxythfrofyvt`), reached through the session pooler. Supabase names the Postgres database `postgres`. OTP codes are stored hashed in that database. Tests still use the local `eclinic_test` database and do not write to Supabase.

## Local seed accounts

These passwords are for local development only. Doctor and staff accounts must change the temporary password at first sign-in.

| Role | Sign in | Password |
| --- | --- | --- |
| Super Admin | super.admin@gmail.com | Super@123 |
| Admin | admin@gmail.com | Admin@123 |
| Doctor (Kolkata and Howrah, can create staff) | anita.sen@tirh.local | DoctorTemp!234 |
| Doctor (Delhi) | rahul.das@tirh.local | DoctorTemp!234 |
| Staff (Kolkata only) | riya.nandi@tirh.local | StaffTemp!234 |
| Patient | +919810000001 | PatientPass!234 |
| Patient | +919810000002 | PatientPass!234 |
| Patient | +919810000003 | PatientPass!234 |

With `OTP_DEBUG=true`, registration and OTP sign-in include a `devOtp` field in the API response so the flow can be tried without an SMS vendor. That flag is rejected in production.

## Tests

```bash
npm test
```

The test command uses Postgres on port 5432 when it is already running. Otherwise it starts Postgres with Docker Compose, migrates `eclinic_test`, and runs the API unit and end-to-end tests.

```bash
npm run test:browser
```

That resets `eclinic_test`, seeds it, and runs the Playwright flows on ports 3100 and 3101.
