import { isDeepStrictEqual } from 'util';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  validateAnswers,
  type CaseFormDefinition,
  type CaseFormTemplatesQuery,
  type CreateCaseFormTemplateInput,
  type UpdateCaseFormTemplateInput,
} from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import { decryptString, encryptString } from '../common/crypto';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { ClinicalService } from './clinical.service';
import { RecordAccessService } from './record-access.service';
import { markAudit } from './record-helpers';

type TemplateRow = Prisma.CaseFormTemplateGetPayload<Record<string, never>>;

function presentTemplate(row: TemplateRow) {
  return {
    id: row.id,
    clinicId: row.clinicId,
    name: row.name,
    description: row.description,
    isActive: row.isActive,
    currentVersion: row.currentVersion,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const submissionInclude = {
  template: { select: { name: true } },
  version: { select: { version: true, schema: true } },
  submittedBy: { select: { name: true } },
} satisfies Prisma.CaseFormSubmissionInclude;
type SubmissionRow = Prisma.CaseFormSubmissionGetPayload<{ include: typeof submissionInclude }>;

function presentSubmission(row: SubmissionRow) {
  return {
    id: row.id,
    visitId: row.visitId,
    templateId: row.templateId,
    templateName: row.template.name,
    version: row.version.version,
    schema: row.version.schema as unknown as CaseFormDefinition,
    answers: JSON.parse(decryptString(row.answersEncrypted)) as Record<string, unknown>,
    submittedByName: row.submittedBy.name,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class CaseFormsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
    private readonly access: RecordAccessService,
    private readonly clinical: ClinicalService,
  ) {}

  // Templates

  async listTemplates(actor: AuthenticatedUser, query: CaseFormTemplatesQuery) {
    await this.scope.assertCanAccess(actor, query.clinicId);
    const rows = await this.prisma.caseFormTemplate.findMany({
      where: { clinicId: query.clinicId },
      orderBy: { name: 'asc' },
    });
    return rows.map(presentTemplate);
  }

  async getTemplate(actor: AuthenticatedUser, templateId: string, version?: number) {
    const template = await this.loadTemplate(actor, templateId);
    const wanted = version ?? template.currentVersion;
    const row = await this.prisma.caseFormTemplateVersion.findUnique({
      where: { templateId_version: { templateId: template.id, version: wanted } },
    });
    if (!row) throw new NotFoundException({ message: 'Version not found', code: 'VERSION_NOT_FOUND' });
    const versions = await this.prisma.caseFormTemplateVersion.findMany({
      where: { templateId: template.id },
      select: { version: true, createdAt: true },
      orderBy: { version: 'desc' },
    });
    return {
      ...presentTemplate(template),
      version: row.version,
      schema: row.schema as unknown as CaseFormDefinition,
      versions: versions.map((item) => ({ version: item.version, createdAt: item.createdAt.toISOString() })),
    };
  }

  async createTemplate(actor: AuthenticatedUser, dto: CreateCaseFormTemplateInput, meta: RequestMeta) {
    await this.scope.assertCanAccess(actor, dto.clinicId);
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const template = await tx.caseFormTemplate.create({
          data: {
            clinicId: dto.clinicId,
            name: dto.name,
            description: dto.description ?? null,
            createdById: actor.id,
          },
        });
        await tx.caseFormTemplateVersion.create({
          data: { templateId: template.id, version: 1, schema: dto.schema as Prisma.InputJsonValue, createdById: actor.id },
        });
        return template;
      });
      markAudit(meta, actor, { action: 'CASEFORM_TEMPLATE_CREATE', entityType: 'CaseFormTemplate', entityId: created.id, clinicId: dto.clinicId });
      return presentTemplate(created);
    } catch (error) {
      this.rethrowNameTaken(error);
      throw error;
    }
  }

  /** A change to the fields saves a new version. Earlier versions, and the answers filled on them, stay as they were. */
  async updateTemplate(actor: AuthenticatedUser, templateId: string, dto: UpdateCaseFormTemplateInput, meta: RequestMeta) {
    const template = await this.loadTemplate(actor, templateId);
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        let nextVersion: number | undefined;
        if (dto.schema) {
          const current = await tx.caseFormTemplateVersion.findUniqueOrThrow({
            where: { templateId_version: { templateId: template.id, version: template.currentVersion } },
          });
          if (!isDeepStrictEqual(current.schema, JSON.parse(JSON.stringify(dto.schema)))) {
            nextVersion = template.currentVersion + 1;
            await tx.caseFormTemplateVersion.create({
              data: { templateId: template.id, version: nextVersion, schema: dto.schema as Prisma.InputJsonValue, createdById: actor.id },
            });
          }
        }
        return tx.caseFormTemplate.update({
          where: { id: template.id },
          data: {
            name: dto.name,
            description: dto.description,
            isActive: dto.isActive,
            currentVersion: nextVersion,
          },
        });
      });
      markAudit(meta, actor, { action: 'CASEFORM_TEMPLATE_UPDATE', entityType: 'CaseFormTemplate', entityId: template.id, clinicId: template.clinicId });
      return presentTemplate(updated);
    } catch (error) {
      this.rethrowNameTaken(error);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ message: 'The form was changed at the same time. Reload and try again.', code: 'TEMPLATE_CONFLICT' });
      }
      throw error;
    }
  }

  // Answers

  async listSubmissions(actor: AuthenticatedUser, visitId: string, meta: RequestMeta) {
    const { visit, access } = await this.clinical.loadVisit(actor, visitId);
    this.access.requireClinicalText(access);
    const rows = await this.prisma.caseFormSubmission.findMany({
      where: { visitId: visit.id },
      include: submissionInclude,
      orderBy: { createdAt: 'asc' },
    });
    markAudit(meta, actor, { action: 'CASEFORM_VIEW', entityType: 'Visit', entityId: visit.id, clinicId: visit.clinicId, read: true });
    return rows.map(presentSubmission);
  }

  async submit(actor: AuthenticatedUser, visitId: string, templateId: string, answers: unknown, meta: RequestMeta) {
    const { visit, access } = await this.clinical.loadVisit(actor, visitId);
    this.access.requireClinicalWrite(access);

    const template = await this.prisma.caseFormTemplate.findFirst({ where: { id: templateId, clinicId: visit.clinicId } });
    if (!template) throw new NotFoundException({ message: 'Form not found', code: 'TEMPLATE_NOT_FOUND' });

    // An answer set stays on the version it was started with, so it can be corrected without losing fields.
    const existing = await this.prisma.caseFormSubmission.findUnique({
      where: { visitId_templateId: { visitId: visit.id, templateId: template.id } },
      select: { id: true, version: { select: { id: true, version: true, schema: true } } },
    });
    if (!existing && !template.isActive) {
      throw new ConflictException({ message: 'This form is switched off', code: 'TEMPLATE_INACTIVE' });
    }
    const version =
      existing?.version ??
      (await this.prisma.caseFormTemplateVersion.findUniqueOrThrow({
        where: { templateId_version: { templateId: template.id, version: template.currentVersion } },
        select: { id: true, version: true, schema: true },
      }));

    const result = validateAnswers(version.schema as unknown as CaseFormDefinition, answers);
    if (!result.ok) {
      throw new BadRequestException({
        message: 'Check the highlighted fields',
        code: 'VALIDATION_ERROR',
        errors: {
          formErrors: [],
          fieldErrors: Object.fromEntries(Object.entries(result.errors).map(([field, message]) => [field, [message]])),
        },
      });
    }

    const sealed = encryptString(JSON.stringify(result.answers));
    const saved = await this.prisma.caseFormSubmission.upsert({
      where: { visitId_templateId: { visitId: visit.id, templateId: template.id } },
      create: {
        clinicId: visit.clinicId,
        visitId: visit.id,
        recordId: visit.recordId,
        templateId: template.id,
        versionId: version.id,
        answersEncrypted: sealed,
        submittedById: actor.id,
      },
      update: { answersEncrypted: sealed, submittedById: actor.id },
      include: submissionInclude,
    });
    markAudit(meta, actor, { action: 'CASEFORM_SUBMIT', entityType: 'CaseFormSubmission', entityId: saved.id, clinicId: visit.clinicId });
    return presentSubmission(saved);
  }

  private async loadTemplate(actor: AuthenticatedUser, templateId: string) {
    const template = await this.prisma.caseFormTemplate.findUnique({ where: { id: templateId } });
    if (!template) throw new NotFoundException({ message: 'Form not found', code: 'TEMPLATE_NOT_FOUND' });
    await this.scope.assertCanAccess(actor, template.clinicId);
    return template;
  }

  private rethrowNameTaken(error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const target = String((error.meta as { target?: unknown } | undefined)?.target ?? '');
      if (target.includes('name')) {
        throw new ConflictException({ message: 'A form with this name already exists at this clinic', code: 'TEMPLATE_EXISTS' });
      }
    }
  }
}
