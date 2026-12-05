export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

export type ThemeMode = 'dark' | 'light';

export type AiProviderChoice = 'auto' | 'groq' | 'gemini';

export interface AttachmentItem {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  extension: string;
  kind: 'image' | 'pdf' | 'document' | 'spreadsheet' | 'presentation' | 'text';
  inlineDataBase64?: string;
  extractedText?: string;
  extractionNote?: string;
  /** Local object URL or data URL for rendering image preview in chat */
  previewUrl?: string;
}

export interface GroundingSource {
  title: string;
  url: string;
  domain: string;
}

export interface GroundingInfo {
  searched: boolean;
  webSearchQueries: string[];
  sources: GroundingSource[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  attachments?: AttachmentItem[];
  grounding?: GroundingInfo;
  isError?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  pinned: boolean;
  saved: boolean;
  isProject: boolean;
  /** Tracks whether user explicitly toggled project status so auto-detection won't override */
  projectManualOverride?: boolean;
}

export interface AppSettings {
  theme: ThemeMode;
  provider: AiProviderChoice;
  language: string; // 'auto' or language name like 'English', 'Spanish', etc.
  speechLang: string; // BCP-47 code like 'en-US'
  ttsVoiceURI: string; // '' for automatic natural selection
  ttsRate: number; // 0.8 - 1.5
  webSearchEnabled: boolean;
  autoReadVoiceReplies: boolean;
}

export interface ServerHealth {
  status: string;
  app: string;
  activeProvider: 'groq' | 'gemini' | 'none';
  aiConfigured: boolean;
  groqConfigured: boolean;
  geminiConfigured: boolean;
  model: string;
  groqModel: string;
  geminiModel: string;
  features: {
    webSearchGrounding: boolean;
    multimodalFiles: boolean;
    shareLinks: boolean;
  };
  serverTime: string;
}
