import type { DraftIntent, DraftPayload, Product, Unit } from '../types';
import { roundHalfUp } from './format';

const UNIT_WORDS =
  'kg|kgs|kilo|kilos|kilogram|kilograms|litre|litres|liter|liters|l|packet|packets|pack|packs|piece|pieces|pcs|pc|dozen|पैकेट|किलो|लीटर|नग|पीस|కిలో|లీటర్|ప్యాకెట్|ముక్క|கிலோ|லிட்டர்|பாக்கெட்|ಕೆಜಿ|ಲೀಟರ್|ಪ್ಯಾಕೆಟ್|ತುಂಡು';

const CASH_WORDS = 'rs\\.?|rupees?|inr|₹|रुपये|रु|रुपयांना|రూపాయ|ரூபாய்|ರೂಪಾಯಿ';

const INDIC_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  '౦': '0', '౧': '1', '౨': '2', '౩': '3', '౪': '4', '౫': '5', '౬': '6', '౭': '7', '౮': '8', '౯': '9',
  '௦': '0', '௧': '1', '௨': '2', '௩': '3', '௪': '4', '௫': '5', '௬': '6', '௭': '7', '௮': '8', '௯': '9',
  '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4', '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9',
};

const EN_ONES: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const EN_TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

// Common number words in Indic languages. Speech engines often return these.
const LOCAL_NUMBERS: Record<string, string> = {
  'एक': '1', 'दो': '2', 'दोन': '2', 'तीन': '3', 'चार': '4', 'पाँच': '5', 'पांच': '5', 'पाच': '5', 'छह': '6', 'छः': '6', 'सहा': '6', 'सात': '7', 'आठ': '8', 'नौ': '9', 'नऊ': '9', 'दस': '10', 'दहा': '10', 'बारह': '12', 'पंद्रह': '15', 'बीस': '20', 'वीस': '20', 'पच्चीस': '25', 'तीस': '30', 'चालीस': '40', 'पचास': '50', 'पन्नास': '50', 'सौ': '100', 'शंभर': '100',
  'ग्यारह': '11', 'तेरह': '13', 'चौदह': '14', 'सोलह': '16', 'अठारह': '18', 'उन्नीस': '19', 'इक्कीस': '21',
  'ఒకటి': '1', 'రెండు': '2', 'మూడు': '3', 'నాలుగు': '4', 'ఐదు': '5', 'ఆరు': '6', 'ఏడు': '7', 'ఎనిమిది': '8', 'తొమ్మిది': '9', 'పది': '10', 'పదకొండు': '11', 'పన్నెండు': '12', 'పదిహేను': '15', 'ఇరవై': '20', 'ముప్పై': '30', 'నలభై': '40', 'యాభై': '50', 'వంద': '100',
  'ஒன்று': '1', 'இரண்டு': '2', 'மூன்று': '3', 'நான்கு': '4', 'ஐந்து': '5', 'ஆறு': '6', 'ஏழு': '7', 'எட்டு': '8', 'ஒன்பது': '9', 'பத்து': '10', 'இருபது': '20', 'ஐம்பது': '50', 'நூறு': '100',
  'ಒಂದು': '1', 'ಎರಡು': '2', 'ಮೂರು': '3', 'ನಾಲ್ಕು': '4', 'ಐದು': '5', 'ಆರು': '6', 'ಏಳು': '7', 'ಎಂಟು': '8', 'ಒಂಬತ್ತು': '9', 'ಹತ್ತು': '10', 'ಇಪ್ಪತ್ತು': '20', 'ಐವತ್ತು': '50', 'ನೂರು': '100',
};
const LOCAL_NUMBERS_RE = new RegExp(
  `(?<![\\p{L}\\p{M}])(${Object.keys(LOCAL_NUMBERS).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{M}])`,
  'gu',
);

const EN_ONES_RE = Object.keys(EN_ONES).sort((a, b) => b.length - a.length).join('|');
const EN_TENS_RE = Object.keys(EN_TENS).join('|');

