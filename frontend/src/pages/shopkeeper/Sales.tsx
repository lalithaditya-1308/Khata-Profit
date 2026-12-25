import { useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import { availableStock, useShop } from '../../data/store';
import { formatDateTime, formatMoney, formatQty, productName } from '../../lib/format';
import { Icon } from '../../components/Icon';
import { VoiceFill } from '../../components/VoiceFill';
import { PageHeader, Stat, Stats } from '../../components/ui';
import { parseTranscript } from '../../lib/agentParser';

interface Line {
  productId: string;
  qty: string;
  price: string;
}

/** Sales: the things that are already sold. */
export function Sales() {
  const { t, lang } = useI18n();
  const { state, recordSale } = useShop();
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>([{ productId: '', qty: '1', price: '' }]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const allSales = useMemo(
    () => [...state.sales].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [state.sales],
  );
  const sales = useMemo(() => allSales.slice(0, 40), [allSales]);

  const totalPaise = useMemo(() => allSales.reduce((sum, s) => sum + s.productRevenuePaise, 0), [allSales]);

  const openForm = () => {
    setLines([{ productId: '', qty: '1', price: '' }]);
    setError(null);
    setOpen(true);
  };

  const setLine = (index: number, patch: Partial<Line>) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };

  const fillFromSpeech = (text: string): string | null => {
    const { intent, payload } = parseTranscript(text, state.products);
    if (intent !== 'sale') return 'voice.tryAgain';
    let prod = payload.productId ? state.products.find((p) => p.id === payload.productId) : undefined;
    if (!prod && payload.productName) {
      prod = state.products.find((p) => p.name.trim().toLowerCase() === payload.productName!.trim().toLowerCase());
    }
    if (!prod) return 'voice.unknownProduct';
    const line: Line = {
      productId: prod.id,
      qty: String(payload.qty ?? 1),
      price: String((payload.unitPricePaise ?? prod.pricePaise) / 100),
    };
    setLines((prev) => {
      const idx = prev.findIndex((l) => !l.productId);
      if (idx === -1) return [...prev, line];
      return prev.map((l, i) => (i === idx ? line : l));
    });
    setError(null);
    return null;
  };

  const totalPreview = lines.reduce((sum, l) => {
    const q = Number(l.qty);
    const p = Number(l.price);
    return sum + (Number.isFinite(q) && Number.isFinite(p) ? Math.round(q * p * 100) : 0);
  }, 0);

  const submit = () => {
    const items = [];
    for (const l of lines) {
      const qty = Number(l.qty);
      const price = Number(l.price);
      if (!l.productId || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0 || l.price === '') {
        setError(t('err.fields'));
        return;
      }
      items.push({ productId: l.productId, qty, unitPricePaise: Math.round(price * 100) });
    }
    const err = recordSale(items);
    if (err) {
      setError(t(err));
      return;
    }
    setOpen(false);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={t('sales.title')}
        subtitle={t('sales.subtitle')}
        action={
          <button type="button" className="btn-primary btn-sm" onClick={openForm} disabled={state.products.length === 0}>
            <Icon name="plus" className="h-4 w-4" />
            {t('sales.add')}
          </button>
        }
      />

      {saved && (
        <p className="mb-3 rounded-xl bg-success/10 px-3 py-2 text-sm font-medium text-success">{t('sales.saved')}</p>
      )}

      <Stats>
        <Stat label={t('sales.summaryTotal')} value={formatMoney(totalPaise, lang)} />
        <Stat label={t('sales.summaryItems')} value={String(allSales.length)} />
      </Stats>

      {sales.length === 0 ? (
        <div className="card p-6 text-center text-sm text-ink-muted">{t('sales.empty')}</div>
      ) : (
        <div className="card divide-y divide-border">
          {sales.map((s) => (
            <div key={s.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                    {s.code}
                    <span className={`chip ${s.source === 'order' ? 'bg-accent/15 text-warning' : 'bg-primary/10 text-primary'}`}>
                      {s.source === 'order' ? t('sales.order') : t('sales.counter')}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">{formatDateTime(s.createdAt, lang)}</p>
                </div>
                <p className="text-base font-bold text-ink">{formatMoney(s.productRevenuePaise, lang)}</p>
              </div>
              <ul className="mt-2 space-y-1 text-sm text-ink-muted">
                {s.items.map((it, idx) => {
                  const prod = state.products.find((pr) => pr.id === it.productId);
                  const unit = prod?.unit ?? 'piece';
                  return (
                    <li key={idx} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
                      <span>
                        {prod ? productName(prod, lang) : it.name} · {formatQty(it.qty, unit)} @ {formatMoney(it.unitPricePaise, lang)}
                      </span>
                      <span className="font-medium text-ink">{formatMoney(it.lineTotalPaise, lang)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/35 sm:items-center sm:p-4" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('sales.add')}
            className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-surface p-4 shadow-xl sm:max-w-lg sm:rounded-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">{t('sales.add')}</h2>
              <button type="button" className="btn-ghost !min-h-[40px] !px-2" onClick={() => setOpen(false)} aria-label={t('common.close')}>
                <Icon name="close" />
              </button>
            </div>

            <VoiceFill hint={t('voice.saleHint')} onResult={fillFromSpeech} />
            <div className="space-y-2">
              {lines.map((l, i) => {
                const prod = state.products.find((p) => p.id === l.productId);
                return (
                  <div key={i} className="rounded-xl border border-border bg-background/60 p-2.5">
                    <select
                      className="input mb-2"
                      aria-label={t('purchases.product')}
                      value={l.productId}
                      onChange={(e) => {
                        const p = state.products.find((pr) => pr.id === e.target.value);
                        setLine(i, { productId: e.target.value, price: p ? String(p.pricePaise / 100) : '' });
                      }}
                    >
                      <option value="">{t('common.select')}</option>
                      {state.products
                        .filter((p) => p.isActive || p.id === l.productId)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {productName(p, lang)} ({t('sales.available')}: {availableStock(p)})
                          </option>
                        ))}
                    </select>
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <label className="mb-1 block text-[11px] text-ink-muted">
                          {t('common.qty')}
                          {prod ? ` (${t(`units.${prod.unit}`)})` : ''}
                        </label>
                        <input className="input !py-2" inputMode="decimal" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} />
                        {prod && <p className="mt-1 text-[11px] text-ink-muted">{t('sales.available')}: {formatQty(availableStock(prod), prod.unit)}</p>}
                      </div>
                      <div className="flex-1">
                        <label className="mb-1 block text-[11px] text-ink-muted">{t('sales.price')}</label>
                        <input className="input !py-2" inputMode="decimal" value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} />
                      </div>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          className="btn-ghost mt-5 !min-h-[40px] !px-2 text-danger"
                          aria-label={t('common.remove')}
                          onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))}
                        >
                          <Icon name="trash" className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="btn-outline btn-sm mt-2"
              onClick={() => setLines((prev) => [...prev, { productId: '', qty: '1', price: '' }])}
            >
              <Icon name="plus" className="h-4 w-4" />
              {t('purchases.addItem')}
            </button>

            <div className="mt-4 flex items-center justify-between rounded-xl bg-background px-3 py-2.5">
              <span className="text-sm text-ink-muted">{t('common.total')}</span>
              <span className="text-base font-bold text-ink">{formatMoney(totalPreview, lang)}</span>
            </div>
            {error && <p className="mt-2 text-sm font-medium text-danger">{error}</p>}

            <div className="mt-4 flex gap-2">
              <button type="button" className="btn-primary flex-1" onClick={submit}>
                {t('common.save')}
              </button>
              <button type="button" className="btn-outline flex-1" onClick={() => setOpen(false)}>
                {t('common.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
