import { LANGUAGES } from './languages';
import type { VoiceEngine } from './voice';

/**
 * Jarvis: understand orders that change app settings, not only open pages.
 * Works with English and Indian language words, for example:
 * "Open settings and change the dark mode to light mode"
 * "turn on dark mode", "change language to Hindi", "use Wispr Flow", "print products"
 */
export type JarvisAction =
  | { type: 'theme'; value: 'light' | 'dark' }
  | { type: 'language'; value: string }
  | { type: 'voiceEngine'; value: VoiceEngine }
  | { type: 'print' };

const DARK_TOKEN = /(?:\bdark\b|डार्क|డార్క్|டார்க்|ಡಾರ್ಕ್|డార్క్\s*మోడ్|डार्क\s*मोड)/giu;
const LIGHT_TOKEN = /(?:\blight\b|लाइट|हल्का|हल्की|लाइट\s*मोड|లైట్|லைட்|ಲೈಟ್|ಲೈಟ್\s*ಮೋಡ್)/giu;
const THEME_CONTEXT =
  /(?:mode|theme|appearance|डार्क|लाइट|डार्क\s*मोड|डार्क\s*थीम|డార్క్|டார்க்|ಡಾರ್ಕ್|turn|switch|change|make|set|enable|disable|करो|बदल|మార్చ|மாற்ற|ಬದಲಾಯಿಸ|ಮಾಡು)/iu;

function parseTheme(text: string): 'light' | 'dark' | null {
  const hasDark = /(?:\bdark\b|डार्क|డార్క్|டார்க்|ಡಾರ್ಕ್)/iu.test(text);
  const hasLight = /(?:\blight\b|लाइट|हल्का|हल्की|లైట్|லைட்|ಲೈಟ್)/iu.test(text);
  if (!hasDark && !hasLight) return null;
  if (!THEME_CONTEXT.test(text)) return null;

  // "Turn off dark mode" means light. "Turn off light mode" means dark.
  if (/(?:turn\s+off|switch\s+off|disable|remove|बंद\s*करो|बंद\s*कर|ఆఫ్\s*చేయి|ఆఫ్\s*செய்|ಆಫ್\s*ಮಾಡು)/iu.test(text)) {
    if (hasDark && !hasLight) return 'light';
    if (hasLight && !hasDark) return 'dark';
  }

  // "Change the dark mode to light mode": the last mode word is the target.
  let target: 'light' | 'dark' | null = null;
  let lastIndex = -1;
  for (const token of text.matchAll(DARK_TOKEN)) {
    if ((token.index ?? -1) > lastIndex) {
      lastIndex = token.index ?? -1;
      target = 'dark';
    }
  }
  for (const token of text.matchAll(LIGHT_TOKEN)) {
    if ((token.index ?? -1) > lastIndex) {
      lastIndex = token.index ?? -1;
      target = 'light';
    }
  }
  return target;
}

const LANG_WORD = /(?:language|भाषा|भाषा|భాష|மொழி|ಭಾಷೆ|display|translate)/iu;

function parseLanguage(text: string): string | null {
  const hasLangWord = LANG_WORD.test(text);
  // "Speak Hindi", "change to Telugu", "हिंदी में बदलो": no word "language" needed.
  const hasSwitch = /(?:speak|talk|reply|answer|change|switch|set|use|make|convert|बदल|करो|कीजिए|रखो|में|మార్చు|మార్చండి|మాట్లాడు|లో|மாற்று|பேசு|மாற்று|இல்|ಮಾತನಾಡು|ಬದಲಾಯಿಸು|ಮಾತನಾಡು)/iu.test(text);
  if (!hasLangWord && !hasSwitch) return null;
  if (/(?:dark|light|theme|मोड|mode)/iu.test(text) && !hasLangWord) return null;
  const lower = text.toLowerCase();
  let best: { code: string; index: number } | null = null;
  for (const l of LANGUAGES) {
    for (const key of [l.english.toLowerCase(), l.name.toLowerCase()]) {
      if (key.length < 3) continue;
      const idx = lower.lastIndexOf(key);
      if (idx >= 0 && (!best || idx > best.index)) best = { code: l.code, index: idx };
    }
  }
  return best?.code ?? null;
}

