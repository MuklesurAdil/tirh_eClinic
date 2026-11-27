# Security checklist (OWASP Top 10)

Reviewed against the 2021 Top 10. This is the release check for the API and web app. It is not a penetration test.

| Risk | What the app does |
| --- | --- |
| Broken access control | One permission map and one guard. Every clinical and billing query is limited to the caller's clinics. Staff get records or billing only when a doctor delegates it. A missing row in another clinic is reported as not found. Admin reads are written to the audit log. |
| Cryptographic failures | Passwords use Argon2. Refresh tokens and OTP codes are stored hashed. Clinical notes, allergies, and case-form answers use AES-256-GCM. Production refuses the development encryption key and the local file store. The refresh cookie is `Secure` in production, and the API rejects plain HTTP there. |
| Injection | Queries go through Prisma. Every endpoint validates input with zod. The audit log and error responses do not include passwords, OTP codes, tokens, or note text. |
| Insecure design | Five roles, with Super Admin created only by the seed script. Patients register themselves. A clinic module that is switched off is blocked for doctor, staff, and patient. Invoices lock the row while a payment is recorded. |
| Security misconfiguration | Helmet is on, `X-Powered-By` is off, and the browser sends `nosniff`, a referrer policy, and frame denial. OpenAPI is served only in development. `OTP_DEBUG` and `STORAGE_DRIVER=local` are rejected in production. CORS allows only the configured web origins. |
| Vulnerable components | Run `npm audit` before a release and upgrade anything that affects the API, auth, or file upload path. Do not add a vendor SDK for SMS, video, payment, or email until one is chosen. |
| Identification and authentication failures | Access tokens last 15 minutes. Refresh tokens rotate. Five failed passwords lock the account for 15 minutes. OTP is 6 digits, lasts 5 minutes, and allows 3 sends an hour. Login is limited to 10 requests a minute, OTP sends to 5, registration and password reset to 5, and the rest of the API to 60. Doctor, staff, and admin must replace a temporary password, and those sessions idle out after 15 minutes. |
| Software and data integrity failures | Case-form answers stay tied to the template version they were written on. Prescriptions snapshot the doctor's registration number. The consultation fee is copied onto the invoice. The audit log is append-only. |
| Security logging and monitoring failures | Login, logout, create, update, delete, and every view of a patient record are audited with who, what, clinic, when, and IP. Unhandled errors are logged as a name and message, and the client receives a generic 500. |
| Server-side request forgery | The API does not fetch a URL supplied by the user. Logo links are stored and shown. File download uses a signed URL from the storage provider. |

## Before production

- Replace `JWT_ACCESS_SECRET`, `OTP_PEPPER`, and `ENCRYPTION_KEY`.
- Set `NODE_ENV=production`, `STORAGE_DRIVER=s3`, and leave `OTP_DEBUG` unset.
- Put TLS in front of the API and the web app.
- Schedule `node scripts/backup.mjs` several times a day and try a restore on a copy.
- Confirm the bucket is private and its CORS rule allows only the web origin.
