import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  Draft,
  DraftIntent,
  DraftPayload,
  Expense,
  Fulfillment,
  Lang,
  Note,
  Order,
  OrderItem,
  PaymentMethod,
  Product,
  PurchaseItem,
  Sale,
  SaleItem,
  ShopState,
  StoreSettings,
} from '../types';
import { createSeedState } from './seed';
import { loadJson, qty3, roundHalfUp, saveJson, uid } from '../lib/format';

const STATE_KEY = 'kp_state_v1';

export type OrderAction =
  | 'accept'
  | 'prepare'
  | 'ready'
  | 'out_for_delivery'
  | 'confirm_cash'
  | 'pay'
  | 'complete'
  | 'reject'
  | 'cancel';

export interface CartLine {
  productId: string;
  qty: number;
}

export interface NewOrderInput {
  items: CartLine[];
  fulfillmentType: Fulfillment;
  address?: string;
  customerName: string;
  customerPhone: string;
  paymentMethod: PaymentMethod;
}

interface ShopContextValue {
  state: ShopState;
  saveProduct: (product: Product) => void;
  deleteProduct: (id: string) => void;
  recordPurchase: (
    supplier: string,
    items: { productId: string; qty: number; unitCostPaise: number }[],
  ) => string | null;
  recordSale: (
    items: { productId: string; qty: number; unitPricePaise: number }[],
  ) => string | null;
  addExpense: (category: string, amountPaise: number, note: string) => void;
  deleteExpense: (id: string) => void;
  placeOrder: (input: NewOrderInput) => { order?: Order; error?: string };
  orderAction: (id: string, action: OrderAction, reason?: string) => string | null;
  addNote: (title: string, text: string, language: Lang, source: 'voice' | 'text') => void;
  deleteNote: (id: string) => void;
  addDraft: (intent: DraftIntent, transcript: string, language: Lang, payload: DraftPayload) => Draft;
  updateDraft: (id: string, patch: Partial<DraftPayload>) => void;
  confirmDraft: (id: string) => string | null;
  rejectDraft: (id: string) => void;
  updateSettings: (settings: StoreSettings) => void;
  resetDemo: () => void;
}

const ShopContext = createContext<ShopContextValue | null>(null);

export function availableStock(p: Product): number {
  return Math.max(0, qty3(p.physicalStock - p.reservedStock));
}

export function stockStatus(p: Product): 'out' | 'low' | 'in' {
  const avail = availableStock(p);
  if (avail <= 0) return 'out';
  if (avail <= p.lowStockThreshold) return 'low';
  return 'in';
}

type PurchaseLine = { productId: string; qty: number; unitCostPaise: number };
type SaleLine = { productId: string; qty: number; unitPricePaise: number };

function nowIso(): string {
  return new Date().toISOString();
}

/** Pure state change: add a purchase, update stock, and set the new cost price. */
function applyPurchase(prev: ShopState, supplier: string, items: PurchaseLine[], at: string): ShopState {
  const products = prev.products.map((p) => ({ ...p }));
  const byId = new Map(products.map((p) => [p.id, p]));
  const purchaseItems: PurchaseItem[] = [];
  for (const it of items) {
    const p = byId.get(it.productId);
    if (!p) continue;
    // The purchase price is now the cost price. No averaging.
    p.costPaise = it.unitCostPaise;
    p.physicalStock = qty3(p.physicalStock + it.qty);
    purchaseItems.push({
      productId: p.id,
      name: p.name,
      qty: qty3(it.qty),
      unitCostPaise: it.unitCostPaise,
      lineTotalPaise: roundHalfUp(it.qty * it.unitCostPaise),
    });
  }
  const code = `P-${prev.counters.purchase + 1}`;
  return {
    ...prev,
    products,
    purchases: [
      {
        id: uid('pur'),
        code,
        supplier: supplier.trim() || 'Supplier',
        createdAt: at,
        items: purchaseItems,
        totalPaise: purchaseItems.reduce((s, it) => s + it.lineTotalPaise, 0),
      },
      ...prev.purchases,
    ],
    counters: { ...prev.counters, purchase: prev.counters.purchase + 1 },
  };
}

