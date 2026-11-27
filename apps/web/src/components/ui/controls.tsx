'use client';

import { useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { FieldFrame, controlClass } from '@/components/ui/fields';

export function OtpField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, index) => value[index] ?? '');
  function write(next: string[]) {
    onChange(next.join('').replace(/\D/g, '').slice(0, 6));
  }
  return (
    <FieldFrame label={label} error={error} required>
      {({ describedBy }) => (
        <div className="flex gap-2" role="group" aria-describedby={describedBy}>
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(node) => { refs.current[index] = node; }}
              className={cn(controlClass, 'w-11 px-0 text-center')}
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
      )}
    </FieldFrame>
  );
}

export function Checkbox({ label, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" className="h-5 w-5 accent-[var(--brand)]" {...props} />
      {label}
    </label>
  );
}

export function Switch({ label, checked, onCheckedChange }: { label: string; checked: boolean; onCheckedChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={cn('inline-flex h-11 min-w-16 items-center rounded-pill px-1 transition', checked ? 'bg-brand' : 'bg-line')}
      onClick={() => onCheckedChange(!checked)}
    >
      <span className={cn('h-7 w-7 rounded-pill bg-paper shadow-card transition', checked ? 'translate-x-6' : 'translate-x-0')} />
    </button>
  );
}

export function FileUpload({ label, onFile }: { label: string; onFile: (file: File) => void }) {
  return (
    <FieldFrame label={label}>
      {({ inputId }) => (
        <label htmlFor={inputId} className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-control border border-dashed border-line bg-canvas px-4 text-sm text-muted">
          Drop a file here, or choose one
          <input
            id={inputId}
            className="sr-only"
            type="file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onFile(file);
            }}
          />
        </label>
      )}
    </FieldFrame>
  );
}
