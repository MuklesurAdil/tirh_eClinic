'use client';

import { useCallback, useEffect, useState } from 'react';
import { Notice } from '@/components/shell';
import { Checkbox } from '@/components/ui/controls';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { cardClass as card } from '@/components/ui/surface';
import { reportFormError } from '@/lib/toast';

type StaffMember = { id: string; name: string; mobile: string | null; email: string | null; isActive: boolean; permissions: string[] };


/** The clinic's owner decides which patient-record permissions each staff member holds. */
export function StaffAccess({ clinicId, canEdit }: { clinicId: string; canEdit: boolean }) {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setStaff(await api<StaffMember[]>(`/users/clinic-staff?clinicId=${clinicId}`));
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setLoaded(true);
    }
  }, [clinicId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function update(member: StaffMember, key: 'RECORDS_VIEW' | 'RECORDS_EDIT' | 'BILLING', on: boolean) {
    setError('');
    setMessage('');
    const held = new Set(member.permissions.filter((item) => item === 'RECORDS_VIEW' || item === 'RECORDS_EDIT' || item === 'BILLING'));
    if (on) held.add(key);
    else held.delete(key);
    // Editing needs viewing. Removing view removes edit as well.
    if (key === 'RECORDS_VIEW' && !on) held.delete('RECORDS_EDIT');
    if (key === 'RECORDS_EDIT' && on) held.add('RECORDS_VIEW');
    try {
      await api(`/users/${member.id}/staff-permissions`, { method: 'PUT', body: JSON.stringify({ permissions: [...held] }) });
      setMessage(t('clinics.staffSaved', { name: member.name }));
      await load();
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">{t('clinics.staffAccessTitle')}</h2>
      <p className="text-sm text-muted">{t('clinics.staffAccessHint')}</p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}
      {loaded && staff.length === 0 ? <p className="text-muted">{t('clinics.staffNone')}</p> : null}
      <ul className="divide-y divide-line">
        {staff.map((member) => {
          const canView = member.permissions.includes('RECORDS_VIEW') || member.permissions.includes('RECORDS_EDIT');
          const canChange = member.permissions.includes('RECORDS_EDIT');
          const canBill = member.permissions.includes('BILLING');
          return (
            <li key={member.id} className="space-y-2 py-3">
              <p className="font-medium">{member.name}{member.isActive ? '' : ` · ${t('clinics.inactive')}`}</p>
              <div className="flex flex-wrap gap-4">
                <Checkbox label={t('clinics.permView')} checked={canView} disabled={!canEdit} onChange={(event) => update(member, 'RECORDS_VIEW', event.target.checked)} />
                <Checkbox label={t('clinics.permEdit')} checked={canChange} disabled={!canEdit} onChange={(event) => update(member, 'RECORDS_EDIT', event.target.checked)} />
                <Checkbox label={t('clinics.permBilling')} checked={canBill} disabled={!canEdit} onChange={(event) => update(member, 'BILLING', event.target.checked)} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
