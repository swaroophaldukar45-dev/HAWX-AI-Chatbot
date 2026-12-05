import type { GroundingMetadataPayload, GroundingSource } from '../types.js';

const REALTIME_QUERY_PATTERNS: RegExp[] = [
  /\b(latest|recent|recently|today|yesterday|this week|this month|this year|right now|currently|breaking|live|updated|update)\b/i,
  /\b(news|headlines|announcement|policy|law|election|president|prime minister|ceo|governor|minister)\b/i,
  /\b(alive|dead|died|death|passed away|obituary|age|married|divorced|net worth)\b/i,
  /\b(weather|forecast|temperature|rain|storm|aqi)\b/i,
  /\b(score|scores|match|game|tournament|standings|schedule|fixture|olympics|world cup|ipl|nba|nfl|fifa)\b/i,
  /\b(price|cost|stock|share price|market cap|crypto|bitcoin|exchange rate|launch|launched|released|release date)\b/i,
  /\b(2025|2026|2027)\b/i,
  /\b(who won|who is the current|what happened|is .+ still|when is the next|search the web|look up)\b/i,
];

export interface LiveSearchResult {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  publishedDate?: string;
}

/**
 * Determines whether a prompt likely concerns changing, real-time, or post-training-cutoff facts.
 */
export function isTimeSensitiveQuery(prompt: string): boolean {
  const trimmed = prompt.trim();
  if (!trimmed) return false;
  return REALTIME_QUERY_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function extractDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function mergeGroundingMetadata(
  existing: GroundingMetadataPayload,
  chunkGrounding: unknown
): GroundingMetadataPayload {
  if (!chunkGrounding || typeof chunkGrounding !== 'object') {
    return existing;
  }

  const g = chunkGrounding as {
    webSearchQueries?: string[];
    groundingChunks?: Array<{
      web?: { uri?: string; title?: string };
    }>;
  };

  const querySet = new Set(existing.webSearchQueries);
  if (Array.isArray(g.webSearchQueries)) {
    for (const q of g.webSearchQueries) {
      if (typeof q === 'string' && q.trim()) {
        querySet.add(q.trim());
      }
    }
  }

  const sourceMap = new Map<string, GroundingSource>();
  for (const src of existing.sources) {
    sourceMap.set(src.url, src);
  }

  if (Array.isArray(g.groundingChunks)) {
    for (const chunk of g.groundingChunks) {
      const uri = chunk?.web?.uri;
      if (!uri || typeof uri !== 'string') continue;
      const title =
        (typeof chunk.web?.title === 'string' && chunk.web.title.trim()) ||
        extractDomain(uri);
      sourceMap.set(uri, {
        title,
        url: uri,
        domain: extractDomain(uri),
      });
    }
  }

  const webSearchQueries = Array.from(querySet);
  const sources = Array.from(sourceMap.values());

  return {
    searched: existing.searched || webSearchQueries.length > 0 || sources.length > 0,
    webSearchQueries,
    sources,
  };
}

async function searchWithTavily(
  query: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<LiveSearchResult[]> {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: 'basic',
      max_results: 6,
      include_answer: false,
    }),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      title?: string;
      url?: string;
      content?: string;
      published_date?: string;
    }>;
  };

  return (data.results || [])
    .filter((r) => r.url && r.title)
    .map((r) => ({
      title: String(r.title),
      url: String(r.url),
      domain: extractDomain(String(r.url)),
      snippet: String(r.content || '').slice(0, 420),
      publishedDate: r.published_date || undefined,
    }));
}

