'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthCard, Notice, PrimaryButton } from '@/components/shell';
import { Checkbox } from '@/components/ui/controls';
import { PasswordField, SelectField, TextArea, TextField } from '@/components/ui/fields';
import { Stepper } from '@/components/ui/kit';
import { api, errorText } from '@/lib/api';
import { t } from '@/lib/i18n';
import { safeReturnPath } from '@/lib/return-path';
import { useSession } from '@/lib/session';

type Consent = { statement: string };

export default function RegisterPage() {
  const router = useRouter();
  const [nextPath, setNextPath] = useState('/dashboard');
  useEffect(() => {
    setNextPath(safeReturnPath(new URLSearchParams(window.location.search).get('next')));
  }, []);
  const { establish } = useSession();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [registrationToken, setRegistrationToken] = useState('');
  const [name, setName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [ageYears, setAgeYears] = useState('');
  const [gender, setGender] = useState('FEMALE');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [consent, setConsent] = useState<Consent | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api<Consent>('/auth/consent').then(setConsent).catch(() => setConsent(null));
  }, []);

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const result = await api<{ devOtp?: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ mobile, purpose: 'REGISTER' }),
      });
      setDevOtp(result.devOtp ?? '');
      setStep(2);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const result = await api<{ registrationToken: string }>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile, code, purpose: 'REGISTER' }),
      });
      setRegistrationToken(result.registrationToken);
      setStep(3);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  async function createAccount(event: FormEvent) {
    event.preventDefault();
    if (password !== confirm) {
      setError(t('account.mismatch'));
      return;
    }
    if (!dateOfBirth && !ageYears) {
      setError(t('register.dobOrAge'));
      return;
    }
    setPending(true);
    setError('');
    try {
      const result = await api<{ accessToken: string }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          registrationToken,
          password,
          name,
          dateOfBirth: dateOfBirth || undefined,
          ageYears: ageYears ? Number(ageYears) : undefined,
          gender,
          email: email || undefined,
          address: address || undefined,
          consentAccepted: true,
        }),
      });
      await establish(result.accessToken);
      router.replace(nextPath);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title={t('register.title')}>
      <Stepper steps={[t('register.stepMobile'), t('register.stepCode'), t('register.stepProfile')]} current={step - 1} />
      {error ? <div className="mb-4"><Notice tone="danger">{error}</Notice></div> : null}
      {devOtp ? <p className="mb-4 text-sm">{t('otp.devCode', { code: devOtp })}</p> : null}
      {step === 1 ? (
        <form className="space-y-4" onSubmit={sendCode}>
          <TextField label={t('common.mobile')} inputMode="tel" autoComplete="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} required />
          <PrimaryButton type="submit" loading={pending} className="w-full">{t('register.send')}</PrimaryButton>
        </form>
      ) : null}
      {step === 2 ? (
        <form className="space-y-4" onSubmit={verify}>
          <TextField label={t('otp.code')} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} required />
          <PrimaryButton type="submit" loading={pending} className="w-full">{t('register.verify')}</PrimaryButton>
        </form>
      ) : null}
      {step === 3 ? (
        <form className="space-y-4" onSubmit={createAccount}>
          <TextField label={t('common.name')} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required />
          <TextField label={t('register.dob')} type="date" value={dateOfBirth} onChange={(event) => setDateOfBirth(event.target.value)} />
          <TextField label={t('register.age')} inputMode="numeric" value={ageYears} onChange={(event) => setAgeYears(event.target.value)} />
          <SelectField label={t('register.gender')} value={gender} onChange={(event) => setGender(event.target.value)}>
            <option value="FEMALE">{t('register.female')}</option>
            <option value="MALE">{t('register.male')}</option>
            <option value="OTHER">{t('register.other')}</option>
          </SelectField>
          <TextField label={`${t('common.email')} (${t('common.optional')})`} type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          <TextArea label={`${t('register.address')} (${t('common.optional')})`} value={address} onChange={(event) => setAddress(event.target.value)} />
          <PasswordField label={t('common.password')} autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
          <PasswordField label={t('forgot.confirm')} autoComplete="new-password" minLength={8} value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
          <p className="text-sm leading-6 text-muted">{consent?.statement}</p>
          <Checkbox label={t('register.consent')} checked={accepted} onChange={(event) => setAccepted(event.target.checked)} required />
          <PrimaryButton type="submit" loading={pending} disabled={!accepted} className="w-full">{t('register.submit')}</PrimaryButton>
        </form>
      ) : null}
      <Link className="mt-4 inline-flex min-h-11 items-center text-sm text-[var(--brand)]" href="/login">{t('register.haveAccount')}</Link>
    </AuthCard>
  );
}
