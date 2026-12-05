export interface LanguageOption {
  id: string;
  label: string;
  nativeName: string;
  speechCode: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { id: 'auto', label: 'Auto-detect', nativeName: 'Match user language', speechCode: 'en-US' },
  { id: 'English', label: 'English', nativeName: 'English', speechCode: 'en-US' },
  { id: 'Spanish', label: 'Spanish', nativeName: 'Español', speechCode: 'es-ES' },
  { id: 'French', label: 'French', nativeName: 'Français', speechCode: 'fr-FR' },
  { id: 'German', label: 'German', nativeName: 'Deutsch', speechCode: 'de-DE' },
  { id: 'Hindi', label: 'Hindi', nativeName: 'हिन्दी', speechCode: 'hi-IN' },
  { id: 'Portuguese', label: 'Portuguese', nativeName: 'Português', speechCode: 'pt-BR' },
  { id: 'Japanese', label: 'Japanese', nativeName: '日本語', speechCode: 'ja-JP' },
  { id: 'Chinese (Simplified)', label: 'Chinese', nativeName: '中文', speechCode: 'zh-CN' },
  { id: 'Korean', label: 'Korean', nativeName: '한국어', speechCode: 'ko-KR' },
  { id: 'Arabic', label: 'Arabic', nativeName: 'العربية', speechCode: 'ar-SA' },
  { id: 'Italian', label: 'Italian', nativeName: 'Italiano', speechCode: 'it-IT' },
];

export function getSpeechCodeForLanguage(languageId: string, customSpeechLang?: string): string {
  if (languageId === 'auto') {
    return customSpeechLang || (typeof navigator !== 'undefined' ? navigator.language : 'en-US') || 'en-US';
  }
  const found = SUPPORTED_LANGUAGES.find((l) => l.id === languageId);
  return found?.speechCode || 'en-US';
}
