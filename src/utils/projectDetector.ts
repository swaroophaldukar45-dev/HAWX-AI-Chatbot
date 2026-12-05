import type { ChatMessage } from '../types/chat';

const BUILD_PROJECT_PATTERNS: RegExp[] = [
  /\b(build|create|develop|architect|design|scaffold|implement|make)\s+(?:[a-z0-9.+_-]+\s+){0,4}(website|web app|webapp|mobile app|ios app|android app|flutter app|react native|software|application|saas|dashboard|api|backend|frontend|full[- ]stack|chrome extension|cli tool|game|portfolio|e-?commerce|chatbot)\b/i,
  /\b(help me build|starting a project|project structure|tech stack for|folder structure for|mvp for|database schema for)\b/i,
];

const SIMPLE_QA_EXCLUSIONS: RegExp[] = [
  /^(what is|explain|how does|why does|define|difference between|tell me about)\b/i,
];

export function detectProjectLocally(messages: ChatMessage[]): boolean {
  const userMessages = messages.filter((m) => m.role === 'user');
  if (userMessages.length === 0) return false;

  const combined = userMessages.map((m) => m.content).join('\n').trim();
  if (combined.length < 15) return false;

  if (
    userMessages.length === 1 &&
    SIMPLE_QA_EXCLUSIONS.some((p) => p.test(combined)) &&
    !BUILD_PROJECT_PATTERNS.some((p) => p.test(combined))
  ) {
    return false;
  }

  return BUILD_PROJECT_PATTERNS.some((p) => p.test(combined));
}

export function generateConversationTitle(firstMessageText: string, attachmentNames: string[] = []): string {
  const cleaned = firstMessageText.replace(/\s+/g, ' ').trim();
  if (cleaned) {
    const words = cleaned.split(' ');
    const slice = words.slice(0, 7).join(' ');
    return slice.length > 48 ? `${slice.slice(0, 45).trim()}...` : slice;
  }
  if (attachmentNames.length > 0) {
    return `Analysis: ${attachmentNames[0]}`.slice(0, 48);
  }
  return 'New Chat';
}
