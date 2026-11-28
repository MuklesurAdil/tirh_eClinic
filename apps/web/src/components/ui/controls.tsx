'use client';

import { File as FileIcon, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { FieldFrame, controlClass, controlErrorClass } from '@/components/ui/fields';
import { Button } from '@/components/ui/button';

export function OtpField({
  label,
  value,
  onChange,
  error,
  resendLabel = 'Resend code',
  onResend,
  resendSeconds = 30,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  resendLabel?: string;
  onResend?: () => void;
  resendSeconds?: number;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const [cooldown, setCooldown] = useState(0);
  const digits = Array.from({ length: 6 }, (_, index) => value[index] ?? '');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  function write(next: string[]) {
    onChange(next.join('').replace(/\D/g, '').slice(0, 6));
  }

  return (
    <FieldFrame label={label} error={error} required>
      {({ describedBy }) => (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-describedby={describedBy}>
            {digits.map((digit, index) => (
              <input
                key={index}
                ref={(node) => {
                  refs.current[index] = node;
                }}
                className={cn(controlClass, 'h-12 min-h-12 w-12 max-w-12 px-0 text-center text-base', error && controlErrorClass)}
                inputMode="numeric"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                aria-label={`${label} digit ${index + 1}`}
                maxLength={1}
                value={digit}
                onChange={(event) => {
                  const pasted = event.target.value.replace(/\D/g, '');
                  if (pasted.length > 1) {
                    const chars = pasted.slice(0, 6).split('');
                    write(Array.from({ length: 6 }, (_, at) => chars[at] ?? ''));
                    refs.current[Math.min(chars.length, 5)]?.focus();
                    return;
                  }
                  const next = [...digits];
                  next[index] = pasted;
                  write(next);
                  if (pasted) refs.current[index + 1]?.focus();
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Backspace' && !digits[index]) refs.current[index - 1]?.focus();
                }}
                onPaste={(event) => {
                  const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                  if (!pasted) return;
                  event.preventDefault();
                  write(Array.from({ length: 6 }, (_, at) => pasted[at] ?? ''));
                  refs.current[Math.min(pasted.length, 5)]?.focus();
                }}
              />
            ))}
          </div>
          {onResend ? (
            <button
              type="button"
              className="text-sm font-medium text-brand disabled:cursor-not-allowed disabled:text-muted"
              disabled={cooldown > 0}
              onClick={() => {
                onResend();
                setCooldown(resendSeconds);
              }}
            >
              {cooldown > 0 ? `${resendLabel} (${cooldown}s)` : resendLabel}
            </button>
          ) : null}
        </div>
      )}
    </FieldFrame>
  );
}

export function Checkbox({
  label,
  error,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  return (
    <div className="space-y-1">
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="h-5 w-5 rounded-[6px] border-line accent-brand"
          aria-invalid={error ? true : undefined}
          {...props}
        />
        {label}
      </label>
      {error ? <p className="text-xs text-danger" role="alert">{error}</p> : null}
    </div>
  );
}

export function RadioGroup({
  label,
  name,
  value,
  options,
  onChange,
  error,
}: {
  label: string;
  name: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  error?: string;
}) {
  return (
    <fieldset className="text-sm font-medium text-label">
      <legend>{label}</legend>
      <div className="mt-1 grid gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control border border-line bg-paper px-3 font-normal text-ink"
          >
            <input
              type="radio"
              name={name}
              className="h-5 w-5 accent-brand"
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
      {error ? <p className="mt-1 text-xs font-normal text-danger" role="alert">{error}</p> : null}
    </fieldset>
  );
}

export function Switch({
  label,
  checked,
  onCheckedChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
}) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={cn('relative inline-flex h-6 w-11 shrink-0 items-center rounded-pill transition', checked ? 'bg-brand' : 'bg-line')}
        onClick={() => onCheckedChange(!checked)}
      >
        <span className={cn('absolute left-0.5 h-5 w-5 rounded-pill bg-paper shadow-card transition', checked ? 'translate-x-5' : 'translate-x-0')} aria-hidden />
      </button>
      <span>{label}</span>
    </label>
  );
}

export function FileUpload({
  label,
  onFile,
  accept,
  maxBytes,
  error,
  hint,
}: {
  label: string;
  onFile: (file: File) => void;
  accept?: string;
  maxBytes?: number;
  error?: string;
  hint?: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState('');
  const [progress, setProgress] = useState(0);
  const message = error || localError;

  function take(next: File | null) {
    setLocalError('');
    setProgress(0);
    if (!next) {
      setFile(null);
      return;
    }
    if (maxBytes && next.size > maxBytes) {
      setLocalError('That file is too large. Choose a smaller file.');
      return;
    }
    if (accept) {
      const allowed = accept.split(',').map((part) => part.trim());
      const matches = allowed.some((rule) => {
        if (rule.startsWith('.')) return next.name.toLowerCase().endsWith(rule.toLowerCase());
        if (rule.endsWith('/*')) return next.type.startsWith(rule.slice(0, -1));
        return next.type === rule;
      });
      if (!matches) {
        setLocalError('That file type is not allowed.');
        return;
      }
    }
    setFile(next);
    setProgress(100);
    onFile(next);
  }

  return (
    <FieldFrame label={label} error={message} hint={hint}>
      {({ inputId }) => (
        <div className="space-y-2">
          <label
            htmlFor={inputId}
            className={cn(
              'flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-control border border-dashed border-line bg-canvas px-4 text-sm text-muted transition hover:border-brand',
              message && 'border-danger bg-danger-soft',
            )}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              take(event.dataTransfer.files?.[0] ?? null);
            }}
          >
            <FileIcon className="h-5 w-5" aria-hidden />
            Drop a file here, or choose one
            <input
              id={inputId}
              className="sr-only"
              type="file"
              accept={accept}
              onChange={(event) => take(event.target.files?.[0] ?? null)}
            />
          </label>
          {file ? (
            <div className="space-y-2 rounded-control border border-line bg-paper px-3 py-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate">
                  {file.name} · {(file.size / 1024).toFixed(0)} KB
                </span>
                <Button type="button" variant="ghost" className="h-9 w-9 px-0" aria-label="Remove file" onClick={() => take(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
                <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${progress}%` }} />
              </div>
            </div>
          ) : null}
        </div>
      )}
    </FieldFrame>
  );
}
