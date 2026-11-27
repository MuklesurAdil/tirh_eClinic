'use client';

import { Checkbox } from '@/components/ui/controls';
import { SelectField, TextArea, TextField } from '@/components/ui/fields';
import { t } from '@/lib/i18n';
import type { FormAnswers, FormDefinition, FormField } from '@/lib/records';

type Value = FormAnswers[string] | undefined;

/** Draws a case-taking form from its JSON definition. The API validates again on save. */
export function FormRenderer({
  schema,
  answers,
  onChange,
  errors = {},
  disabled = false,
}: {
  schema: FormDefinition;
  answers: FormAnswers;
  onChange: (answers: FormAnswers) => void;
  errors?: Record<string, string>;
  disabled?: boolean;
}) {
  function set(id: string, value: Value) {
    const next = { ...answers };
    if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) delete next[id];
    else next[id] = value;
    onChange(next);
  }

  return (
    <div className="space-y-6">
      {schema.sections.map((section) => (
        <fieldset key={section.id} className="space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5">
          <legend className="px-1 text-base font-semibold">{section.title}</legend>
          {section.description ? <p className="text-sm text-[var(--muted)]">{section.description}</p> : null}
          {section.fields.map((field) => (
            <FieldInput key={field.id} field={field} value={answers[field.id]} error={errors[field.id]} disabled={disabled} onChange={(value) => set(field.id, value)} />
          ))}
        </fieldset>
      ))}
    </div>
  );
}

function FieldInput({
  field,
  value,
  error,
  disabled,
  onChange,
}: {
  field: FormField;
  value: Value;
  error?: string;
  disabled: boolean;
  onChange: (value: Value) => void;
}) {
  const label = `${field.label}${field.unit ? ` (${field.unit})` : ''}`;
  const shared = { label, hint: field.helpText, error, disabled, required: field.required };

  switch (field.type) {
    case 'text':
      return <TextField {...shared} value={(value as string) ?? ''} maxLength={field.maxLength} onChange={(event) => onChange(event.target.value)} />;
    case 'textarea':
      return <TextArea {...shared} rows={3} value={(value as string) ?? ''} maxLength={field.maxLength} onChange={(event) => onChange(event.target.value)} />;
    case 'number':
      return (
        <TextField
          {...shared}
          type="number"
          inputMode="decimal"
          step="any"
          min={field.min}
          max={field.max}
          value={value === undefined ? '' : String(value)}
          onChange={(event) => onChange(event.target.value === '' ? undefined : Number(event.target.value))}
        />
      );
    case 'date':
      return <TextField {...shared} type="date" value={(value as string) ?? ''} onChange={(event) => onChange(event.target.value)} />;
    case 'boolean':
      return (
        <SelectField {...shared} value={value === undefined ? '' : value ? 'yes' : 'no'} onChange={(event) => onChange(event.target.value === '' ? undefined : event.target.value === 'yes')}>
          <option value="">{t('forms.choose')}</option>
          <option value="yes">{t('forms.yes')}</option>
          <option value="no">{t('forms.no')}</option>
        </SelectField>
      );
    case 'select':
      return (
        <SelectField {...shared} value={(value as string) ?? ''} onChange={(event) => onChange(event.target.value)}>
          <option value="">{t('forms.choose')}</option>
          {(field.options ?? []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </SelectField>
      );
    case 'multiselect': {
      const chosen = Array.isArray(value) ? value : [];
      return (
        <div role="group" aria-label={field.label} className="text-sm">
          <p className="font-medium">{label}</p>
          {field.helpText ? <p className="text-xs text-muted">{field.helpText}</p> : null}
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(field.options ?? []).map((option) => (
              <Checkbox
                key={option.value}
                label={option.label}
                checked={chosen.includes(option.value)}
                disabled={disabled}
                onChange={(event) => onChange(event.target.checked ? [...chosen, option.value] : chosen.filter((item) => item !== option.value))}
              />
            ))}
          </div>
          {error ? <p role="alert" data-field-error className="mt-1 text-xs text-danger">{error}</p> : null}
        </div>
      );
    }
  }
}
