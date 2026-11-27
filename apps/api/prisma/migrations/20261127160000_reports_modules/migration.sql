-- AlterTable
ALTER TABLE "clinics"
ADD COLUMN "modules" JSONB NOT NULL DEFAULT '{"appointments":true,"queue":true,"records":true,"consult":true,"billing":true}',
ADD COLUMN "smsQuota" INTEGER,
ADD COLUMN "smsPeriod" TEXT,
ADD COLUMN "smsSent" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "reportSentOn" TEXT;
