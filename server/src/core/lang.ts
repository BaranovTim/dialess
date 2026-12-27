// Language codes the app offers: the language the user reads, and the language the AI speaks on the call.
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

/** Languages the voice agent can speak on a call (a subset the voice models handle well). */
export const CALL_LANGUAGES = ['lt', 'en', 'lv', 'et', 'pl', 'uk', 'ru', 'de', 'fr', 'es', 'it', 'pt', 'tr', 'ar', 'hi', 'zh', 'ja', 'ko', 'vi'];

/** Country calling code → the language businesses there usually answer in. Longest prefix wins. */
const COUNTRY_LANG: Array<[string, string]> = [
  ['+370', 'lt'], ['+371', 'lv'], ['+372', 'et'], ['+380', 'uk'], ['+375', 'ru'], ['+373', 'ru'], ['+48', 'pl'], ['+49', 'de'], ['+43', 'de'], ['+41', 'de'],
  ['+33', 'fr'], ['+32', 'fr'], ['+34', 'es'], ['+52', 'es'], ['+54', 'es'], ['+39', 'it'], ['+351', 'pt'], ['+55', 'pt'], ['+90', 'tr'],
  ['+44', 'en'], ['+353', 'en'], ['+1', 'en'], ['+61', 'en'], ['+64', 'en'], ['+91', 'hi'], ['+86', 'zh'], ['+81', 'ja'], ['+82', 'ko'],
  ['+84', 'vi'], ['+971', 'ar'], ['+966', 'ar'], ['+20', 'ar'],
];

export function languageForNumber(e164: string | null | undefined): string | null {
  const n = String(e164 || '');
  let best: [string, string] | null = null;
  for (const pair of COUNTRY_LANG) if (n.startsWith(pair[0]) && (!best || pair[0].length > best[0].length)) best = pair;
  return best ? best[1] : null;
}

/**
 * The call language: an explicit choice wins; 'auto' (or nothing) follows the number's country;
 * Lithuanian when nothing else is known. Only languages the agent can speak are returned.
 */
export function pickCallLanguage(choice: string | null | undefined, e164: string | null | undefined): string {
  const c = String(choice || 'auto');
  if (c !== 'auto' && CALL_LANGUAGES.includes(c)) return c;
  const byNumber = languageForNumber(e164);
  return byNumber && CALL_LANGUAGES.includes(byNumber) ? byNumber : 'lt';
}

/**
 * The fixed first sentence: says it is an AI, who it calls for, and that the call is transcribed
 * (GDPR notice). Written by people, not generated, so the disclosure can never be skipped.
 * {name} is replaced with the user's name (in Lithuanian: the genitive form).
 */
const DISCLOSURE: Record<string, string> = {
  lt: 'Laba diena! Aš esu dirbtinio intelekto asistentas, skambinu {name} vardu. Pokalbis užrašomas tekstu, garsas neįrašomas.',
  en: "Hello! I'm an AI assistant calling on behalf of {name}. The call is transcribed to text; the audio is not recorded.",
  lv: 'Labdien! Es esmu mākslīgā intelekta asistents un zvanu {name} vārdā. Saruna tiek pierakstīta tekstā, audio netiek ierakstīts.',
  et: 'Tere! Olen tehisintellekti assistent ja helistan {name} nimel. Kõne kirjutatakse tekstiks, heli ei salvestata.',
  pl: 'Dzień dobry! Jestem asystentem AI i dzwonię w imieniu {name}. Rozmowa jest zapisywana jako tekst, dźwięk nie jest nagrywany.',
  uk: 'Добрий день! Я асистент зі штучним інтелектом і телефоную від імені {name}. Розмова записується текстом, звук не записується.',
  ru: 'Здравствуйте! Я ассистент с искусственным интеллектом и звоню от имени {name}. Разговор записывается текстом, звук не записывается.',
  de: 'Guten Tag! Ich bin ein KI-Assistent und rufe im Auftrag von {name} an. Das Gespräch wird als Text mitgeschrieben, der Ton wird nicht aufgezeichnet.',
  fr: "Bonjour ! Je suis un assistant IA et j'appelle de la part de {name}. L'appel est transcrit en texte, le son n'est pas enregistré.",
  es: 'Buenos días. Soy un asistente de inteligencia artificial y llamo en nombre de {name}. La llamada se transcribe a texto; el audio no se graba.',
  it: "Buongiorno! Sono un assistente di intelligenza artificiale e chiamo per conto di {name}. La chiamata viene trascritta, l'audio non viene registrato.",
  pt: 'Bom dia! Sou um assistente de inteligência artificial e ligo em nome de {name}. A chamada é transcrita em texto; o áudio não é gravado.',
  tr: 'İyi günler! Ben bir yapay zekâ asistanıyım ve {name} adına arıyorum. Görüşme metne dökülüyor, ses kaydedilmiyor.',
};

