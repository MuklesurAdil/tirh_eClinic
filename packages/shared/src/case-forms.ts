import { z } from 'zod';
import { isValidIsoDate } from './time';

/**
 * A case-taking form is a JSON document made of sections and fields.
 * Templates are versioned, so a submitted answer set always points at the
 * exact definition it was filled against.
 */
export const FORM_FIELD_TYPES = ['text', 'textarea', 'number', 'date', 'boolean', 'select', 'multiselect'] as const;
export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export const MAX_FORM_SECTIONS = 30;
export const MAX_FIELDS_PER_SECTION = 60;
export const MAX_FORM_FIELDS = 300;
export const MAX_ANSWERS_BYTES = 100_000;

const idSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}$/, 'Use lowercase letters, numbers, and underscores, starting with a letter');

const optionSchema = z.object({
  value: z.string().trim().min(1).max(60),
  label: z.string().trim().min(1).max(120),
});

export const formFieldSchema = z
  .object({
    id: idSchema,
    type: z.enum(FORM_FIELD_TYPES),
    label: z.string().trim().min(1).max(160),
    helpText: z.string().trim().max(300).optional(),
    required: z.boolean().optional(),
    options: z.array(optionSchema).max(30).optional(),
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
    unit: z.string().trim().max(20).optional(),
    maxLength: z.number().int().min(1).max(5000).optional(),
  })
  .superRefine((field, ctx) => {
    const choice = field.type === 'select' || field.type === 'multiselect';
    if (choice) {
      if (!field.options || field.options.length < 2) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Add at least two options' });
      } else if (new Set(field.options.map((option) => option.value)).size !== field.options.length) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Option values must be unique' });
      }
    } else if (field.options && field.options.length > 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Only choice fields have options' });
    }
    if (field.min !== undefined && field.max !== undefined && field.min > field.max) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['max'], message: 'Maximum must not be below the minimum' });
    }
  });

export const caseFormSectionSchema = z.object({
  id: idSchema,
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(300).optional(),
  fields: z.array(formFieldSchema).min(1).max(MAX_FIELDS_PER_SECTION),
});

export const caseFormDefinitionSchema = z
  .object({
    sections: z.array(caseFormSectionSchema).min(1).max(MAX_FORM_SECTIONS),
  })
  .superRefine((definition, ctx) => {
    const sectionIds = new Set<string>();
    const fieldIds = new Set<string>();
    let total = 0;
    definition.sections.forEach((section, sectionIndex) => {
      if (sectionIds.has(section.id)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sections', sectionIndex, 'id'], message: 'Section ids must be unique' });
      }
      sectionIds.add(section.id);
      section.fields.forEach((field, fieldIndex) => {
        total += 1;
        if (fieldIds.has(field.id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['sections', sectionIndex, 'fields', fieldIndex, 'id'],
            message: 'Field ids must be unique across the form',
          });
        }
        fieldIds.add(field.id);
      });
    });
    if (total > MAX_FORM_FIELDS) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sections'], message: `A form can have at most ${MAX_FORM_FIELDS} fields` });
    }
  });

export type FormField = z.infer<typeof formFieldSchema>;
export type CaseFormSection = z.infer<typeof caseFormSectionSchema>;
export type CaseFormDefinition = z.infer<typeof caseFormDefinitionSchema>;
export type FormAnswerValue = string | number | boolean | string[];
export type FormAnswers = Record<string, FormAnswerValue>;

export type AnswerValidation =
  | { ok: true; answers: FormAnswers }
  | { ok: false; errors: Record<string, string> };

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** Checks submitted answers against one version of a form definition. */
export function validateAnswers(definition: CaseFormDefinition, input: unknown): AnswerValidation {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: { _form: 'Answers must be an object' } };
  }
  const raw = input as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const answers: FormAnswers = {};
  const known = new Set<string>();

  for (const section of definition.sections) {
    for (const field of section.fields) {
      known.add(field.id);
      const value = raw[field.id];
      if (isEmpty(value)) {
        if (field.required) errors[field.id] = 'Required';
        continue;
      }
      switch (field.type) {
        case 'text':
        case 'textarea': {
          const limit = field.maxLength ?? (field.type === 'text' ? 500 : 5000);
          if (typeof value !== 'string') errors[field.id] = 'Enter text';
          else if (value.trim().length > limit) errors[field.id] = `Use at most ${limit} characters`;
          else answers[field.id] = value.trim();
          break;
        }
        case 'number': {
          if (typeof value !== 'number' || !Number.isFinite(value)) errors[field.id] = 'Enter a number';
          else if (field.min !== undefined && value < field.min) errors[field.id] = `Must be at least ${field.min}`;
          else if (field.max !== undefined && value > field.max) errors[field.id] = `Must be at most ${field.max}`;
          else answers[field.id] = value;
          break;
        }
        case 'date': {
          if (typeof value !== 'string' || !isValidIsoDate(value)) errors[field.id] = 'Enter a valid date';
          else answers[field.id] = value;
          break;
        }
        case 'boolean': {
          if (typeof value !== 'boolean') errors[field.id] = 'Choose yes or no';
          else answers[field.id] = value;
          break;
        }
        case 'select': {
          const allowed = new Set((field.options ?? []).map((option) => option.value));
          if (typeof value !== 'string' || !allowed.has(value)) errors[field.id] = 'Choose one of the options';
          else answers[field.id] = value;
          break;
        }
        case 'multiselect': {
          const allowed = new Set((field.options ?? []).map((option) => option.value));
          if (
            !Array.isArray(value) ||
            value.some((item) => typeof item !== 'string' || !allowed.has(item)) ||
            new Set(value).size !== value.length
          ) {
            errors[field.id] = 'Choose from the options';
          } else {
            answers[field.id] = value as string[];
          }
          break;
        }
      }
    }
  }

  for (const key of Object.keys(raw)) {
    if (!known.has(key) && !isEmpty(raw[key])) errors[key] = 'Unknown field';
  }
  if (Object.keys(errors).length === 0 && JSON.stringify(answers).length > MAX_ANSWERS_BYTES) {
    errors._form = 'These answers are too large';
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, answers };
}
