import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {
  FileValidationError,
  MAX_FILE_SIZE_BYTES,
  processUploadedFile,
} from '../server/services/fileParser.js';
import {
  extractDomain,
  isTimeSensitiveQuery,
  mergeGroundingMetadata,
} from '../server/services/webSearch.js';
import { heuristicIsProjectConversation } from '../server/services/geminiService.js';
import { getAiStatus } from '../server/services/aiService.js';
import { createSharedConversation, getSharedConversation } from '../server/services/shareStore.js';
import {
  detectProjectLocally,
  generateConversationTitle,
} from '../src/utils/projectDetector.ts';

describe('Real-time web search intent & grounding', () => {
  it('flags current events, celebrity status, news, sports, and prices', () => {
    assert.equal(isTimeSensitiveQuery('Is celebrity X still alive today?'), true);
    assert.equal(isTimeSensitiveQuery('Latest technology news from this week'), true);
    assert.equal(isTimeSensitiveQuery('Who won yesterday match in the NBA?'), true);
    assert.equal(isTimeSensitiveQuery('Current weather forecast in Tokyo'), true);
    assert.equal(isTimeSensitiveQuery('What is the price of iPhone 17?'), true);
    assert.equal(isTimeSensitiveQuery('Explain binary search trees'), false);
  });

  it('merges and deduplicates grounding sources cleanly', () => {
    const base = { searched: false, webSearchQueries: [], sources: [] };
    const merged = mergeGroundingMetadata(base, {
      webSearchQueries: ['latest AI news 2026', 'latest AI news 2026'],
      groundingChunks: [
        { web: { uri: 'https://www.reuters.com/technology/sample', title: 'Reuters Tech' } },
        { web: { uri: 'https://www.reuters.com/technology/sample', title: 'Reuters Tech' } },
        { web: { uri: 'https://blog.google/technology/ai/', title: 'Google Blog' } },
      ],
    });

    assert.equal(merged.searched, true);
    assert.deepEqual(merged.webSearchQueries, ['latest AI news 2026']);
    assert.equal(merged.sources.length, 2);
    assert.equal(merged.sources[0].domain, 'reuters.com');
    assert.equal(extractDomain('https://www.bbc.com/news'), 'bbc.com');
  });
});

