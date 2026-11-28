import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient, RoleName } from '@prisma/client';

const ROLES: Array<[RoleName, string]> = [
  ['SUPER_ADMIN', 'Platform owner'],
  ['ADMIN', 'Global operator'],
  ['DOCTOR', 'Clinic owner'],
  ['STAFF', 'Clinic staff'],
  ['PATIENT', 'Patient'],
];

const PERMISSION_DEFINITIONS: Array<[string, string]> = [
  ['CAN_CREATE_STAFF', 'Allows a doctor to create, edit, and deactivate staff'],
  ['RECORDS_VIEW', 'Allows staff to read the clinical record of patients at their clinic'],
  ['RECORDS_EDIT', 'Allows staff to add vitals, allergies, and files to patient records'],
  ['BILLING', 'Allows staff to create consultation invoices and record payments'],
];

const DEFAULT_CLINIC_TYPES: Array<[string, number]> = [
  ['Homoeopathy', 1],
  ['Real Homoeopathy', 2],
];

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit(): Promise<void> {
    await this.$connect();
    await this.ensureReferenceData();
    await this.ensureAuditAppendOnly();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  private async ensureReferenceData(): Promise<void> {
    for (const [name, description] of ROLES) {
      await this.role.upsert({
        where: { name },
        update: { description },
        create: { name, description },
      });
    }
    for (const [key, description] of PERMISSION_DEFINITIONS) {
      await this.permission.upsert({ where: { key }, update: { description }, create: { key, description } });
    }
    for (const [name, sortOrder] of DEFAULT_CLINIC_TYPES) {
      await this.clinicType.upsert({
        where: { name },
        update: {},
        create: { name, sortOrder, isActive: true },
      });
    }
  }

  private async ensureAuditAppendOnly(): Promise<void> {
    await this.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        RAISE EXCEPTION 'audit_logs is append-only';
      END;
      $$;
    `);
    await this.$executeRawUnsafe('DROP TRIGGER IF EXISTS audit_logs_append_only ON audit_logs');
    await this.$executeRawUnsafe(`
      CREATE TRIGGER audit_logs_append_only
      BEFORE UPDATE OR DELETE ON audit_logs
      FOR EACH ROW
      EXECUTE FUNCTION prevent_audit_log_mutation();
    `);
  }
}
