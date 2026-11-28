'use client';

import { AlertCircle, Eye, EyeOff, type LucideIcon } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

export const controlClass =
  'h-11 min-h-11 w-full rounded-control border border-line bg-paper px-3 text-sm text-ink shadow-sm outline-none transition placeholder:text-placeholder hover:border-control-hover focus:border-brand focus:ring-[3px] focus:ring-brand/20 disabled:cursor-not-allowed disabled:bg-canvas disabled:text-muted read-only:border-transparent read-only:bg-canvas read-only:shadow-none';

export const controlErrorClass = 'border-danger bg-danger-soft hover:border-danger focus:border-danger focus:ring-danger/20';

type FieldFrameProps = {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  optional?: boolean;
  children: (ids: { inputId: string; describedBy?: string }) => React.ReactNode;
};

export function FieldFrame({ label, error, hint, required, optional, children }: FieldFrameProps) {
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const describedBy = [!error && hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="block text-sm font-medium text-label">
      <div className="flex flex-wrap items-baseline gap-1">
        <label htmlFor={inputId}>{label}</label>
        {required ? <span className="text-danger" aria-hidden="true">*</span> : null}
        {optional && !required ? <span className="text-xs font-normal text-muted">(optional)</span> : null}
      </div>
      <div className="mt-1 font-normal">{children({ inputId, describedBy })}</div>
      {!error && hint ? <p id={hintId} className="mt-1 text-xs font-normal text-muted">{hint}</p> : null}
      {error ? (
        <p id={errorId} role="alert" data-field-error className="mt-1 flex items-start gap-1 text-xs font-normal text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}
    </div>
  );
}

type TextProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  leftIcon?: LucideIcon;
};

export function TextField({ label, error, hint, required, optional, leftIcon: Left, id, className, ...props }: TextProps) {
  return (
    <FieldFrame label={label} error={error} hint={hint} required={required} optional={optional}>
      {({ inputId, describedBy }) => (
        <div className="relative">
          {Left ? <Left className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden /> : null}
          <input
            id={id ?? inputId}
            className={cn(controlClass, Left && 'pl-10', error && controlErrorClass, className)}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            {...props}
          />
        </div>
      )}
    </FieldFrame>
  );
}

function passwordStrength(value: string): 'weak' | 'fair' | 'strong' {
  let score = 0;
  if (value.length >= 8) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;
  if (score >= 3) return 'strong';
  if (score >= 2) return 'fair';
  return 'weak';
}

export function PasswordField({
  label,
  error,
  hint,
  required,
  optional,
  showStrength = false,
  className,
  ...props
}: TextProps & { showStrength?: boolean }) {
  const [visible, setVisible] = useState(false);
  const strength = useMemo(() => passwordStrength(String(props.value ?? '')), [props.value]);
  const strengthLabel = strength === 'strong' ? 'Strong' : strength === 'fair' ? 'Fair' : 'Weak';
  const strengthClass = strength === 'strong' ? 'bg-success' : strength === 'fair' ? 'bg-warning' : 'bg-danger';
  return (
    <FieldFrame label={label} error={error} hint={hint} required={required} optional={optional}>
      {({ inputId, describedBy }) => (
        <div className="space-y-2">
          <div className="relative">
            <input
              id={inputId}
              className={cn(controlClass, 'pr-12', error && controlErrorClass, className)}
              type={visible ? 'text' : 'password'}
              required={required}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              {...props}
            />
            <button
              type="button"
              className="absolute right-1.5 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-control text-muted"
              onClick={() => setVisible((value) => !value)}
              aria-label={visible ? 'Hide characters' : 'Show characters'}
            >
              {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
          {showStrength && String(props.value ?? '').length > 0 ? (
            <div className="space-y-1" aria-live="polite">
              <div className="flex gap-1">
                <span className={cn('h-1.5 flex-1 rounded-full', strengthClass)} />
                <span className={cn('h-1.5 flex-1 rounded-full', strength !== 'weak' ? strengthClass : 'bg-line')} />
                <span className={cn('h-1.5 flex-1 rounded-full', strength === 'strong' ? strengthClass : 'bg-line')} />
              </div>
              <p className="text-xs text-muted">{strengthLabel}</p>
            </div>
          ) : null}
        </div>
      )}
    </FieldFrame>
  );
}

/** Indian mobile with fixed +91 chip; stores digits (optionally with +91). */
export function PhoneField({
  label,
  error,
  hint,
  required,
  optional,
  value,
  onChange,
  ...props
}: Omit<TextProps, 'inputMode' | 'onChange' | 'value'> & {
  value?: string;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const digits = String(value ?? '').replace(/\D/g, '').replace(/^91/, '').slice(0, 10);
  const display = digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits;
  return (
    <FieldFrame label={label} error={error} hint={hint ?? '10-digit Indian mobile number'} required={required} optional={optional}>
      {({ inputId, describedBy }) => (
        <div
          className={cn(
            'flex overflow-hidden rounded-control border border-line bg-paper shadow-sm transition focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand/20 hover:border-control-hover',
            error && 'border-danger bg-danger-soft focus-within:border-danger focus-within:ring-danger/20',
          )}
        >
          <span className="inline-flex h-11 items-center border-r border-line bg-canvas px-3 text-sm font-medium text-muted">+91</span>
          <input
            id={inputId}
            className={cn(
              'h-11 min-h-11 w-full border-0 bg-transparent px-3 text-sm outline-none placeholder:text-placeholder focus:ring-0',
              error && 'bg-transparent',
            )}
            inputMode="numeric"
            autoComplete="tel"
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            value={display}
            onChange={(event) => {
              const next = event.target.value.replace(/\D/g, '').slice(0, 10);
              onChange?.({
                ...event,
                target: { ...event.target, value: next },
                currentTarget: { ...event.currentTarget, value: next },
              } as React.ChangeEvent<HTMLInputElement>);
            }}
            {...props}
          />
        </div>
      )}
    </FieldFrame>
  );
}

export function DateField(props: TextProps) {
  return <TextField type="date" {...props} />;
}

export function TextArea({
  label,
  error,
  hint,
  required,
  optional,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string; hint?: string; optional?: boolean }) {
  return (
    <FieldFrame label={label} error={error} hint={hint} required={required} optional={optional}>
      {({ inputId, describedBy }) => (
        <textarea
          id={inputId}
          className={cn(controlClass, 'min-h-28 py-2', error && controlErrorClass)}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...props}
        />
      )}
    </FieldFrame>
  );
}

export function SelectField({
  label,
  error,
  hint,
  required,
  optional,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string; hint?: string; optional?: boolean }) {
  return (
    <FieldFrame label={label} error={error} hint={hint} required={required} optional={optional}>
      {({ inputId, describedBy }) => (
        <select
          id={inputId}
          className={cn(controlClass, error && controlErrorClass)}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...props}
        >
          {children}
        </select>
      )}
    </FieldFrame>
  );
}

/** Right-aligned Cancel + primary Save footer. */
export function FormFooter({
  onCancel,
  cancelLabel = 'Cancel',
  saveLabel = 'Save',
  pending,
  saveType = 'submit',
}: {
  onCancel?: () => void;
  cancelLabel?: string;
  saveLabel?: string;
  pending?: boolean;
  saveType?: 'submit' | 'button';
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
      {onCancel ? (
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          {cancelLabel}
        </Button>
      ) : null}
      <Button type={saveType} loading={pending}>
        {saveLabel}
      </Button>
    </div>
  );
}
