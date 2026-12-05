import fs from 'node:fs/promises';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import type { SharedConversationRecord, SharedMessage } from '../types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SHARES_FILE = path.join(DATA_DIR, 'shares.json');

async function readSharesFile(): Promise<Record<string, SharedConversationRecord>> {
  try {
    const raw = await fs.readFile(SHARES_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeSharesFile(data: Record<string, SharedConversationRecord>): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(SHARES_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

export async function createSharedConversation(params: {
  title: string;
  messages: SharedMessage[];
}): Promise<SharedConversationRecord> {
  const shares = await readSharesFile();
  const id = uuidv4().replace(/-/g, '').slice(0, 16);
  const record: SharedConversationRecord = {
    id,
    title: params.title.slice(0, 140) || 'HAWX Shared Conversation',
    createdAt: Date.now(),
    messages: params.messages,
  };
  shares[id] = record;
  await writeSharesFile(shares);
  return record;
}

export async function getSharedConversation(id: string): Promise<SharedConversationRecord | null> {
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(id)) return null;
  const shares = await readSharesFile();
  return shares[id] ?? null;
}
