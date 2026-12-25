import type { DraftIntent, Product, StoreSettings, Unit } from '../types';
import { LANGUAGES } from './languages';
import type { VoiceEngine } from './voice';

/**
 * AI provider client (OpenAI-compatible API).
 * It does two jobs:
 * 1. Speech to text: POST {baseUrl}/audio/transcriptions (Whisper model).
 * 2. Understand the order: POST {baseUrl}/chat/completions with a JSON reply.
 * The API key stays in this browser (demo). In the full app, the server holds it.
 */

export type AiPage = 'dashboard' | 'products' | 'sales' | 'purchases' | 'expenses' | 'orders' | 'settings';

export const AI_PAGE_PATHS: Record<AiPage, string> = {
  dashboard: '/shopkeeper/dashboard',
  products: '/shopkeeper/products',
  sales: '/shopkeeper/sales',
  purchases: '/shopkeeper/purchases',
  expenses: '/shopkeeper/expenses',
  orders: '/shopkeeper/orders',
  settings: '/shopkeeper/settings',
};

export type AiStep =
  | { type: 'navigate'; page: AiPage }
  | { type: 'theme'; value: 'light' | 'dark' }
  | { type: 'language'; value: string }
  | { type: 'voiceEngine'; value: VoiceEngine }
  | { type: 'print' }
  | {
      type: 'openProductForm';
      name?: string;
      category?: string;
      unit?: Unit;
      price?: number;
      cost?: number;
      stock?: number;
      threshold?: number;
    }
  | {
      type: 'fillProduct';
      name?: string;
      category?: string;
      unit?: Unit;
      price?: number;
      cost?: number;
      stock?: number;
      threshold?: number;
    }
  | {
      type: 'addProduct';
      name: string;
      category?: string;
      unit?: Unit;
      price?: number;
      cost?: number;
      stock?: number;
      threshold?: number;
    }
  | {
      type: 'draft';
      intent: DraftIntent;
      productName?: string;
      newProductName?: string;
      qty?: number;
      unitPrice?: number;
      amount?: number;
      category?: string;
      title?: string;
      note?: string;
      unit?: Unit;
    }
  | {
      type: 'storeSettings';
      name?: string;
      phone?: string;
      address?: string;
      deliveryEnabled?: boolean;
      deliveryFee?: number;
      lowStockThreshold?: number;
    }
  | { type: 'confirm' }
  | { type: 'cancel' }
  | { type: 'stop' }
  | { type: 'answer'; text: string };

const UNITS: Unit[] = ['piece', 'kg', 'litre', 'packet', 'dozen'];
const INTENTS: DraftIntent[] = ['purchase', 'sale', 'expense', 'note'];
const EXPENSE_CATEGORIES = ['Electricity', 'Rent', 'Salary', 'Transport', 'Packaging', 'Other'];
const ENGINES: VoiceEngine[] = ['browser', 'wispr', 'ai'];

export function aiReady(prefs: { aiKey: string; aiBaseUrl: string; aiModel: string }): boolean {
  return !!(prefs.aiKey.trim() && prefs.aiBaseUrl.trim() && prefs.aiModel.trim());
}

