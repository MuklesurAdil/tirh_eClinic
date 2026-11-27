-- CreateEnum
CREATE TYPE "RecordKind" AS ENUM ('SELF', 'DEPENDENT');

-- CreateEnum
CREATE TYPE "Relationship" AS ENUM ('SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'OTHER');

-- CreateEnum
CREATE TYPE "AllergySeverity" AS ENUM ('MILD', 'MODERATE', 'SEVERE');

-- CreateEnum
CREATE TYPE "AttachmentKind" AS ENUM ('REPORT', 'PRESCRIPTION', 'XRAY', 'IMAGE', 'REFERRAL', 'CONSENT', 'OTHER');

-- CreateEnum
CREATE TYPE "AttachmentStatus" AS ENUM ('PENDING', 'READY');

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "recordId" TEXT;

-- CreateTable
CREATE TABLE "patient_records" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "kind" "RecordKind" NOT NULL,
    "name" TEXT,
    "dateOfBirth" DATE,
    "gender" "Gender",
    "relationship" "Relationship",
    "bloodGroup" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visits" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "visitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "chiefComplaintEncrypted" TEXT,
    "notesEncrypted" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vitals" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "visitId" TEXT,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "heightCm" DOUBLE PRECISION,
    "weightKg" DOUBLE PRECISION,
    "temperatureC" DOUBLE PRECISION,
    "pulseBpm" INTEGER,
    "systolic" INTEGER,
    "diastolic" INTEGER,
    "spo2" INTEGER,
    "respiratoryRate" INTEGER,

    CONSTRAINT "vitals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allergies" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "substanceEncrypted" TEXT NOT NULL,
    "reactionEncrypted" TEXT,
    "severity" "AllergySeverity" NOT NULL,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "allergies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "visitId" TEXT,
    "kind" "AttachmentKind" NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "status" "AttachmentStatus" NOT NULL DEFAULT 'PENDING',
    "uploadedById" TEXT NOT NULL,
    "uploadedByRole" "RoleName" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readyAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_form_templates" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "case_form_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_form_template_versions" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "schema" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_form_template_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_form_submissions" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "answersEncrypted" TEXT NOT NULL,
    "submittedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "case_form_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "patient_records_accountId_idx" ON "patient_records"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "visits_appointmentId_key" ON "visits"("appointmentId");

-- CreateIndex
CREATE INDEX "visits_recordId_visitedAt_idx" ON "visits"("recordId", "visitedAt");

-- CreateIndex
CREATE INDEX "visits_clinicId_visitedAt_idx" ON "visits"("clinicId", "visitedAt");

-- CreateIndex
CREATE INDEX "vitals_recordId_recordedAt_idx" ON "vitals"("recordId", "recordedAt");

-- CreateIndex
CREATE INDEX "vitals_clinicId_idx" ON "vitals"("clinicId");

-- CreateIndex
CREATE INDEX "allergies_recordId_createdAt_idx" ON "allergies"("recordId", "createdAt");

-- CreateIndex
CREATE INDEX "allergies_clinicId_idx" ON "allergies"("clinicId");

-- CreateIndex
CREATE UNIQUE INDEX "attachments_storageKey_key" ON "attachments"("storageKey");

-- CreateIndex
CREATE INDEX "attachments_recordId_createdAt_idx" ON "attachments"("recordId", "createdAt");

-- CreateIndex
CREATE INDEX "attachments_clinicId_idx" ON "attachments"("clinicId");

-- CreateIndex
CREATE UNIQUE INDEX "case_form_templates_clinicId_name_key" ON "case_form_templates"("clinicId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "case_form_template_versions_templateId_version_key" ON "case_form_template_versions"("templateId", "version");

-- CreateIndex
CREATE INDEX "case_form_submissions_recordId_createdAt_idx" ON "case_form_submissions"("recordId", "createdAt");

-- CreateIndex
CREATE INDEX "case_form_submissions_clinicId_idx" ON "case_form_submissions"("clinicId");

-- CreateIndex
CREATE UNIQUE INDEX "case_form_submissions_visitId_templateId_key" ON "case_form_submissions"("visitId", "templateId");

-- CreateIndex
CREATE INDEX "appointments_recordId_startsAt_idx" ON "appointments"("recordId", "startsAt");

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "patient_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_records" ADD CONSTRAINT "patient_records_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "patient_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vitals" ADD CONSTRAINT "vitals_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vitals" ADD CONSTRAINT "vitals_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "patient_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vitals" ADD CONSTRAINT "vitals_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vitals" ADD CONSTRAINT "vitals_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "patient_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "patient_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_form_templates" ADD CONSTRAINT "case_form_templates_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_form_templates" ADD CONSTRAINT "case_form_templates_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_form_template_versions" ADD CONSTRAINT "case_form_template_versions_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "case_form_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_form_submissions" ADD CONSTRAINT "case_form_submissions_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_form_submissions" ADD CONSTRAINT "case_form_submissions_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_form_submissions" ADD CONSTRAINT "case_form_submissions_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "patient_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_form_submissions" ADD CONSTRAINT "case_form_submissions_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "case_form_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_form_submissions" ADD CONSTRAINT "case_form_submissions_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "case_form_template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_form_submissions" ADD CONSTRAINT "case_form_submissions_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written constraints and backfill.

-- A patient account has exactly one self record.
CREATE UNIQUE INDEX "patient_records_account_self_key"
  ON "patient_records"("accountId") WHERE "kind" = 'SELF';

-- Dependents carry their own identity; the self record reads it from the account.
ALTER TABLE "patient_records" ADD CONSTRAINT "patient_records_dependent_check"
  CHECK ("kind" = 'SELF' OR ("name" IS NOT NULL AND "dateOfBirth" IS NOT NULL AND "gender" IS NOT NULL AND "relationship" IS NOT NULL));

ALTER TABLE "vitals" ADD CONSTRAINT "vitals_any_reading_check"
  CHECK (num_nonnulls("heightCm", "weightKg", "temperatureC", "pulseBpm", "systolic", "diastolic", "spo2", "respiratoryRate") > 0);

ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_check"
  CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 10485760);

ALTER TABLE "case_form_templates" ADD CONSTRAINT "case_form_templates_version_check"
  CHECK ("currentVersion" >= 1);

-- Existing patients get a self record, and their appointments point at it.
INSERT INTO "patient_records" ("id", "accountId", "kind", "createdAt", "updatedAt")
SELECT 'rec' || replace(gen_random_uuid()::text, '-', ''), u."id", 'SELF', now(), now()
FROM "users" u
JOIN "roles" r ON r."id" = u."roleId"
WHERE r."name" = 'PATIENT';

UPDATE "appointments" a
SET "recordId" = pr."id"
FROM "patient_records" pr
WHERE pr."accountId" = a."patientId" AND pr."kind" = 'SELF' AND a."recordId" IS NULL;
