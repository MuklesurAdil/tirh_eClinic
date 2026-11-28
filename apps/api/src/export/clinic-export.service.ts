import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { markAudit, openText } from '../records/record-helpers';

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function day(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

/** Readable copy of one clinic's own data. Secrets, sessions, and other clinics stay out. */
@Injectable()
export class ClinicExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
  ) {}

  async exportClinic(actor: AuthenticatedUser, clinicId: string, meta: RequestMeta) {
    const clinic = await this.scope.assertCanAccess(actor, clinicId);
    const [owner, members, availability, appointments, visits, vitals, allergies, attachments, templates, submissions, consultations, prescriptions, invoices, queue, audit, messages, importedPatients] =
      await Promise.all([
        clinic.ownerId
          ? this.prisma.user.findUniqueOrThrow({
              where: { id: clinic.ownerId },
              select: { id: true, name: true, email: true, mobile: true, registrationNumber: true },
            })
          : Promise.resolve(null),
        this.prisma.clinicMember.findMany({
          where: { clinicId },
          select: { user: { select: { id: true, name: true, email: true, mobile: true, isActive: true } } },
        }),
        this.prisma.doctorAvailability.findMany({
          where: { clinicId },
          select: { weekday: true, startMinute: true, endMinute: true, slotMinutes: true },
          orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
        }),
        this.prisma.appointment.findMany({
          where: { clinicId },
          select: {
            id: true,
            recordId: true,
            patientId: true,
            startsAt: true,
            endsAt: true,
            status: true,
            createdAt: true,
            cancelledAt: true,
          },
          orderBy: { startsAt: 'asc' },
        }),
        this.prisma.visit.findMany({
          where: { clinicId },
          select: {
            id: true,
            recordId: true,
            appointmentId: true,
            doctorId: true,
            visitedAt: true,
            chiefComplaintEncrypted: true,
            notesEncrypted: true,
          },
          orderBy: { visitedAt: 'asc' },
        }),
        this.prisma.vital.findMany({
          where: { clinicId },
          select: {
            id: true,
            recordId: true,
            visitId: true,
            recordedAt: true,
            heightCm: true,
            weightKg: true,
            temperatureC: true,
            pulseBpm: true,
            systolic: true,
            diastolic: true,
            spo2: true,
            respiratoryRate: true,
          },
        }),
        this.prisma.allergy.findMany({
          where: { clinicId },
          select: { id: true, recordId: true, substanceEncrypted: true, reactionEncrypted: true, severity: true, createdAt: true, resolvedAt: true },
        }),
        this.prisma.attachment.findMany({
          where: { clinicId },
          select: { id: true, recordId: true, visitId: true, fileName: true, contentType: true, sizeBytes: true, kind: true, storageKey: true, createdAt: true },
        }),
        this.prisma.caseFormTemplate.findMany({
          where: { clinicId },
          select: { id: true, name: true, isActive: true, versions: { select: { id: true, version: true, schema: true }, orderBy: { version: 'asc' } } },
        }),
        this.prisma.caseFormSubmission.findMany({
          where: { clinicId },
          select: { id: true, visitId: true, recordId: true, templateId: true, versionId: true, answersEncrypted: true, createdAt: true },
        }),
        this.prisma.consultation.findMany({
          where: { clinicId },
          select: { id: true, appointmentId: true, visitId: true, recordId: true, status: true, waitingJoinedAt: true, admittedAt: true, endedAt: true },
        }),
        this.prisma.prescription.findMany({
          where: { clinicId },
          select: {
            id: true,
            visitId: true,
            recordId: true,
            doctorId: true,
            doctorRegistrationNumber: true,
            status: true,
            notesEncrypted: true,
            pdfStorageKey: true,
            issuedAt: true,
            items: { select: { medicineName: true, potency: true, dosage: true, frequency: true, duration: true, instructions: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } },
          },
        }),
        this.prisma.invoice.findMany({
          where: { clinicId },
          select: {
            id: true,
            appointmentId: true,
            recordId: true,
            status: true,
            feePaise: true,
            createdAt: true,
            payments: { select: { mode: true, amountPaise: true, reference: true, createdAt: true } },
          },
        }),
        this.prisma.queueToken.findMany({
          where: { clinicId },
          select: { id: true, number: true, walkInName: true, status: true, queueDate: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        }),
        this.prisma.auditLog.findMany({
          where: { clinicId },
          select: { action: true, entityType: true, entityId: true, actorId: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
          take: 5000,
        }),
        this.prisma.consultationMessage.findMany({
          where: { clinicId },
          select: {
            id: true,
            consultationId: true,
            senderId: true,
            bodyEncrypted: true,
            createdAt: true,
            attachment: { select: { id: true, fileName: true } },
          },
          orderBy: { createdAt: 'asc' },
        }),
        this.prisma.importedPatient.findMany({
          where: { clinicId },
          select: {
            id: true,
            name: true,
            mobile: true,
            email: true,
            gender: true,
            dateOfBirth: true,
            ageYears: true,
            addressEncrypted: true,
            linkedUserId: true,
            linkedRecordId: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        }),
      ]);

    const recordIds = new Set<string>();
    for (const row of appointments) if (row.recordId) recordIds.add(row.recordId);
    for (const row of visits) recordIds.add(row.recordId);
    const records = recordIds.size
      ? await this.prisma.patientRecord.findMany({
          where: { id: { in: [...recordIds] } },
          select: {
            id: true,
            kind: true,
            name: true,
            dateOfBirth: true,
            gender: true,
            relationship: true,
            bloodGroup: true,
            account: { select: { id: true, name: true, mobile: true, email: true, dateOfBirth: true, gender: true, addressEncrypted: true } },
          },
        })
      : [];
    const accountIds = [...new Set(records.map((row) => row.account.id))];
    const consents = accountIds.length
      ? await this.prisma.consent.findMany({
          where: { userId: { in: accountIds } },
          select: { userId: true, purpose: true, version: true, accepted: true, acceptedAt: true },
        })
      : [];

    markAudit(meta, actor, { action: 'CLINIC_DATA_EXPORT', entityType: 'Clinic', entityId: clinicId, clinicId, read: true });

    return {
      exportedAt: new Date().toISOString(),
      clinic: {
        id: clinic.id,
        name: clinic.name,
        address: clinic.address,
        specialities: clinic.specialities,
        timings: clinic.timings,
        consultationFeePaise: clinic.consultationFeePaise,
        isActive: clinic.isActive,
        owner,
        availability,
        staff: members.map((member) => member.user),
      },
      patients: records.map((record) => ({
        id: record.id,
        kind: record.kind,
        name: record.name ?? record.account.name,
        relationship: record.relationship,
        bloodGroup: record.bloodGroup,
        dateOfBirth: day(record.dateOfBirth ?? record.account.dateOfBirth),
        gender: record.gender ?? record.account.gender,
        accountId: record.account.id,
        mobile: record.account.mobile,
        email: record.account.email,
        address: openText(record.account.addressEncrypted) || null,
      })),
      consents: consents.map((row) => ({ ...row, acceptedAt: row.acceptedAt.toISOString() })),
      appointments: appointments.map((row) => ({ ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), createdAt: row.createdAt.toISOString(), cancelledAt: iso(row.cancelledAt) })),
      visits: visits.map((row) => ({
        id: row.id,
        recordId: row.recordId,
        appointmentId: row.appointmentId,
        doctorId: row.doctorId,
        visitedAt: row.visitedAt.toISOString(),
        chiefComplaint: openText(row.chiefComplaintEncrypted) || null,
        notes: openText(row.notesEncrypted) || null,
      })),
      vitals: vitals.map((row) => ({ ...row, recordedAt: row.recordedAt.toISOString() })),
      allergies: allergies.map((row) => ({
        id: row.id,
        recordId: row.recordId,
        substance: openText(row.substanceEncrypted),
        reaction: openText(row.reactionEncrypted) || null,
        severity: row.severity,
        createdAt: row.createdAt.toISOString(),
        resolvedAt: iso(row.resolvedAt),
      })),
      attachments: attachments.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
      caseForms: templates,
      caseFormAnswers: submissions.map((row) => ({
        id: row.id,
        visitId: row.visitId,
        recordId: row.recordId,
        templateId: row.templateId,
        versionId: row.versionId,
        answers: JSON.parse(openText(row.answersEncrypted) || '{}') as unknown,
        createdAt: row.createdAt.toISOString(),
      })),
      consultations: consultations.map((row) => ({
        ...row,
        waitingJoinedAt: iso(row.waitingJoinedAt),
        admittedAt: iso(row.admittedAt),
        endedAt: iso(row.endedAt),
      })),
      messages: messages.map((row) => ({
        id: row.id,
        consultationId: row.consultationId,
        senderId: row.senderId,
        body: openText(row.bodyEncrypted) || null,
        fileName: row.attachment?.fileName ?? null,
        attachmentId: row.attachment?.id ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
      prescriptions: prescriptions.map((row) => ({
        id: row.id,
        visitId: row.visitId,
        recordId: row.recordId,
        doctorId: row.doctorId,
        doctorRegistrationNumber: row.doctorRegistrationNumber,
        status: row.status,
        notes: openText(row.notesEncrypted) || null,
        pdfStorageKey: row.pdfStorageKey,
        issuedAt: iso(row.issuedAt),
        items: row.items,
      })),
      invoices: invoices.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
        payments: row.payments.map((payment) => ({ ...payment, createdAt: payment.createdAt.toISOString() })),
      })),
      queue: queue.map((row) => ({ ...row, queueDate: day(row.queueDate), createdAt: row.createdAt.toISOString() })),
      audit: audit.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
      importedPatients: importedPatients.map((row) => ({
        id: row.id,
        name: row.name,
        mobile: row.mobile,
        email: row.email,
        gender: row.gender,
        dateOfBirth: day(row.dateOfBirth),
        ageYears: row.ageYears,
        address: openText(row.addressEncrypted) || null,
        linkedUserId: row.linkedUserId,
        linkedRecordId: row.linkedRecordId,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }
}
