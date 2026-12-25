import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { useShop, stockStatus, availableStock } from '../../data/store';
import { metricsFor, percentChange, weeklySeries } from '../../lib/analytics';
import { formatMoney, formatQty, formatTime, productName } from '../../lib/format';
import { LineChart } from '../../components/charts';
import { Icon, type IconName } from '../../components/Icon';
import { StatusChip } from '../../components/StatusChip';
import type { Lang } from '../../types';

function ChangeBadge({
  current,
  previous,
  t,
}: {
  current: number;
  previous: number;
  t: (k: string) => string;
}) {
  const pct = percentChange(current, previous);
  if (pct === null) {
    return <span className="text-xs font-medium text-ink-muted">{current === 0 ? t('dash.noData') : t('common.new')}</span>;
  }
  const up = pct >= 0;
  return (
    <span className={`text-xs font-semibold ${up ? 'text-success' : 'text-danger'}`}>
      {up ? '▲' : '▼'} {Math.abs(pct)}% <span className="font-normal text-ink-muted">{t('dash.vsLastWeek')}</span>
    </span>
  );
}

export function Dashboard() {
  const { t, lang } = useI18n();
  const { state } = useShop();
  const navigate = useNavigate();

  const current = useMemo(() => metricsFor(state, 7, 0), [state]);
  const previous = useMemo(() => metricsFor(state, 7, 7), [state]);
  const series = useMemo(() => weeklySeries(state.sales, lang), [state.sales, lang]);

  const recentOrders = useMemo(
    () => [...state.orders].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 3),
    [state.orders],
  );

  const inventory = useMemo(() => {
    const priority = { out: 0, low: 1, in: 2 } as const;
    return state.products
      .filter((p) => p.isActive)
      .sort((a, b) => {
        const diff = priority[stockStatus(a)] - priority[stockStatus(b)];
        if (diff !== 0) return diff;
        return availableStock(a) - availableStock(b);
      })
      .slice(0, 5);
  }, [state.products]);

  const kpis: {
    key: string;
    value: string;
    icon: IconName;
    tint: string;
    card: string;
    cur: number;
    prev: number;
    to?: string;
  }[] = [
    {
      key: 'dash.totalSales',
      value: formatMoney(current.revenuePaise, lang),
      icon: 'cart',
      tint: 'bg-primary/15 text-primary',
      card: '!border-primary/25 !bg-primary/5',
      cur: current.revenuePaise,
      prev: previous.revenuePaise,
      to: '/shopkeeper/sales',
    },
    {
      key: 'dash.totalPurchases',
      value: formatMoney(current.purchasesPaise, lang),
      icon: 'bag',
      tint: 'bg-accent/20 text-warning',
      card: '!border-accent/35 !bg-accent/10',
      cur: current.purchasesPaise,
      prev: previous.purchasesPaise,
      to: '/shopkeeper/purchases',
    },
    {
      key: 'dash.netProfit',
      value: formatMoney(current.netProfitPaise, lang),
      icon: 'chart',
      tint: 'bg-success/15 text-success',
      card: '!border-success/25 !bg-success/5',
      cur: current.netProfitPaise,
      prev: previous.netProfitPaise,
    },
    {
      key: 'dash.totalOrders',
      value: String(current.ordersCount),
      icon: 'clipboard',
      tint: 'bg-chart-4/20 text-chart-4',
      card: '!border-chart-4/30 !bg-chart-4/5',
      cur: current.ordersCount,
      prev: previous.ordersCount,
      to: '/shopkeeper/orders',
    },
  ];

  const badgeFor = (status: ReturnType<typeof stockStatus>) => {
    if (status === 'out') return { label: t('dash.outOfStock'), cls: 'bg-danger/10 text-danger' };
    if (status === 'low') return { label: t('dash.lowStock'), cls: 'bg-warning/10 text-warning' };
    return { label: t('dash.inStock'), cls: 'bg-success/10 text-success' };
  };

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-ink sm:text-3xl">{t('dash.title')}</h1>
        <p className="mt-1 text-sm text-ink-muted">{t('dash.subtitle')}</p>
      </div>

      {state.products.length === 0 && (
        <div className="card mb-5 flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-ink-muted">{t('products.empty')}</p>
          <button type="button" className="btn-primary" onClick={() => navigate('/shopkeeper/products')}>
            <Icon name="plus" className="h-4 w-4" />
            {t('dash.addFirstProduct')}
          </button>
        </div>
      )}

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {kpis.map((k) => {
          const body = (
            <>
              <div className="flex items-start gap-3">
                <span className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-full sm:flex ${k.tint}`}>
                  <Icon name={k.icon} className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink-muted sm:text-sm">{t(k.key)}</p>
                  <p className="mt-1 truncate text-xl font-bold text-ink sm:text-2xl">{k.value}</p>
                </div>
              </div>
              <div className="mt-2 sm:pl-14">
                <ChangeBadge current={k.cur} previous={k.prev} t={t} />
              </div>
            </>
          );
          return k.to ? (
            <button
              key={k.key}
              type="button"
              onClick={() => navigate(k.to!)}
              className={`card group p-4 text-left transition-shadow hover:shadow-md sm:p-5 ${k.card}`}
            >
              {body}
            </button>
          ) : (
            <div key={k.key} className={`card p-4 sm:p-5 ${k.card}`}>
              {body}
            </div>
          );
        })}
      </div>

      <div className="mt-4 grid gap-4 lg:mt-5 lg:grid-cols-2">
        {/* Left column */}
        <div className="space-y-4 lg:space-y-5">
          <section className="card p-4 sm:p-5">
            <h2 className="section-title mb-3">{t('dash.salesOverview')}</h2>
            <LineChart points={series} lang={lang} seriesLabels={[t('dash.thisWeek'), t('dash.lastWeek')]} />
          </section>

          <section className="card p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="section-title">{t('dash.inventoryStatus')}</h2>
              <button
                type="button"
                className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
                onClick={() => navigate('/shopkeeper/products')}
              >
                {t('common.viewAll')}
                <Icon name="arrowRight" className="h-4 w-4" />
              </button>
            </div>
            {inventory.length === 0 ? (
              <p className="text-sm text-ink-muted">{t('products.empty')}</p>
            ) : (
              <ul className="divide-y divide-border">
                {inventory.map((p) => {
                  const st = stockStatus(p);
                  const badge = badgeFor(st);
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="flex min-h-[52px] w-full items-center gap-3 py-2.5 text-left hover:bg-background/60"
                        onClick={() => navigate('/shopkeeper/products')}
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-sm font-bold text-warning">
                          {productName(p, lang).slice(0, 1)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">
                            {productName(p, lang)}
                          </span>
                          <span className="block text-xs text-ink-muted">
                            {t('products.stock')}: {formatQty(availableStock(p), p.unit)}
                          </span>
                        </span>
                        <span className={`chip ${badge.cls}`}>{badge.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Right column */}
        <section className="card h-fit p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="section-title">{t('dash.recentOrders')}</h2>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
              onClick={() => navigate('/shopkeeper/orders')}
            >
              {t('common.viewAll')}
              <Icon name="arrowRight" className="h-4 w-4" />
            </button>
          </div>
          {recentOrders.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('dash.noOrders')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {recentOrders.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    className="flex min-h-[52px] w-full flex-wrap items-center gap-x-2 gap-y-1 py-2.5 text-left hover:bg-background/60"
                    onClick={() => navigate('/shopkeeper/orders')}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Icon name="bag" className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-ink">{o.code}</span>
                      <span className="block text-xs text-ink-muted">{o.customerName}</span>
                    </span>
                    <StatusChip status={o.status} />
                    <span className="w-full pl-11 text-xs text-ink-muted sm:w-auto sm:pl-0 sm:text-right">
                      <span className="block text-sm font-semibold text-ink">{formatMoney(o.totalPaise, lang)}</span>
                      {formatTime(o.createdAt, lang)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
