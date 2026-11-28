'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { PasswordField, SelectField, TextArea, TextField } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { messages } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { reportFormError, toastSuccess } from '@/lib/toast';
import { cn } from '@/lib/cn';
import { cardClass } from '@/components/ui/surface';

type RxTemplate = {
  id: string;
  name: string;
  format: 'CLASSIC' | 'COMPACT' | 'LETTERHEAD';
  headerText: string | null;
  footerText: string | null;
  isDefault: boolean;
};

export default function AccountPage() {
  const { user, setUser } = useSession();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [regSaved, setRegSaved] = useState(false);
  const [templates, setTemplates] = useState<RxTemplate[]>([]);
  const [templateName, setTemplateName] = useState('');
  const [templateFormat, setTemplateFormat] = useState<RxTemplate['format']>('CLASSIC');
  const [templateHeader, setTemplateHeader] = useState('');
  const [templateFooter, setTemplateFooter] = useState('');
  const [templateDefault, setTemplateDefault] = useState(false);
  const [templateNotice, setTemplateNotice] = useState('');

  useEffect(() => {
    setRegistrationNumber(user?.registrationNumber ?? '');
  }, [user?.registrationNumber]);

  useEffect(() => {
    if (user?.role !== 'DOCTOR') return;
    api<RxTemplate[]>('/prescription-templates')
      .then(setTemplates)
      .catch((caught) => reportFormError(setError, caught));
  }, [user?.role]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (newPassword !== confirm) {
      reportFormError(setError, messages.fields.passwordMismatch);
      return;
    }
    setError('');
    setSaved(false);
    try {
      await api('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      setSaved(true);
      toastSuccess(messages.passwordChanged);
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  async function saveRegistration(event: FormEvent) {
    event.preventDefault();
    setError('');
    setRegSaved(false);
    try {
      const updated = await api<NonNullable<typeof user>>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ registrationNumber: registrationNumber.trim() || null }),
      });
      setUser(updated);
      setRegSaved(true);
      toastSuccess(messages.saved);
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  if (!user) return null;

  return (
    <div className="space-y-6">
      <PageTitle title={t('account.title')} />
      <section className={cn(cardClass, 'text-sm')}>
        <p className="font-medium">{user.name}</p>
        <p className="mt-1 text-muted">
          {user.isClinicManager ? t('roles.CLINIC_MANAGER') : t(`roles.${user.role}`)}
        </p>
        {user.email ? <p className="mt-2">{user.email}</p> : null}
        {user.mobile ? <p>{user.mobile}</p> : null}
        {user.address ? <p className="mt-2">{user.address}</p> : null}
        {user.role === 'DOCTOR' && user.registrationNumber ? (
          <p className="mt-2">{t('rx.regNo', { number: user.registrationNumber })}</p>
        ) : null}
      </section>

      {user.role === 'DOCTOR' ? (
        <form className={cn(cardClass, 'max-w-md')} onSubmit={saveRegistration}>
          <h2 className="text-lg font-semibold">{t('account.registrationTitle')}</h2>
          <p className="text-sm text-muted">{t('account.registrationHint')}</p>
          {regSaved ? <Notice>{t('account.registrationSaved')}</Notice> : null}
          <TextField label={t('account.registrationNumber')} value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} maxLength={60} />
          <PrimaryButton type="submit">{t('common.save')}</PrimaryButton>
        </form>
      ) : null}

      {user.role === 'DOCTOR' ? (
        <section className={cardClass}>
          <h2 className="text-lg font-semibold">{t('account.templatesTitle')}</h2>
          <p className="text-sm text-muted">{t('account.templatesHint')}</p>
          {templateNotice ? <Notice>{templateNotice}</Notice> : null}
          <form
            className="grid max-w-xl gap-4 md:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              setError('');
              setTemplateNotice('');
              try {
                await api('/prescription-templates', {
                  method: 'POST',
                  body: JSON.stringify({
                    name: templateName,
                    format: templateFormat,
                    headerText: templateHeader,
                    footerText: templateFooter,
                    isDefault: templateDefault,
                  }),
                });
                setTemplateName('');
                setTemplateHeader('');
                setTemplateFooter('');
                setTemplateDefault(false);
                setTemplateNotice(t('account.templateSaved'));
                toastSuccess(messages.saved);
                setTemplates(await api<RxTemplate[]>('/prescription-templates'));
              } catch (caught) {
                reportFormError(setError, caught);
              }
            }}
          >
            <TextField label={t('account.templateName')} value={templateName} onChange={(event) => setTemplateName(event.target.value)} required />
            <SelectField
              label={t('account.templateFormat')}
              value={templateFormat}
              onChange={(event) => setTemplateFormat(event.target.value as RxTemplate['format'])}
            >
              <option value="CLASSIC">{t('account.format.CLASSIC')}</option>
              <option value="COMPACT">{t('account.format.COMPACT')}</option>
              <option value="LETTERHEAD">{t('account.format.LETTERHEAD')}</option>
            </SelectField>
            <div className="md:col-span-2">
              <TextArea label={t('account.templateHeader')} rows={2} value={templateHeader} onChange={(event) => setTemplateHeader(event.target.value)} />
            </div>
            <div className="md:col-span-2">
              <TextArea label={t('account.templateFooter')} rows={2} value={templateFooter} onChange={(event) => setTemplateFooter(event.target.value)} />
            </div>
            <Checkbox
              label={t('account.templateDefault')}
              checked={templateDefault}
              onChange={(event) => setTemplateDefault(event.target.checked)}
            />
            <div className="md:col-span-2">
              <PrimaryButton type="submit">{t('account.addTemplate')}</PrimaryButton>
            </div>
          </form>
          {templates.length === 0 ? (
            <p className="text-sm text-muted">{t('account.templatesEmpty')}</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {templates.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium">
                      {item.name}
                      {item.isDefault ? ` · ${t('account.defaultBadge')}` : ''}
                    </p>
                    <p className="text-muted">{t(`account.format.${item.format}`)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!item.isDefault ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={async () => {
                          await api(`/prescription-templates/${item.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isDefault: true }),
                          });
                          setTemplates(await api<RxTemplate[]>('/prescription-templates'));
                        }}
                      >
                        {t('account.makeDefault')}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={async () => {
                        await api(`/prescription-templates/${item.id}`, { method: 'DELETE' });
                        setTemplates(await api<RxTemplate[]>('/prescription-templates'));
                      }}
                    >
                      {t('account.removeTemplate')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <form className={cn(cardClass, 'max-w-md space-y-5')} onSubmit={onSubmit}>
        <h2 className="text-lg font-semibold">{t('account.changePassword')}</h2>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {saved ? <Notice tone="success">{t('account.saved')}</Notice> : null}
        <PasswordField label={t('account.current')} autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
        <PasswordField label={t('account.newPassword')} autoComplete="new-password" minLength={8} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} showStrength required />
        <PasswordField label={t('account.confirm')} autoComplete="new-password" minLength={8} value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
        <PrimaryButton type="submit">{t('common.save')}</PrimaryButton>
      </form>
    </div>
  );
}