/**
 * Speech engines often write numbers as words or in Indic digits.
 * Convert them to plain digits before parsing.
 */
export function normalizeNumbers(input: string): string {
  let text = input.replace(/[०-९౦-౯௦-௯೦-೯]/g, (ch) => INDIC_DIGITS[ch] ?? ch);
  text = text.replace(LOCAL_NUMBERS_RE, (m) => LOCAL_NUMBERS[m] ?? m);

  // "two hundred", "a hundred", "hundred"
  text = text.replace(
    new RegExp(`\\b(\\d+|a|an|${EN_ONES_RE})\\s+hundred\\b`, 'gi'),
    (_m, w: string) => {
      const low = w.toLowerCase();
      const base = low === 'a' || low === 'an' ? 1 : /^\d+$/.test(low) ? Number(low) : EN_ONES[low] ?? 1;
      return String(base * 100);
    },
  );
  text = text.replace(/\bhundred\b/gi, '100');

  // "twenty five" / "twenty-five"
  text = text.replace(
    new RegExp(`\\b(${EN_TENS_RE})[\\s-]+(${EN_ONES_RE})\\b`, 'gi'),
    (_m, a: string, b: string) => String(EN_TENS[a.toLowerCase()] + EN_ONES[b.toLowerCase()]),
  );
  // single number words
  const words: Record<string, number> = { ...EN_ONES, ...EN_TENS };
  text = text.replace(new RegExp(`\\b(${EN_ONES_RE}|${EN_TENS_RE})\\b`, 'gi'), (m) => {
    const n = words[m.toLowerCase()];
    return n !== undefined ? String(n) : m;
  });
  // "one hundred and twenty" -> "100 and 20" -> "120"
  text = text.replace(/\b(\d{2,})\s+and\s+(\d{1,2})\b/gi, (m, a: string, b: string) =>
    Number(a) >= 100 && Number(a) % 100 === 0 ? String(Number(a) + Number(b)) : m,
  );
  return text;
}

function firstNumberAfter(text: string, pattern: RegExp): number | null {
  const m = text.match(pattern);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function findQty(text: string, price: number | null): number {
  // No \b here: word boundaries do not work for Devanagari and other Indic scripts.
  const q = firstNumberAfter(text, new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${UNIT_WORDS})`, 'i'));
  if (q !== null) return q;
  // "sold 3 milk": no unit word, so the first number is the quantity,
  // unless it is the same number already used as the price.
  const first = firstNumberAfter(text, /(\d+(?:\.\d+)?)/);
  if (first !== null && (price === null || first !== price)) return first;
  return 1;
}

function findPrice(text: string): number | null {
  const afterAt = firstNumberAfter(
    text,
    /(?:at|@|for|price|rate|cost|each|per)\s*(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)/i,
  );
  if (afterAt !== null) return afterAt;
  const beforeCash = firstNumberAfter(text, new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${CASH_WORDS})`, 'i'));
  if (beforeCash !== null) return beforeCash;
  // "50 per kg", "40 each": a number inside a short text with no other number.
  const perUnit = firstNumberAfter(text, /(\d+(?:\.\d+)?)\s*(?:\/|per|each)/i);
  return perUnit;
}

/** Last number that is not a quantity (no unit word after it). */
function findLoosePrice(text: string): number | null {
  const re = new RegExp(`(?<![\\d.])(\\d+(?:\\.\\d+)?)(?![\\d.])(?!\\s*(?:${UNIT_WORDS}))`, 'gi');
  let last: number | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) last = n;
  }
  return last;
}

/** Levenshtein distance for short words (fuzzy match of speech output). */
function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter(Boolean);
}

