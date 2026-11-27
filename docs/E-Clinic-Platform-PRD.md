# E-Clinic Platform – Product Requirements Document

Nov 9, 2026 · @Muklesur

## 1. Overview

The E-Clinic platform is a multi-role web and mobile system that lets a clinic owner run appointments, consultations, prescriptions and patient records online, and lets patients reach a doctor from home. It is a role-based, multi-tenant product: each clinic (tenant) is owned by a doctor, managed by an Admin, and staffed by users the doctor creates.

**Background.** The Institute of Real Homoeopathy (TIRH) offers Real Homoeopathy treatment and runs e-Learning, e-Consultancy and an e-Clinic programme ("Aragya Vaban") to reach patients remotely. Its site cites 40+ years of experience, 9,500+ patients and a 45+ member team, and links to an e-Clinic management app. This PRD defines the product requirements for that e-Clinic platform.

**Vision.** One platform where any doctor or clinic can be onboarded in minutes and any patient can book, consult and follow up using only a mobile number.

**Goals**

- Onboard a new clinic and doctor in under 10 minutes, with no engineering help.
- Give each role only the access it needs, with permissions the Admin controls.
- Let patients self-register and log in with a mobile number.
- Replace paper records with a complete digital patient history and e-prescription.

**Non-goals (v1).** Hospital in-patient management, insurance claims processing and a medicine e-commerce marketplace.

## 2. Reference analysis

