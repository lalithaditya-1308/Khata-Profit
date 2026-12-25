export type Role = 'shopkeeper' | 'customer';

/** Language code, for example 'en', 'hi', 'te', 'es'. See lib/languages.ts for the full list. */
export type Lang = string;

export type Unit = 'piece' | 'kg' | 'litre' | 'packet' | 'dozen';

export interface Product {
  id: string;
  name: string;
  nameI18n?: Partial<Record<Lang, string>>;
  category: string;
  unit: Unit;
  pricePaise: number;
  /** Cost price: the price paid in the last purchase (or entered by hand). */
  costPaise: number;
  physicalStock: number;
  reservedStock: number;
  lowStockThreshold: number;
  isActive: boolean;
}

export interface PurchaseItem {
  productId: string;
  name: string;
  qty: number;
  unitCostPaise: number;
  lineTotalPaise: number;
}

export interface Purchase {
  id: string;
  code: string;
  supplier: string;
  createdAt: string;
  items: PurchaseItem[];
  totalPaise: number;
}

export interface SaleItem {
  productId: string;
  name: string;
  qty: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  unitCostPaise: number;
  cogsPaise: number;
}

export interface Sale {
  id: string;
  code: string;
  source: 'counter' | 'order';
  orderId?: string;
  createdAt: string;
  items: SaleItem[];
  productRevenuePaise: number;
  totalCogsPaise: number;
}

export interface Expense {
  id: string;
  category: string;
  amountPaise: number;
  note: string;
  date: string;
}

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'expired';

export type PaymentStatus = 'unpaid' | 'simulated_paid' | 'simulated_void';
export type PaymentMethod = 'simulated_upi' | 'cash_on_delivery' | 'cash_on_pickup';
export type Fulfillment = 'delivery' | 'pickup';
export type ReservationStatus = 'reserved' | 'committed' | 'released';

export interface OrderItem {
  id: string;
  productId: string;
  name: string;
  qty: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  reservationStatus: ReservationStatus;
}

export interface Order {
  id: string;
  code: string;
  customerName: string;
  customerPhone: string;
  fulfillmentType: Fulfillment;
  address?: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  itemsSubtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  createdAt: string;
  completedAt?: string;
  cancelledBy?: 'customer' | 'shopkeeper' | 'system';
  cancelReason?: string;
  items: OrderItem[];
  saleId?: string;
}

export interface Note {
  id: string;
  title: string;
  text: string;
  language: Lang;
  source: 'voice' | 'text';
  createdAt: string;
}

export type DraftIntent = 'purchase' | 'sale' | 'expense' | 'note';

export interface Draft {
  id: string;
  intent: DraftIntent;
  transcript: string;
  language: Lang;
  status: 'pending' | 'confirmed' | 'rejected';
  createdAt: string;
  confidence: 'high' | 'medium' | 'low';
  payload: DraftPayload;
}

export interface DraftPayload {
  // purchase / sale
  productId?: string;
  productName?: string;
  qty?: number;
  unitPricePaise?: number;
  // new product, when a purchase names a product that is not in the list
  newProductName?: string;
  newUnit?: Unit;
  newPricePaise?: number;
  // expense
  category?: string;
  amountPaise?: number;
  // note
  title?: string;
  text?: string;
}

export interface StoreSettings {
  name: string;
  phone: string;
  address: string;
  deliveryEnabled: boolean;
  deliveryFeePaise: number;
  defaultLowStockThreshold: number;
  preferredLanguage: Lang;
}

export interface ShopState {
  products: Product[];
  purchases: Purchase[];
  sales: Sale[];
  expenses: Expense[];
  orders: Order[];
  notes: Note[];
  drafts: Draft[];
  settings: StoreSettings;
  counters: { order: number; purchase: number; sale: number; expense: number; note: number };
  toast?: string;
}
