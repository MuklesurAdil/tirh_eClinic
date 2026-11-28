'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AllergiesPanel } from '@/components/records/allergies-panel';
import { FilesPanel } from '@/components/records/files-panel';
import { ProfilePanel } from '@/components/records/profile-panel';
import { TimelinePanel } from '@/components/records/timeline-panel';
import { VisitsPanel } from '@/components/records/visits-panel';
import { VitalsPanel } from '@/components/records/vitals-panel';
import { Notice, PageTitle } from '@/components/shell';
import { Tabs } from '@/components/ui/kit';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { canOpenRecords, useClinics, type RecordDetail, type RecordSummary } from '@/lib/records';
import { useSession } from '@/lib/session';
import { reportFormError } from '@/lib/toast';

const TABS = ['timeline', 'visits', 'vitals', 'allergies', 'files', 'profile'] as const;
type Tab = (typeof TABS)[number];

export default function RecordPage() {
  const { user } = useSession();
  const params = useParams<{ id: string }>();
  const recordId = params.id;
  const [record, setRecord] = useState<RecordDetail | null>(null);
  const [tab, setTab] = useState<Tab>('timeline');
  const [error, setError] = useState('');
  const { clinics } = useClinics(user);

  const allowed = Boolean(user && canOpenRecords(user));

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api<RecordDetail>(`/records/${recordId}`)
      .then((loaded) => {
        if (active) setRecord(loaded);
      })
      .catch((caught) => {
        if (active) reportFormError(setError, caught);
      });
    return () => {
      active = false;
    };
  }, [allowed, recordId]);

  if (!user) return null;
  if (!allowed) {
    return (
      <div className="space-y-4">
        <PageTitle title={t('records.title')} />
        <Notice tone="danger">{t('errors.RECORDS_NOT_DELEGATED')}</Notice>
      </div>
    );
  }

  const isPatient = user.role === 'PATIENT';
  const access = record?.access;
  const canEditClinical = Boolean(access?.canEdit);
  const readOnly = Boolean(record && !isPatient && !canEditClinical && !access?.canWriteClinical);
  // Doctors and admins can reach a visit; staff can read it when delegated.
  const canOpenVisits = Boolean(access?.canSeeClinicalText);

  function summary(): string {
    if (!record) return '';
    const parts: string[] = [t(`records.kind.${record.kind}`)];
    if (record.kind === 'DEPENDENT' && record.relationship) parts[0] = t(`records.relationship.${record.relationship}`);
    if (record.ageYears != null) parts.push(t('records.age', { years: record.ageYears }));
    if (record.gender) parts.push(t(`records.gender.${record.gender}`));
    if (record.bloodGroup) parts.push(record.bloodGroup);
    if (record.mobile) parts.push(t('records.mobile', { mobile: record.mobile }));
    return parts.join(' · ');
  }

  return (
    <div className="space-y-6">
      <Link href="/records" className="text-sm font-medium text-brand-dark">{t('records.back')}</Link>
      <PageTitle title={record?.name ?? t('records.title')} intro={summary()} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {readOnly ? <Notice>{t('records.readOnlyNote')}</Notice> : null}
      {user.role === 'STAFF' && record ? <Notice>{t('records.staffNote')}</Notice> : null}

      {record ? (
        <>
          <Tabs
            label={t('records.title')}
            value={tab}
            onChange={(id) => setTab(id as Tab)}
            tabs={TABS.map((item) => ({ id: item, label: t(`records.tabs.${item}`) }))}
          />

          {tab === 'timeline' ? <TimelinePanel recordId={record.id} canOpenVisits={canOpenVisits} /> : null}
          {tab === 'visits' ? (
            <VisitsPanel recordId={record.id} clinics={clinics} canWrite={Boolean(access?.canWriteClinical)} canOpen={canOpenVisits} />
          ) : null}
          {tab === 'vitals' ? <VitalsPanel recordId={record.id} clinics={clinics} canEdit={canEditClinical} /> : null}
          {tab === 'allergies' ? <AllergiesPanel recordId={record.id} clinics={clinics} canEdit={canEditClinical} /> : null}
          {tab === 'files' ? (
            <FilesPanel
              recordId={record.id}
              clinics={clinics}
              role={user.role}
              userId={user.id}
              canUpload={isPatient || canEditClinical}
              canDelete={isPatient || canEditClinical}
            />
          ) : null}
          {tab === 'profile' ? (
            <ProfilePanel
              record={record}
              canEdit={isPatient}
              onSaved={(updated: RecordSummary) => setRecord((current) => (current ? { ...current, ...updated } : current))}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
