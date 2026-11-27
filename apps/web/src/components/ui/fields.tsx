'use client';

import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useId, useState } from 'react';
import { cn } from '@/lib/cn';

export const controlClass =
  'min-h-11 w-full rounded-control border border-line bg-paper px-3 text-sm text-ink shadow-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/30 disabled:bg-canvas read-only:bg-canvas';

type FieldFrameProps = {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: (ids: { inputId: string; describedBy?: string }) => React.ReactNode;
};

export function FieldFrame({ label, error, hint, required, children }: FieldFrameProps) {
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="block text-sm font-medium text-ink">
      <div className="flex gap-1">
        <label htmlFor={inputId}>{label}</label>
        {required ? <span className="text-danger" aria-hidden="true">*</span> : null}
      </div>
      <div className="mt-1 font-normal">{children({ inputId, describedBy })}</div>
      {hint ? <p id={hintId} className="mt-1 text-xs font-normal text-muted">{hint}</p> : null}
      {error ? (
        <p id={errorId} role="alert" data-field-error className="mt-1 flex items-start gap-1 text-xs font-normal text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}
    </div>
  );
}

type TextProps = React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string };

export function TextField({ label, error, hint, required, id, ...props }: TextProps) {
  return (
    <FieldFrame label={label} error={error} hint={hint} required={required}>
      {({ inputId, describedBy }) => (
        <input id={id ?? inputId} className={controlClass} required={required} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...props} />
      )}
    </FieldFrame>
  );
}

export function PasswordField({ label, error, hint, required, ...props }: TextProps) {
  const [visible, setVisible] = useState(false);
  return (
    <FieldFrame label={label} error={error} hint={hint} required={required}>
      {({ inputId, describedBy }) => (
        <div className="relative">
          <input
            id={inputId}
            className={cn(controlClass, 'pr-12')}
            type={visible ? 'text' : 'password'}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            {...props}
          />
          <button
            type="button"
            className="absolute right-1 top-1 inline-flex h-9 w-9 items-center justify-center rounded-control text-muted"
            onClick={() => setVisible((value) => !value)}
            aria-label={visible ? 'Hide characters' : 'Show characters'}
          >
            {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
      )}
    </FieldFrame>
  );
}

export function PhoneField(props: Omit<TextProps, 'inputMode'>) {
  return <TextField inputMode="tel" autoComplete="tel" hint={props.hint ?? '10-digit Indian mobile number'} {...props} />;
}

export function DateField(props: TextProps) {
  return <TextField type="date" {...props} />;
}

export function TextArea({ label, error, hint, required, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string; hint?: string }) {
  return (
    <FieldFrame label={label} error={error} hint={hint} required={required}>
      {({ inputId, describedBy }) => (
        <textarea id={inputId} className={cn(controlClass, 'min-h-28 py-2')} required={required} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...props} />
      )}
    </FieldFrame>
  );
}

export function SelectField({ label, error, hint, required, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string; hint?: string }) {
  return (
    <FieldFrame label={label} error={error} hint={hint} required={required}>
      {({ inputId, describedBy }) => (
        <select id={inputId} className={controlClass} required={required} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...props}>
          {children}
        </select>
      )}
    </FieldFrame>
  );
}