/** Pure state change: add a counter sale and deduct stock. Returns null when stock is short. */
function applySale(prev: ShopState, items: SaleLine[], at: string, source: Sale['source']): ShopState | null {
  const products = prev.products.map((p) => ({ ...p }));
  const byId = new Map(products.map((p) => [p.id, p]));
  const need = new Map<string, number>();
  for (const it of items) {
    need.set(it.productId, qty3((need.get(it.productId) ?? 0) + it.qty));
  }
  for (const [pid, totalQty] of need) {
    const p = byId.get(pid);
    if (!p || availableStock(p) < totalQty) return null;
  }
  const saleItems: SaleItem[] = [];
  for (const it of items) {
    const p = byId.get(it.productId)!;
    p.physicalStock = qty3(p.physicalStock - it.qty);
    const unitCostPaise = p.costPaise;
    saleItems.push({
      productId: p.id,
      name: p.name,
      qty: qty3(it.qty),
      unitPricePaise: it.unitPricePaise,
      lineTotalPaise: roundHalfUp(it.qty * it.unitPricePaise),
      unitCostPaise,
      cogsPaise: roundHalfUp(it.qty * unitCostPaise),
    });
  }
  const sale: Sale = {
    id: uid('sale'),
    code: `S-${prev.counters.sale + 1}`,
    source,
    createdAt: at,
    items: saleItems,
    productRevenuePaise: saleItems.reduce((s, it) => s + it.lineTotalPaise, 0),
    totalCogsPaise: saleItems.reduce((s, it) => s + it.cogsPaise, 0),
  };
  return {
    ...prev,
    products,
    sales: [sale, ...prev.sales],
    counters: { ...prev.counters, sale: prev.counters.sale + 1 },
  };
}

function applyExpense(prev: ShopState, category: string, amountPaise: number, note: string, at: string): ShopState {
  return {
    ...prev,
    expenses: [
      {
        id: uid('exp'),
        category: category.trim() || 'Other',
        amountPaise,
        note: note.trim(),
        date: at,
      },
      ...prev.expenses,
    ],
    counters: { ...prev.counters, expense: prev.counters.expense + 1 },
  };
}

function applyNote(
  prev: ShopState,
  title: string,
  text: string,
  language: Lang,
  source: 'voice' | 'text',
  at: string,
): ShopState {
  return {
    ...prev,
    notes: [
      {
        id: uid('note'),
        title: title.trim() || text.trim().split(/\s+/).slice(0, 4).join(' '),
        text: text.trim(),
        language,
        source,
        createdAt: at,
      },
      ...prev.notes,
    ],
    counters: { ...prev.counters, note: prev.counters.note + 1 },
  };
}