Two reference products shaped the scope: [Doctosmart](https://doctosmart.com/index.html), a commercial clinic management suite, and [eSanjeevani](https://esanjeevani.mohfw.gov.in/#/), the Government of India teleconsultation service. The eSanjeevani site blocked automated access, so its flow below comes from public descriptions of the service, not from the app itself.

| Area | Doctosmart | eSanjeevani | Decision for E-Clinic |
| --- | --- | --- | --- |
| Appointments | Per-doctor calendars, recurring and group bookings, 24/7 online booking, waitlist | Token and queue management | Adopt per-doctor calendar plus queue token |
| Patient access | Patient database, import from Excel | Mobile number + OTP registration, family members under one number | Mobile-number registration, add dependents |
| Consultation | Telemedicine module | Free audio/video consult, doctor assigned from queue | In-app video/audio consult |
| Prescription | One-click e-prescription, favourite medicines, SMS and print | E-prescription sent by SMS, downloadable from profile | Adopt, plus PDF download |
| Records | EMR with attached reports, x-rays, consent forms | Patient uploads health records before consult | Adopt both directions |
| Billing and stock | Invoicing, part payments, pharmacy and inventory, lab tracking | Not in scope (free service) | Billing in v1; pharmacy and lab in v2 |
| Communication | WhatsApp and SMS reminders | SMS notifications | SMS first, WhatsApp in v2 |
| Security | 256-bit encryption, two-factor login, HIPAA claims | Government-hosted | Encryption, audit log, optional 2FA |

## 3. Users and roles

Five roles can sign in. Account creation follows a strict chain: the Super Admin and Admin create Doctors; a Doctor creates Staff, but only when an Admin or Super Admin has granted that permission; Patients register themselves.

| Role | Who they are | Created by | Main responsibility |
| --- | --- | --- | --- |
| Super Admin | Platform owner | Seeded at deployment | Manage the whole platform, all clinics and all Admins |
| Admin | Global operator who can see all clinics' data | Super Admin | Manage all doctors, clinics and permissions across the platform |
| Doctor (clinic owner) | Practitioner who owns an e-clinic | Super Admin or Admin | Run the clinic: consult, prescribe, manage own staff if permitted |
| Staff | Receptionist, assistant, pharmacist, billing | Doctor, only if permission is granted | Perform the tasks the Doctor delegates |
| Patient | Person seeking care | Self-registration | Book, consult, view records and prescriptions |

**Account-creation rules**

1. Super Admin can create Doctor (clinic owner) users and Admin users.
2. Admin can also create Doctor users.
3. A Doctor can create Staff users only if the Super Admin or Admin has enabled the "Create staff" permission for that Doctor. Without it, the option is hidden and the API rejects the request.
4. A Doctor can own more than one clinic; each Staff user is assigned to one clinic of the creating Doctor and cannot see any other clinic's data.
5. Patients are never created by others in v1; they self-register (see section 5).

## 4. Permission matrix

Full = create, view, edit, delete. Own = only records the user owns or that belong to their clinic. "Granted" = available only when an Admin or Super Admin enables it for that Doctor.

| Module | Super Admin | Admin | Doctor | Staff | Patient |
| --- | --- | --- | --- | --- | --- |
| Admin users | Full | None | None | None | None |
| Doctor users / clinics | Full | Full | Own profile | None | View only |
| Staff users | Full | Full | Granted | None | None |
| Role and permission settings | Full | Full (all clinics) | None | None | None |
| Appointments | View all | View all | Own clinic | Own clinic (as delegated) | Own bookings |
| Patient records (EMR) | View all clinics (logged) | View all clinics (logged) | Own patients | View or edit as delegated | Own record |
| Consultations | None | None | Own | Schedule and assist | Join own |
| Prescriptions | None | None | Create, edit own | View, print | View, download own |
| Billing and invoices | Reports | Reports | Own clinic | Create, collect as delegated | Own invoices |
| Platform reports and analytics | Full | Full (all clinics) | Own clinic | None | None |
| Audit log | Full | Full (all clinics) | Own clinic | None | None |

Clinical data (EMR, consultations, prescriptions) is visible to Super Admin and Admin across all clinics, read-only, and every view is written to the audit log because it is sensitive health information. Admin is one global role, not scoped to a group of clinics.

## 5. Authentication and registration

Once a patient registers, they can log in with their mobile number and password, or with their mobile number and an OTP sent by SMS.

**Patient registration**

1. Patient enters a mobile number and requests an OTP.
2. Patient verifies the OTP, which proves ownership of the number.
3. Patient sets a password and fills the profile: name, age or date of birth, gender, and optional email and address.
4. The system creates the account with the mobile number as the unique login ID and sends a confirmation SMS.

**Patient login**

| Method | Steps | Notes |
| --- | --- | --- |
| Mobile number + password | Enter number and password | Default method; lock after 5 failed attempts |
| Mobile number + OTP | Enter number, request OTP, enter OTP | OTP valid 5 minutes, max 3 resends per hour |
| Forgot password | Verify by OTP, then set new password | Invalidates other active sessions |

**Rules**

- One mobile number maps to one patient account. Family members are added as dependents under that account, each with a separate record, as eSanjeevani does.
- Passwords: minimum 8 characters, stored hashed with a salted algorithm such as bcrypt or Argon2, never in plain text.
- Sessions use short-lived tokens with refresh; idle timeout of 15 minutes for staff and doctors.

**Doctor, Staff and Admin login.** These accounts are created by an authorised user, so they have no self-registration. The creator sets a username (email or mobile) and a temporary password; the user must change it at first login. Optional OTP-based second factor can be enabled per clinic.

**Open point.** Confirm whether Doctors, Staff and Admins also need mobile-number OTP login, or only username and password.

## 6. Functional requirements

Priority: P0 = launch blocker, P1 = needed soon after launch, P2 = later.

| ID | Module | Requirement | Roles | Priority |
| --- | --- | --- | --- | --- |
| FR-01 | User management | Super Admin creates Admin and Doctor users; Admin creates Doctor users | Super Admin, Admin | P0 |
| FR-02 | User management | Doctor creates, edits and deactivates Staff users when the permission is granted | Doctor | P0 |
| FR-03 | User management | Admin or Super Admin can grant or revoke the "Create staff" permission per Doctor | Super Admin, Admin | P0 |
| FR-04 | User management | Staff-level permissions (appointments, billing, records) configurable by the Doctor | Doctor | P1 |
| FR-05 | Clinic setup | Clinic profile: name, address, specialities, timings, fees, logo | Doctor, Admin | P0 |
| FR-06 | Auth | Patient self-registration, password login and OTP login as in section 5 | Patient | P0 |
| FR-07 | Appointments | Per-doctor calendar, slot booking, reschedule, cancel, queue token | Patient, Staff, Doctor | P0 |
| FR-08 | Appointments | SMS reminders and booking confirmation | System | P0 |
| FR-09 | Appointments | Waitlist that refills cancelled slots | System | P2 |
| FR-10 | Teleconsultation | Audio and video consult inside the app, with a waiting room | Doctor, Patient | P0 |
| FR-11 | Teleconsultation | In-consult chat and file sharing | Doctor, Patient | P1 |
| FR-12 | Patient records | Profile, case history, visit notes, vitals, allergies, plus homoeopathy-specific case-taking forms as configurable templates | Doctor, Staff | P0 |
| FR-13 | Patient records | Patient uploads reports and old prescriptions before a consult | Patient | P0 |
| FR-14 | Patient records | Dependents (family members) under one patient account | Patient | P1 |
| FR-15 | Prescription | Create e-prescription with favourite medicines and templates; download PDF; send by SMS | Doctor | P0 |
| FR-16 | Billing | Doctor sets a fixed consultation fee in Settings (per clinic); billing applies it automatically; invoice, part payment, receipt | Staff, Doctor | P0 |
| FR-17 | Billing | Online payment gateway for patients | Patient | P1 |
| FR-18 | Reports | Clinic dashboard: visits, revenue, no-shows, new vs returning patients | Doctor | P1 |
| FR-19 | Reports | Platform dashboard: clinics, doctors, active users | Super Admin, Admin | P1 |
| FR-20 | Pharmacy and lab | Medicine stock, lab orders and results | Staff, Doctor | P2 |
| FR-21 | Communication | WhatsApp reminders and email campaigns | System | P2 |
| FR-22 | Audit | Log every login, record view, create, edit and delete with user and time | System | P0 |
| FR-23 | Localisation | English plus at least one regional language (for example Bengali or Hindi) | All | P1 |

### 6.1 Additional requirements taken from Doctosmart

These come from the [Doctosmart home page](https://doctosmart.com/index.html) and public listings of the product on [Capterra](https://www.capterra.com/p/198216/Clinic-Management-Software/) and [SpotSaaS](https://www.spotsaas.com/product/doctosmart/pricing). Its individual feature pages could not be opened, so detail below is limited to what those pages state. Requirements already covered in the table above (waitlist, e-prescription, part payment, SMS reminders, audit) are not repeated.

| ID | Module | Requirement | Priority |
| --- | --- | --- | --- |
| FR-24 | Appointments | Group, recurring and package appointments, in addition to one-to-one bookings | P2 |
| FR-25 | Appointments | Online booking form that a clinic can embed on its own website, with SMS confirmation | P1 |
| FR-26 | Appointments | Smart queue: live token order, estimated wait time and doctor-side "next patient" view | P1 |
| FR-27 | Patient records | Bulk import of existing patients from an Excel file, with a validation report for rejected rows | P1 |
| FR-28 | Patient records | Attach imaging, photographs, x-rays, referrals and signed consent forms to a visit | P0 |
| FR-29 | Patient records | Full patient history timeline: all visits, notes, prescriptions and attachments in one view | P0 |
| FR-30 | EMR | Treatment-plan and visit templates per speciality; doctors can copy and customise them | P1 |
| FR-31 | Prescription | Doctor's own favourite medicine list, plus recently used medicines, selectable by trade or generic name | P1 |
| FR-32 | Prescription | Print prescription on the clinic's letterhead | P1 |
| FR-33 | Billing | Multiple payment modes in one invoice (cash, card, UPI) with the balance tracked as due | P0 |
| FR-34 | Billing | Expense tracking for the clinic, with categories and monthly totals | P2 |
| FR-35 | Reports | Income by doctor, appointment type and period; no-shows vs attended; inactive patients | P1 |
| FR-36 | Reports | Export any report to Excel; schedule reports to be emailed daily, weekly or monthly | P1 |
| FR-37 | Pharmacy | Prescription reaches the clinic pharmacy in real time; the pharmacist bills it and stock reduces automatically | P2 |
| FR-38 | Pharmacy | Supplier records, purchase order, goods receipt note and stock adjustment | P2 |
| FR-39 | Lab | Lab orders from the patient record, sample barcode labels, collection agent assignment and result entry | P2 |
| FR-40 | Communication | Reusable message templates for reminders, billing and promotions; email campaigns and feedback surveys | P2 |
| FR-41 | Plans and modules | Admin can switch modules on or off per clinic and set limits such as SMS quota, supporting Simple and Standard style plans | P1 |
| FR-42 | Security | Optional two-factor login by SMS OTP; automatic cloud backups several times a day | P1 |
| FR-43 | Data export | A clinic can export its own data when it leaves the platform | P1 |

**Considered and left out for now:** voice assistant, social-media promotion integration, offline desktop edition and insurance management. Each can be reopened if the clinic owners ask for it.

## 7. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Security | Role-based access control enforced on the server; HTTPS everywhere; data encrypted at rest and in transit; protection against OWASP Top 10 |
| Privacy and compliance | Comply with India's Digital Personal Data Protection Act 2023; patient consent captured at registration; follow the Telemedicine Practice Guidelines for consults and prescriptions; confirm with legal counsel before launch |
| Data isolation | Strict per-clinic separation; a Doctor or Staff user can never query another clinic's data |
| Availability | 99.5% monthly uptime target; daily backups with a tested restore |
| Performance | Pages load in under 3 seconds on a 4G connection; video consult works on 2 Mbps |
| Scalability | Support 500 clinics and 50,000 patients in year one without redesign |
| Platforms | Both web and mobile are required. Launch with a responsive web app for all roles; Android and iOS apps for Patients and Doctors follow in phase 2, on the same backend and APIs |
| Accessibility | Readable on low-end phones; large touch targets; multilingual labels |
| Auditability | Immutable audit log retained for at least 3 years |
| Observability | Central logging, error alerts and OTP delivery monitoring |

## 8. Key user flows

**Onboarding a clinic**

1. Super Admin or Admin creates the Doctor (clinic owner) user and the clinic profile.
2. The Doctor receives login details by SMS or email and sets a new password.
3. Admin decides whether to grant the "Create staff" permission.
4. If granted, the Doctor creates Staff users and assigns their permissions.

**Patient consultation**

1. Patient registers or logs in with mobile number.
2. Patient picks a clinic and doctor, chooses a slot, and uploads any reports.
3. System confirms by SMS and reminds before the slot.
4. At the time, patient joins the waiting room; the Doctor starts the audio or video consult.
5. Doctor records notes and issues the e-prescription.
6. Patient downloads the prescription; Staff or the system creates the invoice.
7. Follow-up reminder is sent if the Doctor set one.

**In-clinic visit.** Staff books or checks in a walk-in patient, assigns a queue token, and records vitals; the Doctor then consults and prescribes as above.

## 9. Roadmap, metrics, risks and open questions

**Phases.** Timelines are proposals to confirm with the delivery team.

| Phase | Scope | Exit gate |
| --- | --- | --- |
| 1. MVP | Web app for all roles: roles and permissions, multi-clinic setup, patient registration and login, appointments, EMR basics, e-prescription, billing, audit log (all P0) | One pilot clinic runs a full week end to end |
| 2. Growth | Video consult polish, dependents, payment gateway, dashboards, regional language, mobile apps (P1) | 20 clinics live; patient app rated 4+ |
| 3. Scale | Pharmacy, lab, WhatsApp, waitlist, analytics (P2) | 100 clinics live |

**Success metrics**

- Time to onboard a clinic under 10 minutes.
- Patient registration completion above 80% of those who start.
- Consultation no-show rate below 15%.
- Prescription issued digitally in over 90% of consultations.
- Zero cross-clinic data access incidents.

**Risks**

| Risk | Mitigation |
| --- | --- |
| Health data breach | Encryption, server-side RBAC, audit log, penetration test before launch |
| SMS OTP cost or delivery failure | Two SMS providers; rate limits; fallback to password login |
| Weak patient internet for video | Audio-only fallback; adaptive bitrate |
| Regulatory change for telemedicine | Legal review each phase; configurable consent and prescription rules |

**Decisions confirmed 9 Nov 2026**

- Admin is one global role with visibility of all clinics' data.
- One Doctor can own more than one clinic.
- Web launches first; mobile apps for Patients and Doctors follow, and both are required.
- Doctors set the consultation fee in their Settings; billing applies a fixed fee.
- The EMR includes homoeopathy-specific case-taking forms.
- SMS, video and payment vendors will be decided later.

**Open questions**

- [ ] Should Admin be one global role, or scoped to a group of clinics?
- [ ] Can one Doctor own more than one clinic?
- [ ] Is the patient app needed at launch, or is mobile web enough?
- [ ] Which consultation fee and payment model applies: free, fixed, or doctor-defined?
- [ ] Does TIRH need homoeopathy-specific case-taking forms in the EMR?
- [ ] Which SMS, video and payment vendors are preferred?

**Sources:** [TIRH home](https://tirh.org/), [TIRH e-Clinic](https://tirh.org/eClinic/), [Doctosmart](https://doctosmart.com/index.html), [eSanjeevani registration guide](https://www.freepressjournal.in/health/know-your-rights-the-esanjeevani-opd-and-how-to-avail-of-the-facility), [eSanjeevani working paper (Columbia CSD)](https://csd.columbia.edu/sites/default/files/content/docs/ICT%20India/Papers/ICT_India_Working_Paper_53.pdf).
