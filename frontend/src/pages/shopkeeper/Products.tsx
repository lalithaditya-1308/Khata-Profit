import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { availableStock, stockStatus, useShop } from '../../data/store';
import { formatMoney, formatQty, localeFor, productName, uid } from '../../lib/format';
import type { Lang, Product, Unit } from '../../types';
import { Icon } from '../../components/Icon';
import { VoiceFill } from '../../components/VoiceFill';
import { PageHeader, Stat, Stats } from '../../components/ui';
import { parseProductSpeech, type ProductSpeechFields } from '../../lib/agentParser';
import {
  hasProductFields,
  productMatchesName,
  resolveProductSave,
  setProductFormBridge,
} from '../../lib/productForm';

const UNITS: Unit[] = ['piece', 'kg', 'litre', 'packet', 'dozen'];

interface FormState {
  id: string | null;
  name: string;
  category: string;
  unit: Unit;
  priceRupees: string;
  costRupees: string;
  physicalStock: string;
  reservedStock: number;
  lowStockThreshold: string;
  isActive: boolean;
  nameI18n: Partial<Record<Lang, string>>;
}

/** Put the spoken values into the form boxes. Empty fields stay as they are. */
function applyProductFields(prev: FormState, f: ProductSpeechFields): FormState {
  return {
    ...prev,
    name: f.name ?? prev.name,
    category: f.category ?? prev.category,
    unit: f.unit ?? prev.unit,
    priceRupees: f.priceRupees ?? prev.priceRupees,
    costRupees: f.costRupees ?? prev.costRupees,
    physicalStock: f.stock ?? prev.physicalStock,
    lowStockThreshold: f.threshold ?? prev.lowStockThreshold,
  };
}

function emptyForm(defaultThreshold: number): FormState {
  return {
    id: null,
    name: '',
    category: '',
    unit: 'piece',
    priceRupees: '',
    costRupees: '',
    physicalStock: '0',
    reservedStock: 0,
    lowStockThreshold: String(defaultThreshold),
    isActive: true,
    nameI18n: {},
  };
}

/** Fill the form with the product's values for editing. */
function formFromProduct(p: Product): FormState {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    unit: p.unit,
    priceRupees: String(p.pricePaise / 100),
    costRupees: String(p.costPaise / 100),
    physicalStock: String(p.physicalStock),
    reservedStock: p.reservedStock,
    lowStockThreshold: String(p.lowStockThreshold),
    isActive: p.isActive,
    nameI18n: { ...(p.nameI18n ?? {}) },
  };
}

