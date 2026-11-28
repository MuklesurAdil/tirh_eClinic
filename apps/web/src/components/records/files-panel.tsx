'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Notice, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { FileUpload } from '@/components/ui/controls';
import { SelectField } from '@/components/ui/fields';
import { ConfirmDialog } from '@/components/ui/kit';
import { api } from '@/lib/api';
import { reportFormError, toastSuccess } from '@/lib/toast';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import {
  ALLOWED_UPLOAD_TYPES,
  ATTACHMENT_KINDS,
  MAX_UPLOAD_BYTES,
  PATIENT_ATTACHMENT_KINDS,
  fileSize,
  type Attachment,
  type ClinicChoice,
} from '@/lib/records';
import type { RoleName } from '@/lib/session';
import { cardClass as card, listClass } from '@/components/ui/surface';


type Upload = { url: string; method: 'PUT'; headers: Record<string, string> };

export function FilesPanel({
  recordId,
  clinics,
  role,
  canUpload,
  canDelete,
  userId,
  visitId,
  fixedClinicId,
}: {
  recordId: string;
  clinics: ClinicChoice[];
  role: RoleName;
  canUpload: boolean;
  canDelete: boolean;
  userId: string;
  /** When set, the list shows only this visit's files and new files attach to it. */
  visitId?: string;
  fixedClinicId?: string;
}) {
  const isPatient = role === 'PATIENT';
  const kinds = isPatient ? PATIENT_ATTACHMENT_KINDS : ATTACHMENT_KINDS;
  const [items, setItems] = useState<Attachment[]>([]);
  const [clinicId, setClinicId] = useState(fixedClinicId ?? '');
  const [kind, setKind] = useState<string>('REPORT');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [fileKey, setFileKey] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<Attachment | null>(null);

  const load = useCallback(async () => {
    try {
      const rows = await api<Attachment[]>(`/records/${recordId}/attachments`);
      setItems(visitId ? rows.filter((row) => row.visitId === visitId) : rows);
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }, [recordId, visitId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!fixedClinicId && !clinicId && clinics[0]) setClinicId(clinics[0].id);
  }, [clinics, clinicId, fixedClinicId]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setError('');
    setMessage('');
    if (file.size > MAX_UPLOAD_BYTES) return reportFormError(setError, t('records.files.tooBig'));
    if (!(ALLOWED_UPLOAD_TYPES as readonly string[]).includes(file.type)) return reportFormError(setError, t('records.files.badType'));

    setBusy(true);
    try {
      // 1. Declare the file. 2. Send the bytes to the signed URL. 3. Confirm.
      const created = await api<{ attachment: Attachment; upload: Upload }>(`/records/${recordId}/attachments`, {
        method: 'POST',
        body: JSON.stringify({
          clinicId: fixedClinicId ?? clinicId,
          visitId,
          kind,
          fileName: file.name,
          contentType: file.type,
          sizeBytes: file.size,
        }),
      });
      const put = await fetch(created.upload.url, { method: 'PUT', headers: created.upload.headers, body: file });
      if (!put.ok) throw new Error('upload failed');
      await api(`/attachments/${created.attachment.id}/complete`, { method: 'POST' });
      setFile(null);
      setFileKey((current) => current + 1);
      setMessage(t('records.files.uploaded'));
      toastSuccess(t('records.files.uploaded'));
      await load();
    } catch (caught) {
      reportFormError(setError, caught instanceof Error && !('code' in caught) ? t('records.files.sendFailed') : caught);
    } finally {
      setBusy(false);
    }
  }

  async function download(id: string) {
    setError('');
    try {
      const signed = await api<{ url: string }>(`/attachments/${id}/download`);
      // The link forces a save, so the page stays where it is.
      window.location.assign(signed.url);
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  async function remove(id: string) {
    setError('');
    setMessage('');
    try {
      await api(`/attachments/${id}`, { method: 'DELETE' });
      setMessage(t('records.files.deleted'));
      await load();
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{t('records.files.title')}</h2>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}

      {canUpload ? (
        <form className={card} onSubmit={send}>
          <h3 className="font-medium">{t('records.files.upload')}</h3>
          {isPatient ? <p className="text-sm text-muted">{t('records.files.patientHint')}</p> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            {!fixedClinicId ? (
              <SelectField label={t('records.clinic')} value={clinicId} onChange={(event) => setClinicId(event.target.value)} required>
                {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
              </SelectField>
            ) : null}
            <SelectField label={t('records.files.kind')} value={kind} onChange={(event) => setKind(event.target.value)}>
              {kinds.map((item) => <option key={item} value={item}>{t(`records.files.kinds.${item}`)}</option>)}
            </SelectField>
          </div>
          <FileUpload
            key={fileKey}
            label={t('records.files.choose')}
            accept={ALLOWED_UPLOAD_TYPES.join(',')}
            maxBytes={MAX_UPLOAD_BYTES}
            onFile={(next) => setFile(next)}
          />
          <PrimaryButton type="submit" disabled={busy || !file || !(fixedClinicId ?? clinicId)}>
            {busy ? t('records.files.uploading') : t('records.files.send')}
          </PrimaryButton>
        </form>
      ) : null}

      {items.length === 0 ? (
        <p className="text-muted">{t('records.files.empty')}</p>
      ) : (
        <ul className={listClass}>
          {items.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{row.fileName}</p>
                <p className="text-sm text-muted">
                  {t(`records.files.kinds.${row.kind}`)} · {fileSize(row.sizeBytes)} · {row.clinicName} · {formatDateTime(row.createdAt)}
                </p>
                <p className="text-sm text-muted">{t('records.files.by', { name: row.uploadedByName, role: t(`roles.${row.uploadedByRole}`) })}</p>
                <p className="text-sm text-[var(--muted)]">{t('records.files.by', { name: row.uploadedByName, role: t(`roles.${row.uploadedByRole}`) })}</p>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => download(row.id)}>
                  {t('records.files.download')}
                </Button>
                {canDelete && (role === 'DOCTOR' || row.uploadedById === userId) ? (
                  <Button type="button" variant="danger" onClick={() => setPendingDelete(row)}>
                    {t('records.files.delete')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('records.files.delete')}
        body={pendingDelete?.fileName ?? ''}
        confirmLabel={t('records.files.delete')}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => {
          const id = pendingDelete?.id;
          setPendingDelete(null);
          if (id) void remove(id);
        }}
      />
    </section>
  );
}