async function searchGoogleNewsRss(
  query: string,
  signal?: AbortSignal
): Promise<LiveSearchResult[]> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(url, {
      signal,
      headers: { 'User-Agent': 'HAWX-AI-Assistant/1.0' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = Array.from(xml.matchAll(/<item>([\s\S]*?)<\/item>/g)).slice(0, 5);
    const results: LiveSearchResult[] = [];

    for (const m of items) {
      const block = m[1];
      const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '';
      const rawLink = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '';
      const rawPubDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '';
      const rawSource = block.match(/<source[^>]*url="([^"]+)"[^>]*>([\s\S]*?)<\/source>/);

      const title = decodeHtmlEntities(rawTitle.replace(/<!\[CDATA\[|\]\]>/g, ''));
      const link = rawLink.trim();
      if (!title || !link) continue;

      const sourceDomain = rawSource?.[1] ? extractDomain(rawSource[1]) : extractDomain(link);
      const sourceName = rawSource?.[2] ? decodeHtmlEntities(rawSource[2]) : sourceDomain;

      results.push({
        title,
        url: link,
        domain: sourceDomain,
        snippet: `News report via ${sourceName}${rawPubDate ? ` (Published: ${rawPubDate.trim()})` : ''}`,
        publishedDate: rawPubDate.trim() || undefined,
      });
    }
    return results;
  } catch {
    return [];
  }
}

async function searchDuckDuckGoHtml(
  query: string,
  signal?: AbortSignal
): Promise<LiveSearchResult[]> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) return [];
    const html = await res.text();

    const results: LiveSearchResult[] = [];
    const linkRegex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    const snippetRegex = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/div>/g;

    const links = Array.from(html.matchAll(linkRegex));
    const snippets = Array.from(html.matchAll(snippetRegex));

    for (let i = 0; i < Math.min(links.length, 5); i++) {
      let rawHref = links[i][1] || '';
      const rawTitle = links[i][2] || '';
      if (rawHref.includes('uddg=')) {
        try {
          const parsed = new URL(rawHref.startsWith('//') ? `https:${rawHref}` : rawHref);
          const target = parsed.searchParams.get('uddg');
          if (target) rawHref = target;
        } catch {
          // keep rawHref
        }
      }
      if (!rawHref.startsWith('http')) continue;

      const title = decodeHtmlEntities(rawTitle);
      const snippetRaw = snippets[i]?.[1] || snippets[i]?.[2] || '';
      const snippet = decodeHtmlEntities(snippetRaw);
      if (!title) continue;

      results.push({
        title,
        url: rawHref,
        domain: extractDomain(rawHref),
        snippet: snippet || 'Web search result',
      });
    }

    return results;
  } catch {
    return [];
  }
}

/**
 * Performs genuine live web search for Groq (or any model without built-in search grounding).
 * Uses Tavily if TAVILY_API_KEY is set; otherwise runs Google News RSS + DuckDuckGo HTML in parallel.
 */
export async function performLiveWebSearch(
  query: string,
  signal?: AbortSignal
): Promise<{ results: LiveSearchResult[]; grounding: GroundingMetadataPayload }> {
  const cleanQuery = query.trim().slice(0, 260);
  if (!cleanQuery) {
    return {
      results: [],
      grounding: { searched: false, webSearchQueries: [], sources: [] },
    };
  }

  const tavilyKey = (process.env.TAVILY_API_KEY || '').trim();
  let combined: LiveSearchResult[] = [];

  if (tavilyKey) {
    combined = await searchWithTavily(cleanQuery, tavilyKey, signal).catch(() => []);
  }

  if (combined.length === 0) {
    const [newsResults, webResults] = await Promise.all([
      searchGoogleNewsRss(cleanQuery, signal),
      searchDuckDuckGoHtml(cleanQuery, signal),
    ]);
    combined = [...newsResults, ...webResults];
  }

  const dedupedMap = new Map<string, LiveSearchResult>();
  for (const item of combined) {
    if (!dedupedMap.has(item.url)) {
      dedupedMap.set(item.url, item);
    }
  }

  const finalResults = Array.from(dedupedMap.values()).slice(0, 7);
  const sources: GroundingSource[] = finalResults.map((r) => ({
    title: r.title,
    url: r.url,
    domain: r.domain,
    publishedDate: r.publishedDate,
  }));

  return {
    results: finalResults,
    grounding: {
      searched: finalResults.length > 0,
      webSearchQueries: [cleanQuery],
      sources,
    },
  };
}
