import type { ProductSpeechFields } from './agentParser';
import type { Lang, Product, Unit } from '../types';

/**
 * Shares the open Add Product form with the voice bar.
 * The Products page registers a small bridge while the form is open.
 * The voice bar then fills the form boxes (and saves it) by voice,
 * in place of making a draft.
 */
export interface ProductFormBridge {
  /** Put the spoken fields into the boxes. Returns true when a box changed. */
  fill: (fields: ProductSpeechFields) => boolean;
  /** Save the form with its values now. */
  save: () => void;
  /** Close the form without saving. */
  close: () => void;
}

let bridge: ProductFormBridge | null = null;

export function setProductFormBridge(next: ProductFormBridge | null): void {
  bridge = next;
}

/** True while the Add Product or Edit Product form is on the screen. */
export function isProductFormOpen(): boolean {
  return bridge !== null;
}

/** Fill the open product form boxes. Returns false when no form is open. */
export function fillProductForm(fields: ProductSpeechFields): boolean {
  return bridge ? bridge.fill(fields) : false;
}

export function saveProductForm(): void {
  bridge?.save();
}

export function closeProductForm(): void {
  bridge?.close();
}

/** True when the fields hold at least one value. */
export function hasProductFields(f: ProductSpeechFields): boolean {
  return !!(f.name || f.category || f.priceRupees || f.costRupees || f.stock || f.threshold);
}

/** Same product name check: ignores case and extra spaces. */
export function productNameKey(v: string): string {
  return v.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** True when the product has this name in any language. */
export function productMatchesName(p: Product, name: string): boolean {
  const k = productNameKey(name);
  if (!k) return false;
  if (productNameKey(p.name) === k) return true;
  return Object.values(p.nameI18n ?? {}).some((v) => typeof v === 'string' && productNameKey(v) === k);
}

export interface ProductSaveValues {
  id: string | null;
  name: string;
  nameI18n: Partial<Record<Lang, string>>;
  category: string;
  unit: Unit;
  pricePaise: number;
  costPaise: number;
  physicalStock: number;
  reservedStock: number;
  lowStockThreshold: number;
  isActive: boolean;
}

/**
 * Build the product to save. When a product with the same name is already in
 * the list (and this is not an edit of that product), update the old product.
 * The old id, name spelling, other-language names, and reserved stock stay.
 */
export function resolveProductSave(
  products: Product[],
  values: ProductSaveValues,
  newId: () => string,
): { product: Product; updated: boolean } {
  const category = values.category.trim();
  if (values.id === null) {
    const existing = products.find((p) => productMatchesName(p, values.name));
    if (existing) {
      return {
        updated: true,
        product: {
          ...existing,
          category: category || existing.category,
          unit: values.unit,
          pricePaise: values.pricePaise,
          costPaise: values.costPaise,
          physicalStock: values.physicalStock,
          lowStockThreshold: values.lowStockThreshold,
          isActive: true,
        },
      };
    }
  }
  return {
    updated: false,
    product: {
      ...values,
      id: values.id ?? newId(),
      name: values.name.trim(),
      category: category || 'General',
    },
  };
}
