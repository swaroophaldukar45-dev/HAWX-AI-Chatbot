import type {
  AiProviderChoice,
  ChatMessagePayload,
  GroundingMetadataPayload,
} from '../types.js';
import {
  classifyProjectWithGemini,
  getGeminiConfig,
  heuristicIsProjectConversation,
  streamHawxChat as streamGeminiChat,
} from './geminiService.js';
import {
  classifyProjectWithGroq,
  getGroqConfig,
  streamGroqChat,
} from './groqService.js';

export type ResolvedAiProvider = 'groq' | 'gemini' | 'none';

export function getAiStatus(preferred?: AiProviderChoice) {
  const groq = getGroqConfig();
  const gemini = getGeminiConfig();
  const envPref = (process.env.AI_PROVIDER || 'auto').trim().toLowerCase() as AiProviderChoice;
  const choice: AiProviderChoice =
    preferred && preferred !== 'auto'
      ? preferred
      : envPref === 'groq' || envPref === 'gemini'
        ? envPref
        : 'auto';

  let activeProvider: ResolvedAiProvider = 'none';
  if (choice === 'groq') {
    activeProvider = groq.isConfigured ? 'groq' : gemini.isConfigured ? 'gemini' : 'none';
  } else if (choice === 'gemini') {
    activeProvider = gemini.isConfigured ? 'gemini' : groq.isConfigured ? 'groq' : 'none';
  } else {
    // Auto prefers Groq when GROQ_API_KEY is configured, keeping Gemini optional
    activeProvider = groq.isConfigured ? 'groq' : gemini.isConfigured ? 'gemini' : 'none';
  }

  const activeModel =
    activeProvider === 'groq'
      ? groq.model
      : activeProvider === 'gemini'
        ? gemini.model
        : 'not-configured';

  return {
    activeProvider,
    aiConfigured: activeProvider !== 'none',
    groqConfigured: groq.isConfigured,
    geminiConfigured: gemini.isConfigured,
    model: activeModel,
    groqModel: groq.model,
    geminiModel: gemini.model,
  };
}

export async function streamUnifiedHawxChat(params: {
  messages: ChatMessagePayload[];
  language?: string;
  voiceMode?: boolean;
  enableWebSearch?: boolean;
  provider?: AiProviderChoice;
  abortSignal?: AbortSignal;
  onChunk: (text: string) => void;
  onGrounding: (grounding: GroundingMetadataPayload) => void;
}): Promise<{ fullText: string; grounding: GroundingMetadataPayload }> {
  const status = getAiStatus(params.provider);

  if (params.provider === 'groq' && !status.groqConfigured) {
    throw new Error(
      'GROQ_API_KEY is not configured on the server. Add your Groq API key to .env and restart.'
    );
  }
  if (params.provider === 'gemini' && !status.geminiConfigured) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key to .env or switch to Groq.'
    );
  }

  if (status.activeProvider === 'groq') {
    return streamGroqChat(params);
  }

  if (status.activeProvider === 'gemini') {
    return streamGeminiChat(params);
  }

  throw new Error(
    'No AI provider key is configured. Add GROQ_API_KEY (recommended) or optional GEMINI_API_KEY to .env and restart the server.'
  );
}

export async function classifyProjectConversation(
  messages: Array<{ role: string; content: string }>,
  provider?: AiProviderChoice
): Promise<boolean> {
  const heuristic = heuristicIsProjectConversation(messages);
  const status = getAiStatus(provider);

  if (status.activeProvider === 'groq') {
    return classifyProjectWithGroq(messages, heuristic);
  }
  if (status.activeProvider === 'gemini') {
    return classifyProjectWithGemini(messages);
  }
  return heuristic;
}
