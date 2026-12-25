import type {
  Draft,
  Expense,
  Note,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  Purchase,
  Sale,
  SaleItem,
  ShopState,
  StoreSettings,
} from '../types';
import { qty3, roundHalfUp, uid } from '../lib/format';

function isoDaysAgo(days: number, hour: number, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  // never put a seeded event in the future
  if (d.getTime() > Date.now()) d.setTime(Date.now() - (days + 1) * 60000);
  return d.toISOString();
}

function isoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60000).toISOString();
}

function makeRng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const seedProducts: Product[] = [
  {
    id: 'p_rice', name: 'Rice', nameI18n: { hi: 'चावल', mr: 'तांदूळ', te: 'బియ్యం', ta: 'அரிசி', kn: 'ಅಕ್ಕಿ' },
    category: 'Grains', unit: 'kg', pricePaise: 6000, costPaise: 5000,
    physicalStock: 28, reservedStock: 0, lowStockThreshold: 10, isActive: true,
  },
  {
    id: 'p_sugar', name: 'Sugar', nameI18n: { hi: 'चीनी', mr: 'साखर', te: 'పంచదార', ta: 'சர்க்கரை', kn: 'ಸಕ್ಕರೆ' },
    category: 'Staples', unit: 'kg', pricePaise: 4500, costPaise: 3800,
    physicalStock: 40, reservedStock: 0, lowStockThreshold: 10, isActive: true,
  },
  {
    id: 'p_milk', name: 'Milk', nameI18n: { hi: 'दूध', mr: 'दूध', te: 'పాలు', ta: 'பால்', kn: 'ಹಾಲು' },
    category: 'Dairy', unit: 'litre', pricePaise: 5800, costPaise: 5200,
    physicalStock: 8, reservedStock: 0, lowStockThreshold: 10, isActive: true,
  },
  {
    id: 'p_parleg', name: 'Parle-G Biscuit', nameI18n: { hi: 'पारले-जी बिस्कुट', mr: 'पारले-जी बिस्किट', te: 'పార్లే-జి బిస్కెట్', ta: 'பார்லே-ஜி பிஸ்கட்', kn: 'ಪಾರ್ಲೆ-ಜಿ ಬಿಸ್ಕೆಟ್' },
    category: 'Snacks', unit: 'packet', pricePaise: 1000, costPaise: 800,
    physicalStock: 120, reservedStock: 0, lowStockThreshold: 20, isActive: true,
  },
  {
    id: 'p_toordal', name: 'Toor Dal', nameI18n: { hi: 'अरहर दाल', mr: 'तूर डाळ', te: 'కందిపప్పు', ta: 'துவரம் பருப்பு', kn: 'ತೊಗರಿ ಬೇಳೆ' },
    category: 'Pulses', unit: 'kg', pricePaise: 14000, costPaise: 12000,
    physicalStock: 18, reservedStock: 0, lowStockThreshold: 8, isActive: true,
  },
  {
    id: 'p_oil', name: 'Sunflower Oil', nameI18n: { hi: 'सूरजमुखी तेल', mr: 'सूर्यफूल तेल', te: 'పొద్దుతిరుగుడు నూనె', ta: 'சூரியகாந்தி எண்ணெய்', kn: 'ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ' },
    category: 'Oil', unit: 'litre', pricePaise: 13500, costPaise: 11800,
    physicalStock: 22, reservedStock: 0, lowStockThreshold: 8, isActive: true,
  },
  {
    id: 'p_tea', name: 'Tea Powder', nameI18n: { hi: 'चाय पत्ती', mr: 'चहा पावडर', te: 'టీ పౌడర్', ta: 'தேயிலை தூள்', kn: 'ಚಹಾ ಪುಡಿ' },
    category: 'Beverages', unit: 'packet', pricePaise: 18000, costPaise: 15500,
    physicalStock: 15, reservedStock: 0, lowStockThreshold: 5, isActive: true,
  },
  {
    id: 'p_soap', name: 'Soap', nameI18n: { hi: 'साबुन', mr: 'साबण', te: 'సబ్బు', ta: 'சோப்பு', kn: 'ಸಾಬೂನು' },
    category: 'Household', unit: 'piece', pricePaise: 4500, costPaise: 3600,
    physicalStock: 30, reservedStock: 0, lowStockThreshold: 8, isActive: true,
  },
  {
    id: 'p_bread', name: 'Bread', nameI18n: { hi: 'ब्रेड', mr: 'ब्रेड', te: 'బ్రెడ్', ta: 'பிரெட்', kn: 'ಬ್ರೆಡ್' },
    category: 'Bakery', unit: 'packet', pricePaise: 4000, costPaise: 3400,
    physicalStock: 0, reservedStock: 0, lowStockThreshold: 5, isActive: true,
  },
  {
    id: 'p_onion', name: 'Onion', nameI18n: { hi: 'प्याज', mr: 'कांदा', te: 'ఉల్లిపాయ', ta: 'வெங்காயம்', kn: 'ಈರುಳ್ಳಿ' },
    category: 'Vegetables', unit: 'kg', pricePaise: 3500, costPaise: 2600,
    physicalStock: 50, reservedStock: 0, lowStockThreshold: 15, isActive: true,
  },
  {
    id: 'p_atta', name: 'Aashirvaad Atta', nameI18n: { hi: 'आशीर्वाद आटा', mr: 'आशीर्वाद पीठ', te: 'ఆశీర్వాద్ పిండి', ta: 'ஆசீர்வாத் மாவு', kn: 'ಆಶೀರ್ವಾದ ಹಿಟ್ಟು' },
    category: 'Staples', unit: 'kg', pricePaise: 6500, costPaise: 5500,
    physicalStock: 28, reservedStock: 0, lowStockThreshold: 10, isActive: true,
  },
  {
    id: 'p_curd', name: 'Curd', nameI18n: { hi: 'दही', mr: 'दही', te: 'పెరుగు', ta: 'தயிர்', kn: 'ಮೊಸರು' },
    category: 'Dairy', unit: 'packet', pricePaise: 3000, costPaise: 2400,
    physicalStock: 12, reservedStock: 0, lowStockThreshold: 5, isActive: true,
  },
];

