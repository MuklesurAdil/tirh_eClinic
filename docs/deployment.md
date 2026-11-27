# Deployment

The API holds the business rules. The web app is a Next.js client of that API. SMS, video, payment, and email stay behind provider interfaces. Production uses the mock or local driver only until a vendor is chosen.

## What you need

- Node.js 20 or newer
- Postgres 16
- An S3-compatible bucket (private)
- The PostgreSQL client tools (`pg_dump` and `pg_restore`) on the machine that runs backups

Copy `.env.example` to `.env` and set:

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Postgres connection string. Supabase uses the name `postgres`. |
| `JWT_ACCESS_SECRET`, `OTP_PEPPER` | Long random strings. The API refuses values that contain `dev-only`. |
| `ENCRYPTION_KEY` | 64 hex characters. The API refuses the sample key. |
| `CORS_ORIGIN`, `WEB_PUBLIC_URL` | The public web origin, `https://...` |
| `API_PUBLIC_URL` | The public API origin |
| `STORAGE_DRIVER` | `s3`, plus `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` |
| `OTP_DEBUG` | Unset. The API will not start in production if this is `true`. |
| `VIDEO_DRIVER` | `mock` until a video vendor is plugged in |

## Release steps

```bash
npm install
npm run build
npm run db:migrate
```

Do not run the seed against production unless you mean to create the first Super Admin. The seed refuses `NODE_ENV=production` unless `SEED_ALLOW=true`.

Start the API with `npm run start -w @eclinic/api` and the web app with `npm run start -w @eclinic/web`. `docker compose up` runs Postgres, the API, and the web app together for a single machine. Point `DATABASE_URL` at the Compose Postgres only for that setup. The browser calls the API at `API_PUBLIC_URL` / `NEXT_PUBLIC_API_URL`.

OpenAPI (`/docs`) is available in development. It is not mounted in production.

Put TLS in front of both processes. The API returns 403 when a production request arrives without `X-Forwarded-Proto: https`.

## Backups

`node scripts/backup.mjs` writes a custom-format dump to `backups/`, using `DATABASE_URL`. Run it several times a day from cron or the platform scheduler. Keep the dumps somewhere other than the database server.

Restore onto a database you are willing to replace:

```bash
CONFIRM_RESTORE=yes node scripts/restore.mjs backups/eclinic-YYYYMMDDTHHMMSSZ.dump
```

The script stops unless `CONFIRM_RESTORE=yes`. Practice this on a copy before you need it.

## Leaving clinic data

The owning doctor, an admin, or a super admin can download one clinic from its settings page (`GET /clinics/:id/export`). The file is JSON: profile, staff names, patients seen at that clinic, visits, prescriptions, invoices, and file metadata. Passwords, OTP codes, and session tokens are not included. File bytes stay in the bucket under the storage keys listed in the file.

## Checks

```bash
npm test
npm run test:browser
```

`npm test` is the API suite against local `eclinic_test`. `npm run test:browser` resets that same database, seeds it, and runs Playwright against a web app on port 3100 and an API on port 3101. It does not use the Supabase database.
