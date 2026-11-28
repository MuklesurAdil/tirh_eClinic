import { execSync } from 'child_process';
import { Client } from 'pg';

const databaseUrl = 'postgresql://eclinic:eclinic@localhost:5432/eclinic_test';

const wipe = `TRUNCATE TABLE audit_logs, consents, sessions, user_permissions, queue_tokens, prescription_items, prescriptions, prescription_templates, doctor_favourite_medicines, medicine_catalog, consultation_messages, consultations, case_form_submissions, case_form_template_versions, case_form_templates, attachments, vitals, allergies, visits, payments, invoices, appointments, patient_import_rows, patient_imports, imported_patients, patient_records, doctor_availability, clinic_members, clinics, users, otp_challenges RESTART IDENTITY CASCADE`;

export default async function globalSetup() {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  await client.query(wipe);
  await client.end();
  execSync('npm run seed -w @eclinic/api', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: 'development' },
  });
}
