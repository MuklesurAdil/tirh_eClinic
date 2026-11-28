'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Notice, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { FileUpload } from '@/components/ui/controls';
import { SelectField } from '@/components/ui/fields';
import { api, downloadFile } from '@/lib/api';
import { t } from '@/lib/i18n';
import { useClinics } from '@/lib/records';
import type { SessionUser } from '@/lib/session';
import { reportFormError, toastSuccess } from '@/lib/toast';
import { cardClass as card } from '@/components/ui/surface';


type DirectoryRow = {
  id: string;
  name: string;
  mobile: string;
  registered: boolean;
};

type ImportReport = {
  accepted: number;
  rejected: number;
  rows: Array<{ rowNumber: number; status: string; errors: string[]; name: string | null; mobile: string | null }>;
};

export function PatientImport({ user }: { user: SessionUser }) {
  const { clinics } = useClinics(user);
  const [clinicId, setClinicId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [people, setPeople] = useState<DirectoryRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canImport = user.role === 'DOCTOR' || (user.role === 'STAFF' && user.permissions.includes('RECORDS_EDIT'));

  useEffect(() => {
    setClinicId((current) => current || clinics[0]?.id || '');
  }, [clinics]);

  const load = useCallback(async () => {
    if (!clinicId) return;
    try {
      setPeople(await api<DirectoryRow[]>(`/clinics/${clinicId}/imported-patients`));
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }, [clinicId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || !clinicId) return;
    setBusy(true);
    setError('');
    setReport(null);
    try {
      const body = new FormData();
      body.set('file', file);
      const result = await api<ImportReport>(`/clinics/${clinicId}/patient-imports`, { method: 'POST', body });
      setReport(result);
      setFile(null);
      setFileKey((value) => value + 1);
      toastSuccess(t('records.importResult', { accepted: result.accepted, rejected: result.rejected }));
      await load();
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  if (!clinicId && clinics.length === 0) return null;

  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">{t('records.importTitle')}</h2>
      <p className="text-sm text-muted">{t('records.importHint')}</p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {report ? <Notice>{t('records.importResult', { accepted: report.accepted, rejected: report.rejected })}</Notice> : null}
      {canImport ? (
        <form className="space-y-4" onSubmit={submit}>
          {clinics.length > 1 ? (
            <SelectField label={t('records.importClinic')} value={clinicId} onChange={(event) => setClinicId(event.target.value)}>
              {clinics.map((clinic) => (
                <option key={clinic.id} value={clinic.id}>{clinic.name}</option>
              ))}
            </SelectField>
          ) : null}
          <FileUpload
            key={fileKey}
            label={t('records.importFile')}
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            onFile={(next) => setFile(next)}
          />
          <div className="flex flex-wrap gap-3">
            <PrimaryButton type="submit" disabled={busy || !file}>{t('records.importButton')}</PrimaryButton>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                void downloadFile(`/clinics/${clinicId}/patient-imports/template`, 'patient-import.xlsx').catch((caught) => reportFormError(setError, caught));
              }}
            >
              {t('records.importTemplate')}
            </Button>
          </div>
        </form>
      ) : null}
      {report && report.rows.some((row) => row.status === 'REJECTED') ? (
        <ul className="space-y-2 text-sm">
          {report.rows.filter((row) => row.status === 'REJECTED').map((row) => (
            <li key={row.rowNumber}>
              {t('records.importRow', { row: row.rowNumber })}
              {row.name ? ` · ${row.name}` : ''}
              {row.mobile ? ` · ${row.mobile}` : ''}
              {' — '}
              {row.errors.map((code) => t(`records.rowError.${code}`)).join(', ')}
            </li>
          ))}
        </ul>
      ) : null}
      {people.length === 0 ? (
        <p className="text-sm text-muted">{t('records.importEmpty')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {people.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <span>{person.name} · {person.mobile}</span>
              <span className="text-muted">{person.registered ? t('records.importRegistered') : t('records.importWaiting')}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
