import { useI18n } from '../i18n';
import type { OrderStatus, PaymentStatus } from '../types';

const statusClass: Record<OrderStatus, string> = {
  pending: 'bg-warning/10 text-warning',
  accepted: 'bg-accent/15 text-warning',
  preparing: 'bg-accent/15 text-warning',
  ready: 'bg-success/10 text-success',
  out_for_delivery: 'bg-accent/15 text-warning',
  completed: 'bg-success/10 text-success',
  rejected: 'bg-danger/10 text-danger',
  cancelled: 'bg-danger/10 text-danger',
  expired: 'bg-ink-muted/10 text-ink-muted',
};

export function StatusChip({ status }: { status: OrderStatus }) {
  const { t } = useI18n();
  return (
    <span className={`chip ${statusClass[status]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {t(`status.${status}`)}
    </span>
  );
}

export function PaymentChip({ status }: { status: PaymentStatus }) {
  const { t } = useI18n();
  const cls =
    status === 'simulated_paid'
      ? 'bg-success/10 text-success'
      : status === 'simulated_void'
        ? 'bg-danger/10 text-danger'
        : 'bg-warning/10 text-warning';
  const label =
    status === 'simulated_paid' ? t('status.simPaid') : status === 'simulated_void' ? t('status.void') : t('status.unpaid');
  return <span className={`chip ${cls}`}>{label}</span>;
}
