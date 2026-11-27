import { PrismaService } from '../prisma/prisma.service';

/** Connects a self-registered patient to clinic rows that were imported with the same mobile. */
export async function linkImportedPatients(prisma: PrismaService, accountId: string, recordId?: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: accountId }, select: { mobile: true } });
  if (!user?.mobile) return;
  await prisma.importedPatient.updateMany({
    where: { mobile: user.mobile, linkedRecordId: null },
    data: recordId ? { linkedUserId: accountId, linkedRecordId: recordId } : { linkedUserId: accountId },
  });
}
