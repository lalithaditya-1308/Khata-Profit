import { useState } from 'react';
import { useI18n } from '../i18n';
import { useShop } from '../data/store';
import { formatMoney, formatQty, formatTime, productName, roundHalfUp } from '../lib/format';
import type { Draft, Unit } from '../types';
import { Icon } from './Icon';

const EXPENSE_CATS = ['electricity', 'rent', 'salary', 'transport', 'packaging', 'other'];
const UNITS: Unit[] = ['piece', 'kg', 'litre', 'packet', 'dozen'];
const NEW_PRODUCT = '__new__';

export function draftSummary(draft: Draft, t: (k: string) => string, lang: Parameters<typeof formatMoney>[1]): string {
  const p = draft.payload;
  if (draft.intent === 'note') return p.text ?? draft.transcript;
  if (draft.intent === 'expense') {
    const cat = t(`expenses.cat.${(p.category ?? 'other').toLowerCase()}`) || p.category || 'Other';
    return `${cat} · ${formatMoney(p.amountPaise ?? 0, lang)}`;
  }
  const product = p.productName ?? (p.newProductName ? `New: ${p.newProductName}` : t('common.select'));
  const qty = p.qty ? formatQty(p.qty, 'piece').replace(/\s*piece$/, '') : '1';
  const price = p.unitPricePaise !== undefined ? ` · ${formatMoney(p.unitPricePaise, lang)}` : '';
  return `${product} × ${qty}${price}`;
}

function detectUnitFromTranscript(transcript: string): Unit {
  const t = transcript.toLowerCase();
  if (/\b(?:kg|kgs|kilo|kilos|kilogram|kilograms)\b|किलो|కిలో|கிலோ|ಕೆಜಿ/.test(t)) return 'kg';
  if (/\b(?:litre|litres|liter|liters|l)\b|लीटर|లీటర్|லிட்டர்|ಲೀಟರ್/.test(t)) return 'litre';
  if (/\b(?:packet|packets|pack|packs)\b|पैकेट|ప్యాకెట్|பாக்கெட்|ಪ್ಯಾಕೆಟ್/.test(t)) return 'packet';
  if (/\bdozen\b/.test(t)) return 'dozen';
  return 'piece';
}

function paiseToText(paise: number | undefined): string {
  if (paise === undefined) return '';
  return paise % 100 === 0 ? String(paise / 100) : String(paise / 100);
}

