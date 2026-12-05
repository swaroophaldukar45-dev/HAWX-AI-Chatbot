import Groq from 'groq-sdk';
import type {
  ChatCompletionContentPart,
  ChatCompletionMessageParam,
} from 'groq-sdk/resources/chat/completions';
import type {
  ChatMessagePayload,
  GroundingMetadataPayload,
  ProcessedAttachment,
} from '../types.js';
import {
  isTimeSensitiveQuery,
  performLiveWebSearch,
  type LiveSearchResult,
} from './webSearch.js';

export function getGroqConfig() {
  const apiKey = (process.env.GROQ_API_KEY || '').trim();
  const model = (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim();
  const visionModel = (
    process.env.GROQ_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct'
  ).trim();
  const isConfigured = Boolean(apiKey && apiKey !== 'your_groq_api_key_here');
  return { apiKey, model, visionModel, isConfigured };
}

function buildGroqSystemInstruction(options: {
  language?: string;
  voiceMode?: boolean;
  webSearchEnabled?: boolean;
  liveSearchResults?: LiveSearchResult[];
  searchAttempted?: boolean;
}): string {
  const isoDate = new Date().toISOString().split('T')[0];

  const langDirective =
    options.language && options.language !== 'auto'
      ? `Preferred response language: ${options.language}. Respond in ${options.language} unless the user explicitly asks for another language.`
      : `Automatically detect the language of the user's message and respond naturally in that same language.`;

  const voiceDirective = options.voiceMode
    ? `VOICE CONVERSATION MODE IS ACTIVE: Keep your responses natural, clear, and conversational so they sound great when read aloud. Avoid excessive ASCII tables or raw URLs in spoken sentences unless asked.`
    : `Use clean GitHub-flavored Markdown (headings, bullet lists, tables, and fenced code blocks with language tags) when formatting structured answers.`;

  let searchContext = '';
  if (options.searchAttempted && options.liveSearchResults && options.liveSearchResults.length > 0) {
    const formatted = options.liveSearchResults
      .map(
        (r, i) =>
          `[${i + 1}] ${r.title}\nURL: ${r.url}\nDomain: ${r.domain}${
            r.publishedDate ? `\nPublished: ${r.publishedDate}` : ''
          }\nSnippet: ${r.snippet}`
      )
      .join('\n\n');

    searchContext = `\nLIVE WEB SEARCH RESULTS RETRIEVED TODAY (${isoDate}):
${formatted}

CRITICAL GROUNDING RULES:
- Base time-sensitive and factual claims on the retrieved live search results above when relevant.
- Prefer reliable and recent sources, mention publication dates when available, and distinguish confirmed reports from rumors.
- Include clickable Markdown links to the verified source URLs above when helpful.
- NEVER invent sources, dates, URLs, or facts not supported by the search results or your verified knowledge. If the results do not confirm something, clearly state that it could not be verified.`;
  } else if (options.searchAttempted) {
    searchContext = `\nNOTE: A live web search was attempted today (${isoDate}) for this query, but no live search results were returned. Do NOT pretend you retrieved live news or invent sources/dates; honestly state if current information could not be verified.`;
  } else if (!options.webSearchEnabled) {
    searchContext = `\nWeb search grounding is currently disabled for this request. If the user asks about live or post-training events, honestly state that live web search is turned off and you cannot verify current real-time status.`;
  }

  return `You are HAWX, an intelligent, helpful, general-purpose AI assistant.
Today's date is ${isoDate}.
You assist across all domains: science, technology, programming, software engineering, education, business, general knowledge, entertainment, current affairs, document/spreadsheet/presentation/image analysis, and everyday tasks.

${langDirective}
${voiceDirective}
${searchContext}

When analyzing attached documents, spreadsheets, slides, or images, answer thoroughly based on the actual file contents and support follow-up questions across the conversation.`;
}

function attachmentToTextSummary(att: ProcessedAttachment): string {
  if (att.extractedText) {
    return `[Attached File: ${att.name} (${att.extension.toUpperCase()})]\n${att.extractedText}`;
  }
  return `[Attached File: ${att.name} (${att.mimeType}) - ${
    att.extractionNote || 'No extracted text available'
  }]`;
}

function toGroqMessages(
  messages: ChatMessagePayload[],
  useVisionFormat: boolean,
  systemInstruction: string
): ChatCompletionMessageParam[] {
  const out: ChatCompletionMessageParam[] = [
    { role: 'system', content: systemInstruction },
  ];

  for (const msg of messages) {
    const imageAtts = (msg.attachments || []).filter(
      (a) => a.kind === 'image' && Boolean(a.inlineDataBase64)
    );
    const docAtts = (msg.attachments || []).filter(
      (a) => !(a.kind === 'image' && Boolean(a.inlineDataBase64))
    );

    const docTextBlock = docAtts.map(attachmentToTextSummary).join('\n\n');
    const combinedText = [docTextBlock, msg.content?.trim()].filter(Boolean).join('\n\n');

    if (msg.role === 'assistant') {
      if (combinedText) {
        out.push({ role: 'assistant', content: combinedText });
      }
      continue;
    }

    if (useVisionFormat && imageAtts.length > 0) {
      const parts: ChatCompletionContentPart[] = [];
      for (const img of imageAtts) {
        parts.push({
          type: 'image_url',
          image_url: {
            url: `data:${img.mimeType};base64,${img.inlineDataBase64}`,
          },
        });
      }
      parts.push({
        type: 'text',
        text: combinedText || 'Please analyze the attached image(s) in detail.',
      });
      out.push({ role: 'user', content: parts });
    } else {
      const fallbackImageNotes = imageAtts
        .map((i) => `[Attached Image: ${i.name}]`)
        .join('\n');
      const finalText = [fallbackImageNotes, combinedText].filter(Boolean).join('\n\n');
      if (finalText) {
        out.push({ role: 'user', content: finalText });
      }
    }
  }

  return out;
}

export async function streamGroqChat(params: {
  messages: ChatMessagePayload[];
  language?: string;
  voiceMode?: boolean;
  enableWebSearch?: boolean;
  abortSignal?: AbortSignal;
  onChunk: (text: string) => void;
  onGrounding: (grounding: GroundingMetadataPayload) => void;
}): Promise<{ fullText: string; grounding: GroundingMetadataPayload }> {
  const { apiKey, model, visionModel, isConfigured } = getGroqConfig();
  if (!isConfigured) {
    throw new Error(
      'GROQ_API_KEY is not configured on the server. Add your Groq API key to .env and restart the server.'
    );
  }

  const groq = new Groq({ apiKey });
  const webSearchEnabled = params.enableWebSearch !== false;
  const lastUserMsg = [...params.messages].reverse().find((m) => m.role === 'user');
  const queryText = lastUserMsg?.content || '';
  const shouldSearch =
    webSearchEnabled &&
    (isTimeSensitiveQuery(queryText) ||
      /\b(who is|what is the|where is|when did|search|find|news|current)\b/i.test(queryText));

  let liveResults: LiveSearchResult[] = [];
  let grounding: GroundingMetadataPayload = {
    searched: false,
    webSearchQueries: [],
    sources: [],
  };

  if (shouldSearch && queryText.trim()) {
    const searchRes = await performLiveWebSearch(queryText, params.abortSignal);
    liveResults = searchRes.results;
    grounding = searchRes.grounding;
    if (grounding.searched) {
      params.onGrounding(grounding);
    }
  }

  const hasImages = params.messages.some((m) =>
    m.attachments?.some((a) => a.kind === 'image' && Boolean(a.inlineDataBase64))
  );
  const selectedModel = hasImages ? visionModel : model;

  const systemInstruction = buildGroqSystemInstruction({
    language: params.language,
    voiceMode: params.voiceMode,
    webSearchEnabled,
    liveSearchResults: liveResults,
    searchAttempted: shouldSearch,
  });

  const groqMessages = toGroqMessages(params.messages, hasImages, systemInstruction);

  let fullText = '';
  const stream = await groq.chat.completions.create(
    {
      model: selectedModel,
      messages: groqMessages,
      temperature: params.voiceMode ? 0.65 : 0.7,
      stream: true,
    },
    { signal: params.abortSignal }
  );

  for await (const chunk of stream) {
    if (params.abortSignal?.aborted) break;
    const delta = chunk.choices?.[0]?.delta?.content;
    if (delta) {
      fullText += delta;
      params.onChunk(delta);
    }
  }

  return { fullText, grounding };
}

export async function classifyProjectWithGroq(
  messages: Array<{ role: string; content: string }>,
  heuristicFallback: boolean
): Promise<boolean> {
  const { apiKey, model, isConfigured } = getGroqConfig();
  if (!isConfigured || messages.length === 0) {
    return heuristicFallback;
  }

  try {
    const groq = new Groq({ apiKey });
    const transcript = messages
      .slice(0, 6)
      .map((m) => `${m.role.toUpperCase()}: ${m.content.slice(0, 500)}`)
      .join('\n');

    const res = await groq.chat.completions.create({
      model,
      messages: [
        {
          role: 'user',
          content: `Classify whether this conversation is specifically about building/developing a software project, website, mobile app, or technical product (not just an ordinary coding question or concept explanation).
Reply ONLY with "PROJECT" or "CHAT".

Conversation:
${transcript}`,
        },
      ],
      temperature: 0,
      max_tokens: 10,
    });

    const answer = (res.choices?.[0]?.message?.content || '').trim().toUpperCase();
    if (answer.includes('PROJECT')) return true;
    if (answer.includes('CHAT')) return false;
    return heuristicFallback;
  } catch {
    return heuristicFallback;
  }
}
