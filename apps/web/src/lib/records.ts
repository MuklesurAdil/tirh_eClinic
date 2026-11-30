import { useEffect, useState } from 'react';
import { api, errorText } from './api';
import type { SessionUser } from './session';
import { reportFormError } from '@/lib/toast';

// The API validates every one of these again. They only drive what the screens offer.
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export const RELATIONSHIPS = ['SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'OTHER'] as const;
export const GENDERS = ['MALE', 'FEMALE', 'OTHER'] as const;
export const ALLERGY_SEVERITIES = ['MILD', 'MODERATE', 'SEVERE'] as const;
export const ATTACHMENT_KINDS = ['REPORT', 'PRESCRIPTION', 'XRAY', 'IMAGE', 'REFERRAL', 'CONSENT', 'OTHER'] as const;
export const PATIENT_ATTACHMENT_KINDS = ['REPORT', 'PRESCRIPTION', 'XRAY', 'IMAGE', 'OTHER'] as const;
export const ALLOWED_UPLOAD_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export type RecordSummary = {
  id: string;
  kind: 'SELF' | 'DEPENDENT';
  name: string;
  relationship: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  ageYears: number | null;
  bloodGroup: string | null;
  mobile: string | null;
};

export type RecordAccessFlags = {
  role: string;
  canEdit: boolean;
  canWriteClinical: boolean;
  canSeeClinicalText: boolean;
};

export type RecordDetail = RecordSummary & { access: RecordAccessFlags };

export type Visit = {
  id: string;
  clinicId: string;
  clinicName: string;
  recordId: string;
  doctorId: string;
  doctorName: string;
  appointmentId: string | null;
  visitedAt: string;
  chiefComplaint?: string | null;
  notes?: string | null;
};

export type Vital = {
  id: string;
  clinicId: string;
  clinicName: string;
  visitId: string | null;
  recordedAt: string;
  recordedByName: string;
  heightCm: number | null;
  weightKg: number | null;
  temperatureC: number | null;
  pulseBpm: number | null;
  systolic: number | null;
  diastolic: number | null;
  spo2: number | null;
  respiratoryRate: number | null;
};

export type Allergy = {
  id: string;
  clinicId: string;
  clinicName: string;
  substance: string;
  reaction: string | null;
  severity: 'MILD' | 'MODERATE' | 'SEVERE';
  recordedByName: string;
  createdAt: string;
  resolvedAt: string | null;
};

export type Attachment = {
  id: string;
  clinicId: string;
  clinicName: string;
  visitId: string | null;
  kind: (typeof ATTACHMENT_KINDS)[number];
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedById: string;
  uploadedByName: string;
  uploadedByRole: string;
  createdAt: string;
};

export type TimelineEvent = {
  id: string;
  type: 'VISIT' | 'VITALS' | 'ALLERGY' | 'ATTACHMENT' | 'CASE_FORM' | 'PRESCRIPTION';
  at: string;
  clinicId: string;
  clinicName: string;
  data: Record<string, unknown>;
};

export type ClinicChoice = {
  id: string;
  name: string;
  clinicTypeId?: string | null;
  clinicType?: { id: string; name: string } | null;
};

export type FormFieldType = 'text' | 'textarea' | 'number' | 'date' | 'boolean' | 'select' | 'multiselect';
export type FormField = {
  id: string;
  type: FormFieldType;
  label: string;
  helpText?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  unit?: string;
  maxLength?: number;
};
export type FormSection = { id: string; title: string; description?: string; fields: FormField[] };
export type FormDefinition = { sections: FormSection[] };
export type FormAnswers = Record<string, string | number | boolean | string[]>;

export type CaseFormTemplate = {
  id: string;
  clinicId: string;
  name: string;
  description: string | null;
  isActive: boolean;
  currentVersion: number;
  updatedAt: string;
};

export type CaseFormTemplateDetail = CaseFormTemplate & {
  version: number;
  schema: FormDefinition;
  versions: { version: number; createdAt: string }[];
};

export type CaseFormSubmission = {
  id: string;
  visitId: string;
  templateId: string;
  templateName: string;
  version: number;
  schema: FormDefinition;
  answers: FormAnswers;
  submittedByName: string;
  updatedAt: string;
};

/** True when the person can see patient records at all. Staff need a delegation. */
export function canOpenRecords(user: SessionUser): boolean {
  if (user.role !== 'STAFF') return true;
  return user.permissions.includes('RECORDS_VIEW') || user.permissions.includes('RECORDS_EDIT');
}

/** The clinics a person may write records to, or book into when they are a patient. */
export function useClinics(user: SessionUser | null) {
  const [clinics, setClinics] = useState<ClinicChoice[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user) return;
    api<ClinicChoice[]>(user.role === 'PATIENT' ? '/clinics/bookable' : '/clinics')
      .then(setClinics)
      .catch((caught) => reportFormError(setError, caught));
  }, [user]);
  return { clinics, error };
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