function parseVoiceEngine(text: string): VoiceEngine | null {
  const voiceContext = /(?:voice|engine|mic|speech|use|switch|change|set|enable|वॉइस|वॉयस|आवाज|వాయిస్|குரல்|ಧ್ವನಿ)/iu.test(text);
  if (!voiceContext) return null;
  if (/(?:\bai\b|\bwhisper\b|openai|gpt|llm|एआई|విస్పర్|ஏஐ)/iu.test(text)) return 'ai';
  if (/(?:wispr|विस्पर|విస్పర్|விஸ்பர்|ವಿಸ್ಪರ್)/iu.test(text)) return 'wispr';
  if (/(?:browser\s*(?:voice|mic|speech)?|chrome\s*(?:voice|mic|speech)?)/iu.test(text)) return 'browser';
  return null;
}

/** Read every setting command in one sentence. */
export function parseJarvisCommands(transcript: string): JarvisAction[] {
  const text = transcript.trim();
  if (!text) return [];
  const actions: JarvisAction[] = [];

  const theme = parseTheme(text);
  if (theme) actions.push({ type: 'theme', value: theme });

  const language = parseLanguage(text);
  if (language) actions.push({ type: 'language', value: language });

  const engine = parseVoiceEngine(text);
  if (engine) actions.push({ type: 'voiceEngine', value: engine });

  if (/(?:\bprint\b|printing|print out|प्रिंट|ప్రింట్|அச்சிடு|ಪ್ರಿಂಟ್)/iu.test(text)) {
    actions.push({ type: 'print' });
  }

  return actions;
}

/** Store details that can be changed by voice. */
export interface StoreSettingsPatch {
  name?: string;
  phone?: string;
  address?: string;
  deliveryEnabled?: boolean;
  deliveryFeeRupees?: number;
  lowStockThreshold?: number;
}

