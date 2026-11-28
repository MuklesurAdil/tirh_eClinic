'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthCard, Notice, PrimaryButton } from '@/components/shell';
import { Checkbox, OtpField } from '@/components/ui/controls';
import { DateField, PasswordField, PhoneField, SelectField, TextArea, TextField } from '@/components/ui/fields';
import { Stepper } from '@/components/ui/kit';
import { api } from '@/lib/api';
import { firstZodError, mobileSchema, nameSchema, otpSchema, passwordSchema } from '@/lib/form-schemas';
import { t } from '@/lib/i18n';
import { messages } from '@/lib/messages';
import { safeReturnPath } from '@/lib/return-path';
import { useSession } from '@/lib/session';
import { focusFirstInvalid, reportFormError, toastSuccess } from '@/lib/toast';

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
  const [fieldError, setFieldError] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api<Consent>('/auth/consent').then(setConsent).catch(() => setConsent(null));
  }, []);

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    const parsed = mobileSchema.safeParse(mobile);
    if (!parsed.success) {
      setFieldError({ mobile: firstZodError(parsed.error) });
      reportFormError(setError, firstZodError(parsed.error));
      focusFirstInvalid(event.currentTarget as HTMLElement);
      return;
    }
    setPending(true);
    setError('');
    setFieldError({});
    try {
      const result = await api<{ devOtp?: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ mobile, purpose: 'REGISTER' }),
      });
      setDevOtp(result.devOtp ?? '');
      setStep(2);
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setPending(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    const parsed = otpSchema.safeParse(code);
    if (!parsed.success) {
      setFieldError({ code: firstZodError(parsed.error) });
      reportFormError(setError, firstZodError(parsed.error));
      focusFirstInvalid(event.currentTarget as HTMLElement);
      return;
    }
    setPending(true);
    setError('');
    setFieldError({});
    try {
      const result = await api<{ registrationToken: string }>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile, code, purpose: 'REGISTER' }),
      });
      setRegistrationToken(result.registrationToken);
      setStep(3);
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setPending(false);
    }
  }

  async function createAccount(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    const nameParsed = nameSchema.safeParse(name);
    if (!nameParsed.success) nextErrors.name = firstZodError(nameParsed.error);
    const passwordParsed = passwordSchema.safeParse(password);
    if (!passwordParsed.success) nextErrors.password = firstZodError(passwordParsed.error);
    if (password !== confirm) nextErrors.confirm = messages.fields.passwordMismatch;
    if (!dateOfBirth && !ageYears) nextErrors.dateOfBirth = t('register.dobOrAge');
    if (Object.keys(nextErrors).length) {
      setFieldError(nextErrors);
      reportFormError(setError, Object.values(nextErrors)[0]!);
      focusFirstInvalid(event.currentTarget as HTMLElement);
      return;
    }
    setPending(true);
    setError('');
    setFieldError({});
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
      toastSuccess('Account created.');
      router.replace(nextPath);
    } catch (caught) {
      reportFormError(setError, caught);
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
        <form className="space-y-5" onSubmit={sendCode}>
          <PhoneField
            label={t('common.mobile')}
            value={mobile}
            error={fieldError.mobile}
            onChange={(event) => {
              setMobile(event.target.value);
              if (fieldError.mobile) {
                const parsed = mobileSchema.safeParse(event.target.value);
                setFieldError((prev) => ({ ...prev, mobile: parsed.success ? '' : firstZodError(parsed.error) }));
              }
            }}
            onBlur={() => {
              const parsed = mobileSchema.safeParse(mobile);
              if (!parsed.success) setFieldError((prev) => ({ ...prev, mobile: firstZodError(parsed.error) }));
            }}
            required
          />
          <PrimaryButton type="submit" loading={pending} className="w-full">{t('register.send')}</PrimaryButton>
        </form>
      ) : null}
      {step === 2 ? (
        <form className="space-y-5" onSubmit={verify}>
          <OtpField
            label={t('otp.code')}
            value={code}
            error={fieldError.code}
            onChange={setCode}
            onResend={() => {
              void api('/auth/otp/request', {
                method: 'POST',
                body: JSON.stringify({ mobile, purpose: 'REGISTER' }),
              }).catch((caught) => reportFormError(setError, caught));
            }}
          />
          <PrimaryButton type="submit" loading={pending} className="w-full">{t('register.verify')}</PrimaryButton>
        </form>
      ) : null}
      {step === 3 ? (
        <form className="space-y-5 md:grid md:grid-cols-2 md:gap-x-4 md:gap-y-5 md:space-y-0" onSubmit={createAccount}>
          <div className="md:col-span-2">
            <TextField
              label={t('common.name')}
              autoComplete="name"
              value={name}
              error={fieldError.name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>
          <DateField
            label={t('register.dob')}
            value={dateOfBirth}
            error={fieldError.dateOfBirth}
            onChange={(event) => setDateOfBirth(event.target.value)}
            optional
          />
          <TextField label={t('register.age')} inputMode="numeric" value={ageYears} onChange={(event) => setAgeYears(event.target.value)} optional />
          <SelectField label={t('register.gender')} value={gender} onChange={(event) => setGender(event.target.value)} required>
            <option value="FEMALE">{t('register.female')}</option>
            <option value="MALE">{t('register.male')}</option>
            <option value="OTHER">{t('register.other')}</option>
          </SelectField>
          <TextField label={t('common.email')} type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} optional />
          <div className="md:col-span-2">
            <TextArea label={t('register.address')} value={address} onChange={(event) => setAddress(event.target.value)} optional />
          </div>
          <PasswordField
            label={t('common.password')}
            autoComplete="new-password"
            minLength={8}
            value={password}
            error={fieldError.password}
            onChange={(event) => setPassword(event.target.value)}
            showStrength
            required
          />
          <PasswordField
            label={t('forgot.confirm')}
            autoComplete="new-password"
            minLength={8}
            value={confirm}
            error={fieldError.confirm}
            onChange={(event) => setConfirm(event.target.value)}
            required
          />
          <div className="space-y-5 md:col-span-2">
            <p className="text-sm leading-6 text-muted">{consent?.statement}</p>
            <Checkbox label={t('register.consent')} checked={accepted} onChange={(event) => setAccepted(event.target.checked)} required />
            <PrimaryButton type="submit" loading={pending} disabled={!accepted} className="w-full">{t('register.submit')}</PrimaryButton>
          </div>
        </form>
      ) : null}
      <Link className="mt-4 inline-flex min-h-11 items-center text-sm text-brand" href="/login">{t('register.haveAccount')}</Link>
    </AuthCard>
  );
}