/** Products: the product list and the stock you have now, in one place. */
export function Products() {
  const { t, lang } = useI18n();
  const { state, saveProduct, deleteProduct } = useShop();
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const printedRef = useRef(false);
  const submitRef = useRef<() => void>(() => {});
  const formOpen = form !== null;

  // A voice command like "open products and add new product brushes ..."
  // opens the Add Product form filled from the words. Products with a name
  // are already saved by the voice agent.
  useEffect(() => {
    const st = location.state as { addProduct?: ProductSpeechFields; print?: boolean } | null;
    if (st?.addProduct) {
      // A product with this name already exists? Open it for update, not a new one.
      const spoken = st.addProduct;
      const existing = spoken.name
        ? state.products.find((p) => productMatchesName(p, spoken.name ?? ''))
        : undefined;
      const base = existing ? formFromProduct(existing) : emptyForm(state.settings.defaultLowStockThreshold);
      setError(null);
      setSavedMsg(null);
      setForm(applyProductFields(base, spoken));
      navigate(location.pathname, { replace: true, state: null });
      return;
    }
    if (st?.print && !printedRef.current) {
      printedRef.current = true;
      navigate(location.pathname, { replace: true, state: null });
      const id = window.setTimeout(() => window.print(), 350);
      return () => window.clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const counts = useMemo(() => {
    let inStock = 0;
    let low = 0;
    let out = 0;
    for (const p of state.products) {
      const st = stockStatus(p);
      if (st === 'out') out += 1;
      else if (st === 'low') low += 1;
      else inStock += 1;
    }
    return { inStock, low, out };
  }, [state.products]);

  const filtered = useMemo(() => {
    const priority = { out: 0, low: 1, in: 2 } as const;
    const q = query.trim().toLowerCase();
    return state.products
      .filter((p) => {
        if (!q) return true;
        const names = [p.name, p.category, ...Object.values(p.nameI18n ?? {})].join(' ').toLowerCase();
        return names.includes(q);
      })
      .sort((a, b) => {
        const diff = priority[stockStatus(a)] - priority[stockStatus(b)];
        if (diff !== 0) return diff;
        return availableStock(a) - availableStock(b);
      });
  }, [state.products, query]);

  const openNew = () => {
    setError(null);
    setSavedMsg(null);
    setForm(emptyForm(state.settings.defaultLowStockThreshold));
  };

  const openEdit = (p: Product) => {
    setError(null);
    setSavedMsg(null);
    setForm(formFromProduct(p));
  };

  /** In an Add form, the product that already has the typed name. Save updates it. */
  const nameMatch = useMemo(() => {
    if (!form || form.id !== null || !form.name.trim()) return undefined;
    return state.products.find((p) => productMatchesName(p, form.name));
  }, [form, state.products]);

  const submit = () => {
    if (!form) return;
    const price = Number(form.priceRupees);
    const cost = Number(form.costRupees);
    const stock = Number(form.physicalStock);
    const threshold = Number(form.lowStockThreshold);
    // Same name already in the list: update that product instead of adding a second one.
    const existing =
      form.id === null ? state.products.find((p) => productMatchesName(p, form.name)) : undefined;
    const reserved = existing ? existing.reservedStock : form.reservedStock;
    if (
      !form.name.trim() ||
      form.priceRupees === '' ||
      form.costRupees === '' ||
      !Number.isFinite(price) ||
      !Number.isFinite(cost) ||
      price < 0 ||
      cost < 0 ||
      !Number.isFinite(stock) ||
      stock < 0 ||
      stock < reserved ||
      !Number.isFinite(threshold) ||
      threshold < 0
    ) {
      setError(t('err.fields'));
      return;
    }
    const i18nClean: Partial<Record<Lang, string>> = {};
    for (const l of Object.keys(form.nameI18n) as Lang[]) {
      const v = form.nameI18n[l]?.trim();
      if (v) i18nClean[l] = v;
    }
    const { product, updated } = resolveProductSave(
      state.products,
      {
        id: form.id,
        name: form.name,
        nameI18n: i18nClean,
        category: form.category.trim(),
        unit: form.unit,
        pricePaise: Math.round(price * 100),
        costPaise: Math.round(cost * 100),
        physicalStock: Math.round(stock * 1000) / 1000,
        reservedStock: form.reservedStock,
        lowStockThreshold: threshold,
        isActive: form.isActive,
      },
      () => uid('p'),
    );
    saveProduct(product);
    setForm(null);
    setSavedMsg(t(updated ? 'products.updated' : 'products.saved'));
    window.setTimeout(() => setSavedMsg(null), 2500);
  };

  submitRef.current = submit;

  // While the form is open, the voice bar fills these boxes by voice.
  useEffect(() => {
    if (!formOpen) {
      setProductFormBridge(null);
      return;
    }
    setProductFormBridge({
      fill: (f) => {
        if (!hasProductFields(f)) return false;
        setError(null);
        setForm((prev) => (prev ? applyProductFields(prev, f) : prev));
        return true;
      },
      save: () => submitRef.current(),
      close: () => setForm(null),
    });
    return () => setProductFormBridge(null);
  }, [formOpen]);

  const badgeFor = (status: ReturnType<typeof stockStatus>) => {
    if (status === 'out') return { label: t('dash.outOfStock'), cls: 'bg-danger/10 text-danger' };
    if (status === 'low') return { label: t('dash.lowStock'), cls: 'bg-warning/10 text-warning' };
    return { label: t('dash.inStock'), cls: 'bg-success/10 text-success' };
  };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title={t('products.title')}
        subtitle={t('products.subtitle')}
        action={
          <>
            <button type="button" className="btn-outline btn-sm" onClick={() => window.print()}>
              <Icon name="printer" className="h-4 w-4" />
              {t('products.print')}
            </button>
            <button type="button" className="btn-primary btn-sm" onClick={openNew}>
              <Icon name="plus" className="h-4 w-4" />
              {t('products.add')}
            </button>
          </>
        }
      />

      {/* Print header: only shows on paper */}
      <div className="mb-4 hidden print:block">
        <h1 className="text-xl font-bold">{state.settings.name}</h1>
        <p className="text-sm">
          {t('products.title')} · {new Date().toLocaleDateString(localeFor(lang))}
        </p>
      </div>

      {savedMsg && (
        <p className="mb-3 rounded-xl bg-success/10 px-3 py-2 text-sm font-medium text-success print:hidden">{savedMsg}</p>
      )}

      <div className="print:hidden">
        <Stats cols={4}>
          <Stat label={t('nav.products')} value={String(state.products.length)} />
          <Stat label={t('dash.inStock')} value={String(counts.inStock)} tone="success" />
          <Stat label={t('dash.lowStock')} value={String(counts.low)} tone="warning" />
          <Stat label={t('dash.outOfStock')} value={String(counts.out)} tone="danger" />
        </Stats>
      </div>

      <div className="relative mb-4 print:hidden">
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <input
          className="input !pl-9"
          placeholder={t('common.search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="card p-6 text-center text-sm text-ink-muted">{t('products.empty')}</div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="card hidden overflow-hidden md:block print:block print:border-0 print:shadow-none">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-background/60 text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="px-4 py-3">{t('common.name')}</th>
                  <th className="px-4 py-3">{t('products.category')}</th>
                  <th className="px-4 py-3 text-right">{t('products.price')}</th>
                  <th className="px-4 py-3 text-right">{t('products.stock')}</th>
                  <th className="px-4 py-3 text-right print:hidden">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((p) => {
                  const st = stockStatus(p);
                  const badge = badgeFor(st);
                  return (
                    <tr key={p.id} className={p.isActive ? '' : 'opacity-60'}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-sm font-bold text-warning">
                            {productName(p, lang).slice(0, 1)}
                          </span>
                          <div>
                            <p className="font-semibold text-ink">{productName(p, lang)}</p>
                            <span className={`chip mt-1 ${badge.cls}`}>{badge.label}</span>
                            {!p.isActive && <span className="chip ml-1 bg-ink-muted/10 text-ink-muted">{t('products.inactive')}</span>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-ink-muted">{p.category}</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatMoney(p.pricePaise, lang)}</td>
                      <td className="px-4 py-3 text-right">
                        <p className="font-bold text-ink">{formatQty(availableStock(p), p.unit)}</p>
                        {p.reservedStock > 0 && (
                          <p className="text-[11px] text-ink-muted">
                            {p.reservedStock} {t('products.reserved').toLowerCase()}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 print:hidden">
                        <div className="flex justify-end gap-1">
                          <button type="button" className="btn-ghost btn-sm" aria-label={t('common.edit')} onClick={() => openEdit(p)}>
                            <Icon name="edit" className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            className="btn-ghost btn-sm text-danger"
                            aria-label={t('common.delete')}
                            onClick={() => {
                              if (window.confirm(t('products.confirmDelete'))) deleteProduct(p.id);
                            }}
                          >
                            <Icon name="trash" className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden print:hidden">
            {filtered.map((p) => {
              const st = stockStatus(p);
              const badge = badgeFor(st);
              return (
                <div key={p.id} className={`card p-4 ${p.isActive ? '' : 'opacity-60'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 font-bold text-warning">
                        {productName(p, lang).slice(0, 1)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{productName(p, lang)}</p>
                        <p className="text-xs text-ink-muted">
                          {p.category} · {formatMoney(p.pricePaise, lang)}
                        </p>
                      </div>
                    </div>
                    <span className={`chip ${badge.cls}`}>{badge.label}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                    <span>
                      {t('products.stock')}: <b className="text-ink">{formatQty(availableStock(p), p.unit)}</b>
                    </span>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button type="button" className="btn-outline btn-sm flex-1" onClick={() => openEdit(p)}>
                      <Icon name="edit" className="h-4 w-4" />
                      {t('common.edit')}
                    </button>
                    <button
                      type="button"
                      className="btn-outline btn-sm text-danger"
                      onClick={() => {
                        if (window.confirm(t('products.confirmDelete'))) deleteProduct(p.id);
                      }}
                    >
                      <Icon name="trash" className="h-4 w-4" />
                      {t('common.delete')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/35 sm:items-center sm:p-4" onClick={() => setForm(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={form.id ? t('products.edit') : t('products.add')}
            className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-surface px-4 pt-4 pb-[21rem] shadow-xl sm:max-w-lg sm:rounded-2xl sm:px-6 sm:pt-6 sm:pb-[17rem]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">{form.id ? t('products.edit') : t('products.add')}</h2>
              <button type="button" className="btn-ghost !min-h-[40px] !px-2" onClick={() => setForm(null)} aria-label={t('common.close')}>
                <Icon name="close" />
              </button>
            </div>
            <VoiceFill
              hint={t('voice.productHint')}
              onResult={(text) => {
                const f = parseProductSpeech(text);
                if (!hasProductFields(f)) return 'voice.tryAgain';
                setForm((prev) => (prev ? applyProductFields(prev, f) : prev));
                return null;
              }}
            />
            <div className="space-y-3">
              <div>
                <label className="label" htmlFor="p-name">{t('products.name')}</label>
                <input id="p-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                {nameMatch && (
                  <p className="mt-1 text-[11px] font-medium text-primary">{t('products.existsHint')}</p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="p-cat">{t('products.category')}</label>
                  <input id="p-cat" className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
                </div>
                <div>
                  <label className="label" htmlFor="p-unit">{t('products.unit')}</label>
                  <select id="p-unit" className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value as Unit })}>
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {t(`units.${u}`)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="p-price">{t('products.price')}</label>
                  <input id="p-price" className="input" inputMode="decimal" value={form.priceRupees} onChange={(e) => setForm({ ...form, priceRupees: e.target.value })} />
                </div>
                <div>
                  <label className="label" htmlFor="p-cost">{t('products.cost')}</label>
                  <input id="p-cost" className="input" inputMode="decimal" value={form.costRupees} onChange={(e) => setForm({ ...form, costRupees: e.target.value })} />
                  <p className="mt-1 text-[11px] text-ink-muted">{t('products.fromPurchase')}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="p-stock">{t('products.stock')}</label>
                  <input id="p-stock" className="input" inputMode="decimal" value={form.physicalStock} onChange={(e) => setForm({ ...form, physicalStock: e.target.value })} />
                </div>
                <div>
                  <label className="label" htmlFor="p-thr">{t('products.threshold')}</label>
                  <input id="p-thr" className="input" inputMode="decimal" value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })} />
                </div>
              </div>
              {error && <p className="text-sm font-medium text-danger">{error}</p>}
              <div className="flex gap-2 pt-1">
                <button type="button" className="btn-primary flex-1" onClick={submit}>
                  {nameMatch ? t('products.update') : t('common.save')}
                </button>
                <button type="button" className="btn-outline flex-1" onClick={() => setForm(null)}>
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