export function ShopProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ShopState>(() => {
    const saved = loadJson<ShopState | null>(STATE_KEY, null);
    if (saved && Array.isArray(saved.products) && saved.settings) {
      // Older demo data used avgCostPaise. Keep that value as the cost price.
      const products = saved.products.map((p) => {
        const legacy = (p as unknown as { avgCostPaise?: number }).avgCostPaise;
        const copy = { ...(p as unknown as Record<string, unknown>) };
        delete copy.avgCostPaise;
        return {
          ...copy,
          costPaise: typeof p.costPaise === 'number' ? p.costPaise : legacy ?? 0,
        } as unknown as Product;
      });
      return { ...saved, products };
    }
    return createSeedState();
  });

  useEffect(() => {
    saveJson(STATE_KEY, state);
  }, [state]);

  const value = useMemo<ShopContextValue>(() => {
    const saveProduct = (product: Product) => {
      setState((prev) => {
        const exists = prev.products.some((p) => p.id === product.id);
        const products = exists
          ? prev.products.map((p) => (p.id === product.id ? { ...product } : p))
          : [...prev.products, { ...product, reservedStock: 0 }];
        return { ...prev, products };
      });
    };

    const deleteProduct = (id: string) => {
      setState((prev) => ({ ...prev, products: prev.products.filter((p) => p.id !== id) }));
    };

    const recordPurchase: ShopContextValue['recordPurchase'] = (supplier, items) => {
      if (!items.length) return 'err.fields';
      for (const it of items) {
        if (!it.productId || !(it.qty > 0) || it.unitCostPaise < 0) return 'err.fields';
        if (!state.products.some((p) => p.id === it.productId)) return 'err.fields';
      }
      setState((prev) => applyPurchase(prev, supplier, items, nowIso()));
      return null;
    };

    const recordSale: ShopContextValue['recordSale'] = (items) => {
      if (!items.length) return 'err.fields';
      const need = new Map<string, number>();
      for (const it of items) {
        if (!it.productId || !(it.qty > 0) || it.unitPricePaise < 0) return 'err.fields';
        need.set(it.productId, qty3((need.get(it.productId) ?? 0) + it.qty));
      }
      for (const [pid, totalQty] of need) {
        const p = state.products.find((pr) => pr.id === pid);
        if (!p || availableStock(p) < totalQty) return 'err.notEnough';
      }
      setState((prev) => applySale(prev, items, nowIso(), 'counter') ?? prev);
      return null;
    };

    const addExpense = (category: string, amountPaise: number, note: string) => {
      if (!(amountPaise > 0)) return;
      setState((prev) => applyExpense(prev, category, amountPaise, note, nowIso()));
    };

    const deleteExpense = (id: string) => {
      setState((prev) => ({ ...prev, expenses: prev.expenses.filter((e) => e.id !== id) }));
    };

    const placeOrder: ShopContextValue['placeOrder'] = (input) => {
      if (!input.items.length) return { error: 'customer.cartEmpty' };
      if (input.fulfillmentType === 'delivery') {
        if (!state.settings.deliveryEnabled) return { error: 'err.deliveryOff' };
        if (!input.address?.trim()) return { error: 'err.address' };
      }
      const need = new Map<string, number>();
      for (const it of input.items) {
        need.set(it.productId, qty3((need.get(it.productId) ?? 0) + it.qty));
      }
      for (const [pid, qty] of need) {
        const p = state.products.find((pr) => pr.id === pid);
        if (!p || !p.isActive) return { error: 'err.state' };
        if (availableStock(p) < qty) return { error: 'err.notEnough' };
      }
      const orderId = uid('ord');
      const items: OrderItem[] = input.items.map((it) => {
        const p = state.products.find((pr) => pr.id === it.productId)!;
        return {
          id: uid('oi'),
          productId: p.id,
          name: p.name,
          qty: qty3(it.qty),
          unitPricePaise: p.pricePaise,
          lineTotalPaise: roundHalfUp(it.qty * p.pricePaise),
          reservationStatus: 'reserved',
        };
      });
      const subtotal = items.reduce((s, it) => s + it.lineTotalPaise, 0);
      const fee = input.fulfillmentType === 'delivery' ? state.settings.deliveryFeePaise : 0;
      const order: Order = {
        id: orderId,
        code: `KP-${state.counters.order + 1}`,
        customerName: input.customerName.trim() || 'Customer',
        customerPhone: input.customerPhone.trim() || state.settings.phone,
        fulfillmentType: input.fulfillmentType,
        address: input.fulfillmentType === 'delivery' ? input.address?.trim() : undefined,
        status: 'pending',
        paymentMethod: input.paymentMethod,
        paymentStatus: 'unpaid',
        itemsSubtotalPaise: subtotal,
        deliveryFeePaise: fee,
        totalPaise: subtotal + fee,
        createdAt: new Date().toISOString(),
        items,
      };
      setState((prev) => {
        const products = prev.products.map((p) => {
          const qty = need.get(p.id);
          return qty ? { ...p, reservedStock: qty3(p.reservedStock + qty) } : p;
        });
        return {
          ...prev,
          products,
          orders: [order, ...prev.orders],
          counters: { ...prev.counters, order: prev.counters.order + 1 },
        };
      });
      return { order };
    };

    const orderAction: ShopContextValue['orderAction'] = (id, action, reason) => {
      const current = state.orders.find((o) => o.id === id);
      if (!current) return 'err.state';
      const nowIso = new Date().toISOString();
      const old = current.status;
      const isDelivery = current.fulfillmentType === 'delivery';

      // pure checks before any state change
      if (action === 'accept' && old !== 'pending') return 'err.state';
      if (action === 'prepare' && old !== 'accepted') return 'err.state';
      if (action === 'ready' && old !== 'preparing') return 'err.state';
      if (action === 'out_for_delivery' && (old !== 'ready' || !isDelivery)) return 'err.state';
      if (action === 'pay' && (old !== 'pending' || current.paymentStatus !== 'unpaid' || current.paymentMethod !== 'simulated_upi'))
        return 'err.payment';
      if (action === 'confirm_cash') {
        const handover = isDelivery ? old === 'out_for_delivery' : old === 'ready';
        const isCash = current.paymentMethod !== 'simulated_upi';
        if (!handover || !isCash || current.paymentStatus !== 'unpaid') return 'err.payment';
      }
      if (action === 'complete') {
        const readyToComplete = isDelivery ? old === 'out_for_delivery' : old === 'ready';
        if (!readyToComplete) return 'err.state';
        if (current.paymentStatus !== 'simulated_paid') return 'orders.completeBlocked';
      }
      if (action === 'reject') {
        if (old !== 'pending') return 'err.state';
        if (!reason?.trim()) return 'err.reason';
      }
      if (action === 'cancel') {
        const cancelling = ['accepted', 'preparing', 'ready', 'out_for_delivery'].includes(old);
        // pending orders are cancelled by the customer and need no reason.
        // accepted or later orders are cancelled by the shopkeeper and need a reason.
        if (!cancelling && old !== 'pending') return 'err.state';
        if (cancelling && !reason?.trim()) return 'err.reason';
      }

      setState((prev) => {
        const order = prev.orders.find((o) => o.id === id);
        if (!order) return prev;
        const products = prev.products.map((p) => ({ ...p }));
        const byId = new Map(products.map((p) => [p.id, p]));
        let sales = prev.sales;
        let counterSale = prev.counters.sale;
        let paymentStatus = order.paymentStatus;
        const next: Order = { ...order, items: order.items.map((it) => ({ ...it })) };

        const releaseReservation = () => {
          for (const it of next.items) {
            if (it.reservationStatus !== 'reserved') continue;
            it.reservationStatus = 'released';
            const p = byId.get(it.productId);
            if (p) p.reservedStock = qty3(Math.max(0, p.reservedStock - it.qty));
          }
        };

        switch (action) {
          case 'accept':
            next.status = 'accepted';
            break;
          case 'prepare':
            next.status = 'preparing';
            break;
          case 'ready':
            next.status = 'ready';
            break;
          case 'out_for_delivery':
            next.status = 'out_for_delivery';
            break;
          case 'pay':
            paymentStatus = 'simulated_paid';
            break;
          case 'confirm_cash':
            paymentStatus = 'simulated_paid';
            break;
          case 'reject':
            releaseReservation();
            next.status = 'rejected';
            next.cancelledBy = 'shopkeeper';
            next.cancelReason = reason?.trim();
            paymentStatus = order.paymentStatus === 'simulated_paid' ? 'simulated_void' : order.paymentStatus;
            break;
          case 'cancel': {
            const by = ['accepted', 'preparing', 'ready', 'out_for_delivery'].includes(old) ? 'shopkeeper' : 'customer';
            releaseReservation();
            next.status = 'cancelled';
            next.cancelledBy = by;
            next.cancelReason = reason?.trim() || undefined;
            paymentStatus = order.paymentStatus === 'simulated_paid' ? 'simulated_void' : order.paymentStatus;
            break;
          }
          case 'complete': {
            const saleItems: SaleItem[] = [];
            for (const it of next.items) {
              if (it.reservationStatus !== 'reserved') continue;
              it.reservationStatus = 'committed';
              const p = byId.get(it.productId);
              if (!p) continue;
              p.physicalStock = qty3(Math.max(0, p.physicalStock - it.qty));
              p.reservedStock = qty3(Math.max(0, p.reservedStock - it.qty));
              const unitCostPaise = p.costPaise;
              saleItems.push({
                productId: it.productId,
                name: it.name,
                qty: it.qty,
                unitPricePaise: it.unitPricePaise,
                lineTotalPaise: it.lineTotalPaise,
                unitCostPaise,
                cogsPaise: roundHalfUp(it.qty * unitCostPaise),
              });
            }
            counterSale += 1;
            const sale: Sale = {
              id: uid('sale'),
              code: `S-${counterSale}`,
              source: 'order',
              orderId: next.id,
              createdAt: nowIso,
              items: saleItems,
              productRevenuePaise: saleItems.reduce((s, it) => s + it.lineTotalPaise, 0),
              totalCogsPaise: saleItems.reduce((s, it) => s + it.cogsPaise, 0),
            };
            sales = [sale, ...prev.sales];
            next.saleId = sale.id;
            next.status = 'completed';
            next.completedAt = nowIso;
            break;
          }
        }

        next.paymentStatus = paymentStatus;
        return {
          ...prev,
          products,
          sales,
          orders: prev.orders.map((o) => (o.id === id ? next : o)),
          counters: { ...prev.counters, sale: counterSale },
        };
      });
      return null;
    };

    const addNote = (title: string, text: string, language: Lang, source: 'voice' | 'text') => {
      if (!text.trim()) return;
      setState((prev) => applyNote(prev, title, text, language, source, nowIso()));
    };

    const deleteNote = (id: string) => {
      setState((prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== id) }));
    };

    const addDraft = (
      intent: DraftIntent,
      transcript: string,
      language: Lang,
      payload: DraftPayload,
    ): Draft => {
      const draft: Draft = {
        id: uid('draft'),
        intent,
        transcript,
        language,
        status: 'pending',
        createdAt: new Date().toISOString(),
        confidence: payload.productId || payload.amountPaise ? 'high' : 'low',
        payload,
      };
      setState((prev) => ({ ...prev, drafts: [draft, ...prev.drafts] }));
      return draft;
    };

    const updateDraft = (id: string, patch: Partial<DraftPayload>) => {
      setState((prev) => ({
        ...prev,
        drafts: prev.drafts.map((d) =>
          d.id === id && d.status === 'pending' ? { ...d, payload: { ...d.payload, ...patch } } : d,
        ),
      }));
    };

    /**
     * Confirm one draft. All changes (draft status, stock, purchase/sale/expense/note)
     * go into one state update, so the draft can never be confirmed without its data.
     * Bad or incomplete drafts stay pending and return a clear error.
     */
    const confirmDraft = (id: string): string | null => {
      const draft = state.drafts.find((d) => d.id === id);
      if (!draft) return 'err.state';
      if (draft.status !== 'pending') return null;
      const p = draft.payload;

      if (draft.intent === 'expense') {
        if (!p.amountPaise || p.amountPaise <= 0) return 'drafts.needAmount';
      } else if (draft.intent === 'purchase' || draft.intent === 'sale') {
        const prod = p.productId ? state.products.find((pr) => pr.id === p.productId) : undefined;
        if (!prod) {
          // A purchase can add a new product to the list. A sale cannot.
          if (draft.intent === 'sale') return 'drafts.needProduct';
          if (!(p.newProductName ?? '').trim()) return 'drafts.needProductName';
        }
        if (!p.qty || p.qty <= 0) return 'drafts.needQty';
        if (draft.intent === 'sale' && prod && availableStock(prod) < p.qty) return 'err.notEnough';
      } else if (!(p.text ?? draft.transcript).trim()) {
        return 'agent.notUnderstood';
      }

      const at = nowIso();
      setState((prev) => {
        const current = prev.drafts.find((d) => d.id === id);
        if (!current || current.status !== 'pending') return prev;
        let next = prev;
        if (draft.intent === 'note') {
          next = applyNote(prev, p.title ?? '', p.text ?? draft.transcript, draft.language, draft.transcript ? 'voice' : 'text', at);
        } else if (draft.intent === 'expense') {
          next = applyExpense(prev, p.category ?? 'Other', p.amountPaise ?? 0, p.text ?? draft.transcript, at);
        } else {
          const qty = p.qty ?? 1;
          let prod = prev.products.find((pr) => pr.id === p.productId);
          if (!prod && draft.intent === 'purchase') {
            // Reuse a product with the same name, or add the new product to the list.
            const name = (p.newProductName ?? '').trim();
            const same = prev.products.find((pr) => pr.name.trim().toLowerCase() === name.toLowerCase());
            if (same) {
              prod = same;
            } else if (name) {
              prod = {
                id: uid('p'),
                name,
                category: 'Other',
                unit: p.newUnit ?? 'piece',
                pricePaise: p.newPricePaise && p.newPricePaise > 0 ? p.newPricePaise : 0,
                costPaise: 0,
                physicalStock: 0,
                reservedStock: 0,
                lowStockThreshold: prev.settings.defaultLowStockThreshold,
                isActive: true,
              };
              prev = { ...prev, products: [...prev.products, prod] };
            }
          }
          if (prod) {
            const price =
              p.unitPricePaise ?? (draft.intent === 'purchase' ? prod.costPaise : prod.pricePaise);
            if (draft.intent === 'purchase') {
              next = applyPurchase(prev, 'AI draft', [{ productId: prod.id, qty, unitCostPaise: price }], at);
            } else {
              next = applySale(prev, [{ productId: prod.id, qty, unitPricePaise: price }], at, 'counter') ?? prev;
            }
          }
        }
        return {
          ...next,
          drafts: next.drafts.map((d) => (d.id === id ? { ...d, status: 'confirmed' as const } : d)),
        };
      });
      return null;
    };

    const rejectDraft = (id: string) => {
      setState((prev) => ({
        ...prev,
        drafts: prev.drafts.map((d) =>
          d.id === id && d.status === 'pending' ? { ...d, status: 'rejected' as const } : d,
        ),
      }));
    };

    const updateSettings = (settings: StoreSettings) => {
      setState((prev) => ({ ...prev, settings }));
    };

    const resetDemo = () => {
      const fresh = createSeedState();
      try {
        localStorage.removeItem(STATE_KEY);
      } catch {
        // ignore
      }
      setState(fresh);
    };

    return {
      state,
      saveProduct,
      deleteProduct,
      recordPurchase,
      recordSale,
      addExpense,
      deleteExpense,
      placeOrder,
      orderAction,
      addNote,
      deleteNote,
      addDraft,
      updateDraft,
      confirmDraft,
      rejectDraft,
      updateSettings,
      resetDemo,
    };
  }, [state]);

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop(): ShopContextValue {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error('useShop must be used inside ShopProvider');
  return ctx;
}

export type { Expense, Note, Draft };