export function DraftCard({ draft }: { draft: Draft }) {
  const { t, lang } = useI18n();
  const { state, confirmDraft, rejectDraft, updateDraft } = useShop();
  const [error, setError] = useState<string | null>(null);
  const p = draft.payload;
  const [qtyStr, setQtyStr] = useState(String(p.qty ?? ''));
  const [priceStr, setPriceStr] = useState(paiseToText(p.unitPricePaise));
  const [amountStr, setAmountStr] = useState(paiseToText(p.amountPaise));
  const [noteStr, setNoteStr] = useState(p.text ?? draft.transcript);
  const [newPriceStr, setNewPriceStr] = useState(paiseToText(p.newPricePaise));

  const chipCls =
    draft.status === 'confirmed'
      ? 'bg-success/10 text-success'
      : draft.status === 'rejected'
        ? 'bg-ink-muted/10 text-ink-muted'
        : 'bg-warning/10 text-warning';

  const pending = draft.status === 'pending';
  const product = p.productId ? state.products.find((pr) => pr.id === p.productId) : undefined;

  const isNewProduct = draft.intent === 'purchase' && !p.productId;

  const setProduct = (id: string) => {
    if (id === NEW_PRODUCT) {
      updateDraft(draft.id, {
        productId: undefined,
        productName: undefined,
        newProductName: p.newProductName ?? '',
        newUnit: p.newUnit ?? detectUnitFromTranscript(draft.transcript),
        newPricePaise: p.newPricePaise ?? 0,
      });
      return;
    }
    const prod = state.products.find((pr) => pr.id === id);
    if (!prod) {
      updateDraft(draft.id, { productId: undefined, productName: undefined });
      return;
    }
    const defaultPaise = draft.intent === 'purchase' ? prod.costPaise : prod.pricePaise;
    setPriceStr(paiseToText(defaultPaise));
    updateDraft(draft.id, {
      productId: prod.id,
      productName: productName(prod, lang),
      unitPricePaise: defaultPaise,
    });
  };

  return (
    <div className="rounded-xl border border-border bg-field p-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
          <Icon name="sparkles" className="h-4 w-4" />
          {t(`drafts.intent.${draft.intent}`)}
        </span>
        <span className={`chip ${chipCls}`}>{t(`drafts.${draft.status}`)}</span>
      </div>
      <p className="text-sm font-medium text-ink">{draftSummary(draft, t, lang)}</p>
      {draft.intent !== 'note' && draft.transcript && (
        <p className="mt-1 text-xs text-ink-muted">“{draft.transcript}”</p>
      )}
      <p className="mt-1 text-[11px] text-ink-muted">{formatTime(draft.createdAt, lang)}</p>

      {pending && (draft.intent === 'purchase' || draft.intent === 'sale') && (
        <div className="mt-2 space-y-2 rounded-lg bg-background/60 p-2">
          <div>
            <label className="mb-1 block text-[11px] text-ink-muted" htmlFor={`draft-prod-${draft.id}`}>
              {t('purchases.product')}
            </label>
            <select
              id={`draft-prod-${draft.id}`}
              className="input !py-2"
              value={p.productId ?? (draft.intent === 'purchase' ? NEW_PRODUCT : '')}
              onChange={(e) => setProduct(e.target.value)}
            >
              {draft.intent === 'sale' && <option value="">{t('common.select')}</option>}
              {draft.intent === 'purchase' && (
                <option value={NEW_PRODUCT}>
                  + {t('drafts.addNewProduct')}
                  {p.productId ? '' : p.newProductName ? `: ${p.newProductName}` : ''}
                </option>
              )}
              {state.products.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {productName(pr, lang)}
                </option>
              ))}
            </select>
          </div>
          {isNewProduct && (
            <div className="space-y-2">
              <div>
                <label className="mb-1 block text-[11px] text-ink-muted" htmlFor={`draft-new-name-${draft.id}`}>
                  {t('drafts.newProductName')}
                </label>
                <input
                  id={`draft-new-name-${draft.id}`}
                  className="input !py-2"
                  placeholder="e.g. Chenna"
                  value={p.newProductName ?? ''}
                  onChange={(e) => updateDraft(draft.id, { newProductName: e.target.value })}
                />
              </div>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="mb-1 block text-[11px] text-ink-muted" htmlFor={`draft-new-unit-${draft.id}`}>
                    {t('products.unit')}
                  </label>
                  <select
                    id={`draft-new-unit-${draft.id}`}
                    className="input !py-2"
                    value={p.newUnit ?? 'piece'}
                    onChange={(e) => updateDraft(draft.id, { newUnit: e.target.value as Unit })}
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {t(`units.${u}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex-1">
                  <label className="mb-1 block text-[11px] text-ink-muted" htmlFor={`draft-new-price-${draft.id}`}>
                    {t('products.sellingPrice')}
                  </label>
                  <input
                    id={`draft-new-price-${draft.id}`}
                    className="input !py-2"
                    inputMode="decimal"
                    placeholder="0"
                    value={newPriceStr}
                    onChange={(e) => {
                      const v = e.target.value;
                      setNewPriceStr(v);
                      const n = Number(v);
                      updateDraft(draft.id, {
                        newPricePaise: v.trim() !== '' && Number.isFinite(n) && n >= 0 ? roundHalfUp(n * 100) : 0,
                      });
                    }}
                  />
                </div>
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-[11px] text-ink-muted" htmlFor={`draft-qty-${draft.id}`}>
                {t('common.qty')}{' '}
                {product ? `(${t(`units.${product.unit}`)})` : isNewProduct ? `(${t(`units.${p.newUnit ?? 'piece'}`)})` : ''}
              </label>
              <input
                id={`draft-qty-${draft.id}`}
                className="input !py-2"
                inputMode="decimal"
                value={qtyStr}
                onChange={(e) => {
                  const v = e.target.value;
                  setQtyStr(v);
                  const n = Number(v);
                  updateDraft(draft.id, { qty: v.trim() !== '' && Number.isFinite(n) ? n : 0 });
                }}
              />
            </div>
            <div className="flex-1">
              <label className="mb-1 block text-[11px] text-ink-muted" htmlFor={`draft-price-${draft.id}`}>
                {draft.intent === 'purchase' ? t('purchases.unitCost') : t('sales.price')}
              </label>
              <input
                id={`draft-price-${draft.id}`}
                className="input !py-2"
                inputMode="decimal"
                value={priceStr}
                onChange={(e) => {
                  const v = e.target.value;
                  setPriceStr(v);
                  const n = Number(v);
                  updateDraft(draft.id, {
                    unitPricePaise: v.trim() !== '' && Number.isFinite(n) && n >= 0 ? roundHalfUp(n * 100) : 0,
                  });
                }}
              />
            </div>
          </div>
        </div>
      )}

      {pending && draft.intent === 'expense' && (
        <div className="mt-2 flex gap-2 rounded-lg bg-background/60 p-2">
          <div className="flex-1">
            <label className="mb-1 block text-[11px] text-ink-muted" htmlFor={`draft-cat-${draft.id}`}>
              {t('expenses.category')}
            </label>
            <select
              id={`draft-cat-${draft.id}`}
              className="input !py-2"
              value={(p.category ?? 'Other').toLowerCase()}
              onChange={(e) => updateDraft(draft.id, { category: e.target.value })}
            >
              {EXPENSE_CATS.map((c) => (
                <option key={c} value={c}>
                  {t(`expenses.cat.${c}`)}
                </option>
              ))}
              {p.category && !EXPENSE_CATS.includes(p.category.toLowerCase()) && (
                <option value={p.category.toLowerCase()}>{p.category}</option>
              )}
            </select>
          </div>
          <div className="flex-1">
            <label className="mb-1 block text-[11px] text-ink-muted" htmlFor={`draft-amt-${draft.id}`}>
              {t('expenses.amount')}
            </label>
            <input
              id={`draft-amt-${draft.id}`}
              className="input !py-2"
              inputMode="decimal"
              value={amountStr}
              onChange={(e) => {
                const v = e.target.value;
                setAmountStr(v);
                const n = Number(v);
                updateDraft(draft.id, {
                  amountPaise: v.trim() !== '' && Number.isFinite(n) && n >= 0 ? roundHalfUp(n * 100) : 0,
                });
              }}
            />
          </div>
        </div>
      )}

      {pending && draft.intent === 'note' && (
        <textarea
          className="input mt-2 min-h-[56px]"
          value={noteStr}
          onChange={(e) => {
            const v = e.target.value;
            setNoteStr(v);
            updateDraft(draft.id, { title: v.trim().split(/\s+/).slice(0, 3).join(' '), text: v });
          }}
        />
      )}

      {pending && (
        <>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                const err = confirmDraft(draft.id);
                setError(err ? t(err) : null);
              }}
            >
              <Icon name="check" className="h-4 w-4" />
              {t('common.confirm')}
            </button>
            <button type="button" className="btn-outline btn-sm" onClick={() => rejectDraft(draft.id)}>
              {t('common.discard')}
            </button>
          </div>
          {error && <p className="mt-2 text-xs font-medium text-danger">{error}</p>}
        </>
      )}
      {draft.status === 'confirmed' && draft.intent !== 'note' && (
        <p className="mt-1 text-[11px] font-medium text-success">{t('drafts.saved')}</p>
      )}
    </div>
  );
}