/** Take off spoken filler at the end of a value: "... store please save". */
function trimTail(v: string): string {
  let s = v
    .replace(/[.,!?;:"'।]+$/g, '')
    // "Sharma Kirana and delivery fee 25": the name stops before "and".
    .replace(/\s+and\s+(?=(?:set|change|update|delivery|phone|mobile|address|low\s*stock|turn|enable|disable)\b).*$/iu, '')
    .trim();
  for (let i = 0; i < 3; i += 1) {
    const next = s
      .replace(/\s+(?:please|now|save|save it|and save|karo|kar do|kijiye|करो|कर दो|रखो|बदलो|कीजिए|चाहिए)$/iu, '')
      .replace(/[.,!?;:"'।]+$/g, '')
      .trim();
    if (next === s) break;
    s = next;
  }
  return s;
}

const NAME_PATTERNS: RegExp[] = [
  /(?:change|set|update|make|keep|put)\s+(?:the\s+|my\s+)?(?:store|shop|dukaan|dukan)\s*(?:name|naam)\s*(?:to|as|is|=|:)?\s*(.+)$/iu,
  /^(?:store|shop|dukaan|dukan)\s*(?:name|naam)\s*(?:to|is|=|:)?\s*(.+)$/iu,
  /(?:दुकान|स्टोर)\s*(?:का\s*|की\s*)?नाम\s*(?:को|:)?\s*(.+)$/u,
  /(?:स్టోర్|దుకాణం|షాప్)\s*పేరు\s*(?:మార్చండి|మార్చు)?\s*:?\s*(.+)$/u,
  /(?:கடையின்|கடை)\s*பெயர்\s*:?\s*(.+)$/u,
  /(?:ಅಂಗಡಿಯ|ಅಂಗಡಿ)\s*ಹೆಸರು\s*:?\s*(.+)$/u,
];

const ADDRESS_PATTERNS: RegExp[] = [
  /(?:change|set|update)\s+(?:the\s+|my\s+)?(?:store\s+|shop\s+)?address\s*(?:to|as|is|=|:)?\s*(.+)$/iu,
  /^(?:store\s+|shop\s+)?address\s*(?:to|is|=|:)\s*(.+)$/iu,
  /(?:पता|पत्ता)\s*(?:बदलो|करो|सेट करो)?\s*(?:को|:)?\s*(.+)$/u,
  /(?:చిరునామా|முகவரி|ವಿಳಾಸ)\s*:?\s*(.+)$/u,
];

/**
 * Read store detail changes from one spoken sentence.
 * Examples: "change store name to Sharma Kirana", "delivery fee 30",
 * "turn off delivery", "low stock alert 5", "address 12 MG Road".
 */
export function parseStoreSettings(transcript: string): StoreSettingsPatch | null {
  const text = transcript.trim();
  if (!text) return null;
  const patch: StoreSettingsPatch = {};

  for (const re of NAME_PATTERNS) {
    const m = text.match(re);
    if (m) {
      const name = trimTail(m[1]);
      if (name && !/^(?:please|now)$/iu.test(name)) patch.name = name;
      break;
    }
  }

  for (const re of ADDRESS_PATTERNS) {
    const m = text.match(re);
    if (m) {
      const address = trimTail(m[1]);
      if (address) patch.address = address;
      break;
    }
  }

  const phoneM = text.match(
    /(?:phone|mobile|फोन|फ़ोन|मोबाइल|ఫోన్|தொலைபேசி|ಫೋನ್)[^\d+]{0,20}(\+?\d[\d\s-]{6,}\d)/iu,
  );
  if (phoneM) {
    const phone = phoneM[1].replace(/[^\d+]/g, '');
    if (phone.replace(/\D/g, '').length >= 7) patch.phone = phone;
  }

  if (/(?:delivery|डिलीवरी|డెలివరీ|டெலிவரி|ಡೆಲಿವರಿ)/iu.test(text)) {
    // A fee word or a number means the fee, not the on/off switch.
    if (!/(?:fee|charge|शुल्क|फीस|రుసుము|கட்டணம்|ಶುಲ್ಕ|\d)/iu.test(text)) {
      if (/(?:\bturn\s+on\b|\bswitch\s+on\b|\benable\b|\bstart\b|\bon\b|चालू|शुरू|ऑन|ఆన్|ஆன்|ಆನ್)/iu.test(text)) {
        patch.deliveryEnabled = true;
      } else if (/(?:\bturn\s+off\b|\bswitch\s+off\b|\bdisable\b|\bstop\b|\boff\b|बंद|ఆఫ్|ஆஃப்|ಆಫ್)/iu.test(text)) {
        patch.deliveryEnabled = false;
      }
    }
    const feeM = text.match(
      /(?:delivery|डिलीवरी|డెలివరీ|டெலிவரி|ಡೆಲಿವರಿ)[^\d]{0,25}(\d+(?:\.\d+)?)/iu,
    );
    if (feeM) {
      const fee = Number(feeM[1]);
      if (Number.isFinite(fee) && fee >= 0) patch.deliveryFeeRupees = fee;
    }
  }

  const lowM = text.match(
    /(?:low[\s-]*stock(?:\s*(?:alert|threshold|limit))?|कम\s*स्टॉक(?:\s*(?:चेतावनी|सीमा))?|తక్కువ\s*స్టాక్(?:\s*హెచ్చరిక)?|குறைந்த\s*சரக்கு(?:\s*எச்சரிக்கை)?|ಕಡಿಮೆ\s*ದಾಸ್ತಾನು(?:\s*ಎಚ್ಚರಿಕೆ)?)[^\d]{0,20}(\d+)/iu,
  );
  if (lowM) {
    const n = Number(lowM[1]);
    if (Number.isFinite(n) && n >= 0) patch.lowStockThreshold = n;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

export function mentionsSettings(text: string): boolean {
  return /(?:settings?|सेटिंग|सेटिंग्स|సెట్టింగ్|அமைப்புகள்|ಸೆಟ್ಟಿಂಗ್ಸ್)/iu.test(text);
}

export type VoiceControl = 'stop' | 'confirm' | 'cancel';

/** "Start listening" and the same words in Indian languages. It can sit inside a longer sentence. */
const START_PHRASE =
  /(?:^|\s)(?:start\s+listening|start\s+listen|start\s+voice|start\s+the\s+voice|start\s+voice\s+input|start\s+mic|start\s+the\s+mic|start\s+microphone|voice\s+on|voice\s+input\s+on|turn\s+on\s+voice|turn\s+on\s+the\s+voice|turn\s+on\s+voice\s+input|turn\s+on\s+listening|turn\s+on\s+the\s+mic|turn\s+on\s+mic|mic\s+on|listen\s+to\s+me|listen\s+again|listen\s+now|listen|resume\s+listening|resume|wake\s+up|sunna\s+shuru\s+karo|sunna\s+shuru|sunna\s+chalu\s+karo|suno|sunai\s+do|awaaz\s+chalu\s+karo|aawaz\s+chalu\s+karo|awaaz\s+on|voice\s+chalu\s+karo|mic\s+chalu\s+karo|wapas\s+suno|सुनना\s+शुरू\s+करो|सुनना\s+शुरू|सुनो|सुनाई\s+दो|आवाज\s+चालू\s+करो|आवाज़\s+चालू\s+करो|वॉइस\s+चालू\s+करो|वॉयस\s+चालू\s+करो|माइक\s+चालू\s+करो|वापस\s+सुनो|स्टार्ट\s+लिसनिंग(?:\s+करो)?|స్టార్ట్\s+లిసెనింగ్|ஸ்டார்ட்\s+லிசனிங்|ಸ್ಟಾರ್ಟ್\s+ಲಿಸನಿಂಗ್|వినడం\s+ప్రారంభించు|వినండి|వినిపించు|వాయిస్\s+ఆన్|మైక్\s+ఆన్|மறுபடியும்\s+கேள்|கேட்க\s+தொடங்கு|கேள்|வாய்ஸ்\s+ஆன்|மைக்\s+ஆன்|ಕೇಳಲು\s+ಪ್ರಾರಂಭಿಸು|ಮತ್ತೆ\s+ಕೇಳು|ಕೇಳು|ವಾಯ್ಸ್\s+ಆನ್|ಮೈಕ್\s+ಆನ್)(?=\s|$)/iu;

/** True when the spoken words ask the app to listen. Extra words around it are ok. */
export function parseStartListening(transcript: string): boolean {
  const text = transcript
    .toLowerCase()
    .replace(/[.,!?;:"'()।]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return false;
  return START_PHRASE.test(text);
}

const STOP_COMMAND =
  /^(?:stop|stop listening|stop voice|stop the voice|stop mic|stop the mic|stop microphone|stop the microphone|voice off|voice input off|turn off voice|turn off the voice|turn off voice input|turn off listening|turn off the mic|turn off mic|mic off|mute|mute mic|mute voice|close voice|exit voice|band karo|sunna band karo|sunna band|voice band karo|voice band|mic band karo|mic band|awaaz band|awaaz band karo|aawaz band|aawaz band karo|ruko|सुनना बंद करो|सुनना बंद|आवाज बंद करो|आवाज बंद|वॉइस बंद करो|वॉइस बंद|वॉयस बंद करो|वॉयस बंद|माइक बंद करो|माइक बंद|रुको|ఆపు|ఆపండి|వినడం ఆపు|వాయిస్ ఆఫ్|మైక్ ఆఫ్|நிறுத்து|நிறுத்துங்கள்|கேட்பதை நிறுத்து|வாய்ஸ் ஆஃப்|ನಿಲ್ಲಿಸು|ಕೇಳುವುದನ್ನು ನಿಲ್ಲಿಸು|ವಾಯ್ಸ್ ಆಫ್)$/iu;

// Small helper words that can sit next to a yes/no word: "to confirm", "save karo", "please save it".
const CONFIRM_WORDS = new Set([
  'yes', 'yeah', 'yep', 'ya', 'haan', 'han', 'ha', 'haa', 'ok', 'okay', 'confirm', 'confirmed', 'save',
  'correct', 'done', 'sahi', 'pakka', 'हाँ', 'हां', 'सही', 'पक्का', 'అవును', 'సరే', 'ஆம்', 'சரி', 'ಹೌದು', 'ಸರಿ',
  'yes', 'save', 'confirm',
  'it', 'that', 'this', 'the', 'and', 'just', 'go', 'ahead', 'to', 'please', 'now', 'ji', 'draft', 'form', 'entry', 'bill', 'theek', 'thik', 'hai',
  'karo', 'kardo', 'kar', 'do', 'de', 'denge', 'chey', 'cheyyi', 'cheyandi', 'madu', 'maadu', 'pannu', 'ko', 'la', 'nu',
  'है', 'ठीक', 'करो', 'कर', 'दो', 'जी', 'कीजिए', 'करदो', 'हे', 'करा',
  // Confirm and save words written in Indian scripts.
  'सेव', 'कन्फर्म', 'कन्फ़र्म', 'సేవ్', 'కన్ఫర్మ్', 'சேவ்', 'உறுதி', 'உறுதிப்படுத்து', 'ಸೇವ್', 'ದೃಢೀಕರಿಸು',
  // "save cheyandi" and the same verb words in Indian scripts.
  'చేయి', 'చేయండి', 'చేసి', 'செய்', 'செய்யுங்கள்', 'செய்து', 'ಮಾಡಿ', 'ಮಾಡು',
]);

const CANCEL_WORDS = new Set([
  'no', 'nope', 'nahi', 'nahin', 'nai', 'cancel', 'discard', 'delete', 'remove', 'mat', 'radd',
  "don't", 'dont', 'not', 'नहीं', 'नही', 'रद्द', 'मत', 'वद्दु', 'వద్దు', 'క్యాన్సిల్', 'வேண்டாம்', 'ரத்து', 'ಬೇಡ', 'ರದ್ದು',
  'it', 'that', 'this', 'the', 'and', 'just', 'to', 'please', 'now', 'ji', 'save', 'draft', 'form', 'entry', 'bill',
  'karo', 'kardo', 'kar', 'do', 'mat', 'chey', 'cheyyi', 'cheyandi', 'madu', 'maadu', 'pannu', 'ko', 'la', 'nu',
  'करो', 'कर', 'दो', 'जी', 'कीजिए', 'करदो', 'हे', 'करा',
  'చేయి', 'చేయండి', 'చేసి', 'செய்', 'செய்யுங்கள்', 'செய்து', 'ಮಾಡಿ', 'ಮಾಡು',
]);

/** True when every word is a control word and at least one is a real yes/no word. */
function isControlPhrase(words: string[], set: Set<string>, strong: string[]): boolean {
  if (words.length === 0 || words.length > 6) return false;
  if (!words.every((w) => set.has(w))) return false;
  return words.some((w) => strong.includes(w));
}

/**
 * Short voice control words. "Stop listening" turns the voice mode off.
 * "Confirm" and "Cancel" finish the draft on the screen.
 */
export function parseVoiceControl(transcript: string): VoiceControl | null {
  const text = transcript
    .toLowerCase()
    .replace(/[’]/g, "'")
    // "don't save" -> "do not save", so the no-word is easy to read.
    .replace(/n't\b/g, ' not')
    .replace(/[.,!?;:"'()।]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  const core = text
    .replace(/^(?:please|now)\s+/, '')
    .replace(/\s+(?:please|now|karo|kar do|kijiye)$/, '')
    .trim();
  if (STOP_COMMAND.test(core)) return 'stop';
  const words = core.split(' ');
  if (isControlPhrase(words, CONFIRM_WORDS, ['yes', 'yeah', 'yep', 'ya', 'haan', 'han', 'ha', 'haa', 'ok', 'okay', 'confirm', 'confirmed', 'save', 'correct', 'done', 'sahi', 'pakka', 'हाँ', 'हां', 'सही', 'पक्का', 'అవును', 'సరే', 'ஆம்', 'சரி', 'ಹೌದು', 'ಸರಿ', 'सेव', 'कन्फर्म', 'कन्फ़र्म', 'సేవ్', 'కన్ఫర్మ్', 'சேவ்', 'உறுதி', 'உறுதிப்படுத்து', 'ಸೇವ್', 'ದೃಢೀಕರಿಸು'])) return 'confirm';
  if (isControlPhrase(words, CANCEL_WORDS, ['no', 'nope', 'nahi', 'nahin', 'nai', 'cancel', 'discard', 'delete', 'remove', 'mat', 'radd', "don't", 'dont', 'not', 'नहीं', 'नही', 'रद्द', 'मत', 'వద్దు', 'క్యాన్సిల్', 'வேண்டாம்', 'ரத்து', 'ಬೇಡ', 'ರದ್ದು'])) return 'cancel';
  return null;
}
