import type { ReactNode } from 'react';

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2 print:hidden">{action}</div>}
    </div>
  );
}

const TONES = {
  default: { text: 'text-primary', card: 'border-primary/20 bg-primary/5' },
  success: { text: 'text-success', card: 'border-success/25 bg-success/10' },
  warning: { text: 'text-warning', card: 'border-warning/25 bg-warning/10' },
  danger: { text: 'text-danger', card: 'border-danger/25 bg-danger/10' },
} as const;

export function Stat({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: string;
  tone?: keyof typeof TONES;
}) {
  const style = TONES[tone];
  return (
    <div className={`rounded-2xl border px-4 py-3 shadow-card ${style.card}`}>
      <p className="text-xs font-medium text-ink-muted">{label}</p>
      <p className={`mt-0.5 truncate text-lg font-bold ${style.text}`}>{value}</p>
    </div>
  );
}

export function Stats({ children, cols = 3 }: { children: ReactNode; cols?: 3 | 4 }) {
  return (
    <div className={`mb-4 grid grid-cols-2 gap-3 ${cols === 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
      {children}
    </div>
  );
}
