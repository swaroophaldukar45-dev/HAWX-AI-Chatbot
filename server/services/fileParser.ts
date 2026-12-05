import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { PDFParse } from 'pdf-parse';
import type { ProcessedAttachment } from '../types.js';

export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB per file

export const SUPPORTED_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'txt',
  'csv',
  'xlsx',
  'xls',
  'ppt',
  'pptx',
  'jpg',
  'jpeg',
  'png',
  'webp',
]);

export class FileValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'FileValidationError';
    this.statusCode = statusCode;
  }
}

const EXTENSION_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function getAttachmentKind(ext: string): ProcessedAttachment['kind'] {
  if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return 'image';
  if (ext === 'pdf') return 'pdf';
  if (['csv', 'xlsx', 'xls'].includes(ext)) return 'spreadsheet';
  if (['ppt', 'pptx'].includes(ext)) return 'presentation';
  if (ext === 'txt') return 'text';
  return 'document';
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function extractPrintableLegacyText(buffer: Buffer): string {
  const utf16Chunks: string[] = [];
  const latinText = buffer.toString('latin1');
  const asciiMatches = latinText.match(/[\x20-\x7E\r\n\t]{12,}/g) ?? [];

  for (const match of asciiMatches) {
    const cleaned = match.replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 12 && /[a-zA-Z]{3,}/.test(cleaned)) {
      utf16Chunks.push(cleaned);
    }
  }

  const combined = Array.from(new Set(utf16Chunks)).join('\n');
  return combined.slice(0, 40000);
}

async function parsePdfText(buffer: Buffer): Promise<{ text: string; pages: number }> {
  const parser = new PDFParse({ data: buffer });
  try {
    const res = await parser.getText();
    return {
      text: (res.text || '').trim().slice(0, 80000),
      pages: res.total || 0,
    };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

async function parsePptx(buffer: Buffer): Promise<{ text: string; slideCount: number }> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return numA - numB;
    });

  if (slideFiles.length === 0) {
    throw new FileValidationError('This PPTX file does not contain readable slides or is corrupted.');
  }

  const slideTexts: string[] = [];
  for (const fileName of slideFiles) {
    const xml = await zip.files[fileName].async('string');
    const slideNumber = fileName.match(/slide(\d+)\.xml/i)?.[1] ?? '?';
    const textMatches = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
      decodeXmlEntities(m[1]).trim()
    );
    const nonEmpty = textMatches.filter(Boolean);
    slideTexts.push(
      `### Slide ${slideNumber}\n${nonEmpty.length > 0 ? nonEmpty.join('\n') : '(No text content on this slide)'}`
    );
  }

  return {
    text: slideTexts.join('\n\n').slice(0, 80000),
    slideCount: slideFiles.length,
  };
}

function parseSpreadsheet(buffer: Buffer, ext: string): { text: string; sheetCount: number } {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new FileValidationError(`The ${ext.toUpperCase()} spreadsheet appears empty or corrupted.`);
  }

  const parts: string[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: '' });
    if (rows.length === 0) {
      parts.push(`### Sheet: ${sheetName}\n(Empty sheet)`);
      continue;
    }

    const maxRows = 250;
    const truncated = rows.length > maxRows;
    const sliced = rows.slice(0, maxRows);
    const colCount = Math.max(...sliced.map((r) => r.length), 1);

    const header = sliced[0].map((cell) => String(cell ?? '').replace(/\|/g, '\\|').trim());
    while (header.length < colCount) header.push('');

    const mdLines: string[] = [
      `### Sheet: ${sheetName} (${rows.length} rows)`,
      `| ${header.join(' | ')} |`,
      `| ${header.map(() => '---').join(' | ')} |`,
    ];

    for (let i = 1; i < sliced.length; i++) {
      const row = sliced[i].map((cell) =>
        String(cell ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim()
      );
      while (row.length < colCount) row.push('');
      mdLines.push(`| ${row.join(' | ')} |`);
    }

    if (truncated) {
      mdLines.push(`\n_(Showing first ${maxRows} of ${rows.length} rows)_`);
    }
    parts.push(mdLines.join('\n'));
  }

  return {
    text: parts.join('\n\n').slice(0, 80000),
    sheetCount: workbook.SheetNames.length,
  };
}

