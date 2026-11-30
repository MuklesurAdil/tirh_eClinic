'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { FileUpload } from '@/components/ui/controls';
import { SelectField, TextField } from '@/components/ui/fields';
import { ConfirmDialog } from '@/components/ui/kit';
import { cardClass, listClass } from '@/components/ui/surface';
import { api, downloadFile } from '@/lib/api';
import { cn } from '@/lib/cn';
import { t } from '@/lib/i18n';
import { useClinics } from '@/lib/records';
import { useSession } from '@/lib/session';
import { reportFormError, toastSuccess } from '@/lib/toast';

type ClinicType = { id: string; name: string; isActive: boolean };
type Medicine = {
  id: string;
  name: string;
  potency: string | null;
  dosage: string | null;
  notes: string | null;
  isActive: boolean;
};
type MedicineDraft = { name: string; potency: string; dosage: string; notes: string };
type ImportResult = { accepted: number; rejected: number };
type PushResult = { clinics: number; created: number; updated: number; clinicNames?: string[] };

const blankDraft = (): MedicineDraft => ({ name: '', potency: '', dosage: '', notes: '' });

function medicineLabel(row: Pick<Medicine, 'name' | 'potency'>) {
  return [row.name, row.potency].filter(Boolean).join(' ');
}

function toDraft(row: Medicine): MedicineDraft {
  return {
    name: row.name,
    potency: row.potency ?? '',
    dosage: row.dosage ?? '',
    notes: row.notes ?? '',
  };
}