function matchProduct(text: string, products: Product[]): Product | null {
  const lower = text.toLowerCase();
  const tokens = tokenize(text);
  let best: { p: Product; score: number } | null = null;

  for (const p of products) {
    const translated = Object.values(p.nameI18n ?? {}).filter((v): v is string => typeof v === 'string');
    const candidates = new Set<string>([p.name, ...translated]);
    let productScore = 0;
    for (const c of candidates) {
      if (!c) continue;
      const needle = c.toLowerCase().trim();
      if (needle.length >= 2 && lower.includes(needle)) {
        productScore = Math.max(productScore, needle.length * 3 + 20);
        continue;
      }
      // Match each meaningful word of the product name against each spoken word.
      const words = tokenize(needle).filter((w) => w.length >= 3 && !/^\d+$/.test(w));
      let wordScore = 0;
      for (const w of words) {
        let s = 0;
        for (const tok of tokens) {
          if (tok === w) {
            s = Math.max(s, w.length * 2);
          } else if (tok.length >= 3 && (tok.startsWith(w) || w.startsWith(tok))) {
            s = Math.max(s, w.length * 1.5);
          } else if (w.length >= 4 && tok.length >= 4) {
            const maxDist = w.length >= 6 ? 2 : 1;
            if (editDistance(w, tok) <= maxDist) s = Math.max(s, w.length);
          }
        }
        wordScore += s;
      }
      productScore = Math.max(productScore, wordScore);
    }
    // Need a real match, not one short accidental word.
    if (productScore >= 3 && (!best || productScore > best.score)) {
      best = { p, score: productScore };
    }
  }
  return best?.p ?? null;
}

function expenseCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/electric|बिजली|वीज|విద్యుత్|மின்சாரம்|ವಿದ್ಯುತ್|power bill/.test(lower)) return 'Electricity';
  if (/rent|किराय|भाडे|అద్దె|வாடகை|ಬಾಡಿಗೆ/.test(lower)) return 'Rent';
  if (/salary|वेतन|पगार|జీతం|சம்பளம்|ಸಂಬಳ/.test(lower)) return 'Salary';
  if (/transport|ढुलाई|वाहतूक|రవాణా|போக்குவரத்து|ಸಾರಿಗೆ/.test(lower)) return 'Transport';
  if (/packag|पैकिंग|ప్యాకింగ్|பேக்கிங்|ಪ್ಯಾಕಿಂಗ್/.test(lower)) return 'Packaging';
  return 'Other';
}

// Words to drop when we guess the name of a new product from the sentence.
const NAME_STOP_WORDS = new Set([
  'i', 'we', 'me', 'my', 'have', 'has', 'had', 'there', 'is', 'are', 'was', 'were',
  'bought', 'buy', 'purchase', 'purchased', 'bring', 'brought', 'add', 'added', 'got', 'take', 'took',
  'received', 'new', 'stock', 'in', 'sold', 'sell', 'sale', 'of', 'the', 'a', 'an', 'some', 'for', 'at',
  'each', 'per', 'price', 'rate', 'cost', 'rs', 'rupee', 'rupees', 'inr', 'only', 'and', 'to', 'from',
  'brought', 'add', 'create', 'make', 'named', 'called', 'name', 'product', 'products', 'item', 'items', 'unit', 'units',
  'kharid', 'kharida', 'kharida', 'kharidi', 'kharide', 'becha', 'bech', 'diya', 'liya', 'ne', 'maine', 'main', 'with', 'having', 'details',
  'का', 'की', 'के', 'को', 'से', 'में', 'ने', 'मैंने', 'मैं', 'खरीदा', 'खरीदे', 'खरीदी', 'बेचा', 'बेच', 'दिया', 'लिया', 'नया', 'नई', 'जोड़ो', 'जोड़ें', 'प्रोडक्ट',
  'घेतले', 'विकले', 'दिले', 'नवीन', 'मी', 'आणि', 'चा', 'ची', 'चे',
  'కొన్నాను', 'కొన్న', 'అమ్మాను', 'అమ్మ', 'కొత్త', 'నేను', 'మరియు',
  'வாங்கினேன்', 'வாங்க', 'விற்றேன்', 'புதிய', 'நான்',
  'ಖರೀದಿಸಿದೆ', 'ಖರೀದಿ', 'ಮಾರಿದೆ', 'ಹೊಸ', 'ನಾನು',
]);

