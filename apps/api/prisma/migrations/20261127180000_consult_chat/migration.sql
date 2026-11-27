-- AlterTable
ALTER TABLE "attachments" ADD COLUMN "consultationId" TEXT;

-- CreateTable
CREATE TABLE "consultation_messages" (
    "id" TEXT NOT NULL,
    "consultationId" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "bodyEncrypted" TEXT,
    "attachmentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consultation_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attachments_consultationId_idx" ON "attachments"("consultationId");

-- CreateIndex
CREATE UNIQUE INDEX "consultation_messages_attachmentId_key" ON "consultation_messages"("attachmentId");

-- CreateIndex
CREATE INDEX "consultation_messages_consultationId_createdAt_idx" ON "consultation_messages"("consultationId", "createdAt");

-- CreateIndex
CREATE INDEX "consultation_messages_clinicId_idx" ON "consultation_messages"("clinicId");

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_consultationId_fkey" FOREIGN KEY ("consultationId") REFERENCES "consultations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_messages" ADD CONSTRAINT "consultation_messages_consultationId_fkey" FOREIGN KEY ("consultationId") REFERENCES "consultations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_messages" ADD CONSTRAINT "consultation_messages_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_messages" ADD CONSTRAINT "consultation_messages_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "attachments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
