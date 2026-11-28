-- CreateTable
CREATE TABLE "type_medicines" (
    "id" TEXT NOT NULL,
    "clinicTypeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "potency" TEXT NOT NULL DEFAULT '',
    "dosage" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "type_medicines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_medicines" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "potency" TEXT NOT NULL DEFAULT '',
    "dosage" TEXT,
    "notes" TEXT,
    "sourceTypeMedicineId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinic_medicines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "type_medicines_clinicTypeId_name_idx" ON "type_medicines"("clinicTypeId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "type_medicines_clinicTypeId_name_potency_key" ON "type_medicines"("clinicTypeId", "name", "potency");

-- CreateIndex
CREATE INDEX "clinic_medicines_clinicId_name_idx" ON "clinic_medicines"("clinicId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_medicines_clinicId_name_potency_key" ON "clinic_medicines"("clinicId", "name", "potency");

-- AddForeignKey
ALTER TABLE "type_medicines" ADD CONSTRAINT "type_medicines_clinicTypeId_fkey"
  FOREIGN KEY ("clinicTypeId") REFERENCES "clinic_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "clinic_medicines" ADD CONSTRAINT "clinic_medicines_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "clinic_medicines" ADD CONSTRAINT "clinic_medicines_sourceTypeMedicineId_fkey"
  FOREIGN KEY ("sourceTypeMedicineId") REFERENCES "type_medicines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed classical remedies onto both default eClinic types from the legacy catalog when present.
INSERT INTO "type_medicines" ("id", "clinicTypeId", "name", "potency", "dosage", "notes", "isActive", "createdAt", "updatedAt")
SELECT
  md5(ct.id || ':' || mc.name),
  ct.id,
  mc.name,
  '',
  NULL,
  NULL,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "clinic_types" ct
CROSS JOIN "medicine_catalog" mc
WHERE ct.name IN ('Homoeopathy', 'Real Homoeopathy')
ON CONFLICT ("clinicTypeId", "name", "potency") DO NOTHING;
