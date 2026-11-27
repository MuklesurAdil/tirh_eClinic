'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { FormBuilder } from '@/components/form-builder';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/fields';
import { ApiError, api, errorText } from '@/lib/api';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import type { CaseFormTemplate, CaseFormTemplateDetail, FormDefinition } from '@/lib/records';
import { useSession } from '@/lib/session';

const card = 'space-y-4 rounded-2xl border border-[var(--line)] bg-white p-5';

type Draft = {
  id: string | null;
  name: string;
  description: string;
  schema: FormDefinition;
  isActive: boolean;
  currentVersion: number;
  /** The version on screen. Older versions are read-only. */
  shownVersion: number;
  versions: { version: number; createdAt: string }[];
};

const BLANK: FormDefinition = {
  sections: [{ id: 'section_1', title: 'New section', fields: [{ id: 'field_1', type: 'text', label: 'New question' }] }],
};

export default function CaseFormsPage() {
  const { user } = useSession();
  const params = useParams<{ id: string }>();
  const clinicId = params.id;
  const [templates, setTemplates] = useState<CaseFormTemplate[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [details, setDetails] = useState<string[]>([]);

  const allowed = Boolean(user && (user.role === 'DOCTOR' || user.role === 'ADMIN' || user.role === 'SUPER_ADMIN'));
  const canEdit = user?.role === 'DOCTOR';

  const load = useCallback(async () => {
    try {
      setTemplates(await api<CaseFormTemplate[]>(`/case-forms/templates?clinicId=${clinicId}`));
    } catch (caught) {
      setError(errorText(caught));
    }
  }, [clinicId]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  if (!user) return null;
  if (!allowed) {
    return (
      <div className="space-y-4">
        <PageTitle title={t('forms.title')} />
        <Notice tone="danger">{t('common.denied')}</Notice>
      </div>
    );
  }

  function fail(caught: unknown) {
    setError(errorText(caught));
    if (caught instanceof ApiError && caught.fieldErrors) setDetails(Object.values(caught.fieldErrors).flat());
  }

  function reset() {
    setError('');
    setMessage('');
    setDetails([]);
  }

  function fromDetail(detail: CaseFormTemplateDetail): Draft {
    return {
      id: detail.id,
      name: detail.name,
      description: detail.description ?? '',
      schema: detail.schema,
      isActive: detail.isActive,
      currentVersion: detail.currentVersion,
      shownVersion: detail.version,
      versions: detail.versions,
    };
  }

  async function open(id: string, version?: number) {
    reset();
    try {
      const query = version ? `?version=${version}` : '';
      setDraft(fromDetail(await api<CaseFormTemplateDetail>(`/case-forms/templates/${id}${query}`)));
    } catch (caught) {
      fail(caught);
    }
  }

  async function startFromStarter() {
    reset();
    try {
      const starter = await api<{ name: string; schema: FormDefinition }>('/case-forms/starter');
      setDraft({ id: null, name: starter.name, description: '', schema: starter.schema, isActive: true, currentVersion: 1, shownVersion: 1, versions: [] });
    } catch (caught) {
      fail(caught);
    }
  }

  async function save() {
    if (!draft) return;
    reset();
    setBusy(true);
    try {
      if (draft.id === null) {
        const created = await api<CaseFormTemplate>('/case-forms/templates', {
          method: 'POST',
          body: JSON.stringify({ clinicId, name: draft.name, description: draft.description || undefined, schema: draft.schema }),
        });
        await load();
        await open(created.id);
        setMessage(t('forms.created'));
      } else {
        const updated = await api<CaseFormTemplate>(`/case-forms/templates/${draft.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name: draft.name, description: draft.description || null, schema: draft.schema }),
        });
        await load();
        await open(updated.id);
        setMessage(updated.currentVersion > draft.currentVersion ? t('forms.savedNewVersion', { version: updated.currentVersion }) : t('forms.saved'));
      }
    } catch (caught) {
      fail(caught);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(template: CaseFormTemplate) {
    reset();
    try {
      await api(`/case-forms/templates/${template.id}`, { method: 'PUT', body: JSON.stringify({ isActive: !template.isActive }) });
      await load();
      if (draft?.id === template.id) setDraft({ ...draft, isActive: !template.isActive });
    } catch (caught) {
      fail(caught);
    }
  }

  const viewingOld = draft ? draft.id !== null && draft.shownVersion !== draft.currentVersion : false;

  return (
    <div className="space-y-6">
      <Link href={`/clinics/${clinicId}`} className="text-sm font-medium text-[var(--brand-dark)]">{t('forms.back')}</Link>
      <PageTitle title={t('forms.title')} intro={t('forms.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {details.length > 0 ? <ul className="list-disc pl-6 text-sm text-[var(--danger)]">{details.map((line, index) => <li key={index}>{line}</li>)}</ul> : null}
      {message ? <Notice>{message}</Notice> : null}
      {!canEdit ? <Notice>{t('forms.readOnly')}</Notice> : null}

      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          <PrimaryButton onClick={startFromStarter}>{t('forms.useStarter')}</PrimaryButton>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              reset();
              setDraft({ id: null, name: '', description: '', schema: BLANK, isActive: true, currentVersion: 1, shownVersion: 1, versions: [] });
            }}
          >
            {t('forms.newBlank')}
          </Button>
        </div>
      ) : null}

      {templates.length === 0 ? (
        <p className="text-[var(--muted)]">{t('forms.empty')}</p>
      ) : (
        <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          {templates.map((template) => (
            <li key={template.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium">{template.name}</p>
                <p className="text-sm text-[var(--muted)]">
                  {t('forms.version', { version: template.currentVersion })} · {template.isActive ? t('forms.active') : t('forms.inactive')} · {formatDateTime(template.updatedAt)}
                </p>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => open(template.id)}>
                  {canEdit ? t('forms.edit') : t('forms.preview')}
                </Button>
                {canEdit ? (
                  <Button type="button" variant="outline" onClick={() => toggle(template)}>
                    {template.isActive ? t('forms.deactivate') : t('forms.activate')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {draft ? (
        <section className={card}>
          <div className="grid gap-3 md:grid-cols-2">
            <TextField label={t('forms.name')} value={draft.name} disabled={!canEdit || viewingOld} maxLength={120} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            <TextField label={t('forms.description')} value={draft.description} disabled={!canEdit || viewingOld} maxLength={300} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
          </div>

          {draft.versions.length > 1 ? (
            <SelectField label={t('forms.version', { version: draft.shownVersion })} value={draft.shownVersion} onChange={(event) => draft.id && open(draft.id, Number(event.target.value))}>
              {draft.versions.map((item) => (
                <option key={item.version} value={item.version}>
                  {t('forms.version', { version: item.version })} · {formatDateTime(item.createdAt)}
                </option>
              ))}
            </SelectField>
          ) : null}

          <FormBuilder
            key={`${draft.id ?? 'new'}-${draft.shownVersion}`}
            value={draft.schema}
            disabled={!canEdit || viewingOld}
            onChange={(schema) => setDraft({ ...draft, schema })}
          />

          <div className="flex flex-wrap gap-2">
            {canEdit && !viewingOld ? <PrimaryButton disabled={busy || draft.name.trim().length < 2} onClick={save}>{t('forms.save')}</PrimaryButton> : null}
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>{t('forms.close')}</Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
