import type { ProductSpeechFields } from './agentParser';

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