describe('File validation and multimodal document parsing', () => {
  it('parses TXT and XLSX spreadsheets into structured markdown', async () => {
    const txtRes = await processUploadedFile({
      originalname: 'notes.txt',
      mimetype: 'text/plain',
      size: 24,
      buffer: Buffer.from('HAWX project architecture', 'utf-8'),
    });
    assert.equal(txtRes.kind, 'text');
    assert.match(txtRes.extractedText || '', /HAWX project architecture/);

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Name', 'Score'],
      ['Alice', 95],
      ['Bob', 88],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Grades');
    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const xlsxRes = await processUploadedFile({
      originalname: 'grades.xlsx',
      mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      size: xlsxBuf.length,
      buffer: xlsxBuf,
    });
    assert.equal(xlsxRes.kind, 'spreadsheet');
    assert.match(xlsxRes.extractedText || '', /\| Name \| Score \|/);
    assert.match(xlsxRes.extractedText || '', /\| Alice \| 95 \|/);
  });

  it('extracts slides from PPTX archives in slide order', async () => {
    const zip = new JSZip();
    zip.file(
      'ppt/slides/slide1.xml',
      '<p:sld><a:t>HAWX Overview</a:t><a:t>Multimodal AI</a:t></p:sld>'
    );
    zip.file('ppt/slides/slide2.xml', '<p:sld><a:t>Architecture</a:t></p:sld>');
    const pptxBuf = await zip.generateAsync({ type: 'nodebuffer' });

    const res = await processUploadedFile({
      originalname: 'deck.pptx',
      mimetype: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      size: pptxBuf.length,
      buffer: pptxBuf,
    });
    assert.equal(res.kind, 'presentation');
    assert.match(res.extractedText || '', /### Slide 1/);
    assert.match(res.extractedText || '', /HAWX Overview/);
    assert.match(res.extractedText || '', /### Slide 2/);
  });

  it('prepares images and PDFs for native Gemini multimodal input', async () => {
    const pngRes = await processUploadedFile({
      originalname: 'photo.png',
      mimetype: 'image/png',
      size: 16,
      buffer: Buffer.from('fake-png-bytes'),
    });
    assert.equal(pngRes.kind, 'image');
    assert.ok(pngRes.inlineDataBase64);

    const pdfRes = await processUploadedFile({
      originalname: 'paper.pdf',
      mimetype: 'application/pdf',
      size: 16,
      buffer: Buffer.from('%PDF-1.4 sample'),
    });
    assert.equal(pdfRes.kind, 'pdf');
    assert.ok(pdfRes.inlineDataBase64);
  });

  it('rejects unsupported, empty, and oversized files clearly', async () => {
    await assert.rejects(
      () =>
        processUploadedFile({
          originalname: 'script.exe',
          mimetype: 'application/octet-stream',
          size: 100,
          buffer: Buffer.from('MZ'),
        }),
      (err) => err instanceof FileValidationError
    );

    await assert.rejects(
      () =>
        processUploadedFile({
          originalname: 'empty.txt',
          mimetype: 'text/plain',
          size: 0,
          buffer: Buffer.alloc(0),
        }),
      /empty/i
    );

    await assert.rejects(
      () =>
        processUploadedFile({
          originalname: 'huge.pdf',
          mimetype: 'application/pdf',
          size: MAX_FILE_SIZE_BYTES + 1,
          buffer: Buffer.from('x'),
        }),
      /20 MB/i
    );
  });
});

describe('Project classification, titles & share store', () => {
  it('identifies software/web/mobile project building without flagging ordinary Q&A', () => {
    assert.equal(
      heuristicIsProjectConversation([
        { role: 'user', content: 'Help me build a React and Node.js e-commerce web app' },
      ]),
      true
    );

    assert.equal(
      heuristicIsProjectConversation([
        { role: 'user', content: 'Explain what closures are in JavaScript' },
      ]),
      false
    );

    assert.equal(
      detectProjectLocally([
        {
          id: '1',
          role: 'user',
          content: 'Design a Flutter mobile app for habit tracking',
          timestamp: 1,
        },
      ]),
      true
    );

    assert.equal(
      detectProjectLocally([
        {
          id: '2',
          role: 'user',
          content: 'What is the difference between HTTP and HTTPS?',
          timestamp: 1,
        },
      ]),
      false
    );
  });

  it('generates concise titles from first user prompt or attachment', () => {
    assert.equal(
      generateConversationTitle('Explain quantum entanglement'),
      'Explain quantum entanglement'
    );
    assert.equal(
      generateConversationTitle('Explain quantum entanglement in simple intuitive terms'),
      'Explain quantum entanglement in simple intuit...'
    );
    assert.equal(
      generateConversationTitle('', ['quarterly-report.xlsx']),
      'Analysis: quarterly-report.xlsx'
    );
  });

  it('creates and retrieves shared conversation records', async () => {
    const created = await createSharedConversation({
      title: 'Test Share',
      messages: [
        { role: 'user', content: 'Hello HAWX', timestamp: 1000 },
        { role: 'assistant', content: 'Hello! How can I help?', timestamp: 1001 },
      ],
    });
    const fetched = await getSharedConversation(created.id);
    assert.ok(fetched);
    assert.equal(fetched.title, 'Test Share');
    assert.equal(fetched.messages.length, 2);
  });

  it('prefers Groq in auto mode while keeping Gemini optional', () => {
    const prevGroq = process.env.GROQ_API_KEY;
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevProvider = process.env.AI_PROVIDER;

    try {
      process.env.AI_PROVIDER = 'auto';
      process.env.GROQ_API_KEY = 'gsk_test_key_123';
      process.env.GEMINI_API_KEY = '';
      let status = getAiStatus();
      assert.equal(status.activeProvider, 'groq');
      assert.equal(status.groqConfigured, true);
      assert.equal(status.geminiConfigured, false);

      process.env.GEMINI_API_KEY = 'AIza_test_optional';
      status = getAiStatus();
      assert.equal(status.activeProvider, 'groq');
      assert.equal(status.geminiConfigured, true);

      status = getAiStatus('gemini');
      assert.equal(status.activeProvider, 'gemini');

      process.env.GROQ_API_KEY = '';
      status = getAiStatus('auto');
      assert.equal(status.activeProvider, 'gemini');
    } finally {
      if (prevGroq === undefined) delete process.env.GROQ_API_KEY;
      else process.env.GROQ_API_KEY = prevGroq;
      if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevGemini;
      if (prevProvider === undefined) delete process.env.AI_PROVIDER;
      else process.env.AI_PROVIDER = prevProvider;
    }
  });
});
