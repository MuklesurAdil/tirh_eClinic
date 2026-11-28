'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { FormRenderer } from '@/components/form-renderer';
import { PrescriptionPanel } from '@/components/prescription-panel';
import { FilesPanel } from '@/components/records/files-panel';
import { VitalsPanel } from '@/components/records/vitals-panel';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { SelectField, TextArea, TextField } from '@/components/ui/fields';
import { ApiError, api } from '@/lib/api';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import {
  canOpenRecords,
  type CaseFormSubmission,
  type CaseFormTemplate,
  type CaseFormTemplateDetail,
  type FormAnswers,
  type FormDefinition,
  type RecordDetail,
  type Visit,
} from '@/lib/records';
import { useSession } from '@/lib/session';
import { cardClass as card } from '@/components/ui/surface';
import { reportFormError } from '@/lib/toast';


type Editing = { templateId: string; name: string; version: number; schema: FormDefinition; answers: FormAnswers };

export default function VisitPage() {
  const { user } = useSession();
  const params = useParams<{ id: string }>();
  const visitId = params.id;
  const [visit, setVisit] = useState<Visit | null>(null);
  const [record, setRecord] = useState<RecordDetail | null>(null);
  const [submissions, setSubmissions] = useState<CaseFormSubmission[]>([]);
  const [templates, setTemplates] = useState<CaseFormTemplate[]>([]);
  const [complaint, setComplaint] = useState('');
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [noteErrors, setNoteErrors] = useState<Record<string, string[]>>({});
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const allowed = Boolean(user && user.role !== 'PATIENT' && canOpenRecords(user));
  const canWrite = Boolean(record?.access.canWriteClinical);
  const canEditRecord = Boolean(record?.access.canEdit);

  const loadSubmissions = useCallback(async () => {
    setSubmissions(await api<CaseFormSubmission[]>(`/visits/${visitId}/case-forms`));
  }, [visitId]);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    (async () => {
      try {
        const [loaded, forms] = await Promise.all([
          api<Visit>(`/visits/${visitId}`),
          api<CaseFormSubmission[]>(`/visits/${visitId}/case-forms`),
        ]);
        const owner = await api<RecordDetail>(`/records/${loaded.recordId}`);
        if (!active) return;
        setVisit(loaded);
        setRecord(owner);
        setComplaint(loaded.chiefComplaint ?? '');
        setNotes(loaded.notes ?? '');
        setSubmissions(forms);
        if (owner.access.canWriteClinical) {
          const list = await api<CaseFormTemplate[]>(`/case-forms/templates?clinicId=${loaded.clinicId}`);
          if (active) setTemplates(list.filter((item) => item.isActive));
        }
      } catch (caught) {
        if (active) reportFormError(setError, caught);
      }
    })();
    return () => {
      active = false;
    };
  }, [allowed, visitId]);

  if (!user) return null;
  if (!allowed) {
    return (
      <div className="space-y-4">
        <PageTitle title={t('visits.title')} />
        <Notice tone="danger">{user.role === 'PATIENT' ? t('common.denied') : t('errors.RECORDS_NOT_DELEGATED')}</Notice>
      </div>
    );
  }

  async function saveNotes(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    setNoteErrors({});
    try {
      const updated = await api<Visit>(`/visits/${visitId}`, { method: 'PATCH', body: JSON.stringify({ chiefComplaint: complaint, notes }) });
      setVisit(updated);
      setMessage(t('visits.notesSaved'));
    } catch (caught) {
      if (caught instanceof ApiError && caught.fieldErrors) setNoteErrors(caught.fieldErrors);
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  async function startForm() {
    if (!chosen) return;
    setError('');
    setMessage('');
    setFormErrors({});
    try {
      const existing = submissions.find((item) => item.templateId === chosen);
      if (existing) {
        setEditing({ templateId: existing.templateId, name: existing.templateName, version: existing.version, schema: existing.schema, answers: { ...existing.answers } });
        return;
      }
      const detail = await api<CaseFormTemplateDetail>(`/case-forms/templates/${chosen}`);
      setEditing({ templateId: detail.id, name: detail.name, version: detail.version, schema: detail.schema, answers: {} });
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  async function saveForm() {
    if (!editing) return;
    setBusy(true);
    setError('');
    setMessage('');
    setFormErrors({});
    try {
      await api(`/visits/${visitId}/case-forms/${editing.templateId}`, { method: 'PUT', body: JSON.stringify({ answers: editing.answers }) });
      await loadSubmissions();
      setEditing(null);
      setChosen('');
      setMessage(t('visits.formSaved'));
    } catch (caught) {
      if (caught instanceof ApiError && caught.fieldErrors) {
        setFormErrors(Object.fromEntries(Object.entries(caught.fieldErrors).map(([key, list]) => [key, list[0]])));
        // The banner is at the top of a long page, so bring the first problem into view.
        requestAnimationFrame(() => document.querySelector('[data-field-error]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      }
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link href={visit ? `/records/${visit.recordId}` : '/records'} className="text-sm font-medium text-brand-dark">{t('visits.back')}</Link>
      <PageTitle
        title={t('visits.title')}
        intro={visit ? `${record?.name ?? ''} · ${t('visits.when', { date: formatDateTime(visit.visitedAt) })} · ${visit.clinicName}` : undefined}
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}
      {record && !canWrite ? <Notice>{t('visits.readOnly')}</Notice> : null}

      {visit && record ? (
        <>
          <form className={card} onSubmit={saveNotes}>
            <h2 className="text-lg font-semibold">{t('visits.notesTitle')}</h2>
            <TextField label={t('records.chiefComplaint')} error={noteErrors.chiefComplaint?.[0]} value={complaint} disabled={!canWrite} onChange={(event) => setComplaint(event.target.value)} required maxLength={500} />
            <TextArea label={t('records.notes')} error={noteErrors.notes?.[0]} rows={6} value={notes} disabled={!canWrite} onChange={(event) => setNotes(event.target.value)} maxLength={20000} />
            {canWrite ? <PrimaryButton type="submit" disabled={busy}>{t('visits.saveNotes')}</PrimaryButton> : null}
          </form>

          <section className="space-y-4">
            <h2 className="text-lg font-semibold">{t('visits.formsTitle')}</h2>
            {user.role === 'STAFF' ? <p className="text-sm text-muted">{t('visits.staffNoForms')}</p> : null}

            {canWrite && !editing ? (
              templates.length === 0 ? (
                <p className="text-muted">{t('visits.noTemplates')}</p>
              ) : (
                <div className={`${card} md:grid md:grid-cols-[1fr_auto] md:items-end md:gap-4 md:space-y-0`}>
                  <SelectField label={t('visits.chooseForm')} value={chosen} onChange={(event) => setChosen(event.target.value)}>
                    <option value="" />
                    {templates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </SelectField>
                  <PrimaryButton disabled={!chosen} onClick={startForm}>{t('visits.startForm')}</PrimaryButton>
                </div>
              )
            ) : null}

            {editing ? (
              <div className="space-y-4">
                <h3 className="font-medium">{editing.name} · {t('forms.version', { version: editing.version })}</h3>
                <FormRenderer schema={editing.schema} answers={editing.answers} errors={formErrors} onChange={(answers) => setEditing({ ...editing, answers })} />
                <div className="flex gap-2">
                  <PrimaryButton disabled={busy} onClick={saveForm}>{t('visits.saveForm')}</PrimaryButton>
                  <Button type="button" variant="outline" onClick={() => { setEditing(null); setFormErrors({}); }}>
                    {t('common.cancel')}
                  </Button>
                </div>
              </div>
            ) : null}

            {submissions.length === 0 && !editing ? <p className="text-muted">{t('visits.noForms')}</p> : null}
            {!editing
              ? submissions.map((submission) => (
                  <details key={submission.id} className={card}>
                    <summary className="cursor-pointer font-medium">
                      {submission.templateName} · {t('visits.filled', { version: submission.version })} · {formatDateTime(submission.updatedAt)}
                    </summary>
                    <div className="mt-4 space-y-4">
                      <FormRenderer schema={submission.schema} answers={submission.answers} onChange={() => undefined} disabled />
                      {canWrite ? (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() =>
                            setEditing({ templateId: submission.templateId, name: submission.templateName, version: submission.version, schema: submission.schema, answers: { ...submission.answers } })
                          }
                        >
                          {t('visits.edit')}
                        </Button>
                      ) : null}
                    </div>
                  </details>
                ))
              : null}
          </section>

          {record.access.canSeeClinicalText ? (
            <PrescriptionPanel visitId={visit.id} canWrite={canWrite} hasRegistration={Boolean(user.registrationNumber)} />
          ) : null}

          <VitalsPanel recordId={record.id} clinics={[]} canEdit={canEditRecord} visitId={visit.id} fixedClinicId={visit.clinicId} />
          <FilesPanel
            recordId={record.id}
            clinics={[]}
            role={user.role}
            userId={user.id}
            canUpload={canEditRecord}
            canDelete={canEditRecord}
            visitId={visit.id}
            fixedClinicId={visit.clinicId}
          />
        </>
      ) : null}
    </div>
  );
}
