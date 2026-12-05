import type {
  AttachmentItem,
  ChatMessage,
  GroundingInfo,
  ServerHealth,
} from '../types/chat';

export async function fetchServerHealth(): Promise<ServerHealth> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('HAWX backend server is unreachable.');
  }
  return res.json();
}

export async function uploadFilesToServer(files: File[]): Promise<AttachmentItem[]> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }

  const res = await fetch('/api/upload', {
    method: 'POST',
    body: formData,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `File upload failed (${res.status}).`);
  }

  const uploaded: AttachmentItem[] = data.attachments || [];
  // Attach local previewUrl for images
  return uploaded.map((att) => {
    if (att.kind === 'image' && att.inlineDataBase64) {
      return {
        ...att,
        previewUrl: `data:${att.mimeType};base64,${att.inlineDataBase64}`,
      };
    }
    return att;
  });
}

export interface StreamChatParams {
  messages: ChatMessage[];
  language: string;
  temporary: boolean;
  voiceMode?: boolean;
  enableWebSearch: boolean;
  provider?: 'auto' | 'groq' | 'gemini';
  signal?: AbortSignal;
  onChunk: (deltaText: string) => void;
  onGrounding: (grounding: GroundingInfo) => void;
}

export async function streamChatWithHawx(
  params: StreamChatParams
): Promise<{ fullText: string; grounding: GroundingInfo }> {
  const payloadMessages = params.messages.map((m) => ({
    id: m.id,
    role: m.role,
    content: m.content,
    timestamp: m.timestamp,
    attachments: m.attachments?.map((a) => ({
      id: a.id,
      name: a.name,
      size: a.size,
      mimeType: a.mimeType,
      extension: a.extension,
      kind: a.kind,
      inlineDataBase64: a.inlineDataBase64,
      extractedText: a.extractedText,
      extractionNote: a.extractionNote,
    })),
  }));

  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      messages: payloadMessages,
      language: params.language,
      temporary: params.temporary,
      voiceMode: params.voiceMode,
      enableWebSearch: params.enableWebSearch,
      provider: params.provider || 'auto',
    }),
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(errBody.error || `Chat request failed (${response.status}).`);
  }

  if (!response.body) {
    throw new Error('Streaming response body was empty.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let grounding: GroundingInfo = {
    searched: false,
    webSearchQueries: [],
    sources: [],
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';

    for (const rawEvent of events) {
      const lines = rawEvent.split('\n');
      let eventType = 'message';
      const dataLines: string[] = [];

      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) continue;
      const dataStr = dataLines.join('\n');
      let parsed: any;
      try {
        parsed = JSON.parse(dataStr);
      } catch {
        continue;
      }

      if (eventType === 'chunk' && typeof parsed.text === 'string') {
        fullText += parsed.text;
        params.onChunk(parsed.text);
      } else if (eventType === 'grounding') {
        grounding = parsed as GroundingInfo;
        params.onGrounding(grounding);
      } else if (eventType === 'error') {
        throw new Error(parsed.error || 'HAWX encountered an AI error.');
      } else if (eventType === 'done') {
        if (typeof parsed.fullText === 'string' && parsed.fullText.length > fullText.length) {
          fullText = parsed.fullText;
        }
        if (parsed.grounding) {
          grounding = parsed.grounding;
        }
      }
    }
  }

  return { fullText, grounding };
}

export async function classifyConversationAsProject(
  messages: ChatMessage[],
  provider?: 'auto' | 'groq' | 'gemini'
): Promise<boolean> {
  try {
    const res = await fetch('/api/classify-project', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        provider: provider || 'auto',
      }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data.isProject);
  } catch {
    return false;
  }
}

export async function createShareLink(params: {
  title: string;
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    timestamp: number;
    sources?: Array<{ title: string; url: string; domain: string }>;
  }>;
}): Promise<{ id: string; urlPath: string; fullUrl: string }> {
  const res = await fetch('/api/shares', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to generate shareable link.');
  }
  return {
    id: data.id,
    urlPath: data.urlPath,
    fullUrl: `${window.location.origin}${data.urlPath}`,
  };
}

export async function fetchSharedConversation(id: string) {
  const res = await fetch(`/api/shares/${encodeURIComponent(id)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Shared conversation not found.');
  }
  return data as {
    id: string;
    title: string;
    createdAt: number;
    messages: Array<{
      role: 'user' | 'assistant';
      content: string;
      timestamp: number;
      sources?: Array<{ title: string; url: string; domain: string }>;
    }>;
  };
}
