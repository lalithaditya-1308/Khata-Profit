export interface LanguageInfo {
  code: string;
  name: string;
  english: string;
  locale: string;
  /** true when the app has UI text in this language. Others fall back to English text. */
  ui: boolean;
}

/** UI languages first, then more voice languages. Used by the language picker and by voice. */
export const LANGUAGES: LanguageInfo[] = [
  { code: 'en', name: 'English', english: 'English', locale: 'en-IN', ui: true },
  { code: 'hi', name: 'हिंदी', english: 'Hindi', locale: 'hi-IN', ui: true },
  { code: 'mr', name: 'मराठी', english: 'Marathi', locale: 'mr-IN', ui: true },
  { code: 'te', name: 'తెలుగు', english: 'Telugu', locale: 'te-IN', ui: true },
  { code: 'ta', name: 'தமிழ்', english: 'Tamil', locale: 'ta-IN', ui: true },
  { code: 'kn', name: 'ಕನ್ನಡ', english: 'Kannada', locale: 'kn-IN', ui: true },
  { code: 'bn', name: 'বাংলা', english: 'Bengali', locale: 'bn-IN', ui: true },
  { code: 'gu', name: 'ગુજરાતી', english: 'Gujarati', locale: 'gu-IN', ui: true },
  { code: 'pa', name: 'ਪੰਜਾਬੀ', english: 'Punjabi', locale: 'pa-IN', ui: true },
  { code: 'ml', name: 'മലയാളം', english: 'Malayalam', locale: 'ml-IN', ui: true },
  { code: 'ur', name: 'اردو', english: 'Urdu', locale: 'ur-IN', ui: true },
  { code: 'es', name: 'Español', english: 'Spanish', locale: 'es-ES', ui: true },
  { code: 'fr', name: 'Français', english: 'French', locale: 'fr-FR', ui: true },
  { code: 'de', name: 'Deutsch', english: 'German', locale: 'de-DE', ui: true },
  { code: 'ar', name: 'العربية', english: 'Arabic', locale: 'ar-SA', ui: true },
  { code: 'id', name: 'Bahasa Indonesia', english: 'Indonesian', locale: 'id-ID', ui: true },
  { code: 'zh', name: '中文', english: 'Chinese', locale: 'zh-CN', ui: true },
  { code: 'ja', name: '日本語', english: 'Japanese', locale: 'ja-JP', ui: true },
  { code: 'ne', name: 'नेपाली', english: 'Nepali', locale: 'ne-NP', ui: false },
  { code: 'or', name: 'ଓଡ଼ିଆ', english: 'Odia', locale: 'or-IN', ui: false },
  { code: 'as', name: 'অসমীয়া', english: 'Assamese', locale: 'as-IN', ui: false },
  { code: 'si', name: 'සිංහල', english: 'Sinhala', locale: 'si-LK', ui: false },
  { code: 'pt', name: 'Português', english: 'Portuguese', locale: 'pt-BR', ui: false },
  { code: 'it', name: 'Italiano', english: 'Italian', locale: 'it-IT', ui: false },
  { code: 'nl', name: 'Nederlands', english: 'Dutch', locale: 'nl-NL', ui: false },
  { code: 'pl', name: 'Polski', english: 'Polish', locale: 'pl-PL', ui: false },
  { code: 'ru', name: 'Русский', english: 'Russian', locale: 'ru-RU', ui: false },
  { code: 'uk', name: 'Українська', english: 'Ukrainian', locale: 'uk-UA', ui: false },
  { code: 'tr', name: 'Türkçe', english: 'Turkish', locale: 'tr-TR', ui: false },
  { code: 'ko', name: '한국어', english: 'Korean', locale: 'ko-KR', ui: false },
  { code: 'vi', name: 'Tiếng Việt', english: 'Vietnamese', locale: 'vi-VN', ui: false },
  { code: 'th', name: 'ไทย', english: 'Thai', locale: 'th-TH', ui: false },
  { code: 'ms', name: 'Bahasa Melayu', english: 'Malay', locale: 'ms-MY', ui: false },
  { code: 'fa', name: 'فارسی', english: 'Persian', locale: 'fa-IR', ui: false },
  { code: 'sw', name: 'Kiswahili', english: 'Swahili', locale: 'sw-KE', ui: false },
  { code: 'he', name: 'עברית', english: 'Hebrew', locale: 'he-IL', ui: false },
];

export const UI_LANGUAGES: LanguageInfo[] = LANGUAGES.filter((l) => l.ui);

/** Languages for voice input. All of them, with UI languages first. */
export const VOICE_LANGUAGES: LanguageInfo[] = LANGUAGES;

export function localeFor(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.locale ?? 'en-IN';
}

export function languageName(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.name ?? code;
}