const UNIT_PATTERNS: [Unit, RegExp][] = [
  ['kg', /\b(?:kg|kgs|kilo|kilos|kilogram|kilograms)\b|किलो|కిలో|கிலோ|ಕೆಜಿ/i],
  ['litre', /\b(?:litre|litres|liter|liters|l)\b|लीटर|లీటర్|லிட்டர்|ಲೀಟರ್/i],
  ['packet', /\b(?:packet|packets|pack|packs)\b|पैकेट|ప్యాకెట్|பாக்கெட்|ಪ್ಯಾಕೆಟ್/i],
  ['dozen', /\bdozen\b/i],
];

function detectUnitOrNull(text: string): Unit | null {
  for (const [unit, re] of UNIT_PATTERNS) {
    if (re.test(text)) return unit;
  }
  return null;
}

function detectUnit(text: string): Unit {
  return detectUnitOrNull(text) ?? 'piece';
}

/** Guess the new product name from a purchase sentence, e.g. "bought 15 kg of chenna" -> "Chenna". */
export function extractNewProductName(text: string): string {
  const unitRe = new RegExp(`^(?:${UNIT_WORDS})$`, 'i');
  const cashRe = new RegExp(`^(?:${CASH_WORDS})$`, 'i');
  const kept: string[] = [];
  for (const raw of text.split(/\s+/)) {
    const w = raw.replace(/^[.,!?;:()"']+|[.,!?;:()"']+$/g, '');
    if (!w) continue;
    if (/^\d+(?:\.\d+)?$/.test(w)) continue;
    if (unitRe.test(w) || cashRe.test(w)) continue;
    if (NAME_STOP_WORDS.has(w.toLowerCase())) continue;
    kept.push(w);
  }
  const name = kept.join(' ').trim();
  if (!name) return '';
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const STRONG_EXPENSE_RE = /(expense|kharch|खर्च|ఖర్చు|செலவு|ಖರ್ಚು|bill|electricity|बिजली|किराया|rent|salary|वेतन|spent)/i;
const EXPENSE_RE = /(expense|kharch|खर्च|ఖర్చు|செலவு|ಖರ್ಚು|spent|paid|bill|electricity|बिजली|किराया|rent|salary|वेतन)/i;
const PURCHASE_RE =
  /(bought|buy|bring|brought|purchase|kharid|खरीद|खरेदी|కొన్న|కొనుగోలు|வாங்க|கொள்முதல்|ಖರೀದಿಸ|ಖರೀದಿ|received|stock in|add (?:to )?stock|add|aaya|mila|आया|मिला|लाया|लाओ|जोड़|आणले|తీసుకొచ్చ|కొత్త|புதிய|ವಂತೆ|ತಂದ|ಹೊಸ)/i;
const SALE_RE =
  /(sold|sell|sale|becha|bech|बेच|विक्री|విక్రయ|అమ్మ|விற்ற|விற்பனை|ಮಾರಾಟ|ಮಾರಿದ)/i;

/**
 * Local, rule-based interpreter. It converts a spoken or typed sentence into
 * one draft: purchase, sale, expense, or note. It never computes money totals:
 * the store calculates them when the shopkeeper confirms the draft.
 */
export function parseTranscript(
  transcript: string,
  products: Product[],
): { intent: DraftIntent; payload: DraftPayload } {
  const text = normalizeNumbers(transcript.trim());
  const lower = text.toLowerCase();

  const noteMatch = text.match(/^(?:note|नोट|टीप|నోట్|குறிப்பு|ಟಿಪ್ಪಣಿ)\s*[:\-]\s*/i);
  if (noteMatch) {
    const body = text.slice(noteMatch[0].length).trim();
    return { intent: 'note', payload: { title: body.split(/\s+/).slice(0, 3).join(' '), text: body || text } };
  }
  if (/(remind|reminder|याद रख|आठवण|గుర్తు|நினைவூட்டு|ನೆನಪಿಸು)/i.test(lower)) {
    return { intent: 'note', payload: { title: 'Reminder', text } };
  }

  const product = matchProduct(text, products);
  const isStrongExpense = STRONG_EXPENSE_RE.test(lower);
  // "Paid 100 rupees for Parle-G" is a purchase when a product is named.
  const isExpense = isStrongExpense || (EXPENSE_RE.test(lower) && !product);
  const isPurchase = PURCHASE_RE.test(lower) || (EXPENSE_RE.test(lower) && !!product && !isStrongExpense);
  const isSale = SALE_RE.test(lower);
  // "25 packets Parle-G 10 rupees" or "12 packets of brushes":
  // a quantity with a product name, so treat it as a purchase.
  const hasUnitQty = new RegExp(`\\d+\\s*(?:${UNIT_WORDS})`, 'i').test(text);
  const hasCashPrice = new RegExp(`\\d+\\s*(?:${CASH_WORDS})`, 'i').test(text);
  const possibleNewName = product ? '' : extractNewProductName(text);
  const inferredPurchase =
    !isSale && !isExpense && !isPurchase && hasUnitQty && (!!product || (!!possibleNewName && (hasCashPrice || hasUnitQty)));

  if (isExpense) {
    const amount = findPrice(text) ?? firstNumberAfter(text, /(\d+(?:\.\d+)?)/);
    const category = expenseCategory(text);
    if (amount && amount > 0) {
      return {
        intent: 'expense',
        payload: {
          category,
          amountPaise: roundHalfUp(amount * 100),
          text: `Expense: ${category} ${amount}`,
        },
      };
    }
  }

  if (isPurchase || isSale || inferredPurchase) {
    let price = findPrice(text);
    if (price === null) price = findLoosePrice(text);
    const qty = findQty(text, price);
    const intent: DraftIntent = isSale && !isPurchase && !inferredPurchase ? 'sale' : 'purchase';
    const prod = product;
    const defaultPaise = prod ? (intent === 'purchase' ? prod.costPaise : prod.pricePaise) : undefined;
    const newName = prod ? '' : extractNewProductName(text);
    return {
      intent,
      payload: {
        productId: prod?.id,
        productName: prod?.name,
        qty,
        unitPricePaise: price !== null ? roundHalfUp(price * 100) : defaultPaise,
        newProductName: !prod && newName ? newName : undefined,
        newUnit: !prod && newName ? detectUnit(text) : undefined,
        newPricePaise: !prod && newName ? 0 : undefined,
        text: transcript.trim(),
      },
    };
  }

  // Anything else becomes a note. Nothing the shopkeeper says is lost.
  return {
    intent: 'note',
    payload: { title: text.split(/\s+/).slice(0, 3).join(' '), text: transcript.trim() },
  };
}

export interface ProductSpeechFields {
  name?: string;
  category?: string;
  unit?: Unit;
  priceRupees?: string;
  costRupees?: string;
  stock?: string;
  threshold?: string;
}

/** Fill the Add Product form from one spoken sentence. */
export function parseProductSpeech(transcript: string): ProductSpeechFields {
  let text = normalizeNumbers(transcript.trim());
  const out: ProductSpeechFields = {};

  const UNIT_STRIP_RE =
    /(?:\b(?:kilograms?|kilos?|kgs?|litres?|liters?|packets?|packs?|pieces?|pcs?|dozen)\b|\bl\b|पैकेट|किलो|लीटर|नग|पीस|కిలో|లీటర్|ప్యాకెట్|ముక్క|கிலோ|லிட்டர்|பாக்கெட்|ಕೆಜಿ|ಲೀಟರ್|ಪ್ಯಾಕೆಟ್|ತುಂಡು)/gi;
  const CASH_STRIP_RE = new RegExp(`(?:${CASH_WORDS})`, 'gi');

  const take = (re: RegExp): string | undefined => {
    const m = text.match(re);
    if (!m) return undefined;
    text = text.replace(m[0], ' ');
    return m[1];
  };
  const num = '(\\d+(?:\\.\\d+)?)';
  const money = '(?:rs\\.?|₹|rupees?|inr)?';
  const sep = '(?:is|of|at|equals|:)?';

  out.costRupees = take(new RegExp(`(?:cost price|purchase price|buy price|bought at|costing|cost|lagat|laagat|kharid bhav|khareed bhav|लागत|खरीद भाव|खरेदी किंमत|किंमत|కొనుగోలు ధర|ఖరీదు|வாங்கிய விலை|கொள்முதல் விலை|ಖರೀದಿ ಬೆಲೆ|ಬೆಲೆ)\\s*${sep}\\s*${money}\\s*${num}`, 'i'));
  out.priceRupees = take(new RegExp(`(?:selling price|sell price|mrp|retail price|selling|sell at|price|daam|dam|keemat|kimat|bhav|भाव|विक्री भाव|दाम|कीमत|मूल्य|अम्मక ధర|అమ్మకం ధర|ధర|விற்பனை விலை|விலை|మಾರಾಟ ದರ|ದರ)\\s*${sep}\\s*${money}\\s*${num}`, 'i'));
  out.threshold = take(new RegExp(`(?:low stock alert|low stock|alert|कम स्टॉक|कमी स्टॉक|తక్కువ స్టాక్|குறைந்த இருப்பு|ಕಡಿಮೆ ಸ್ಟಾಕ್)\\s*${sep}\\s*${num}`, 'i'));
  out.stock = take(new RegExp(`(?:stock|quantity|qty|bhandar|स्टॉक|मात्रा|नग|స్టాక్|నిల్వ|பங்கு|இருப்பு|ಸ್ಟಾಕ್|ದಾಸ್ತಾನು)\\s*${sep}\\s*${num}`, 'i'));
  const unitQty = take(new RegExp(`${num}\\s*${UNIT_STRIP_RE.source}`, 'i'));
  if (!out.stock && unitQty) out.stock = unitQty;
  out.unit = detectUnitOrNull(transcript) ?? undefined;

  // Category can be said alone ("Category basic") or with other fields.
  const hasOtherFields = !!(out.costRupees || out.priceRupees || out.stock || out.threshold);
  const catM = text.match(/(?:category|श्रेणी|वर्ग|వర్గం|வகை|ವರ್ಗ)\s*(?:is|:)?\s*(.+)$/iu);
  if (catM) {
    const catWords = catM[1]
      .replace(/\b(?:price|cost|stock|quantity|qty|mrp|low\s*stock|low|alert|selling|sell|unit|name|product|rupees?|rs\.?)\b.*$/iu, ' ')
      .replace(/\d+(?:\.\d+)?/g, ' ')
      .split(/\s+/)
      .map((w) => w.replace(/^[^\p{L}\p{M}]+|[^\p{L}\p{M}]+$/gu, ''))
      .filter((w) => /^[\p{L}\p{M}]+$/u.test(w) && detectUnitOrNull(w) === null);
    if (catWords.length) {
      // With other fields in the same sentence ("category dairy milk 10 kg price 60"),
      // take only the first word as the category and keep the rest for the product name.
      const takeCount = hasOtherFields ? 1 : catWords.length;
      out.category = catWords
        .slice(0, takeCount)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      text = text.replace(catM[0], ' ' + (hasOtherFields ? catWords.slice(1).join(' ') : ''));
    } else {
      text = text.replace(catM[0], ' ');
    }
  }
  // Drop unit words and money words so they do not become part of the product name.
  text = text.replace(UNIT_STRIP_RE, ' ').replace(CASH_STRIP_RE, ' ');
  const name = extractNewProductName(text);
  if (name) out.name = name;
  return out;
}

// Spoken commands that open a page, e.g. "Open products", "sales", "खोलो प्रोडक्ट्स".
// Each page gets a path, the words that name it, and the rest of the sentence for the next task.
const NAV_TARGETS: { path: string; words: string }[] = [
  {
    path: '/shopkeeper/purchases',
    words: 'purchases?|buying|stock in|खरीद|खरेदी|परचेज|కొనుగోలు|வாங்குதல்|ಖರೀದಿ',
  },
  {
    path: '/shopkeeper/dashboard',
    words: 'dashboard|home page|home|main page|overview|main|start|डैशबोर्ड|डॅशबोर्ड|होम|मुख्य|డాష్‌బోర్డ్|முகப்பு|ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
  },
  {
    // Stock and Products are one page now. Stock words open Products.
    path: '/shopkeeper/products',
    words: 'products?|items?|stock|inventory|godown|maal|माल|प्रोडक्ट्स?|उत्पाद|उत्पादन|स्टॉक|गोदाम|ఉత్పత్తులు|ప్రొడక్ట్స్|స్టాక్|பொருட்கள்|சரக்கு|ಉತ್ಪನ್ನಗಳು|ಸ್ಟಾಕ್',
  },
  {
    path: '/shopkeeper/sales',
    words: 'sales?|billing|counter|बिक्री|बिल|सेल्स?|విక్రయాలు|బిల్లు|விற்பனை|ಬಿಲ್|ಮಾರಾಟ',
  },
  {
    path: '/shopkeeper/expenses',
    words: 'expenses?|खर्च|खर्चे|ఖర్చులు|செலவுகள்|ಖರ್ಚುಗಳು',
  },
  {
    path: '/shopkeeper/orders',
    words: 'customer orders?|orders?|ऑर्डर|ऑर्डर्स|ఆర్డర్లు|ஆர்டர்கள்|ಆರ್ಡರ್|ಆರ್ಡರ್‌ಗಳು',
  },
  {
    path: '/shopkeeper/settings',
    words: 'store settings?|settings?|सेटिंग्स?|సెట్టింగ్|அமைப்புகள்|ಸೆಟ್ಟಿಂಗ್ಸ್',
  },
];

/**
 * Returns the page path when the sentence asks to open a page.
 * "Open products", "show me sales page", "expenses", "खोलो प्रोडक्ट्स".
 * The words after the page name stay in `rest`, so "open products and add ..."
 * can open Products and then do the next task.
 */
export function parseNavigation(transcript: string): { path: string; rest: string } | null {
  let text = transcript
    .toLowerCase()
    .replace(/[.,!?;:"'()]/g, ' ')
    .replace(
      /\b(?:please|open|show|go to|goto|take me to|switch to|navigate to|display|view|see|pull up|kholo|khol do|khol|dikhao|dikha|chalo|jao|chupinchu|teruvu|kaattu|thiru|tori|togoli)\b|खोलो|खोल|दिखाओ|दिखा|जाओ|चलो|ఓపెన్|చూపించు|తెరువు|திற|காட்டு|ಓಪನ್|ತೆರೆ|ತೋರಿಸು/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
  text = text.replace(/^(?:(?:me|to|the|my|a)\s+)+/i, '').trim();
  if (!text) return null;
  for (const target of NAV_TARGETS) {
    const re = new RegExp(
      `^(?:${target.words})(?:\\s+(?:page|screen|tab|section|menu|list))?(?=$|\\s+(?:and|then)\\b)`,
      'i',
    );
    const m = text.match(re);
    if (m) {
      const rest = text.slice(m[0].length).replace(/^\s*(?:and|then)\b\s*/i, '').trim();
      return { path: target.path, rest };
    }
  }
  return null;
}

// "add new product ...", "new product ...", "नया प्रोडक्ट ..."
const ADD_PRODUCT_RE =
  /(?:add|create|make|enter|save)\s+(?:a\s+|the\s+)?(?:new\s+)?(?:products?|items?)\b|(?:new\s+product)\b|(?:नया|नयी|नई)\s+(?:प्रोडक्ट|उत्पाद|माल)|(?:प्रोडक्ट|उत्पाद|माल)\s*(?:जोड़ो|जोड़ें|ऐड|बनाओ)|నూతన\s*ఉత్పత్తి|புதிய\s*பொருள்|ಹೊಸ\s*ಉತ್ಪನ್ನ/i;

/**
 * Returns product form fields when the sentence asks to add a new product.
 * Works alone ("add new product brushes 12 packets price 20 cost 15")
 * or after a page command ("open products and add new product brushes ...").
 */
export function parseAddProduct(transcript: string): ProductSpeechFields | null {
  const m = transcript.match(ADD_PRODUCT_RE);
  if (!m) return null;
  const after = transcript
    .slice((m.index ?? 0) + m[0].length)
    .trim()
    .replace(/^(?:with|having|details?|of)\b\s*/i, '');
  return parseProductSpeech(after);
}

/** True when the words ask to add or create a new product, for example "add a new product". */
export function asksToAddProduct(transcript: string): boolean {
  return ADD_PRODUCT_RE.test(transcript);
}

/**
 * Also catch short orders like "add Marigold Biscuit price 20 cost 15 stock 10"
 * where the word "product" is missing. Needs an add word and at least two
 * product fields, so normal purchases and sales are not caught here.
 */
export function parseNewProductCommand(transcript: string): ProductSpeechFields | null {
  const full = parseAddProduct(transcript);
  if (full) return full;
  const m = transcript.match(
    /^(?:please\s+)?(?:add|create|make|save|enter|new|naya|nayi|nava|add karo|jodo|नया|नई|जोड़ो|जोड़ें|ऐड|జోడించు|సృష్టించు|చేయి|சேர்|உருவாக்கு|ಸೇರಿಸು|ರಚಿಸು)\b\s*/iu,
  );
  const rest = m ? transcript.slice(m[0].length).trim() : transcript.trim();
  const fieldHits = [
    /(?:price|selling|mrp|daam|dam|keemat|kimat|bhav|दाम|कीमत|मूल्य|विक्री|ధర|விலை|ದರ)\s*(?:is|of|at|:)?\s*(?:rs\.?|₹)?\s*\d/i,
    /(?:cost|lagat|laagat|लागत|लागत मूल्य|खरीद भाव|किंमत|ఖరీదు|கொள்முதல் விலை|ಬೆಲೆ)\s*(?:is|of|at|:)?\s*(?:rs\.?|₹)?\s*\d/i,
    /(?:stock|quantity|qty|स्टॉक|मात्रा|నిల్వ|இருப்பு|ದಾಸ್ತಾನು)\s*(?:is|of|:)?\s*\d/i,
    /\d+\s*(?:kg|kgs|kilo|kilos|litre|litres|liter|liters|packet|packets|pack|packs|piece|pieces|pcs|dozen|पैकेट|किलो|लीटर|నగ|కిలో|లీటర్|ప్యాకెట్|கிலோ|லிட்டர்|பாக்கெட்|ಕೆಜಿ|ಲೀಟರ್|ಪ್ಯಾಕೆಟ್)/i,
  ];
  const hits = fieldHits.filter((re) => re.test(rest)).length;
  if (!m) {
    // No add word: accept only a clear product definition with price, cost, and stock.
    const hasCost =     /(?:\bcost\b|\bcosting\b|\blagat\b|\blaagat\b|लागत|లాగత|கொள்முதல் விலை|ಖರೀದಿ ಬೆಲೆ)/iu.test(rest);
    if (!hasCost || hits < 3) return null;
  } else if (hits < 2) {
    return null;
  }
  const fields = parseProductSpeech(rest);
  if (!fields.name && !fields.category) return null;
  return fields;
}

export const AGENT_EXAMPLES = [
  'Bought 10 packets of Parle-G at 8 rupees',
  'Sold 2 kg of rice for 120 rupees',
  'Expense 450 rupees electricity',
  'Note: call the milk supplier on Monday',
  'Add Marigold Biscuit price 20 cost 15 stock 12',
  'Open settings and change dark mode to light mode',
  'खरीदे 10 पैकेट पारले-जी 8 रुपये',
  'Expense 450 रुपये बिजली',
];
