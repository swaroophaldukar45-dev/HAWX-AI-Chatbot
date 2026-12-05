import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import {
  FileValidationError,
  MAX_FILE_SIZE_BYTES,
  processUploadedFile,
} from './services/fileParser.js';
import {
  classifyProjectConversation,
  getAiStatus,
  streamUnifiedHawxChat,
} from './services/aiService.js';
import {
  createSharedConversation,
  getSharedConversation,
} from './services/shareStore.js';
import type { ChatRequestBody, SharedMessage } from './types.js';

const app = express();
const PORT = Number(process.env.PORT || 3001);
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX || 120);

const corsOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || corsOrigins.includes(origin) || process.env.NODE_ENV === 'production') {
        callback(null, true);
      } else {
        callback(null, true);
      }
    },
  })
);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '35mb' }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests to HAWX API. Please wait a moment and try again.' },
});

app.use('/api', apiLimiter);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 6,
  },
});

app.get('/api/health', (_req, res) => {
  const aiStatus = getAiStatus();
  res.json({
    status: 'ok',
    app: 'HAWX',
    activeProvider: aiStatus.activeProvider,
    aiConfigured: aiStatus.aiConfigured,
    groqConfigured: aiStatus.groqConfigured,
    geminiConfigured: aiStatus.geminiConfigured,
    model: aiStatus.model,
    groqModel: aiStatus.groqModel,
    geminiModel: aiStatus.geminiModel,
    features: {
      webSearchGrounding: aiStatus.aiConfigured,
      multimodalFiles: true,
      shareLinks: true,
    },
    serverTime: new Date().toISOString(),
  });
});

app.post('/api/upload', upload.array('files', 6), async (req, res) => {
  try {
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files || files.length === 0) {
      res.status(400).json({ error: 'No files were uploaded.' });
      return;
    }

    const processed = [];
    for (const file of files) {
      const item = await processUploadedFile({
        originalname: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        buffer: file.buffer,
      });
      processed.push(item);
    }

    res.json({ attachments: processed });
  } catch (err) {
    if (err instanceof FileValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'One or more files exceed the 20 MB size limit.' });
        return;
      }
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }
    const message = err instanceof Error ? err.message : 'Failed to process uploaded files.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/chat', async (req, res) => {
  const body = req.body as ChatRequestBody | undefined;
  if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
    res.status(400).json({ error: 'Invalid chat request: messages array is required.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const abortController = new AbortController();
  req.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  const sendEvent = (event: string, data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const result = await streamUnifiedHawxChat({
      messages: body.messages,
      language: body.language,
      voiceMode: Boolean(body.voiceMode),
      enableWebSearch: body.enableWebSearch !== false,
      provider: body.provider,
      abortSignal: abortController.signal,
      onChunk: (text) => {
        sendEvent('chunk', { text });
      },
      onGrounding: (grounding) => {
        sendEvent('grounding', grounding);
      },
    });

    sendEvent('done', {
      fullText: result.fullText,
      grounding: result.grounding,
      aborted: abortController.signal.aborted,
    });
    res.end();
  } catch (err) {
    if (abortController.signal.aborted) {
      res.end();
      return;
    }
    const message =
      err instanceof Error ? err.message : 'An unexpected error occurred while contacting the AI provider.';
    sendEvent('error', { error: message });
    res.end();
  }
});

app.post('/api/classify-project', async (req, res) => {
  try {
    const messages = req.body?.messages;
    if (!Array.isArray(messages)) {
      res.status(400).json({ error: 'messages array is required.' });
      return;
    }
    const isProject = await classifyProjectConversation(messages, req.body?.provider);
    res.json({ isProject });
  } catch {
    res.json({ isProject: false });
  }
});

app.post('/api/shares', async (req, res) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title : 'HAWX Conversation';
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const messages: SharedMessage[] = rawMessages
      .filter(
        (m: unknown): m is SharedMessage =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as SharedMessage).role === 'user' || (m as SharedMessage).role === 'assistant') &&
          typeof (m as SharedMessage).content === 'string'
      )
      .map((m: SharedMessage) => ({
        role: m.role,
        content: m.content,
        timestamp: typeof m.timestamp === 'number' ? m.timestamp : Date.now(),
        sources: Array.isArray(m.sources) ? m.sources : undefined,
      }));

    if (messages.length === 0) {
      res.status(400).json({ error: 'Cannot share an empty conversation.' });
      return;
    }

    const record = await createSharedConversation({ title, messages });
    res.status(201).json({
      id: record.id,
      urlPath: `/share/${record.id}`,
      createdAt: record.createdAt,
    });
  } catch {
    res.status(500).json({ error: 'Failed to create shareable conversation link.' });
  }
});

app.get('/api/shares/:id', async (req, res) => {
  try {
    const record = await getSharedConversation(req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Shared conversation not found or expired.' });
      return;
    }
    res.json(record);
  } catch {
    res.status(500).json({ error: 'Failed to retrieve shared conversation.' });
  }
});

// Serve production build if present
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  const ai = getAiStatus();
  console.log(
    `[HAWX Server] Running on http://localhost:${PORT} | Active Provider: ${ai.activeProvider} (${ai.model}) | Groq: ${ai.groqConfigured} | Gemini (Optional): ${ai.geminiConfigured}`
  );
});
