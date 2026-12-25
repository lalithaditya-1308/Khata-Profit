import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { availableStock, useShop } from '../../data/store';
import { formatMoney, formatQty, productName } from '../../lib/format';
import type { Fulfillment, PaymentMethod } from '../../types';
import { Icon } from '../../components/Icon';

interface CartLine {
  productId: string;
  qty: number;
}

export function CustomerStore() {
  const { t, lang } = useI18n();
  const { state, placeOrder } = useShop();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [name, setName] = useState('Priya Sharma');
  const [phone, setPhone] = useState('+91 98765 43210');
  const [fulfillment, setFulfillment] = useState<Fulfillment>(state.settings.deliveryEnabled ? 'delivery' : 'pickup');
  const [address, setAddress] = useState(state.settings.address);
  const [method, setMethod] = useState<PaymentMethod>(state.settings.deliveryEnabled ? 'simulated_upi' : 'cash_on_pickup');
  const [error, setError] = useState<string | null>(null);
  const [placedCode, setPlacedCode] = useState<string | null>(null);

  const products = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.products.filter((p) => {
      if (!p.isActive) return false;
      if (!q) return true;
      return [p.name, p.category, ...Object.values(p.nameI18n ?? {})].join(' ').toLowerCase().includes(q);
    });
  }, [state.products, query]);

  const cartQty = (productId: string) => cart.find((c) => c.productId === productId)?.qty ?? 0;

  const addToCart = (productId: string) => {
    const p = state.products.find((pr) => pr.id === productId);
    if (!p) return;
    setPlacedCode(null);
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === productId);
      const want = (existing?.qty ?? 0) + 1;
      if (want > availableStock(p)) return prev;
      return existing
        ? prev.map((c) => (c.productId === productId ? { ...c, qty: want } : c))
        : [...prev, { productId, qty: 1 }];
    });
  };

  const setQty = (productId: string, qty: number) => {
    const p = state.products.find((pr) => pr.id === productId);
    if (!p) return;
    if (qty <= 0) {
      setCart((prev) => prev.filter((c) => c.productId !== productId));
      return;
    }
    const capped = Math.min(qty, availableStock(p));
    setCart((prev) => prev.map((c) => (c.productId === productId ? { ...c, qty: capped } : c)));
  };

  const lines = cart
    .map((c) => {
      const p = state.products.find((pr) => pr.id === c.productId);
      if (!p) return null;
      return { product: p, qty: c.qty, lineTotal: Math.round(c.qty * p.pricePaise) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const fee = fulfillment === 'delivery' ? state.settings.deliveryFeePaise : 0;
  const total = subtotal + fee;

  const chooseFulfillment = (f: Fulfillment) => {
    setFulfillment(f);
    if (f === 'pickup') {
      if (method === 'cash_on_delivery') setMethod('cash_on_pickup');
    } else if (method === 'cash_on_pickup') {
      setMethod('cash_on_delivery');
    }
  };

  const submit = () => {
    const res = placeOrder({
      items: cart,
      fulfillmentType: fulfillment,
      address: fulfillment === 'delivery' ? address : undefined,
      customerName: name,
      customerPhone: phone,
      paymentMethod: method,
    });
    if (res.error) {
      setError(t(res.error));
      return;
    }
    setError(null);
    setCart([]);
    setPlacedCode(res.order?.code ?? null);
  };

  return (
    <div>
      <h1 className="text-xl font-bold text-ink sm:text-2xl">{t('customer.title')}</h1>
      <p className="mt-1 text-sm text-ink-muted">{state.settings.address} · {state.settings.phone}</p>

      {placedCode && (
        <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 border-primary/30 bg-primary/5 p-4">
          <div>
            <p className="text-sm font-bold text-primary">{t('customer.orderPlaced')}</p>
            <p className="text-sm text-ink">
              {t('customer.orderCode')}: <span className="font-bold">{placedCode}</span>
            </p>
          </div>
          <button type="button" className="btn-primary btn-sm" onClick={() => navigate('/customer/orders')}>
            {t('nav.myOrders')}
            <Icon name="arrowRight" className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="card mt-4 p-3">
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            className="input !pl-9"
            placeholder={t('customer.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_340px]">
        {/* Product list */}
        <div className="grid gap-3 sm:grid-cols-2">
          {products.map((p) => {
            const avail = availableStock(p);
            const out = avail <= 0;
            const inCart = cartQty(p.id);
            return (
              <div key={p.id} className="card flex flex-col p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-base font-bold text-warning">
                    {productName(p, lang).slice(0, 1)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-tight text-ink">{productName(p, lang)}</p>
                    <p className="text-xs text-ink-muted">{p.category}</p>
                  </div>
                  <p className="whitespace-nowrap text-base font-bold text-ink">{formatMoney(p.pricePaise, lang)}</p>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  {out ? (
                    <span className="chip bg-danger/10 text-danger">{t('customer.outOfStock')}</span>
                  ) : (
                    <span className="text-xs text-ink-muted">{formatQty(avail, p.unit)}</span>
                  )}
                  {!out &&
                    (inCart > 0 ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className="btn-outline !min-h-[40px] !w-10 !px-0"
                          aria-label={t('common.remove')}
                          onClick={() => setQty(p.id, inCart - 1)}
                        >
                          −
                        </button>
                        <span className="w-9 text-center text-sm font-bold text-ink">{inCart}</span>
                        <button
                          type="button"
                          className="btn-primary !min-h-[40px] !w-10 !px-0"
                          aria-label={t('customer.add')}
                          disabled={inCart >= avail}
                          onClick={() => addToCart(p.id)}
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <button type="button" className="btn-primary btn-sm" onClick={() => addToCart(p.id)}>
                        <Icon name="plus" className="h-4 w-4" />
                        {t('customer.add')}
                      </button>
                    ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Cart and checkout */}
        <div className="lg:sticky lg:top-36 lg:self-start">
          <div className="card p-4">
            <h2 className="section-title mb-3 flex items-center gap-2">
              <Icon name="cart" className="h-5 w-5 text-primary" />
              {t('nav.cart')}
            </h2>
            {lines.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-sm text-ink-muted">{t('customer.cartEmpty')}</p>
            ) : (
              <>
                <ul className="mb-3 space-y-2">
                  {lines.map((l) => (
                    <li key={l.product.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{productName(l.product, lang)}</span>
                        <span className="text-xs text-ink-muted">
                          {l.qty} × {formatMoney(l.product.pricePaise, lang)}
                        </span>
                      </span>
                      <span className="font-semibold text-ink">{formatMoney(l.lineTotal, lang)}</span>
                    </li>
                  ))}
                </ul>
                <div className="space-y-1 border-t border-border pt-2 text-sm">
                  <div className="flex justify-between text-ink-muted">
                    <span>{t('customer.subtotal')}</span>
                    <span>{formatMoney(subtotal, lang)}</span>
                  </div>
                  {fulfillment === 'delivery' && (
                    <div className="flex justify-between text-ink-muted">
                      <span>{t('customer.deliveryFee')}</span>
                      <span>{formatMoney(fee, lang)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-bold text-ink">
                    <span>{t('common.total')}</span>
                    <span>{formatMoney(total, lang)}</span>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  <div>
                    <label className="label" htmlFor="c-name">{t('customer.name')}</label>
                    <input id="c-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
                  </div>
                  <div>
                    <label className="label" htmlFor="c-phone">{t('customer.phone')}</label>
                    <input id="c-phone" className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                  </div>
                  <div>
                    <p className="label">{t('customer.fulfillment')}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!state.settings.deliveryEnabled}
                        className={`min-h-[44px] rounded-xl border px-2 text-sm font-semibold ${
                          fulfillment === 'delivery'
                            ? 'border-primary bg-primary text-white'
                            : 'border-border bg-field text-ink'
                        } disabled:opacity-40`}
                        onClick={() => chooseFulfillment('delivery')}
                      >
                        {t('orders.delivery')}
                      </button>
                      <button
                        type="button"
                        className={`min-h-[44px] rounded-xl border px-2 text-sm font-semibold ${
                          fulfillment === 'pickup'
                            ? 'border-primary bg-primary text-white'
                            : 'border-border bg-field text-ink'
                        }`}
                        onClick={() => chooseFulfillment('pickup')}
                      >
                        {t('orders.pickup')}
                      </button>
                    </div>
                  </div>
                  {fulfillment === 'delivery' && (
                    <div>
                      <label className="label" htmlFor="c-addr">{t('customer.address')}</label>
                      <textarea
                        id="c-addr"
                        className="input min-h-[64px]"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                      />
                    </div>
                  )}
                  <div>
                    <label className="label" htmlFor="c-pay">{t('orders.payment')}</label>
                    <select
                      id="c-pay"
                      className="input"
                      value={method}
                      onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                    >
                      <option value="simulated_upi">{t('orders.upi')}</option>
                      {fulfillment === 'delivery' && <option value="cash_on_delivery">{t('orders.cod')}</option>}
                      {fulfillment === 'pickup' && <option value="cash_on_pickup">{t('orders.cop')}</option>}
                    </select>
                  </div>
                  {error && <p className="text-sm font-medium text-danger">{error}</p>}
                  <button type="button" className="btn-primary w-full" onClick={submit}>
                    <Icon name="check" className="h-4 w-4" />
                    {t('customer.placeOrder')}
                  </button>
                  <p className="text-[11px] text-ink-muted">{t('customer.simulated')}</p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
