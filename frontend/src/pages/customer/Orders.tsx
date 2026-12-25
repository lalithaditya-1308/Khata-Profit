import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { useShop } from '../../data/store';
import { formatDateTime, formatMoney, formatQty } from '../../lib/format';
import { PaymentChip, StatusChip } from '../../components/StatusChip';
import { Icon } from '../../components/Icon';

export function CustomerOrders() {
  const { t, lang } = useI18n();
  const { state, orderAction } = useShop();
  const navigate = useNavigate();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const orders = useMemo(
    () => [...state.orders].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [state.orders],
  );

  const unitFor = (productId: string) => state.products.find((p) => p.id === productId)?.unit ?? 'piece';

  const run = (id: string, action: 'pay' | 'cancel') => {
    const err = orderAction(id, action);
    setErrors((prev) => ({ ...prev, [id]: err ? t(err) : '' }));
  };

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-xl font-bold text-ink sm:text-2xl">{t('customer.myOrders')}</h1>
        <p className="mt-1 text-sm text-ink-muted">{t('customer.simulated')}</p>
      </div>

      {orders.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="text-sm text-ink-muted">{t('customer.empty')}</p>
          <button type="button" className="btn-primary mt-3" onClick={() => navigate('/customer/store')}>
            {t('customer.backToStore')}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => (
            <article key={o.id} className="card p-4">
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

              <p className="mt-2 text-xs text-ink-muted">
                {o.fulfillmentType === 'delivery' ? t('orders.delivery') : t('orders.pickup')}
                {o.address ? ` · ${o.address}` : ''}
              </p>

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
                  <span>{t('customer.subtotal')}</span>
                  <span>{formatMoney(o.itemsSubtotalPaise, lang)}</span>
                </div>
                {o.deliveryFeePaise > 0 && (
                  <div className="flex justify-between text-ink-muted">
                    <span>{t('customer.deliveryFee')}</span>
                    <span>{formatMoney(o.deliveryFeePaise, lang)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-ink">
                  <span>{t('common.total')}</span>
                  <span>{formatMoney(o.totalPaise, lang)}</span>
                </div>
              </div>

              {o.status === 'pending' && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {o.paymentMethod === 'simulated_upi' && o.paymentStatus === 'unpaid' && (
                    <button type="button" className="btn-primary btn-sm" onClick={() => run(o.id, 'pay')}>
                      <Icon name="wallet" className="h-4 w-4" />
                      {t('orders.pay')}
                    </button>
                  )}
                  <button type="button" className="btn-outline btn-sm text-danger" onClick={() => run(o.id, 'cancel')}>
                    {t('customer.cancelOrder')}
                  </button>
                </div>
              )}

              {o.status !== 'pending' && !['completed', 'rejected', 'cancelled', 'expired'].includes(o.status) && (
                <p className="mt-2 text-xs text-ink-muted">{t('customer.cancelPending')}</p>
              )}
              {errors[o.id] && <p className="mt-2 text-sm font-medium text-danger">{errors[o.id]}</p>}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
