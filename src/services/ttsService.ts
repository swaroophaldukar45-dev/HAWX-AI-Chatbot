/**
 * Natural SpeechSynthesis helper for HAWX AI voice playback & continuous voice mode.
 * Ensures no overlapping audio and handles markdown cleanup for cleaner speech.
 */

export function isTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function cleanTextForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' Code snippet omitted for speech. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>]+/g, ' ')
    .replace(/\|/g, ', ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (!isTtsSupported()) return [];
  return window.speechSynthesis.getVoices();
}

function pickBestVoice(
  voices: SpeechSynthesisVoice[],
  langCode: string,
  preferredVoiceURI?: string
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  if (preferredVoiceURI) {
    const exact = voices.find((v) => v.voiceURI === preferredVoiceURI);
    if (exact) return exact;
  }

  const normalizedLang = langCode.toLowerCase();
  const baseLang = normalizedLang.split('-')[0];

  const matching = voices.filter((v) => v.lang.toLowerCase() === normalizedLang);
  const baseMatching =
    matching.length > 0
      ? matching
      : voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang));

  const pool = baseMatching.length > 0 ? baseMatching : voices;

  // Prefer natural / neural / Google / Microsoft online voices
  const preferredKeywords = ['natural', 'neural', 'google', 'aria', 'jenny', 'guy', 'samantha', 'daniel'];
  for (const kw of preferredKeywords) {
    const match = pool.find((v) => v.name.toLowerCase().includes(kw));
    if (match) return match;
  }

  return pool[0] || null;
}

export function stopSpeaking(): void {
  if (!isTtsSupported()) return;
  window.speechSynthesis.cancel();
}

export interface SpeakOptions {
  text: string;
  lang?: string;
  voiceURI?: string;
  rate?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (errMsg: string) => void;
}

export function speakText(options: SpeakOptions): void {
  if (!isTtsSupported()) {
    options.onError?.('Text-to-speech is not supported in this browser.');
    return;
  }

  const cleaned = cleanTextForSpeech(options.text);
  if (!cleaned) {
    options.onEnd?.();
    return;
  }

  // Stop any existing speech to avoid overlapping audio
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(cleaned);
  const lang = options.lang || 'en-US';
  utterance.lang = lang;
  utterance.rate = options.rate ?? 1.0;
  utterance.pitch = 1.0;

  const voices = getAvailableVoices();
  const bestVoice = pickBestVoice(voices, lang, options.voiceURI);
  if (bestVoice) {
    utterance.voice = bestVoice;
  }

  let finished = false;
  const complete = () => {
    if (finished) return;
    finished = true;
    options.onEnd?.();
  };

  utterance.onstart = () => {
    options.onStart?.();
  };
  utterance.onend = complete;
  utterance.onerror = (ev) => {
    if (ev.error === 'interrupted' || ev.error === 'canceled') {
      complete();
      return;
    }
    finished = true;
    options.onError?.(`Voice playback error: ${ev.error}`);
  };

  window.speechSynthesis.speak(utterance);
}
