'use client';

import { useState } from 'react';
import { FormRenderer } from '@/components/form-renderer';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { SelectField, TextArea, TextField } from '@/components/ui/fields';
import { ConfirmDialog } from '@/components/ui/kit';
import { t } from '@/lib/i18n';
import type { FormAnswers, FormDefinition, FormField, FormFieldType, FormSection } from '@/lib/records';

const FIELD_TYPES: FormFieldType[] = ['text', 'textarea', 'number', 'date', 'boolean', 'select', 'multiselect'];

function nextId(definition: FormDefinition, prefix: string): string {
  const used = new Set<string>();
  for (const section of definition.sections) {
    used.add(section.id);
    for (const field of section.fields) used.add(field.id);
  }
  let counter = 1;
  while (used.has(`${prefix}_${counter}`)) counter += 1;
  return `${prefix}_${counter}`;
}

function slug(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50);
}

function move<T>(list: T[], index: number, by: -1 | 1): T[] {
  const target = index + by;
  if (target < 0 || target >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
}

export function FormBuilder({ value, onChange, disabled = false }: { value: FormDefinition; onChange: (value: FormDefinition) => void; disabled?: boolean }) {
  const [preview, setPreview] = useState(false);
  const [previewAnswers, setPreviewAnswers] = useState<FormAnswers>({});

  const setSection = (index: number, section: FormSection) =>
    onChange({ sections: value.sections.map((item, at) => (at === index ? section : item)) });

  function addSection() {
    const id = nextId(value, 'section');
    const field: FormField = { id: nextId({ sections: [...value.sections, { id, title: '', fields: [] }] }, 'field'), type: 'text', label: t('forms.newField') };
    onChange({ sections: [...value.sections, { id, title: t('forms.newSection'), fields: [field] }] });
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button type="button" variant="outline" onClick={() => setPreview((current) => !current)}>
          {preview ? t('forms.close') : t('forms.preview')}
        </Button>
      </div>

      {preview ? (
        <FormRenderer schema={value} answers={previewAnswers} onChange={setPreviewAnswers} />
      ) : (
        <>
          {value.sections.map((section, sectionIndex) => (
            <SectionEditor
              key={section.id}
              definition={value}
              section={section}
              disabled={disabled}
              first={sectionIndex === 0}
              last={sectionIndex === value.sections.length - 1}
              onChange={(next) => setSection(sectionIndex, next)}
              onMove={(by) => onChange({ sections: move(value.sections, sectionIndex, by) })}
              onRemove={() => onChange({ sections: value.sections.filter((_, at) => at !== sectionIndex) })}
              canRemove={value.sections.length > 1}
            />
          ))}
          {!disabled ? (
            <Button type="button" variant="outline" onClick={addSection}>{t('forms.addSection')}</Button>
          ) : null}
        </>
      )}
    </div>
  );
}

function SectionEditor({
  definition,
  section,
  disabled,
  first,
  last,
  canRemove,
  onChange,
  onMove,
  onRemove,
}: {
  definition: FormDefinition;
  section: FormSection;
  disabled: boolean;
  first: boolean;
  last: boolean;
  canRemove: boolean;
  onChange: (section: FormSection) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [ask, setAsk] = useState(false);
  const setField = (index: number, field: FormField) => onChange({ ...section, fields: section.fields.map((item, at) => (at === index ? field : item)) });

  function addField() {
    onChange({ ...section, fields: [...section.fields, { id: nextId(definition, 'field'), type: 'text', label: t('forms.newField') }] });
  }

  return (
    <section className="space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5">
      <div className="grid gap-3 md:grid-cols-2">
        <TextField label={t('forms.sectionTitle')} value={section.title} disabled={disabled} maxLength={120} onChange={(event) => onChange({ ...section, title: event.target.value })} />
        <TextField label={t('forms.sectionDescription')} value={section.description ?? ''} disabled={disabled} maxLength={300} onChange={(event) => onChange({ ...section, description: event.target.value || undefined })} />
      </div>

      <ul className="space-y-3">
        {section.fields.map((field, index) => (
          <FieldEditor
            key={field.id}
            field={field}
            disabled={disabled}
            first={index === 0}
            last={index === section.fields.length - 1}
            canRemove={section.fields.length > 1}
            onChange={(next) => setField(index, next)}
            onMove={(by) => onChange({ ...section, fields: move(section.fields, index, by) })}
            onRemove={() => onChange({ ...section, fields: section.fields.filter((_, at) => at !== index) })}
          />
        ))}
      </ul>

      {!disabled ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={addField}>{t('forms.addField')}</Button>
          <Button type="button" variant="outline" disabled={first} onClick={() => onMove(-1)}>{t('forms.moveUp')}</Button>
          <Button type="button" variant="outline" disabled={last} onClick={() => onMove(1)}>{t('forms.moveDown')}</Button>
          <Button type="button" variant="danger" disabled={!canRemove} onClick={() => setAsk(true)}>{t('forms.removeSection')}</Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={ask}
        title={t('forms.removeSection')}
        body={section.title || t('forms.newSection')}
        confirmLabel={t('forms.removeSection')}
        onClose={() => setAsk(false)}
        onConfirm={() => {
          setAsk(false);
          onRemove();
        }}
      />
    </section>
  );
}

function FieldEditor({
  field,
  disabled,
  first,
  last,
  canRemove,
  onChange,
  onMove,
  onRemove,
}: {
  field: FormField;
  disabled: boolean;
  first: boolean;
  last: boolean;
  canRemove: boolean;
  onChange: (field: FormField) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [ask, setAsk] = useState(false);
  const choice = field.type === 'select' || field.type === 'multiselect';

  function changeType(type: FormFieldType) {
    const next: FormField = { ...field, type };
    const nowChoice = type === 'select' || type === 'multiselect';
    if (!nowChoice) delete next.options;
    if (nowChoice && !next.options) next.options = [];
    if (type !== 'number') {
      delete next.min;
      delete next.max;
      delete next.unit;
    }
    if (type !== 'text' && type !== 'textarea') delete next.maxLength;
    onChange(next);
  }

  const numberOrUndefined = (raw: string) => (raw === '' ? undefined : Number(raw));

  return (
    <li className="space-y-3 rounded-xl border border-[var(--line)] p-4">
      <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
        <TextField label={t('forms.fieldLabel')} value={field.label} disabled={disabled} maxLength={160} onChange={(event) => onChange({ ...field, label: event.target.value })} />
        <SelectField label={t('forms.fieldType')} value={field.type} disabled={disabled} onChange={(event) => changeType(event.target.value as FormFieldType)}>
          {FIELD_TYPES.map((type) => <option key={type} value={type}>{t(`forms.types.${type}`)}</option>)}
        </SelectField>
      </div>
      <TextField label={t('forms.fieldHelp')} value={field.helpText ?? ''} disabled={disabled} maxLength={300} onChange={(event) => onChange({ ...field, helpText: event.target.value || undefined })} />

      {field.type === 'number' ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField label={t('forms.fieldUnit')} value={field.unit ?? ''} disabled={disabled} maxLength={20} onChange={(event) => onChange({ ...field, unit: event.target.value || undefined })} />
          <TextField label={t('forms.fieldMin')} type="number" step="any" value={field.min ?? ''} disabled={disabled} onChange={(event) => onChange({ ...field, min: numberOrUndefined(event.target.value) })} />
          <TextField label={t('forms.fieldMax')} type="number" step="any" value={field.max ?? ''} disabled={disabled} onChange={(event) => onChange({ ...field, max: numberOrUndefined(event.target.value) })} />
        </div>
      ) : null}

      {field.type === 'text' || field.type === 'textarea' ? (
        <TextField label={t('forms.fieldMaxLength')} type="number" min={1} max={5000} value={field.maxLength ?? ''} disabled={disabled} onChange={(event) => onChange({ ...field, maxLength: numberOrUndefined(event.target.value) })} />
      ) : null}

      {choice ? <OptionsEditor field={field} disabled={disabled} onChange={onChange} /> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Checkbox label={t('forms.fieldRequired')} checked={Boolean(field.required)} disabled={disabled} onChange={(event) => onChange({ ...field, required: event.target.checked || undefined })} />
        {!disabled ? (
          <>
            <Button type="button" variant="outline" disabled={first} onClick={() => onMove(-1)}>{t('forms.moveUp')}</Button>
            <Button type="button" variant="outline" disabled={last} onClick={() => onMove(1)}>{t('forms.moveDown')}</Button>
            <Button type="button" variant="danger" disabled={!canRemove} onClick={() => setAsk(true)}>{t('forms.removeField')}</Button>
          </>
        ) : null}
      </div>
      <ConfirmDialog
        open={ask}
        title={t('forms.removeField')}
        body={field.label || t('forms.newField')}
        confirmLabel={t('forms.removeField')}
        onClose={() => setAsk(false)}
        onConfirm={() => {
          setAsk(false);
          onRemove();
        }}
      />
    </li>
  );
}

/** One option per line. Existing options keep their stored value when the wording is unchanged. */
function OptionsEditor({ field, disabled, onChange }: { field: FormField; disabled: boolean; onChange: (field: FormField) => void }) {
  const [text, setText] = useState((field.options ?? []).map((option) => option.label).join('\n'));

  function parse(raw: string) {
    setText(raw);
    const labels = raw.split('\n').map((line) => line.trim()).filter(Boolean);
    const known = new Map((field.options ?? []).map((option) => [option.label, option.value]));
    const taken = new Set<string>();
    const options = labels.map((label, index) => {
      let value = known.get(label) ?? (slug(label) || `option_${index + 1}`);
      let suffix = 2;
      const base = value;
      while (taken.has(value)) {
        value = `${base.slice(0, 55)}_${suffix}`;
        suffix += 1;
      }
      taken.add(value);
      return { value, label };
    });
    onChange({ ...field, options });
  }

  return (
    <TextArea label={`${t('forms.options')} (${t('forms.optionsHint')})`} rows={4} value={text} disabled={disabled} onChange={(event) => parse(event.target.value)} />
  );
}
