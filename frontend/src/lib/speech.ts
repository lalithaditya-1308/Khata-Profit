export type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: any) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: any) => void) | null;
};

export function getSpeechRecognition(): (new () => SpeechRec) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition as new () => SpeechRec) || (w.webkitSpeechRecognition as new () => SpeechRec) || null;
}

/** Read the best text from a speech result event. confidence is 0 when the browser does not give one. */
export function readSpeechEvent(event: any): { finalText: string; interim: string; confidence: number } {
  let finalText = '';
  let interim = '';
  let confidence = 0;
  for (let i = 0; i < event.results.length; i += 1) {
    const res = event.results[i];
    let best = res[0];
    for (let j = 1; j < res.length; j += 1) {
      if ((res[j]?.confidence ?? 0) > (best?.confidence ?? 0)) best = res[j];
    }
    const piece = best?.transcript ?? '';
    if (res.isFinal) {
      finalText += ` ${piece}`;
      const c = Number(best?.confidence ?? 0);
      if (Number.isFinite(c) && c > 0) confidence = Math.max(confidence, c);
    } else {
      interim += ` ${piece}`;
    }
  }
  return { finalText: finalText.trim(), interim: interim.trim(), confidence };
}

/** Small sounds and filler words that are never a shop order. */
const FILLER_WORDS = new Set([
  'uh', 'uhh', 'uhm', 'um', 'umm', 'hmm', 'hm', 'mm', 'mmm', 'ah', 'ahh', 'oh', 'o', 'eh',
  'a', 'an', 'the', 'and', 'so', 'like', 'huh', 'hah', 'ho', 'hai', 'hain', 'to', 'ki', 'ke', 'ka',
  'है', 'हैं', 'तो', 'कि', 'का', 'के', 'की',
]);

/** Greetings and throat sounds that are speech, but not an order. */
const NON_ORDER = new Set([
  'hello', 'hi', 'hey', 'bye', 'goodbye', 'thanks', 'thank', 'good', 'morning', 'evening', 'night',
  'thank you', 'good morning', 'good night', 'good evening', 'how are you', 'ok',
]);

/** True for empty text, filler sounds, or a very short noise piece. */
export function isNoiseSpeech(raw: string): boolean {
  const text = raw
    .replace(/[.,!?;:"'()।\-…]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!text) return true;
  if (NON_ORDER.has(text)) return true;
  const words = text.split(' ');
  // Every word is a filler or one letter: this is a cough or background talk.
  if (words.every((w) => FILLER_WORDS.has(w) || w.length <= 1)) return true;
  // A word-said-five-times loop from the speech engine is not an order.
  let run = 1;
  for (let i = 1; i < words.length; i += 1) {
    run = words[i] === words[i - 1] ? run + 1 : 1;
    if (run >= 5) return true;
  }
  return false;
}

/** True when the words are a clear enough order. One word is ok only for control words. */
export function isMeaningfulOrder(raw: string): boolean {
  if (isNoiseSpeech(raw)) return false;
  const words = raw.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return true;
  const one = (words[0] ?? '').toLowerCase();
  return /^(?:confirm|yes|no|stop|cancel|save|print|note|done|ok|okay|haan|han|ha|nahi|nahin|sahi|pakka|ruko|sari|avunu|seri|aama|houdu|bhi)$/iu.test(
    one,
  );
}
