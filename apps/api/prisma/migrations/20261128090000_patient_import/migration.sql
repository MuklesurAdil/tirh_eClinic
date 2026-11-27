-- CreateEnum
CREATE TYPE "ImportRowStatus" AS ENUM ('ACCEPTED', 'REJECTED');

-- CreateTable
CREATE TABLE "patient_imports" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "accepted" INTEGER NOT NULL,
    "rejected" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imported_patients" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "email" TEXT,
    "dateOfBirth" DATE,
    "ageYears" INTEGER,
    "gender" "Gender",
    "addressEncrypted" TEXT,
    "createdById" TEXT NOT NULL,
    "linkedUserId" TEXT,
    "linkedRecordId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "imported_patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_import_rows" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "status" "ImportRowStatus" NOT NULL,
    "errors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "name" TEXT,
    "mobile" TEXT,
    "importedPatientId" TEXT,

    CONSTRAINT "patient_import_rows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "patient_imports_clinicId_createdAt_idx" ON "patient_imports"("clinicId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "imported_patients_clinicId_mobile_key" ON "imported_patients"("clinicId", "mobile");

-- CreateIndex
CREATE INDEX "imported_patients_mobile_idx" ON "imported_patients"("mobile");

-- CreateIndex
CREATE UNIQUE INDEX "patient_import_rows_importedPatientId_key" ON "patient_import_rows"("importedPatientId");

-- CreateIndex
CREATE INDEX "patient_import_rows_importId_idx" ON "patient_import_rows"("importId");

-- AddForeignKey
ALTER TABLE "patient_imports" ADD CONSTRAINT "patient_imports_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_imports" ADD CONSTRAINT "patient_imports_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_patients" ADD CONSTRAINT "imported_patients_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_patients" ADD CONSTRAINT "imported_patients_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_patients" ADD CONSTRAINT "imported_patients_linkedUserId_fkey" FOREIGN KEY ("linkedUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_patients" ADD CONSTRAINT "imported_patients_linkedRecordId_fkey" FOREIGN KEY ("linkedRecordId") REFERENCES "patient_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_import_rows" ADD CONSTRAINT "patient_import_rows_importId_fkey" FOREIGN KEY ("importId") REFERENCES "patient_imports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_import_rows" ADD CONSTRAINT "patient_import_rows_importedPatientId_fkey" FOREIGN KEY ("importedPatientId") REFERENCES "imported_patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
