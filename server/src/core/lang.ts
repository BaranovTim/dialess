// Language codes the app offers on screen 01. The AI always speaks Lithuanian on the call.
export const LANGUAGES: Record<string, string> = {
  en: 'English',
  lt: 'Lithuanian',
  uk: 'Ukrainian',
  ru: 'Russian',
  pl: 'Polish',
  be: 'Belarusian',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  it: 'Italian',
  pt: 'Portuguese',
  tr: 'Turkish',
  ar: 'Arabic',
  hi: 'Hindi',
  ur: 'Urdu',
  bn: 'Bengali',
  zh: 'Chinese (Simplified)',
  ja: 'Japanese',
  ko: 'Korean',
  vi: 'Vietnamese',
  fil: 'Filipino',
  uz: 'Uzbek',
  kk: 'Kazakh',
  ka: 'Georgian',
  az: 'Azerbaijani',
  lv: 'Latvian',
  et: 'Estonian',
  yo: 'Yoruba',
  ig: 'Igbo',
  ha: 'Hausa',
};

export function languageName(code: string | null | undefined): string {
  if (!code) return 'English';
  return LANGUAGES[code] || LANGUAGES[code.split('-')[0]!] || code;
}
