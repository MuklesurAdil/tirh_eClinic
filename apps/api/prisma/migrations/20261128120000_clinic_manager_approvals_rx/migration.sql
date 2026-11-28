-- CreateEnum
CREATE TYPE "AccountApproval" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PrescriptionFormat" AS ENUM ('CLASSIC', 'COMPACT', 'LETTERHEAD');

-- AlterTable users
ALTER TABLE "users" ADD COLUMN "approvalStatus" "AccountApproval" NOT NULL DEFAULT 'APPROVED';
ALTER TABLE "users" ADD COLUMN "isClinicManager" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable clinics: make owner optional, add contact + manager + share
ALTER TABLE "clinics" DROP CONSTRAINT "clinics_ownerId_fkey";
ALTER TABLE "clinics" ALTER COLUMN "ownerId" DROP NOT NULL;
ALTER TABLE "clinics" ADD COLUMN "managerId" TEXT;
ALTER TABLE "clinics" ADD COLUMN "email" TEXT;
ALTER TABLE "clinics" ADD COLUMN "phone" TEXT;
ALTER TABLE "clinics" ADD COLUMN "sharePrescriptions" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "clinics_managerId_key" ON "clinics"("managerId");

CREATE INDEX "users_approvalStatus_idx" ON "users"("approvalStatus");

-- CreateTable prescription_templates
CREATE TABLE "prescription_templates" (
    "id" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "format" "PrescriptionFormat" NOT NULL DEFAULT 'CLASSIC',
    "headerText" TEXT,
    "footerText" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prescription_templates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "prescription_templates_doctorId_idx" ON "prescription_templates"("doctorId");

ALTER TABLE "prescription_templates" ADD CONSTRAINT "prescription_templates_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable prescriptions
ALTER TABLE "prescriptions" ADD COLUMN "templateId" TEXT;
CREATE INDEX "prescriptions_templateId_idx" ON "prescriptions"("templateId");
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "prescription_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
