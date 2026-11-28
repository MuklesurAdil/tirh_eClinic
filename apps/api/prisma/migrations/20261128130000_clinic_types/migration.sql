-- CreateTable
CREATE TABLE "clinic_types" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinic_types_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "clinic_types_name_key" ON "clinic_types"("name");

-- Seed default eClinic types
INSERT INTO "clinic_types" ("id", "name", "isActive", "sortOrder", "createdAt", "updatedAt")
VALUES
  ('ctype_homoeopathy', 'Homoeopathy', true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('ctype_real_homoeopathy', 'Real Homoeopathy', true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- AddColumn (nullable first for backfill)
ALTER TABLE "clinics" ADD COLUMN "clinicTypeId" TEXT;

UPDATE "clinics"
SET "clinicTypeId" = 'ctype_real_homoeopathy'
WHERE "clinicTypeId" IS NULL;

ALTER TABLE "clinics" ALTER COLUMN "clinicTypeId" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_clinicTypeId_fkey"
  FOREIGN KEY ("clinicTypeId") REFERENCES "clinic_types"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "clinics_clinicTypeId_idx" ON "clinics"("clinicTypeId");