export function disclosureLine(lang: string, name: string): string {
  return (DISCLOSURE[lang] || DISCLOSURE.en!).replace('{name}', name);
}

// Said to the business when the user ends the call from the app (Twilio <Say>, then hang up).
const USER_ENDED: Record<string, string> = {
  lt: '{name} baigė pokalbį. Ačiū, viso gero!',
  en: '{name} has ended the call. Thank you, goodbye!',
  lv: '{name} beidza sarunu. Paldies, uz redzēšanos!',
  et: '{name} lõpetas kõne. Aitäh, head aega!',
  pl: '{name} zakończył rozmowę. Dziękuję, do widzenia!',
  uk: '{name} завершив розмову. Дякую, до побачення!',
  ru: '{name} завершил разговор. Спасибо, до свидания!',
  de: '{name} hat das Gespräch beendet. Vielen Dank, auf Wiederhören!',
  fr: '{name} a mis fin à l’appel. Merci, au revoir !',
  es: '{name} ha terminado la llamada. Gracias, ¡adiós!',
  it: '{name} ha chiuso la chiamata. Grazie, arrivederci!',
  pt: '{name} terminou a chamada. Obrigado, adeus!',
  tr: '{name} görüşmeyi sonlandırdı. Teşekkürler, iyi günler!',
};
export function userEndedLine(lang: string, name: string): string {
  return (USER_ENDED[lang] || USER_ENDED.en!).replace('{name}', name);
}

// Said to the business when the AI voice could not connect, before hanging up.
const TECH_ERROR: Record<string, string> = {
  lt: 'Atsiprašome, įvyko techninė klaida. Viso gero.',
  en: 'Sorry, there was a technical problem. Goodbye.',
  lv: 'Atvainojiet, radās tehniska kļūda. Uz redzēšanos.',
  et: 'Vabandust, tekkis tehniline viga. Head aega.',
  pl: 'Przepraszamy, wystąpił problem techniczny. Do widzenia.',
  uk: 'Вибачте, сталася технічна помилка. До побачення.',
  ru: 'Извините, произошла техническая ошибка. До свидания.',
  de: 'Entschuldigung, es gab ein technisches Problem. Auf Wiederhören.',
  fr: 'Désolé, un problème technique est survenu. Au revoir.',
  es: 'Lo sentimos, ha habido un problema técnico. Adiós.',
  it: 'Ci scusiamo, si è verificato un problema tecnico. Arrivederci.',
  pt: 'Desculpe, ocorreu um problema técnico. Adeus.',
  tr: 'Üzgünüz, teknik bir sorun oluştu. İyi günler.',
};
export function techErrorLine(lang: string): string {
  return TECH_ERROR[lang] || TECH_ERROR.en!;
}

// The AI's first words when it comes back after the user spoke directly: no new introduction.
const BACK: Record<string, string> = {
  lt: 'Aš vėl čia. Kuo galiu padėti toliau?',
  en: "I'm back on the line. Where were we?",
  lv: 'Es atkal esmu šeit. Kur mēs palikām?',
  et: 'Olen jälle siin. Kus me pooleli jäime?',
  pl: 'Jestem z powrotem. Na czym skończyliśmy?',
  uk: 'Я знову на зв’язку. На чому ми зупинилися?',
  ru: 'Я снова на связи. На чём мы остановились?',
  de: 'Ich bin wieder da. Wo waren wir stehen geblieben?',
  fr: 'Je suis de retour. Où en étions-nous ?',
  es: 'Ya estoy de vuelta. ¿Dónde nos quedamos?',
  it: 'Eccomi di nuovo. Dove eravamo rimasti?',
  pt: 'Estou de volta. Onde é que ficámos?',
  tr: 'Tekrar buradayım. Nerede kalmıştık?',
};
export function backLine(lang: string): string {
  return BACK[lang] || BACK.en!;
}
