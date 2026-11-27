import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type AuditEntry = {
  actorId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  clinicId?: string | null;
  ip?: string | null;
  metadata?: Prisma.InputJsonValue;
};

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  append(entry: AuditEntry): Promise<unknown> {
    return this.prisma.auditLog.create({
      data: {
        actorId: entry.actorId ?? null,
        action: entry.action,
        entityType: entry.entityType ?? null,
        entityId: entry.entityId ?? null,
        clinicId: entry.clinicId ?? null,
        ip: entry.ip ?? null,
        metadata: entry.metadata,
      },
    });
  }
}
