'use client';

import { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
};

export function Button({ className, variant = 'primary', ...props }: ButtonProps) {
  return (
    <button
      className={cn(
        'inline-flex h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-55',
        variant === 'primary' && 'bg-accent text-white hover:bg-teal-800',
        variant === 'secondary' && 'border border-border bg-white text-ink hover:bg-surface',
        variant === 'danger' && 'bg-danger text-white hover:bg-red-800',
        variant === 'ghost' && 'text-ink hover:bg-surface',
        className,
      )}
      {...props}
    />
  );
}
