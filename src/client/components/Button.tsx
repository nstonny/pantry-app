import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'outline' | 'quiet' | 'danger';

const styles: Record<Variant, string> = {
  primary:
    'bg-accent-ink text-white border-accent-ink hover:bg-accent-deep hover:border-accent-deep',
  outline: 'bg-surface text-accent-ink border-control hover:bg-accent-soft hover:border-accent',
  quiet: 'bg-transparent text-ink border-transparent hover:bg-accent-soft',
  danger: 'bg-surface text-danger border-danger hover:bg-danger-soft',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  block?: boolean;
}

/** Rounded button; at least 44 px tall (constitution III). */
export function Button({
  variant = 'outline',
  block,
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-sm border px-4 py-2 text-base font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${block ? 'w-full' : ''} ${className}`}
      {...rest}
    />
  );
}
