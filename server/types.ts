export interface ProcessedAttachment {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  extension: string;
  kind: 'image' | 'pdf' | 'document' | 'spreadsheet' | 'presentation' | 'text';
  /** Base64 payload for images (both Groq Vision & Gemini) and PDFs (Gemini) */
  inlineDataBase64?: string;
  /** Extracted text/markdown for PDF, DOCX, XLSX, CSV, PPTX, TXT */
  extractedText?: string;
  /** Short human-readable summary of extraction */
  extractionNote?: string;
}

export interface ChatMessagePayload {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  attachments?: ProcessedAttachment[];
}

export interface GroundingSource {
  title: string;
  url: string;
  domain: string;
  publishedDate?: string;
}

export interface GroundingMetadataPayload {
  searched: boolean;
  webSearchQueries: string[];
  sources: GroundingSource[];
}

export type AiProviderChoice = 'auto' | 'groq' | 'gemini';

export interface ChatRequestBody {
  messages: ChatMessagePayload[];
  language?: string;
  temporary?: boolean;
  voiceMode?: boolean;
  enableWebSearch?: boolean;
  provider?: AiProviderChoice;
}

export interface SharedMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  sources?: GroundingSource[];
}

export interface SharedConversationRecord {
  id: string;
  title: string;
  createdAt: number;
  messages: SharedMessage[];
}
