import { GoogleGenAI, type Content, type Part } from '@google/genai';
import type {
  ChatMessagePayload,
  GroundingMetadataPayload,
  ProcessedAttachment,
} from '../types.js';
import { isTimeSensitiveQuery, mergeGroundingMetadata } from './webSearch.js';

export function getGeminiConfig() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
  const isConfigured = Boolean(apiKey && apiKey !== 'your_gemini_api_key_here');
  return { apiKey, model, isConfigured };
}

function buildSystemInstruction(options: {
  language?: string;
  voiceMode?: boolean;
  timeSensitive?: boolean;
  webSearchEnabled?: boolean;
}): string {
  const now = new Date();
  const isoDate = now.toISOString().split('T')[0];

  const langDirective =
    options.language && options.language !== 'auto'
      ? `Preferred response language: ${options.language}. Respond in ${options.language} unless the user explicitly asks for another language.`
      : `Automatically detect the language of the user's message and respond naturally in that same language.`;

  const voiceDirective = options.voiceMode
    ? `VOICE CONVERSATION MODE IS ACTIVE: Keep your responses natural, clear, and conversational so they sound great when read aloud. Avoid excessive ASCII tables or raw URLs in spoken sentences unless asked.`
    : `Use clean GitHub-flavored Markdown (headings, bullet lists, tables, and fenced code blocks with language tags) when formatting structured answers.`;

  const searchDirective = options.webSearchEnabled
    ? `CRITICAL REAL-TIME INFORMATION RULES (Today's date is ${isoDate}):
- You have live Google Search grounding available. Whenever a question involves current events, breaking news, recent deaths or whether a celebrity/public figure is alive, government policies, sports scores/schedules, weather, prices, new product launches, company updates, or any facts that could have changed after training, YOU MUST use Google Search before answering.
- Check publication dates carefully and distinguish older articles from the latest updates.
- Cross-check important claims across reliable sources and clearly separate confirmed facts from rumors or unverified reports.
- Include publication dates in your answer when reporting recent events or news.
- NEVER invent sources, URLs, dates, or search results. If current information cannot be verified, explicitly state that you could not verify it.`
    : `Web search grounding is currently disabled for this request. If the user asks about live or post-training events, honestly state that live web search is turned off and you cannot verify current real-time status.`;

  const urgencyNote =
    options.timeSensitive && options.webSearchEnabled
      ? `\nNOTE: The latest user message appears time-sensitive. Prioritize running a fresh Google Search and verifying dates before answering.`
      : '';

  return `You are HAWX, an intelligent, helpful, general-purpose AI assistant.
You assist across all domains: science, technology, programming, software engineering, education, business, general knowledge, entertainment, current affairs, document/spreadsheet/presentation/image analysis, and everyday tasks.

${langDirective}
${voiceDirective}

${searchDirective}${urgencyNote}

When analyzing attached documents, spreadsheets, slides, or images, answer thoroughly based on the actual file contents and support follow-up questions across the conversation.`;
}

function attachmentToParts(att: ProcessedAttachment): Part[] {
  const parts: Part[] = [];
  if ((att.kind === 'image' || att.kind === 'pdf') && att.inlineDataBase64) {
    parts.push({
      text: `[Attached ${att.kind.toUpperCase()}: ${att.name} (${(att.size / 1024).toFixed(1)} KB)]`,
    });
    parts.push({
      inlineData: {
        mimeType: att.mimeType,
        data: att.inlineDataBase64,
      },
    });
  } else if (att.extractedText) {
    parts.push({
      text: `[Attached File: ${att.name} (${att.extension.toUpperCase()})]\n${att.extractedText}`,
    });
  } else {
    parts.push({
      text: `[Attached File: ${att.name} (${att.mimeType}) - ${att.extractionNote || 'No extracted text'}]`,
    });
  }
  return parts;
}

function toGeminiContents(messages: ChatMessagePayload[]): Content[] {
  const contents: Content[] = [];
  for (const msg of messages) {
    const parts: Part[] = [];
    if (msg.attachments && msg.attachments.length > 0) {
      for (const att of msg.attachments) {
        parts.push(...attachmentToParts(att));
      }
    }
    if (msg.content && msg.content.trim()) {
      parts.push({ text: msg.content });
    } else if (parts.length > 0 && msg.role === 'user') {
      parts.push({ text: 'Please analyze the attached file(s).' });
    }
    if (parts.length === 0) continue;

    contents.push({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts,
    });
  }
  return contents;
}

