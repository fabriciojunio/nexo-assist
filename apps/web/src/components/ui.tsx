import type { ComponentProps, ReactNode } from 'react';
import { initials, type Tone } from '../web/format.ts';

const join = (...names: (string | false | undefined)[]): string => names.filter(Boolean).join(' ');

const VARIANT = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover border-transparent',
  secondary: 'bg-paper text-text border-line hover:bg-canvas',
  quiet: 'bg-transparent text-text border-transparent hover:bg-paper',
};

type ButtonProps = ComponentProps<'button'> & { variant?: keyof typeof VARIANT };
export const Button = ({ variant = 'secondary', className, type = 'button', ...props }: ButtonProps) => (
  <button
    type={type}
    className={join(
      'inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors',
      VARIANT[variant],
      className,
    )}
    {...props}
  />
);

const DOT: Record<Tone, string> = {
  success: 'bg-success-dot',
  warning: 'bg-warning-dot',
  danger: 'bg-danger-dot',
  info: 'bg-brand',
  neutral: 'bg-neutral-dot',
};
const TONE_TEXT: Record<Tone, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  info: 'text-muted',
  neutral: 'text-muted',
};

type StatusProps = { tone: Tone; children: ReactNode; className?: string; colored?: boolean };
export const Status = ({ tone, children, className, colored = true }: StatusProps) => (
  <span className={join('inline-flex items-center gap-1.5', colored && TONE_TEXT[tone], className)}>
    <span aria-hidden className={join('size-1.5 shrink-0 rounded-full', DOT[tone])} />
    {children}
  </span>
);

export const OnlinePill = ({ children }: { children: ReactNode }) => (
  <Status tone="success" className="bg-success-subtle rounded-full px-3 py-1 text-xs font-semibold">
    {children}
  </Status>
);

const AVATARS = [
  'bg-primary-subtle text-primary-text',
  'bg-warning-subtle text-warning',
  'bg-success-subtle text-success',
  'bg-danger-subtle text-danger',
];

type AvatarProps = { name: string; size?: 'small' | 'large' };
export function Avatar({ name, size = 'small' }: AvatarProps) {
  const color = AVATARS[(name.charCodeAt(0) + name.length) % AVATARS.length];
  return (
    <span
      aria-hidden
      className={join(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
        size === 'large' ? 'size-11 text-sm' : 'size-9 text-xs',
        color,
      )}
    >
      {initials(name)}
    </span>
  );
}

export const Logo = ({ className = 'size-6' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={join('text-brand', className)}>
    <path fill="currentColor" d="M3 4h6.2l5.8 8.4V4h6v16h-6.2L9 11.6V20H3z" />
  </svg>
);

export const Notice = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="bg-danger-subtle text-danger rounded-lg px-4 py-2.5 text-sm">
    {children}
  </p>
);