export default function MedicinesPage() {
  const { user } = useSession();
  const { clinics } = useClinics(user);
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const canManageClinic =
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'ADMIN' ||
    user?.role === 'DOCTOR' ||
    Boolean(user?.isClinicManager);

  const [types, setTypes] = useState<ClinicType[]>([]);
  const [typeId, setTypeId] = useState('');
  const [clinicId, setClinicId] = useState('');
  const [typeMedicines, setTypeMedicines] = useState<Medicine[]>([]);
  const [clinicMedicines, setClinicMedicines] = useState<Medicine[]>([]);
  const [query, setQuery] = useState('');
  const [typeForm, setTypeForm] = useState(blankDraft);
  const [clinicForm, setClinicForm] = useState(blankDraft);
  const [editing, setEditing] = useState<{ scope: 'type' | 'clinic'; id: string; draft: MedicineDraft } | null>(null);
  const [typeFileKey, setTypeFileKey] = useState(0);
  const [clinicFileKey, setClinicFileKey] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<{ scope: 'type' | 'clinic'; row: Medicine } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user || user.role === 'PATIENT') return;
    if (isSuperAdmin) {
      api<ClinicType[]>('/clinic-types')
        .then((rows) => {
          const active = rows.filter((row) => row.isActive);
          setTypes(active);
          setTypeId((current) => current || active[0]?.id || '');
        })
        .catch((caught) => reportFormError(setError, caught));
    }
  }, [user, isSuperAdmin]);

  const clinicsOfType = useMemo(
    () =>
      clinics.filter((clinic) => {
        const clinicTypeId = clinic.clinicTypeId ?? clinic.clinicType?.id;
        return !typeId || !clinicTypeId || clinicTypeId === typeId;
      }),
    [clinics, typeId],
  );

  useEffect(() => {
    const pool = isSuperAdmin && typeId ? clinicsOfType : clinics;
    setClinicId((current) => (pool.some((clinic) => clinic.id === current) ? current : pool[0]?.id || ''));
  }, [clinics, clinicsOfType, isSuperAdmin, typeId]);

  const loadTypeMedicines = useCallback(async () => {
    if (!typeId || !isSuperAdmin) return;
    setTypeMedicines(await api<Medicine[]>(`/medicines/types/${typeId}`));
  }, [typeId, isSuperAdmin]);

  const loadClinicMedicines = useCallback(async () => {
    if (!clinicId || !canManageClinic) return;
    setClinicMedicines(await api<Medicine[]>(`/medicines/clinics/${clinicId}`));
  }, [clinicId, canManageClinic]);

  useEffect(() => {
    void loadTypeMedicines().catch((caught) => reportFormError(setError, caught));
  }, [loadTypeMedicines]);

  useEffect(() => {
    void loadClinicMedicines().catch((caught) => reportFormError(setError, caught));
  }, [loadClinicMedicines]);

  const searchNeedle = query.trim().toLowerCase();
  const typeMatches = useMemo(
    () =>
      searchNeedle
        ? typeMedicines.filter((row) => medicineLabel(row).toLowerCase().includes(searchNeedle))
        : [],
    [typeMedicines, searchNeedle],
  );
  const clinicMatches = useMemo(
    () =>
      searchNeedle
        ? clinicMedicines.filter((row) => medicineLabel(row).toLowerCase().includes(searchNeedle))
        : [],
    [clinicMedicines, searchNeedle],
  );

  if (!user || user.role === 'PATIENT' || !canManageClinic) {
    return (
      <div className="space-y-4">
        <PageTitle title={t('medicines.title')} />
        <Notice tone="danger">{t('medicines.denied')}</Notice>
      </div>
    );
  }

  async function addTypeMedicine(event: FormEvent) {
    event.preventDefault();
    if (!typeId) return;
    setBusy(true);
    setError('');
    try {
      await api(`/medicines/types/${typeId}`, { method: 'POST', body: JSON.stringify(typeForm) });
      setTypeForm(blankDraft());
      toastSuccess(t('medicines.saved'));
      await loadTypeMedicines();
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  async function addClinicMedicine(event: FormEvent) {
    event.preventDefault();
    if (!clinicId) return;
    setBusy(true);
    setError('');
    try {
      await api(`/medicines/clinics/${clinicId}`, { method: 'POST', body: JSON.stringify(clinicForm) });
      setClinicForm(blankDraft());
      toastSuccess(t('medicines.saved'));
      await loadClinicMedicines();
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError('');
    try {
      const path =
        editing.scope === 'type'
          ? `/medicines/types/items/${editing.id}`
          : `/medicines/clinics/items/${editing.id}`;
      await api(path, { method: 'PATCH', body: JSON.stringify(editing.draft) });
      setEditing(null);
      toastSuccess(t('medicines.saved'));
      if (editing.scope === 'type') await loadTypeMedicines();
      else await loadClinicMedicines();
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  async function pushType(targetClinicId?: string) {
    if (!typeId) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<PushResult>(`/medicines/types/${typeId}/push`, {
        method: 'POST',
        body: JSON.stringify(targetClinicId ? { clinicId: targetClinicId } : {}),
      });
      if (targetClinicId) {
        toastSuccess(
          t('medicines.pushedOne', {
            name: result.clinicNames?.[0] ?? t('medicines.chooseClinic'),
            created: result.created,
            updated: result.updated,
          }),
        );
      } else {
        toastSuccess(
          t('medicines.pushed', {
            clinics: result.clinics,
            created: result.created,
            updated: result.updated,
          }),
        );
      }
      await loadClinicMedicines();
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  async function importMedicines(scope: 'type' | 'clinic', file: File) {
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.set('file', file);
      const path = scope === 'type' ? `/medicines/types/${typeId}/import` : `/medicines/clinics/${clinicId}/import`;
      const result = await api<ImportResult>(path, { method: 'POST', body });
      if (scope === 'type') setTypeFileKey((value) => value + 1);
      else setClinicFileKey((value) => value + 1);
      toastSuccess(t('medicines.importResult', { accepted: result.accepted, rejected: result.rejected }));
      if (scope === 'type') await loadTypeMedicines();
      else await loadClinicMedicines();
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setBusy(true);
    setError('');
    try {
      const path =
        pendingDelete.scope === 'type'
          ? `/medicines/types/items/${pendingDelete.row.id}`
          : `/medicines/clinics/items/${pendingDelete.row.id}`;
      await api(path, { method: 'DELETE' });
      setPendingDelete(null);
      if (editing?.id === pendingDelete.row.id) setEditing(null);
      toastSuccess(t('medicines.deleted'));
      if (pendingDelete.scope === 'type') await loadTypeMedicines();
      else await loadClinicMedicines();
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title={t('medicines.title')} intro={t('medicines.intro')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <section className={cn(cardClass, 'space-y-4')}>
        <TextField
          label={t('medicines.search')}
          hint={t('medicines.searchHint')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('medicines.name')}
          autoComplete="off"
        />
        {searchNeedle ? (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-ink">{t('medicines.searchResults')}</h2>
            {typeMatches.length === 0 && clinicMatches.length === 0 ? (
              <p className="text-sm text-muted">{t('medicines.searchNone')}</p>
            ) : (
              <ul className={listClass}>
                {typeMatches.map((row) => (
                  <li key={`type-${row.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="font-medium">{medicineLabel(row)}</p>
                      <p className="text-sm text-muted">
                        {[t('medicines.platformTitle'), row.dosage, row.notes].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {isSuperAdmin ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setEditing({ scope: 'type', id: row.id, draft: toDraft(row) })}
                      >
                        {t('medicines.edit')}
                      </Button>
                    ) : null}
                  </li>
                ))}
                {clinicMatches.map((row) => (
                  <li key={`clinic-${row.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="font-medium">{medicineLabel(row)}</p>
                      <p className="text-sm text-muted">
                        {[t('medicines.clinicTitle'), row.dosage, row.notes].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEditing({ scope: 'clinic', id: row.id, draft: toDraft(row) })}
                    >
                      {t('medicines.edit')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
        <div className="flex items-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => void downloadFile('/medicines/import/template', 'medicine-import-template.xlsx')}
          >
            {t('medicines.importTemplate')}
          </Button>
        </div>
      </section>

      {isSuperAdmin ? (
        <section className={cn(cardClass, 'space-y-4')}>
          <div>
            <h2 className="text-lg font-semibold">{t('medicines.platformTitle')}</h2>
            <p className="mt-1 text-sm text-muted">{t('medicines.platformIntro')}</p>
          </div>
          <SelectField label={t('medicines.chooseType')} value={typeId} onChange={(event) => setTypeId(event.target.value)} required>
            {types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={t('medicines.chooseClinic')}
            value={clinicId}
            onChange={(event) => setClinicId(event.target.value)}
            hint={t('medicines.pushClinic')}
          >
            {clinicsOfType.map((clinic) => (
              <option key={clinic.id} value={clinic.id}>
                {clinic.name}
              </option>
            ))}
          </SelectField>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" loading={busy} disabled={!clinicId} onClick={() => void pushType(clinicId)}>
              {t('medicines.pushClinic')}
            </Button>
            <Button type="button" variant="outline" loading={busy} onClick={() => void pushType()}>
              {t('medicines.pushAll')}
            </Button>
          </div>
          <MedicineForm values={typeForm} onChange={setTypeForm} onSubmit={addTypeMedicine} busy={busy} submitLabel={t('medicines.add')} />
          <FileUpload
            key={typeFileKey}
            label={t('medicines.import')}
            accept=".xlsx,.xls"
            onFile={(file) => void importMedicines('type', file)}
          />
          {editing?.scope === 'type' ? (
            <MedicineForm
              values={editing.draft}
              onChange={(draft) => setEditing({ ...editing, draft })}
              onSubmit={saveEdit}
              busy={busy}
              submitLabel={t('medicines.save')}
              extraAction={
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                  {t('medicines.cancelEdit')}
                </Button>
              }
            />
          ) : null}
          <MedicineList
            rows={searchNeedle ? typeMatches : typeMedicines}
            onEdit={(row) => setEditing({ scope: 'type', id: row.id, draft: toDraft(row) })}
            onDelete={(row) => setPendingDelete({ scope: 'type', row })}
          />
        </section>
      ) : null}

      <section className={cn(cardClass, 'space-y-4')}>
        <div>
          <h2 className="text-lg font-semibold">{t('medicines.clinicTitle')}</h2>
          <p className="mt-1 text-sm text-muted">{t('medicines.clinicIntro')}</p>
        </div>
        <SelectField
          label={t('medicines.chooseClinic')}
          value={clinicId}
          onChange={(event) => setClinicId(event.target.value)}
          required
        >
          {(isSuperAdmin && clinicsOfType.length > 0 ? clinicsOfType : clinics).map((clinic) => (
            <option key={clinic.id} value={clinic.id}>
              {clinic.name}
            </option>
          ))}
        </SelectField>
        <MedicineForm
          values={clinicForm}
          onChange={setClinicForm}
          onSubmit={addClinicMedicine}
          busy={busy}
          submitLabel={t('medicines.add')}
        />
        <FileUpload
          key={clinicFileKey}
          label={t('medicines.import')}
          accept=".xlsx,.xls"
          onFile={(file) => void importMedicines('clinic', file)}
        />
        {editing?.scope === 'clinic' ? (
          <MedicineForm
            values={editing.draft}
            onChange={(draft) => setEditing({ ...editing, draft })}
            onSubmit={saveEdit}
            busy={busy}
            submitLabel={t('medicines.save')}
            extraAction={
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                {t('medicines.cancelEdit')}
              </Button>
            }
          />
        ) : null}
        <MedicineList
          rows={searchNeedle ? clinicMatches : clinicMedicines}
          onEdit={(row) => setEditing({ scope: 'clinic', id: row.id, draft: toDraft(row) })}
          onDelete={(row) => setPendingDelete({ scope: 'clinic', row })}
        />
      </section>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={t('medicines.deleteTitle')}
        body={t('medicines.deleteBody', {
          name: pendingDelete ? medicineLabel(pendingDelete.row) : '',
        })}
        confirmLabel={t('medicines.delete')}
        pending={busy}
        onClose={() => {
          if (!busy) setPendingDelete(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

function MedicineForm({
  values,
  onChange,
  onSubmit,
  busy,
  submitLabel,
  extraAction,
}: {
  values: MedicineDraft;
  onChange: (next: MedicineDraft) => void;
  onSubmit: (event: FormEvent) => void;
  busy: boolean;
  submitLabel: string;
  extraAction?: React.ReactNode;
}) {
  return (
    <form className="grid gap-3 md:grid-cols-2" onSubmit={onSubmit}>
      <TextField
        label={t('medicines.name')}
        value={values.name}
        onChange={(event) => onChange({ ...values, name: event.target.value })}
        required
      />
      <TextField
        label={t('medicines.potency')}
        value={values.potency}
        onChange={(event) => onChange({ ...values, potency: event.target.value })}
      />
      <TextField
        label={t('medicines.dosage')}
        value={values.dosage}
        onChange={(event) => onChange({ ...values, dosage: event.target.value })}
      />
      <TextField
        label={t('medicines.notes')}
        value={values.notes}
        onChange={(event) => onChange({ ...values, notes: event.target.value })}
      />
      <div className="md:col-span-2 flex flex-wrap gap-2">
        <PrimaryButton type="submit" loading={busy}>
          {submitLabel}
        </PrimaryButton>
        {extraAction}
      </div>
    </form>
  );
}

function MedicineList({
  rows,
  onEdit,
  onDelete,
}: {
  rows: Medicine[];
  onEdit: (row: Medicine) => void;
  onDelete: (row: Medicine) => void;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted">{t('medicines.empty')}</p>;
  return (
    <ul className={listClass}>
      {rows.map((row) => (
        <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="font-medium">{medicineLabel(row)}</p>
            <p className="text-sm text-muted">
              {[row.dosage, row.notes, row.isActive ? t('medicines.active') : t('medicines.inactive')]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => onEdit(row)}>
              {t('medicines.edit')}
            </Button>
            <Button type="button" variant="danger" onClick={() => onDelete(row)}>
              {t('medicines.delete')}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
