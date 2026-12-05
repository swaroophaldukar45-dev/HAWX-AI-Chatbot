import type { AppSettings, Conversation } from '../types/chat';

const CONVERSATIONS_KEY = 'hawx_conversations_v1';
const SETTINGS_KEY = 'hawx_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  provider: 'auto',
  language: 'auto',
  speechLang: 'en-US',
  ttsVoiceURI: '',
  ttsRate: 1.0,
  webSearchEnabled: true,
  autoReadVoiceReplies: false,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      ttsRate:
        typeof parsed.ttsRate === 'number' && parsed.ttsRate >= 0.6 && parsed.ttsRate <= 1.8
          ? parsed.ttsRate
          : 1.0,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    document.documentElement.setAttribute('data-theme', settings.theme);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function stripTransientDataForStorage(conversations: Conversation[]): Conversation[] {
  return conversations.map((conv) => ({
    ...conv,
    messages: conv.messages.map((msg) => ({
      ...msg,
      attachments: msg.attachments?.map((att) => {
        // Keep lightweight metadata & extractedText (capped), strip huge raw base64/blob URLs if near quota
        const keepInline =
          att.inlineDataBase64 && att.inlineDataBase64.length < 350000
            ? att.inlineDataBase64
            : undefined;
        return {
          ...att,
          previewUrl:
            att.kind === 'image' && keepInline
              ? `data:${att.mimeType};base64,${keepInline}`
              : undefined,
          inlineDataBase64: keepInline,
          extractedText: att.extractedText?.slice(0, 12000),
        };
      }),
    })),
  }));
}

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is Conversation =>
        Boolean(c) && typeof c.id === 'string' && Array.isArray(c.messages)
    );
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  try {
    const sanitized = stripTransientDataForStorage(conversations);
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(sanitized));
  } catch {
    // Fallback if storage quota is tight: strip inlineDataBase64 completely
    try {
      const compact = conversations.map((c) => ({
        ...c,
        messages: c.messages.map((m) => ({
          ...m,
          attachments: m.attachments?.map((a) => ({
            ...a,
            inlineDataBase64: undefined,
            previewUrl: undefined,
            extractedText: a.extractedText?.slice(0, 4000),
          })),
        })),
      }));
      localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(compact));
    } catch {
      // Ignore if browser storage is unavailable
    }
  }
}

export function clearAllStoredConversations(): void {
  try {
    localStorage.removeItem(CONVERSATIONS_KEY);
  } catch {
    // Ignore
  }
}