export async function processUploadedFile(file: {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}): Promise<ProcessedAttachment> {
  const ext = path.extname(file.originalname).replace('.', '').toLowerCase();

  if (!ext || !SUPPORTED_EXTENSIONS.has(ext)) {
    throw new FileValidationError(
      `Unsupported file format ".${ext || 'unknown'}". Supported formats: PDF, DOC, DOCX, TXT, CSV, XLSX, XLS, PPT, PPTX, JPG, JPEG, PNG, WEBP.`
    );
  }

  if (file.size === 0 || file.buffer.length === 0) {
    throw new FileValidationError(`The file "${file.originalname}" is empty (0 bytes).`);
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new FileValidationError(
      `The file "${file.originalname}" exceeds the 20 MB maximum size limit.`
    );
  }

  const normalizedMime = EXTENSION_TO_MIME[ext] || file.mimetype || 'application/octet-stream';
  const kind = getAttachmentKind(ext);
  const id = uuidv4();

  if (kind === 'image') {
    return {
      id,
      name: file.originalname,
      size: file.size,
      mimeType: normalizedMime,
      extension: ext,
      kind,
      inlineDataBase64: file.buffer.toString('base64'),
      extractionNote: 'Ready for Vision & OCR analysis',
    };
  }

  if (kind === 'pdf') {
    let extractedText = '';
    let extractionNote = 'Ready for PDF analysis';
    try {
      const parsed = await parsePdfText(file.buffer);
      extractedText = parsed.text;
      extractionNote = extractedText
        ? `Extracted PDF text (${parsed.pages} page${parsed.pages === 1 ? '' : 's'})`
        : 'PDF loaded (no embedded text layer; best analyzed with Gemini or OCR)';
    } catch {
      extractionNote = 'PDF loaded (text extraction fallback; native PDF supported with Gemini)';
    }

    return {
      id,
      name: file.originalname,
      size: file.size,
      mimeType: normalizedMime,
      extension: ext,
      kind,
      inlineDataBase64: file.buffer.toString('base64'),
      extractedText: extractedText || undefined,
      extractionNote,
    };
  }

  if (kind === 'text') {
    const text = file.buffer.toString('utf-8').slice(0, 80000);
    return {
      id,
      name: file.originalname,
      size: file.size,
      mimeType: normalizedMime,
      extension: ext,
      kind,
      extractedText: text,
      extractionNote: `Loaded ${text.length.toLocaleString()} characters`,
    };
  }

  if (ext === 'docx') {
    try {
      const result = await mammoth.extractRawText({ buffer: file.buffer });
      const text = (result.value || '').trim().slice(0, 80000);
      if (!text) {
        throw new FileValidationError(`No readable text could be extracted from "${file.originalname}".`);
      }
      return {
        id,
        name: file.originalname,
        size: file.size,
        mimeType: normalizedMime,
        extension: ext,
        kind,
        extractedText: text,
        extractionNote: `Extracted DOCX text (${text.length.toLocaleString()} chars)`,
      };
    } catch (err) {
      if (err instanceof FileValidationError) throw err;
      throw new FileValidationError(`Could not parse "${file.originalname}". The DOCX file may be corrupted or encrypted.`);
    }
  }

  if (ext === 'doc') {
    const text = extractPrintableLegacyText(file.buffer);
    if (!text) {
      throw new FileValidationError(
        `Legacy binary .doc "${file.originalname}" could not be parsed cleanly. Please convert to .docx or .pdf for best results.`
      );
    }
    return {
      id,
      name: file.originalname,
      size: file.size,
      mimeType: normalizedMime,
      extension: ext,
      kind,
      extractedText: text,
      extractionNote: 'Legacy .doc best-effort text extraction (convert to .docx/.pdf for full fidelity)',
    };
  }

  if (kind === 'spreadsheet') {
    try {
      const { text, sheetCount } = parseSpreadsheet(file.buffer, ext);
      return {
        id,
        name: file.originalname,
        size: file.size,
        mimeType: normalizedMime,
        extension: ext,
        kind,
        extractedText: text,
        extractionNote: `Parsed ${sheetCount} sheet${sheetCount === 1 ? '' : 's'} into structured tables`,
      };
    } catch (err) {
      if (err instanceof FileValidationError) throw err;
      throw new FileValidationError(`Could not read spreadsheet "${file.originalname}". Ensure it is a valid ${ext.toUpperCase()} file.`);
    }
  }

  if (ext === 'pptx') {
    try {
      const { text, slideCount } = await parsePptx(file.buffer);
      return {
        id,
        name: file.originalname,
        size: file.size,
        mimeType: normalizedMime,
        extension: ext,
        kind,
        extractedText: text,
        extractionNote: `Extracted ${slideCount} presentation slide${slideCount === 1 ? '' : 's'}`,
      };
    } catch (err) {
      if (err instanceof FileValidationError) throw err;
      throw new FileValidationError(`Could not read presentation "${file.originalname}". The PPTX file may be corrupted.`);
    }
  }

  if (ext === 'ppt') {
    const text = extractPrintableLegacyText(file.buffer);
    if (!text) {
      throw new FileValidationError(
        `Legacy binary .ppt "${file.originalname}" could not be parsed cleanly. Please save as .pptx or .pdf for full analysis.`
      );
    }
    return {
      id,
      name: file.originalname,
      size: file.size,
      mimeType: normalizedMime,
      extension: ext,
      kind,
      extractedText: text,
      extractionNote: 'Legacy .ppt best-effort text extraction (save as .pptx/.pdf for full fidelity)',
    };
  }

  throw new FileValidationError(`Unhandled file type ".${ext}".`);
}
