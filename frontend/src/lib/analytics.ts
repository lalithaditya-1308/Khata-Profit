import type { Lang, Order, Sale, ShopState } from '../types';
import { localeFor, roundHalfUp } from './format';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Metrics {
  revenuePaise: number;
  cogsPaise: number;
  productProfitPaise: number;
  purchasesPaise: number;
  deliveryIncomePaise: number;
  expensesPaise: number;
  netProfitPaise: number;
  ordersCount: number;
}

export function startOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function metricsFor(state: ShopState, days: number, offsetDays = 0): Metrics {
  const now = Date.now();
  const end = now - offsetDays * DAY_MS;
  const start = end - days * DAY_MS;
  const inRange = (iso: string | undefined) => {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return t >= start && t < end;
  };

  const sales = state.sales.filter((s) => inRange(s.createdAt));
  const revenuePaise = sales.reduce((sum, s) => sum + s.productRevenuePaise, 0);
  const cogsPaise = sales.reduce((sum, s) => sum + s.totalCogsPaise, 0);

  const purchasesPaise = state.purchases
    .filter((p) => inRange(p.createdAt))
    .reduce((sum, p) => sum + p.totalPaise, 0);

  const expensesPaise = state.expenses
    .filter((e) => inRange(e.date))
    .reduce((sum, e) => sum + e.amountPaise, 0);

  const deliveryIncomePaise = state.orders
    .filter((o) => o.status === 'completed' && o.fulfillmentType === 'delivery' && inRange(o.completedAt))
    .reduce((sum, o) => sum + o.deliveryFeePaise, 0);

  const ordersCount = state.orders.filter((o) => inRange(o.createdAt)).length;

  const productProfitPaise = revenuePaise - cogsPaise;
  const netProfitPaise = productProfitPaise + deliveryIncomePaise - expensesPaise;

  return {
    revenuePaise,
    cogsPaise,
    productProfitPaise,
    purchasesPaise,
    deliveryIncomePaise,
    expensesPaise,
    netProfitPaise,
    ordersCount,
  };
}

/** Percent change, or null when there is no previous value. */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return roundHalfUp(((current - previous) * 100) / previous);
}

export interface DayPoint {
  label: string;
  thisWeekPaise: number;
  lastWeekPaise: number;
  dateLabel: string;
}

/** Daily product revenue for the last 7 days and the 7 days before. */
export function weeklySeries(sales: Sale[], lang: Lang): DayPoint[] {
  const today = startOfDay(new Date());
  const points: DayPoint[] = [];
  let weekdayFmt: Intl.DateTimeFormat;
  let dateFmt: Intl.DateTimeFormat;
  try {
    weekdayFmt = new Intl.DateTimeFormat(localeFor(lang), { weekday: 'short' });
    dateFmt = new Intl.DateTimeFormat(localeFor(lang), { day: 'numeric', month: 'short' });
  } catch {
    weekdayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short' });
    dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
  }
  const sumForDay = (dayStart: Date) => {
    const a = dayStart.getTime();
    const b = a + DAY_MS;
    return sales
      .filter((s) => {
        const t = new Date(s.createdAt).getTime();
        return t >= a && t < b;
      })
      .reduce((sum, s) => sum + s.productRevenuePaise, 0);
  };
  for (let i = 6; i >= 0; i -= 1) {
    const thisDay = new Date(today.getTime() - i * DAY_MS);
    const lastDay = new Date(thisDay.getTime() - 7 * DAY_MS);
    points.push({
      label: weekdayFmt.format(thisDay),
      dateLabel: dateFmt.format(thisDay),
      thisWeekPaise: sumForDay(thisDay),
      lastWeekPaise: sumForDay(lastDay),
    });
  }
  return points;
}

export interface TopProduct {
  productId: string;
  name: string;
  qty: number;
  revenuePaise: number;
  profitPaise: number;
}

export function topProducts(state: ShopState, days: number, limit = 5): TopProduct[] {
  const start = Date.now() - days * DAY_MS;
  const map = new Map<string, TopProduct>();
  for (const sale of state.sales) {
    if (new Date(sale.createdAt).getTime() < start) continue;
    for (const it of sale.items) {
      const cur = map.get(it.productId) ?? {
        productId: it.productId,
        name: it.name,
        qty: 0,
        revenuePaise: 0,
        profitPaise: 0,
      };
      cur.qty += it.qty;
      cur.revenuePaise += it.lineTotalPaise;
      cur.profitPaise += it.lineTotalPaise - it.cogsPaise;
      map.set(it.productId, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.revenuePaise - a.revenuePaise).slice(0, limit);
}

export function activeOrders(orders: Order[]): Order[] {
  return orders.filter((o) => ['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery'].includes(o.status));
}

export function isClosedOrder(order: Order): boolean {
  return ['completed', 'rejected', 'cancelled', 'expired'].includes(order.status);
}