function normBase(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Write speech with an AI speech model (Whisper or compatible). Returns the transcript. */
/** Known speech-model junk that is never a shop order. */
const JUNK_LINE =
  /(?:thank(?:s| you)? for watching|please subscribe|subscribe to (?:my|the|our) channel|amara\.org|subtitles? by|transcribed by|www\.[a-z0-9-]+\.[a-z]{2,})/iu;

/** Remove speech-model junk and long word loops. Returns '' when nothing useful is left. */
export function cleanTranscript(raw: string): string {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (JUNK_LINE.test(text)) return '';
  // A word said five or more times in a row is a model loop, not speech.
  const words = text.split(' ');
  let run = 1;
  for (let i = 1; i < words.length; i += 1) {
    run = words[i].toLowerCase() === words[i - 1].toLowerCase() ? run + 1 : 1;
    if (run >= 5) return '';
  }
  return text;
}

/** Keep only the speech that the model is sure about (uses verbose_json segments). */
function keepConfidentSpeech(data: any): string {
  const text = String(data?.text ?? '').trim();
  const segs: any[] = Array.isArray(data?.segments) ? data.segments : [];
  if (segs.length === 0) return text;
  const kept = segs.filter((s) => {
    const noSpeech = typeof s?.no_speech_prob === 'number' ? s.no_speech_prob : 0;
    const logProb = typeof s?.avg_logprob === 'number' ? s.avg_logprob : 0;
    // Mostly noise, a guess on silence, or words the model is not sure about.
    if (noSpeech > 0.75) return false;
    if (noSpeech > 0.5 && logProb < -0.5) return false;
    if (logProb < -0.9) return false;
    return true;
  });
  if (kept.length === 0) return '';
  const joined = kept
    .map((s) => String(s?.text ?? '').trim())
    .filter(Boolean)
    .join(' ')
    .trim();
  return joined || text;
}

export async function transcribeAi(req: {
  key: string;
  baseUrl: string;
  model: string;
  wavBase64: string;
  languages: string[];
  contextWords?: string[];
}): Promise<string> {
  const url = `${normBase(req.baseUrl)}/audio/transcriptions`;
  // Short prompt only. A long sentence can come back as fake words on silence.
  const words = (req.contextWords ?? [])
    .map((w) => w.trim())
    .filter(Boolean)
    .slice(0, 50);
  const prompt = words.length
    ? `Kirana shop order. Product names: ${words.join(', ')}.`
    : 'Kirana shop order.';

  // Audio shorter than about 0.44 seconds is a click or a small sound, not speech.
  const audioBytes = Math.floor((req.wavBase64.length * 3) / 4) - 44;
  if (audioBytes < 14000) return '';

  const send = async (format: 'verbose_json' | 'json'): Promise<Response> => {
    const form = new FormData();
    form.append('file', base64ToBlob(req.wavBase64, 'audio/wav'), 'speech.wav');
    form.append('model', req.model.trim());
    form.append('response_format', format);
    // Temperature 0 gives the same, most likely words every time.
    form.append('temperature', '0');
    // Whisper takes one language code or none (auto detect for mixed speech).
    if (req.languages.length === 1) form.append('language', req.languages[0]);
    form.append('prompt', prompt);
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 30000);
    try {
      return await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${req.key.trim()}` },
        body: form,
        signal: ctrl.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
  };

  // verbose_json gives the confidence of each part of the speech.
  let res = await send('verbose_json');
  // Some providers do not know verbose_json. Try plain json once.
  if (!res.ok && res.status === 400) res = await send('json');
  if (!res.ok) throw new Error(`AI speech returned ${res.status}`);
  const data = await res.json();
  return cleanTranscript(keepConfidentSpeech(data));
}

const ORDER_PROMPT = `You are Jarvis, the voice helper in KhataProfit, a small Indian kirana store app.
The shopkeeper speaks in English, Hindi, Marathi, Telugu, Tamil, Kannada, or mixed speech.
Turn one spoken sentence into JSON only: {"steps":[...]}.

Accuracy rules (most important):
- Act only on the words in "said". Never add a product, number, quantity, price, page, or setting that was not said.
- If a number was not said, do not send qty, unitPrice, or amount. Do not fill a number from the products list unless the shopkeeper said the quantity.
- Copy product names from the products list exactly, as given in name or otherNames. For a sale, productName must be a product from the list. Do not make a sale draft for any other name.
- For a purchase of a product that is not in the list, set newProductName to the exact words the shopkeeper said. Do not change it to a different product.
- If a question needs a value that is not in the products data or pendingDraft, answer that you do not have that data. Do not calculate or guess numbers.
- Do not add steps the shopkeeper did not ask for.
- When you are not sure what was said, reply {"steps":[]}. An empty reply is better than a wrong action.

Step types:
{"type":"navigate","page":"dashboard|products|sales|purchases|expenses|orders|settings"}
{"type":"theme","value":"light|dark"}
{"type":"language","value":"<UI language code from the languages list>"}
{"type":"voiceEngine","value":"browser|wispr|ai"}
{"type":"print"}
{"type":"storeSettings","name":"...","phone":"...","address":"...","deliveryEnabled":true,"deliveryFee":30,"lowStockThreshold":5}
{"type":"openProductForm","name":"...","category":"...","unit":"piece|kg|litre|packet|dozen","price":20,"cost":15,"stock":12,"threshold":2}
{"type":"fillProduct","name":"...","category":"...","unit":"piece|kg|litre|packet|dozen","price":20,"cost":15,"stock":12,"threshold":2}
{"type":"addProduct","name":"...","category":"...","unit":"piece|kg|litre|packet|dozen","price":20,"cost":15,"stock":12,"threshold":2}
{"type":"draft","intent":"purchase|sale|expense|note","productName":"exact name from products","newProductName":"...","qty":10,"unitPrice":8,"amount":450,"category":"Electricity|Rent|Salary|Transport|Packaging|Other","title":"...","note":"..."}
{"type":"confirm"}
{"type":"cancel"}
{"type":"stop"}
{"type":"answer","text":"..."}

Rules:
- Money values are plain rupee numbers (20 means 20 rupees). Never send paise.
- Match products to the products list and send productName exactly as listed. If the product is not in the list and the order is a purchase, use newProductName. A sale needs a product from the list.
- To add a new product: use openProductForm. It opens the product form with empty boxes (or with only the fields said in this sentence). Do not open a draft for "add a new product". Use addProduct only when the shopkeeper says a product name with its price, cost, and stock all in one sentence. If the order adds stock to an existing product, use draft purchase with productName and qty.
- When productFormOpen is true, the product form is on the screen. Use fillProduct to put into its boxes only the fields said in this sentence: a name, category, unit, price, cost, stock, or threshold. Never use draft or addProduct while productFormOpen is true. "confirm" or "save" saves the form. "cancel" closes it.
- One sentence can have several steps, in the order said. Example: "Open settings and change the dark mode to light mode" -> [{"type":"navigate","page":"settings"},{"type":"theme","value":"light"}].
- "confirm", "to confirm", "yes", "haan", "save", "to save", "save it", "save draft" -> confirm. "cancel", "to cancel", "no", "nahi", "discard" -> cancel. "stop listening", "voice off", "band karo" -> stop. A draft or an open product form stays on the screen until the shopkeeper says confirm or save.
- "print" or "print products" -> print.
- If said is only a small sound, cough, background talk, a greeting, or unclear words, reply {"steps":[]}. Do not make a note or any draft for it.
- A language order such as "speak in Hindi", "change language to Telugu", "switch to Tamil", "Hindi me badlo" -> {"type":"language","value":"<code>"} for that language only.
- When the shopkeeper asks to change store details (store name, shop phone, address, delivery on or off, delivery fee, or default low stock alert), use storeSettings with only the fields said in this sentence. Copy the name, address, phone, and numbers exactly as said. Do not invent or complete a value. If they also name the settings page, add a navigate step to settings first.
- If the shopkeeper asks a question about stock, price, sales, or money, answer in one short sentence from the store data, in the shopkeeper's language: {"type":"answer","text":"..."}.
- If a pending draft is shown and the shopkeeper changes a value or says yes/no, use confirm, cancel, or a new draft as needed.
- Make a note draft only when the shopkeeper clearly says "note" or a reminder. Never make a note draft when you do not understand.
- steps must be an array. Use [] when you are not sure what was said.`;

export interface AiContext {
  lang: string;
  path: string;
  products: Product[];
  pendingDraft: string | null;
  productFormOpen: boolean;
  settings: StoreSettings;
}

/** Ask the LLM to understand one spoken order. Returns null when the call or JSON fails. */
export async function askAi(req: {
  text: string;
  key: string;
  baseUrl: string;
  model: string;
  context: AiContext;
}): Promise<AiStep[] | null> {
  const ctx = req.context;
  const products = ctx.products
    .filter((p) => p.isActive !== false)
    .slice(0, 100)
    .map((p) => ({
      name: p.name,
      otherNames: p.nameI18n ? Object.values(p.nameI18n).filter(Boolean) : undefined,
      unit: p.unit,
      price: Math.round(p.pricePaise) / 100,
      cost: Math.round(p.costPaise) / 100,
      stock: p.physicalStock - p.reservedStock,
    }));
  const user = JSON.stringify({
    said: req.text,
    uiLanguage: ctx.lang,
    currentPage: ctx.path,
    pendingDraft: ctx.pendingDraft,
    productFormOpen: ctx.productFormOpen,
    store: {
      name: ctx.settings.name,
      phone: ctx.settings.phone,
      address: ctx.settings.address,
      deliveryEnabled: ctx.settings.deliveryEnabled,
      deliveryFee: Math.round(ctx.settings.deliveryFeePaise) / 100,
      lowStockThreshold: ctx.settings.defaultLowStockThreshold,
    },
    expenseCategories: EXPENSE_CATEGORIES,
    languages: LANGUAGES.map((l) => ({ code: l.code, name: l.english, native: l.name })),
    products,
  });
  const messages = [
    { role: 'system', content: ORDER_PROMPT },
    { role: 'user', content: user },
  ];

  const call = async (withJson: boolean): Promise<Response> => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 20000);
    try {
      return await fetch(`${normBase(req.baseUrl)}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${req.key.trim()}` },
        body: JSON.stringify({
          model: req.model.trim(),
          temperature: 0,
          top_p: 1,
          messages,
          ...(withJson ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: ctrl.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
  };

  try {
    let res = await call(true);
    // Some OpenAI-compatible providers reject response_format. Try once without it.
    if (!res.ok && res.status === 400) res = await call(false);
    if (!res.ok) return null;
    const data = await res.json();
    const content = String(data?.choices?.[0]?.message?.content ?? '');
    return validateAiSteps(parseJsonLoose(content));
  } catch {
    return null;
  }
}

function parseJsonLoose(content: string): unknown {
  const trimmed = content
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // find the outer JSON object
  }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      // ignore
    }
  }
  return null;
}

/** Lowercase words only: "Parle-G" and "parle g" become the same text. */
export function normWords(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Small edit distance, used to allow small spelling changes like Maggi / Magi. */
function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}

function similarToken(a: string, b: string): boolean {
  if (a === b) return true;
  const short = Math.min(a.length, b.length);
  const long = Math.max(a.length, b.length);
  if (short < 3) return false;
  return 1 - editDistance(a, b) / long >= 0.75;
}

/** True when two product names look like the same name. */
export function namesSimilar(a: string, b: string): boolean {
  const x = normWords(a);
  const y = normWords(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const xc = x.replace(/ /g, '');
  const yc = y.replace(/ /g, '');
  if (xc.length >= 3 && (xc === yc || xc.includes(yc) || yc.includes(xc))) return true;
  const xt = x.split(' ');
  const yt = y.split(' ');
  return xt.every((t) => t.length < 3 || yt.some((u) => similarToken(t, u) && u.length >= 3));
}

/** True when the spoken words contain this name (exact, compact, or with a small spelling change). */
export function textMentions(transcript: string, name: string): boolean {
  const said = normWords(transcript);
  const n = normWords(name);
  if (!said || !n) return false;
  if (said.includes(n)) return true;
  if (said.replace(/ /g, '').includes(n.replace(/ /g, ''))) return true;
  const saidWords = said.split(' ');
  const nameWords = n.split(' ');
  return nameWords.every(
    (t) => t.length < 3 || saidWords.some((w) => w.length >= 3 && similarToken(t, w)),
  );
}

/** Check every AI step before the app runs it. Bad steps are dropped. */
export function validateAiSteps(raw: unknown): AiStep[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { steps?: unknown };
  if (!Array.isArray(obj.steps)) return null;

  const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  /** A number above zero and below max. */
  const pos = (v: unknown, max: number): number | undefined => {
    const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
    return Number.isFinite(n) && n > 0 && n <= max ? n : undefined;
  };
  /** A number from zero up to max (zero is allowed, for example a free delivery). */
  const fromZero = (v: unknown, max: number): number | undefined => {
    const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
    return Number.isFinite(n) && n >= 0 && n <= max ? n : undefined;
  };
  const unit = (v: unknown): Unit | undefined => {
    const u = str(v) as Unit | undefined;
    return u && UNITS.includes(u) ? u : undefined;
  };
  const category = (v: unknown): string | undefined => {
    const c = str(v);
    if (!c) return undefined;
    const hit = EXPENSE_CATEGORIES.find((x) => x.toLowerCase() === c.toLowerCase());
    return hit;
  };
  /** Product form boxes. A box is kept only when it holds a real value. */
  const formFields = (s: Record<string, unknown>) => {
    const f = {
      name: str(s.name),
      category: str(s.category),
      unit: unit(s.unit),
      price: pos(s.price, 1000000),
      cost: pos(s.cost, 1000000),
      stock: pos(s.stock, 1000000),
      threshold: pos(s.threshold, 100000),
    };
    return { f, hasAny: Object.values(f).some((v) => v !== undefined) };
  };

  const out: AiStep[] = [];
  for (const item of obj.steps.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const type = str(s.type);
    if (type === 'navigate') {
      const page = str(s.page) as AiPage | undefined;
      if (page && page in AI_PAGE_PATHS) out.push({ type: 'navigate', page });
    } else if (type === 'theme') {
      const v = str(s.value);
      if (v === 'light' || v === 'dark') out.push({ type: 'theme', value: v });
    } else if (type === 'language') {
      const v = str(s.value);
      if (v && LANGUAGES.some((l) => l.code === v)) out.push({ type: 'language', value: v });
    } else if (type === 'voiceEngine') {
      const v = str(s.value) as VoiceEngine | undefined;
      if (v && ENGINES.includes(v)) out.push({ type: 'voiceEngine', value: v });
    } else if (type === 'print') {
      out.push({ type: 'print' });
    } else if (type === 'confirm') {
      out.push({ type: 'confirm' });
    } else if (type === 'cancel') {
      out.push({ type: 'cancel' });
    } else if (type === 'stop') {
      out.push({ type: 'stop' });
    } else if (type === 'answer') {
      const text = str(s.text);
      if (text) out.push({ type: 'answer', text });
    } else if (type === 'storeSettings') {
      const name = str(s.name);
      const phoneRaw = str(s.phone);
      const phone = phoneRaw ? phoneRaw.replace(/[^\d+]/g, '') : '';
      const address = str(s.address);
      const deliveryEnabled = typeof s.deliveryEnabled === 'boolean' ? s.deliveryEnabled : undefined;
      const deliveryFee = fromZero(s.deliveryFee, 1000000);
      const lowStockThreshold = fromZero(s.lowStockThreshold, 100000);
      const patch = {
        ...(name ? { name } : {}),
        ...(phone && phone.replace(/\D/g, '').length >= 7 ? { phone } : {}),
        ...(address ? { address } : {}),
        ...(deliveryEnabled !== undefined ? { deliveryEnabled } : {}),
        ...(deliveryFee !== undefined ? { deliveryFee } : {}),
        ...(lowStockThreshold !== undefined ? { lowStockThreshold } : {}),
      };
      // Only send the step when it changes at least one setting.
      if (Object.keys(patch).length > 0) out.push({ type: 'storeSettings', ...patch });
    } else if (type === 'openProductForm') {
      const { f } = formFields(s);
      out.push({ type: 'openProductForm', ...f });
    } else if (type === 'fillProduct') {
      const { f, hasAny } = formFields(s);
      // One box must get a value, or there is nothing to put in the form.
      if (!hasAny) continue;
      out.push({ type: 'fillProduct', ...f });
    } else if (type === 'addProduct') {
      const name = str(s.name);
      if (!name) continue;
      const price = pos(s.price, 1000000);
      const cost = pos(s.cost, 1000000);
      const stock = pos(s.stock, 1000000);
      // A product needs at least one real value. Only a name is not enough.
      if (price === undefined && cost === undefined && stock === undefined) continue;
      out.push({
        type: 'addProduct',
        name,
        category: str(s.category),
        unit: unit(s.unit),
        price,
        cost,
        stock,
        threshold: pos(s.threshold, 100000),
      });
    } else if (type === 'draft') {
      const intent = str(s.intent) as DraftIntent | undefined;
      if (!intent || !INTENTS.includes(intent)) continue;
      const productName = str(s.productName);
      const newProductName = str(s.newProductName);
      const qty = pos(s.qty, 100000);
      const unitPrice = pos(s.unitPrice, 1000000);
      const amount = pos(s.amount, 10000000);
      if (intent === 'expense') {
        // An expense without an amount is not useful.
        if (amount === undefined) continue;
      } else if (intent === 'sale' || intent === 'purchase') {
        // A sale needs an existing product name. A purchase can name a new product.
        if (intent === 'sale' && !productName) continue;
        if (!productName && !(intent === 'purchase' && newProductName)) continue;
      } else if (!productName && !str(s.note) && !str(s.title)) {
        continue;
      }
      out.push({
        type: 'draft',
        intent,
        productName,
        newProductName: intent === 'purchase' ? newProductName : undefined,
        qty,
        unitPrice,
        amount,
        category: category(s.category),
        title: str(s.title),
        note: str(s.note),
        unit: unit(s.unit),
      });
    }
  }
  return out;
}