export async function streamHawxChat(params: {
  messages: ChatMessagePayload[];
  language?: string;
  voiceMode?: boolean;
  enableWebSearch?: boolean;
  abortSignal?: AbortSignal;
  onChunk: (text: string) => void;
  onGrounding: (grounding: GroundingMetadataPayload) => void;
}): Promise<{ fullText: string; grounding: GroundingMetadataPayload }> {
  const { apiKey, model, isConfigured } = getGeminiConfig();
  if (!isConfigured) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key to .env and restart the server.'
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const contents = toGeminiContents(params.messages);
  if (contents.length === 0) {
    throw new Error('Cannot send an empty conversation to HAWX.');
  }

  const lastUserMsg = [...params.messages].reverse().find((m) => m.role === 'user');
  const timeSensitive = lastUserMsg ? isTimeSensitiveQuery(lastUserMsg.content) : false;
  const webSearchEnabled = params.enableWebSearch !== false;

  const systemInstruction = buildSystemInstruction({
    language: params.language,
    voiceMode: params.voiceMode,
    timeSensitive,
    webSearchEnabled,
  });

  let fullText = '';
  let grounding: GroundingMetadataPayload = {
    searched: false,
    webSearchQueries: [],
    sources: [],
  };

  const responseStream = await ai.models.generateContentStream({
    model,
    contents,
    config: {
      systemInstruction,
      temperature: params.voiceMode ? 0.65 : 0.7,
      tools: webSearchEnabled ? [{ googleSearch: {} }] : undefined,
      abortSignal: params.abortSignal,
    },
  });

  for await (const chunk of responseStream) {
    if (params.abortSignal?.aborted) {
      break;
    }

    const chunkText = chunk.text;
    if (chunkText) {
      fullText += chunkText;
      params.onChunk(chunkText);
    }

    const chunkGrounding = chunk.candidates?.[0]?.groundingMetadata;
    if (chunkGrounding) {
      grounding = mergeGroundingMetadata(grounding, chunkGrounding);
      params.onGrounding(grounding);
    }
  }

  return { fullText, grounding };
}

/**
 * Classifies whether a conversation is clearly about building a software/web/mobile/technical project
 * rather than ordinary Q&A.
 */
export function heuristicIsProjectConversation(
  messages: Array<{ role: string; content: string }>
): boolean {
  const userText = messages
    .filter((m) => m.role === 'user')
    .map((m) => m.content)
    .join('\n')
    .toLowerCase();

  if (userText.length < 15) return false;

  const buildIntentPatterns = [
    /\b(build|create|develop|architect|design|scaffold|implement)\s+(?:[a-z0-9.+_-]+\s+){0,4}(website|web app|webapp|mobile app|ios app|android app|flutter app|react native|software|application|saas|dashboard|api|backend|frontend|full[- ]stack|chrome extension|cli tool|game|portfolio|e-?commerce|chatbot)\b/i,
    /\b(help me build|starting a project|project structure|tech stack for|folder structure for|mvp for|database schema for)\b/i,
    /\b(deploy|ci\/cd|dockerize|monorepo)\b.*\b(app|project|website|service)\b/i,
  ];

  // Avoid false positives on simple one-off algorithmic/conceptual questions
  const simpleQuestionExclusions = [
    /^(what is|explain|how does|why does|define|difference between)\b/i,
  ];

  if (
    messages.filter((m) => m.role === 'user').length === 1 &&
    simpleQuestionExclusions.some((p) => p.test(userText.trim())) &&
    !buildIntentPatterns.some((p) => p.test(userText))
  ) {
    return false;
  }

  return buildIntentPatterns.some((p) => p.test(userText));
}

export async function classifyProjectWithGemini(
  messages: Array<{ role: string; content: string }>
): Promise<boolean> {
  const heuristic = heuristicIsProjectConversation(messages);
  const { apiKey, model, isConfigured } = getGeminiConfig();
  if (!isConfigured || messages.length === 0) {
    return heuristic;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const transcript = messages
      .slice(0, 6)
      .map((m) => `${m.role.toUpperCase()}: ${m.content.slice(0, 500)}`)
      .join('\n');

    const res = await ai.models.generateContent({
      model,
      contents: `Classify whether this conversation is specifically about building/developing a software project, website, mobile app, or technical product (not just an ordinary coding question or concept explanation).
Reply ONLY with "PROJECT" or "CHAT".

Conversation:
${transcript}`,
      config: {
        temperature: 0,
        maxOutputTokens: 10,
      },
    });

    const answer = (res.text || '').trim().toUpperCase();
    if (answer.includes('PROJECT')) return true;
    if (answer.includes('CHAT')) return false;
    return heuristic;
  } catch {
    return heuristic;
  }
}
