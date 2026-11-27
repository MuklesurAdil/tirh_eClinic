import {
  STARTER_CASE_FORM,
  caseFormDefinitionSchema,
  validateAnswers,
  type CaseFormDefinition,
} from '@eclinic/shared';

const form: CaseFormDefinition = {
  sections: [
    {
      id: 'main',
      title: 'Main',
      fields: [
        { id: 'complaint', type: 'textarea', label: 'Complaint', required: true },
        { id: 'duration_days', type: 'number', label: 'Days', min: 0, max: 365 },
        { id: 'thermal', type: 'select', label: 'Thermal', options: [{ value: 'hot', label: 'Hot' }, { value: 'chilly', label: 'Chilly' }] },
        { id: 'fears', type: 'multiselect', label: 'Fears', options: [{ value: 'dark', label: 'Dark' }, { value: 'heights', label: 'Heights' }] },
        { id: 'seen_on', type: 'date', label: 'Seen on' },
        { id: 'fever', type: 'boolean', label: 'Fever' },
        { id: 'name', type: 'text', label: 'Name', maxLength: 5 },
      ],
    },
  ],
};

describe('case form definitions', () => {
  it('accepts the built-in homoeopathy starter form', () => {
    const parsed = caseFormDefinitionSchema.safeParse(STARTER_CASE_FORM);
    expect(parsed.success).toBe(true);
    expect(STARTER_CASE_FORM.sections.length).toBeGreaterThanOrEqual(4);
  });

  it('rejects duplicate field ids, even across sections', () => {
    const result = caseFormDefinitionSchema.safeParse({
      sections: [
        { id: 'one', title: 'One', fields: [{ id: 'same', type: 'text', label: 'A' }] },
        { id: 'two', title: 'Two', fields: [{ id: 'same', type: 'text', label: 'B' }] },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('rejects duplicate section ids, bad ids, and choice fields without enough options', () => {
    const field = { id: 'a', type: 'text', label: 'A' };
    expect(caseFormDefinitionSchema.safeParse({ sections: [{ id: 's', title: 'S', fields: [field] }, { id: 's', title: 'T', fields: [{ ...field, id: 'b' }] }] }).success).toBe(false);
    expect(caseFormDefinitionSchema.safeParse({ sections: [{ id: 'S-1', title: 'S', fields: [field] }] }).success).toBe(false);
    expect(caseFormDefinitionSchema.safeParse({ sections: [{ id: 's', title: 'S', fields: [{ id: 'c', type: 'select', label: 'C', options: [{ value: 'x', label: 'X' }] }] }] }).success).toBe(false);
    expect(caseFormDefinitionSchema.safeParse({ sections: [{ id: 's', title: 'S', fields: [{ id: 'c', type: 'text', label: 'C', options: [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }] }] }] }).success).toBe(false);
    expect(caseFormDefinitionSchema.safeParse({ sections: [{ id: 's', title: 'S', fields: [{ id: 'c', type: 'select', label: 'C', options: [{ value: 'x', label: 'X' }, { value: 'x', label: 'Y' }] }] }] }).success).toBe(false);
  });

  it('rejects an empty form and a minimum above the maximum', () => {
    expect(caseFormDefinitionSchema.safeParse({ sections: [] }).success).toBe(false);
    expect(caseFormDefinitionSchema.safeParse({ sections: [{ id: 's', title: 'S', fields: [{ id: 'n', type: 'number', label: 'N', min: 5, max: 1 }] }] }).success).toBe(false);
  });
});

describe('case form answers', () => {
  it('accepts valid answers and trims text', () => {
    const result = validateAnswers(form, {
      complaint: '  Headache  ',
      duration_days: 12,
      thermal: 'chilly',
      fears: ['dark'],
      seen_on: '2026-11-26',
      fever: false,
      name: 'Asha',
    });
    expect(result).toEqual({
      ok: true,
      answers: { complaint: 'Headache', duration_days: 12, thermal: 'chilly', fears: ['dark'], seen_on: '2026-11-26', fever: false, name: 'Asha' },
    });
  });

  it('reports a missing required field, and treats blank values as missing', () => {
    expect(validateAnswers(form, {})).toMatchObject({ ok: false, errors: { complaint: 'Required' } });
    expect(validateAnswers(form, { complaint: '   ' })).toMatchObject({ ok: false, errors: { complaint: 'Required' } });
  });

  it('lets optional fields stay empty', () => {
    expect(validateAnswers(form, { complaint: 'x', thermal: '', fears: [] })).toEqual({ ok: true, answers: { complaint: 'x' } });
  });

  it('checks each field type', () => {
    const result = validateAnswers(form, {
      complaint: 'x',
      duration_days: 900,
      thermal: 'warm',
      fears: ['dark', 'dark'],
      seen_on: '2026-02-30',
      fever: 'yes',
      name: 'Too long',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(['duration_days', 'fears', 'fever', 'name', 'seen_on', 'thermal']);
    }
    expect(validateAnswers(form, { complaint: 'x', duration_days: '5' })).toMatchObject({ ok: false, errors: { duration_days: 'Enter a number' } });
    expect(validateAnswers(form, { complaint: 'x', duration_days: -1 })).toMatchObject({ ok: false });
  });

  it('rejects fields the form does not have, and non-object input', () => {
    expect(validateAnswers(form, { complaint: 'x', surprise: 'boo' })).toMatchObject({ ok: false, errors: { surprise: 'Unknown field' } });
    expect(validateAnswers(form, 'text')).toMatchObject({ ok: false });
    expect(validateAnswers(form, ['a'])).toMatchObject({ ok: false });
    expect(validateAnswers(form, null)).toMatchObject({ ok: false });
  });

  it('ignores empty values for fields the form does not have', () => {
    expect(validateAnswers(form, { complaint: 'x', surprise: '' })).toMatchObject({ ok: true });
  });
});