export function createSeedState(): ShopState {
  const products = seedProducts.map((p) => ({ ...p, reservedStock: 0 }));
  const byId = new Map(products.map((p) => [p.id, p]));
  const rng = makeRng(20261220);

  // --- Ordered customer orders ---
  const orders: Order[] = [];
  const sales: Sale[] = [];
  let saleSeq = 1001;

  function addOrder(params: {
    code: string;
    customerName: string;
    customerPhone: string;
    fulfillmentType: 'delivery' | 'pickup';
    address?: string;
    status: OrderStatus;
    paymentMethod: PaymentMethod;
    paymentStatus: PaymentStatus;
    createdAt: string;
    completedAt?: string;
    cancelReason?: string;
    cancelledBy?: 'customer' | 'shopkeeper' | 'system';
    lines: { productId: string; qty: number }[];
  }) {
    const items: OrderItem[] = params.lines.map((line) => {
      const p = byId.get(line.productId)!;
      return {
        id: uid('oi'),
        productId: p.id,
        name: p.name,
        qty: qty3(line.qty),
        unitPricePaise: p.pricePaise,
        lineTotalPaise: roundHalfUp(line.qty * p.pricePaise),
        reservationStatus:
          params.status === 'completed'
            ? 'committed'
            : ['rejected', 'cancelled', 'expired'].includes(params.status)
              ? 'released'
              : 'reserved',
      };
    });
    const subtotal = items.reduce((sum, it) => sum + it.lineTotalPaise, 0);
    const fee =
      params.fulfillmentType === 'delivery' && params.status === 'completed' ? 2000 : params.fulfillmentType === 'delivery' ? 2000 : 0;
    const order: Order = {
      id: uid('ord'),
      code: params.code,
      customerName: params.customerName,
      customerPhone: params.customerPhone,
      fulfillmentType: params.fulfillmentType,
      address: params.address,
      status: params.status,
      paymentMethod: params.paymentMethod,
      paymentStatus: params.paymentStatus,
      itemsSubtotalPaise: subtotal,
      deliveryFeePaise: fee,
      totalPaise: subtotal + fee,
      createdAt: params.createdAt,
      completedAt: params.completedAt,
      cancelReason: params.cancelReason,
      cancelledBy: params.cancelledBy,
      items,
    };
    if (params.status === 'completed') {
      const saleItems: SaleItem[] = items.map((it) => {
        const p = byId.get(it.productId)!;
        const unitCost = p.costPaise;
        return {
          productId: it.productId,
          name: it.name,
          qty: it.qty,
          unitPricePaise: it.unitPricePaise,
          lineTotalPaise: it.lineTotalPaise,
          unitCostPaise: unitCost,
          cogsPaise: roundHalfUp(it.qty * unitCost),
        };
      });
      const sale: Sale = {
        id: uid('sale'),
        code: `S-${saleSeq++}`,
        source: 'order',
        orderId: order.id,
        createdAt: params.completedAt ?? params.createdAt,
        items: saleItems,
        productRevenuePaise: saleItems.reduce((s, it) => s + it.lineTotalPaise, 0),
        totalCogsPaise: saleItems.reduce((s, it) => s + it.cogsPaise, 0),
      };
      order.saleId = sale.id;
      sales.push(sale);
    }
    orders.push(order);
  }

  const addr = '12, Gandhi Road, Near Bus Stand, Vijayawada';

  addOrder({
    code: 'KP-1043', customerName: 'Priya Sharma', customerPhone: '+91 98765 43210',
    fulfillmentType: 'delivery', address: addr, status: 'pending', paymentMethod: 'simulated_upi',
    paymentStatus: 'unpaid', createdAt: isoMinutesAgo(5), lines: [{ productId: 'p_milk', qty: 2 }, { productId: 'p_parleg', qty: 4 }],
  });
  addOrder({
    code: 'KP-1042', customerName: 'Priya Sharma', customerPhone: '+91 98765 43210',
    fulfillmentType: 'delivery', address: addr, status: 'completed', paymentMethod: 'simulated_upi',
    paymentStatus: 'simulated_paid', createdAt: isoMinutesAgo(90), completedAt: isoMinutesAgo(30),
    lines: [{ productId: 'p_atta', qty: 3 }, { productId: 'p_sugar', qty: 1 }],
  });
  addOrder({
    code: 'KP-1041', customerName: 'Priya Sharma', customerPhone: '+91 98765 43210',
    fulfillmentType: 'delivery', address: addr, status: 'out_for_delivery', paymentMethod: 'cash_on_delivery',
    paymentStatus: 'unpaid', createdAt: isoMinutesAgo(120),
    lines: [{ productId: 'p_rice', qty: 3 }],
  });
  addOrder({
    code: 'KP-1040', customerName: 'Priya Sharma', customerPhone: '+91 98765 43210',
    fulfillmentType: 'pickup', status: 'preparing', paymentMethod: 'simulated_upi',
    paymentStatus: 'simulated_paid', createdAt: isoMinutesAgo(160),
    lines: [{ productId: 'p_oil', qty: 1 }, { productId: 'p_toordal', qty: 1 }, { productId: 'p_parleg', qty: 4 }],
  });
  addOrder({
    code: 'KP-1039', customerName: 'Priya Sharma', customerPhone: '+91 98765 43210',
    fulfillmentType: 'pickup', status: 'completed', paymentMethod: 'cash_on_pickup',
    paymentStatus: 'simulated_paid', createdAt: isoMinutesAgo(240), completedAt: isoMinutesAgo(180),
    lines: [{ productId: 'p_tea', qty: 1 }, { productId: 'p_curd', qty: 2 }],
  });
  addOrder({
    code: 'KP-1038', customerName: 'Priya Sharma', customerPhone: '+91 98765 43210',
    fulfillmentType: 'delivery', address: addr, status: 'cancelled', paymentMethod: 'cash_on_delivery',
    paymentStatus: 'simulated_void', createdAt: isoMinutesAgo(300), cancelledBy: 'customer',
    cancelReason: 'Changed my mind', lines: [{ productId: 'p_onion', qty: 2 }],
  });
  addOrder({
    code: 'KP-1037', customerName: 'Priya Sharma', customerPhone: '+91 98765 43210',
    fulfillmentType: 'pickup', status: 'expired', paymentMethod: 'simulated_upi',
    paymentStatus: 'unpaid', createdAt: isoMinutesAgo(720), cancelledBy: 'system',
    cancelReason: 'Reservation expired', lines: [{ productId: 'p_milk', qty: 1 }],
  });
  addOrder({
    code: 'KP-1036', customerName: 'Priya Sharma', customerPhone: '+91 98765 43210',
    fulfillmentType: 'delivery', address: addr, status: 'rejected', paymentMethod: 'cash_on_delivery',
    paymentStatus: 'simulated_void', createdAt: isoMinutesAgo(800), cancelledBy: 'shopkeeper',
    cancelReason: 'Out of stock', lines: [{ productId: 'p_bread', qty: 1 }],
  });
  addOrder({
    code: 'KP-1034', customerName: 'Priya Sharma', customerPhone: '+91 98765 43210',
    fulfillmentType: 'delivery', address: addr, status: 'completed', paymentMethod: 'cash_on_delivery',
    paymentStatus: 'simulated_paid', createdAt: isoMinutesAgo(1500), completedAt: isoMinutesAgo(1440),
    lines: [{ productId: 'p_rice', qty: 5 }, { productId: 'p_oil', qty: 1 }],
  });
  addOrder({
    code: 'KP-1031', customerName: 'Priya Sharma', customerPhone: '+91 98765 43210',
    fulfillmentType: 'pickup', status: 'completed', paymentMethod: 'simulated_upi',
    paymentStatus: 'simulated_paid', createdAt: isoMinutesAgo(3000), completedAt: isoMinutesAgo(2950),
    lines: [{ productId: 'p_parleg', qty: 6 }, { productId: 'p_curd', qty: 2 }, { productId: 'p_soap', qty: 2 }],
  });
  addOrder({
    code: 'KP-1028', customerName: 'Priya Sharma', customerPhone: '+91 98765 43210',
    fulfillmentType: 'delivery', address: addr, status: 'completed', paymentMethod: 'simulated_upi',
    paymentStatus: 'simulated_paid', createdAt: isoMinutesAgo(4400), completedAt: isoMinutesAgo(4320),
    lines: [{ productId: 'p_atta', qty: 4 }, { productId: 'p_sugar', qty: 2 }],
  });

  // reserve stock for active orders (completed/released reservations do not count)
  for (const order of orders) {
    if (['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery'].includes(order.status)) {
      for (const it of order.items) {
        const p = byId.get(it.productId)!;
        p.reservedStock = qty3(p.reservedStock + it.qty);
      }
    }
  }

  // --- Counter sales for the last 14 days ---
  const sellable = products.filter((p) => p.id !== 'p_bread');
  for (let day = 13; day >= 0; day -= 1) {
    const count = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < count; i += 1) {
      const hour = 8 + Math.floor(rng() * 12);
      const minute = Math.floor(rng() * 60);
      const lineCount = 1 + Math.floor(rng() * 3);
      const chosen = new Set<number>();
      const items: SaleItem[] = [];
      for (let j = 0; j < lineCount; j += 1) {
        let idx = Math.floor(rng() * sellable.length);
        while (chosen.has(idx)) idx = (idx + 1) % sellable.length;
        chosen.add(idx);
        const p = sellable[idx];
        const qty = p.unit === 'kg' || p.unit === 'litre' ? [0.5, 1, 1.5, 2][Math.floor(rng() * 4)] : 1 + Math.floor(rng() * 3);
        items.push({
          productId: p.id,
          name: p.name,
          qty: qty3(qty),
          unitPricePaise: p.pricePaise,
          lineTotalPaise: roundHalfUp(qty * p.pricePaise),
          unitCostPaise: p.costPaise,
          cogsPaise: roundHalfUp(qty * p.costPaise),
        });
      }
      sales.push({
        id: uid('sale'),
        code: `S-${saleSeq++}`,
        source: 'counter',
        createdAt: isoDaysAgo(day, hour, minute),
        items,
        productRevenuePaise: items.reduce((s, it) => s + it.lineTotalPaise, 0),
        totalCogsPaise: items.reduce((s, it) => s + it.cogsPaise, 0),
      });
    }
  }

  // --- Purchases ---
  const purchases: Purchase[] = [];
  const purchaseSeed: { days: number; supplier: string; lines: { productId: string; qty: number; unitCostPaise: number }[] }[] = [
    { days: 12, supplier: 'Sharma Wholesale', lines: [{ productId: 'p_rice', qty: 40, unitCostPaise: 4800 }, { productId: 'p_sugar', qty: 30, unitCostPaise: 3700 }] },
    { days: 9, supplier: 'Sri Balaji Traders', lines: [{ productId: 'p_toordal', qty: 20, unitCostPaise: 11500 }, { productId: 'p_oil', qty: 24, unitCostPaise: 11500 }] },
    { days: 6, supplier: 'Sharma Wholesale', lines: [{ productId: 'p_rice', qty: 30, unitCostPaise: 5200 }, { productId: 'p_atta', qty: 25, unitCostPaise: 5400 }] },
    { days: 4, supplier: 'Metro Snacks', lines: [{ productId: 'p_parleg', qty: 150, unitCostPaise: 800 }, { productId: 'p_tea', qty: 20, unitCostPaise: 15200 }] },
    { days: 2, supplier: 'Amul Dairy', lines: [{ productId: 'p_milk', qty: 24, unitCostPaise: 5200 }, { productId: 'p_curd', qty: 20, unitCostPaise: 2400 }] },
  ];
  for (const p of purchaseSeed) {
    const items = p.lines.map((line) => {
      const prod = byId.get(line.productId)!;
      return {
        productId: line.productId,
        name: prod.name,
        qty: qty3(line.qty),
        unitCostPaise: line.unitCostPaise,
        lineTotalPaise: roundHalfUp(line.qty * line.unitCostPaise),
      };
    });
    purchases.push({
      id: uid('pur'),
      code: `P-${1000 + purchases.length + 1}`,
      supplier: p.supplier,
      createdAt: isoDaysAgo(p.days, 11, 0),
      items,
      totalPaise: items.reduce((s, it) => s + it.lineTotalPaise, 0),
    });
  }

  // --- Expenses ---
  const expenses: Expense[] = [
    { id: uid('exp'), category: 'Rent', amountPaise: 300000, note: 'Shop rent', date: isoDaysAgo(12, 10) },
    { id: uid('exp'), category: 'Salary', amountPaise: 200000, note: 'Helper salary', date: isoDaysAgo(8, 18) },
    { id: uid('exp'), category: 'Transport', amountPaise: 20000, note: 'Goods pickup', date: isoDaysAgo(5, 12) },
    { id: uid('exp'), category: 'Electricity', amountPaise: 45000, note: 'Power bill', date: isoDaysAgo(3, 17) },
    { id: uid('exp'), category: 'Packaging', amountPaise: 15000, note: 'Carry bags', date: isoDaysAgo(2, 13) },
    { id: uid('exp'), category: 'Electricity', amountPaise: 38000, note: 'Power bill', date: isoDaysAgo(10, 17) },
  ];

  const notes: Note[] = [
    {
      id: uid('note'),
      title: 'Supplier reminder',
      text: 'Call the milk supplier on Monday and ask for the new rate list.',
      language: 'en',
      source: 'voice',
      createdAt: isoDaysAgo(1, 19),
    },
  ];

  const drafts: Draft[] = [];

  const settings: StoreSettings = {
    name: 'Good Vibes Kirana Store',
    phone: '+91 98765 43210',
    address: addr,
    deliveryEnabled: true,
    deliveryFeePaise: 2000,
    defaultLowStockThreshold: 10,
    preferredLanguage: 'en',
  };

  return {
    products,
    purchases,
    sales,
    expenses,
    orders,
    notes,
    drafts,
    settings,
    counters: { order: 1043, purchase: 1005, sale: saleSeq - 1, expense: 0, note: 1 },
  };
}
