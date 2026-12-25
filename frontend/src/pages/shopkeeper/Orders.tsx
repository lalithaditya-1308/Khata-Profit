import { useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import { useShop, type OrderAction } from '../../data/store';
import { formatDateTime, formatMoney, formatQty } from '../../lib/format';
import { PaymentChip, StatusChip } from '../../components/StatusChip';
import { Icon } from '../../components/Icon';
import { PageHeader, Stat, Stats } from '../../components/ui';
import type { Order } from '../../types';

export function Orders() {
  const { t, lang } = useI18n();
  const { state, orderAction } = useShop();
  const [reasonFor, setReasonFor] = useState<{ id: string; action: OrderAction } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const orders = useMemo(
    () => [...state.orders].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [state.orders],
  );
  const openCount = useMemo(
    () => orders.filter((o) => ['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery'].includes(o.status)).length,
    [orders],
  );

  const run = (order: Order, action: OrderAction, reason?: string) => {
    const err = orderAction(order.id, action, reason);
    setErrors((prev) => ({ ...prev, [order.id]: err ? t(err) : '' }));
    if (!err) {
      setReasonFor(null);
      setReasonText('');
    }
  };

  const methodLabel = (o: Order) =>
    o.paymentMethod === 'simulated_upi' ? t('orders.upi') : o.paymentMethod === 'cash_on_delivery' ? t('orders.cod') : t('orders.cop');

  const unitFor = (productId: string) => state.products.find((p) => p.id === productId)?.unit ?? 'piece';

  const renderActions = (o: Order) => {
    const isDelivery = o.fulfillmentType === 'delivery';
    const isCash = o.paymentMethod !== 'simulated_upi';
    const handover =
      (o.fulfillmentType === 'pickup' && o.status === 'ready') ||
      (o.fulfillmentType === 'delivery' && o.status === 'out_for_delivery');
    const canComplete = handover;
    const canCancelAccepted = ['accepted', 'preparing', 'ready', 'out_for_delivery'].includes(o.status);
    const buttons: JSX.Element[] = [];

    if (o.status === 'pending') {
      buttons.push(
        <button key="accept" type="button" className="btn-primary btn-sm" onClick={() => run(o, 'accept')}>
          <Icon name="check" className="h-4 w-4" />
          {t('orders.accept')}
        </button>,
        <button
          key="reject"
          type="button"
          className="btn-outline btn-sm text-danger"
          onClick={() => {
            setReasonText('');
            setReasonFor({ id: o.id, action: 'reject' });
          }}
        >
          {t('orders.reject')}
        </button>,
      );
    }
    if (o.status === 'accepted') {
      buttons.push(
        <button key="prep" type="button" className="btn-primary btn-sm" onClick={() => run(o, 'prepare')}>
          {t('orders.prepare')}
        </button>,
      );
    }
    if (o.status === 'preparing') {
      buttons.push(
        <button key="ready" type="button" className="btn-primary btn-sm" onClick={() => run(o, 'ready')}>
          {t('orders.ready')}
        </button>,
      );
    }
    if (o.status === 'ready' && isDelivery) {
      buttons.push(
        <button key="ofd" type="button" className="btn-primary btn-sm" onClick={() => run(o, 'out_for_delivery')}>
          {t('orders.outForDelivery')}
        </button>,
      );
    }
    if (handover && isCash && o.paymentStatus === 'unpaid') {
      buttons.push(
        <button key="cash" type="button" className="btn-primary btn-sm" onClick={() => run(o, 'confirm_cash')}>
          <Icon name="wallet" className="h-4 w-4" />
          {t('orders.confirmCash')}
        </button>,
      );
    }
    if (canComplete) {
      buttons.push(
        <button key="complete" type="button" className="btn-primary btn-sm" onClick={() => run(o, 'complete')}>
          <Icon name="check" className="h-4 w-4" />
          {t('orders.complete')}
        </button>,
      );
    }
    if (canCancelAccepted) {
      buttons.push(
        <button
          key="cancel"
          type="button"
          className="btn-outline btn-sm text-danger"
          onClick={() => {
            setReasonText('');
            setReasonFor({ id: o.id, action: 'cancel' });
          }}
        >
          {t('orders.cancelOrder')}
        </button>,
      );
    }
    return buttons;
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t('orders.title')} subtitle={t('orders.subtitle')} />

      <Stats>
        <Stat label={t('orders.summaryCount')} value={String(orders.length)} />
        <Stat label={t('orders.summaryOpen')} value={String(openCount)} tone={openCount > 0 ? 'warning' : 'default'} />
      </Stats>

      {orders.length === 0 ? (
        <div className="card p-6 text-center text-sm text-ink-muted">{t('orders.empty')}</div>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => (
            <article key={o.id} className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-base font-bold text-ink">{o.code}</p>
                  <p className="text-xs text-ink-muted">{formatDateTime(o.createdAt, lang)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusChip status={o.status} />
                  <PaymentChip status={o.paymentStatus} />
                </div>
              </div>

              <div className="mt-3 grid gap-1.5 rounded-xl bg-background/70 p-3 text-sm">
                <p className="flex flex-wrap gap-x-2">
                  <span className="text-ink-muted">{t('orders.customer')}:</span>
                  <span className="font-medium text-ink">{o.customerName}</span>
                  <span className="text-ink-muted">· {o.customerPhone}</span>
                </p>
                <p className="flex flex-wrap gap-x-2">
                  <span className="text-ink-muted">{t('orders.fulfillment')}:</span>
                  <span className="font-medium text-ink">
                    {o.fulfillmentType === 'delivery' ? t('orders.delivery') : t('orders.pickup')}
                  </span>
                  {o.address && <span className="w-full text-ink-muted">{o.address}</span>}
                </p>
                <p className="flex flex-wrap gap-x-2">
                  <span className="text-ink-muted">{t('orders.payment')}:</span>
                  <span className="font-medium text-ink">{methodLabel(o)}</span>
                </p>
                {o.cancelReason && (
                  <p className="flex flex-wrap gap-x-2">
                    <span className="text-ink-muted">{t('common.reason')}:</span>
                    <span className="text-ink">{o.cancelReason}</span>
                  </p>
                )}
              </div>

              <ul className="mt-3 space-y-1 text-sm">
                {o.items.map((it) => (
                  <li key={it.id} className="flex justify-between gap-2">
                    <span className="text-ink">
                      {it.name} · {formatQty(it.qty, unitFor(it.productId))}
                    </span>
                    <span className="font-medium text-ink">{formatMoney(it.lineTotalPaise, lang)}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-2 space-y-0.5 border-t border-border pt-2 text-sm">
                <div className="flex justify-between text-ink-muted">
                  <span>{t('orders.subtotal')}</span>
                  <span>{formatMoney(o.itemsSubtotalPaise, lang)}</span>
                </div>
                {o.deliveryFeePaise > 0 && (
                  <div className="flex justify-between text-ink-muted">
                    <span>{t('orders.deliveryFee')}</span>
                    <span>{formatMoney(o.deliveryFeePaise, lang)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-ink">
                  <span>{t('common.total')}</span>
                  <span>{formatMoney(o.totalPaise, lang)}</span>
                </div>
              </div>

              <p className="mt-2 text-[11px] text-ink-muted">{t('orders.simulated')}</p>

              {reasonFor?.id === o.id && (
                <div className="mt-3 rounded-xl border border-danger/30 bg-danger/5 p-3">
                  <p className="mb-2 text-xs font-medium text-ink">
                    {reasonFor.action === 'reject' ? t('orders.cancelConfirm') : t('orders.cancelConfirm')}
                  </p>
                  <input
                    className="input mb-2"
                    placeholder={t('orders.reasonPlaceholder')}
                    value={reasonText}
                    onChange={(e) => setReasonText(e.target.value)}
                    aria-label={t('common.reason')}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      onClick={() => run(o, reasonFor.action, reasonText)}
                    >
                      {reasonFor.action === 'reject' ? t('orders.reject') : t('orders.cancelOrder')}
                    </button>
                    <button type="button" className="btn-outline btn-sm" onClick={() => setReasonFor(null)}>
                      {t('common.close')}
                    </button>
                  </div>
                </div>
              )}

              {errors[o.id] && <p className="mt-2 text-sm font-medium text-danger">{errors[o.id]}</p>}

              {['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery'].includes(o.status) && (
                <div className="mt-3 flex flex-wrap gap-2">{renderActions(o)}</div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
