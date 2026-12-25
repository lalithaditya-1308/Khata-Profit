import { useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import { useShop } from '../../data/store';
import { formatDateTime, formatMoney } from '../../lib/format';
import { Icon } from '../../components/Icon';
import { VoiceFill } from '../../components/VoiceFill';
import { PageHeader, Stat, Stats } from '../../components/ui';
import { parseTranscript } from '../../lib/agentParser';

const CATEGORIES = ['Electricity', 'Rent', 'Transport', 'Packaging', 'Salary', 'Other'];

/** Expenses: all money the shopkeeper spends on the store. */
export function Expenses() {
  const { t, lang } = useI18n();
  const { state, addExpense, deleteExpense } = useShop();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState('Other');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const expenses = useMemo(
    () => [...state.expenses].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [state.expenses],
  );
  const totalPaise = useMemo(() => expenses.reduce((sum, e) => sum + e.amountPaise, 0), [expenses]);

  const openForm = () => {
    setCategory('Other');
    setAmount('');
    setNote('');
    setError(null);
    setOpen(true);
  };

  const submit = () => {
    const value = Number(amount);
    if (amount === '' || !Number.isFinite(value) || value <= 0) {
      setError(t('err.fields'));
      return;
    }
    addExpense(category, Math.round(value * 100), note);
    setOpen(false);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={t('expenses.title')}
        subtitle={t('expenses.subtitle')}
        action={
          <button type="button" className="btn-primary btn-sm" onClick={openForm}>
            <Icon name="plus" className="h-4 w-4" />
            {t('expenses.add')}
          </button>
        }
      />

      {saved && (
        <p className="mb-3 rounded-xl bg-success/10 px-3 py-2 text-sm font-medium text-success">{t('expenses.saved')}</p>
      )}

      <Stats>
        <Stat label={t('expenses.summaryTotal')} value={formatMoney(totalPaise, lang)} />
        <Stat label={t('expenses.summaryCount')} value={String(expenses.length)} />
      </Stats>

      {expenses.length === 0 ? (
        <div className="card p-6 text-center text-sm text-ink-muted">{t('expenses.empty')}</div>
      ) : (
        <div className="card divide-y divide-border">
          {expenses.map((e) => (
            <div key={e.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">
                  {t(`expenses.cat.${e.category.toLowerCase()}`) || e.category}
                  {e.note ? <span className="font-normal text-ink-muted"> · {e.note}</span> : null}
                </p>
                <p className="text-xs text-ink-muted">{formatDateTime(e.date, lang)}</p>
              </div>
              <p className="text-sm font-bold text-ink">{formatMoney(e.amountPaise, lang)}</p>
              <button
                type="button"
                className="btn-ghost !min-h-[40px] !px-2 text-danger"
                aria-label={t('common.delete')}
                onClick={() => deleteExpense(e.id)}
              >
                <Icon name="trash" className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/35 sm:items-center sm:p-4" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('expenses.add')}
            className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-surface p-4 shadow-xl sm:max-w-md sm:rounded-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">{t('expenses.add')}</h2>
              <button type="button" className="btn-ghost !min-h-[40px] !px-2" onClick={() => setOpen(false)} aria-label={t('common.close')}>
                <Icon name="close" />
              </button>
            </div>

            <VoiceFill
              hint={t('voice.expenseHint')}
              onResult={(text) => {
                const { intent, payload } = parseTranscript(text, state.products);
                if (intent !== 'expense' || !payload.amountPaise) return 'voice.tryAgain';
                const cat = payload.category ?? 'Other';
                setCategory(CATEGORIES.includes(cat) ? cat : 'Other');
                setAmount(String(payload.amountPaise / 100));
                setNote(text.trim());
                setError(null);
                return null;
              }}
            />

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="exp-cat">{t('expenses.category')}</label>
                  <select id="exp-cat" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {t(`expenses.cat.${c.toLowerCase()}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="exp-amt">{t('expenses.amount')}</label>
                  <input id="exp-amt" className="input" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="exp-note">
                  {t('common.note')} <span className="font-normal">({t('common.optional')})</span>
                </label>
                <input id="exp-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              {error && <p className="text-sm font-medium text-danger">{error}</p>}
              <div className="flex gap-2 pt-1">
                <button type="button" className="btn-primary flex-1" onClick={submit}>
                  {t('common.save')}
                </button>
                <button type="button" className="btn-outline flex-1" onClick={() => setOpen(false)}>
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
