'use client';

import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

const buttonStyles = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control px-4 text-sm font-medium transition duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-60 motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0',
  {
    variants: {
      variant: {
        primary: 'bg-brand text-white shadow-card hover:bg-brand-hover',
        secondary: 'bg-brand-soft text-brand-dark hover:bg-brand/15',
        outline: 'border border-line bg-paper text-ink hover:bg-canvas',
        ghost: 'text-ink hover:bg-canvas',
        danger: 'bg-danger-solid text-white hover:opacity-90',
      },
      size: {
        sm: 'h-9 min-h-9 px-3 text-xs',
        md: 'h-11 min-h-11',
        lg: 'h-[52px] min-h-[52px] px-5 text-base',
      },
      fullWidth: {
        true: 'w-full',
        false: '',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md', fullWidth: false },
  },
);

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonStyles> & {
    asChild?: boolean;
    loading?: boolean;
    leftIcon?: LucideIcon;
    rightIcon?: LucideIcon;
  };

export function Button({
  className,
  variant,
  size,
  fullWidth,
  asChild,
  loading,
  leftIcon: Left,
  rightIcon: Right,
  children,
  disabled,
  ...props
}: ButtonProps) {
  const classNames = cn(buttonStyles({ variant, size, fullWidth }), className);
  if (asChild) {
    return (
      <Slot className={classNames} {...props}>
        {children}
      </Slot>
    );
  }
  return (
    <button className={classNames} disabled={disabled || loading} {...props}>
      {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : Left ? <Left className="h-5 w-5" aria-hidden /> : null}
      {children}
      {!loading && Right ? <Right className="h-5 w-5" aria-hidden /> : null}
    </button>
  );
}
