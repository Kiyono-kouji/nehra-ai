import 'server-only';
import JSZip from 'jszip';
import { GoogleGenAI } from '@google/genai';
import { isGeminiConfigured } from '@/lib/config/env';
import { sanitizeForAi } from '@/lib/domain/privacy';
import { extractPdfTextFromBase64 } from './pdf';
import { callOpenRouterChat } from './providers';

export interface ExtractedMaterialResult {
  filename: string;
  format: string;
  sections: number;
  location_ref: string;
  content: string;
}

const MAX_CONTENT_CHARS = 24000;

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractXmlTagsText(xml: string, tagPattern: string): string[] {
  const re = new RegExp(`<${tagPattern}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagPattern}>`, 'gi');
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    const inner = decodeXmlEntities(match[1].replace(/<[^>]+>/g, '')).trim();
    if (inner) out.push(inner);
  }
  return out;
}

async function extractPptx(buffer: Buffer): Promise<{ text: string; sections: number; ref: string }> {
  const zip = await JSZip.loadAsync(buffer);
  const slideEntries = Object.keys(zip.files)
    .map((path) => {
      const m = path.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return m ? { path, num: Number(m[1]) } : null;
    })
    .filter((x): x is { path: string; num: number } => Boolean(x))
    .sort((a, b) => a.num - b.num);

  const slideBlocks: string[] = [];
  for (const slide of slideEntries) {
    const xml = await zip.files[slide.path].async('string');
    const runs = extractXmlTagsText(xml, 'a:t');
    if (runs.length > 0) {
      slideBlocks.push(`Slide ${slide.num}:\n${runs.join(' ')}`);
    }
  }

  return {
    text: normalizeWhitespace(slideBlocks.join('\n\n')),
    sections: Math.max(1, slideEntries.length),
    ref: `${Math.max(1, slideEntries.length)} slide`,
  };
}

async function extractDocx(buffer: Buffer): Promise<{ text: string; sections: number; ref: string }> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.files['word/document.xml'];
  if (!docFile) {
    return { text: '', sections: 1, ref: 'DOCX' };
  }
  const xml = await docFile.async('string');
  const paragraphs = xml.split(/<\/w:p>/i);
  const lines: string[] = [];
  for (const p of paragraphs) {
    const runs = extractXmlTagsText(p, 'w:t');
    const joined = runs.join('').trim();
    if (joined) lines.push(joined);
  }
  const text = normalizeWhitespace(lines.join('\n\n'));
  return {
    text,
    sections: Math.max(1, Math.ceil(lines.length / 8)),
    ref: `${lines.length} paragraf`,
  };
}

async function extractOdf(buffer: Buffer, ext: string): Promise<{ text: string; sections: number; ref: string }> {
  const zip = await JSZip.loadAsync(buffer);
  const contentFile = zip.files['content.xml'];
  if (!contentFile) return { text: '', sections: 1, ref: ext.toUpperCase() };
  const xml = await contentFile.async('string');
  const blocks = extractXmlTagsText(xml, 'text:p');
  const text = normalizeWhitespace(blocks.join('\n\n'));
  return {
    text,
    sections: Math.max(1, Math.ceil(blocks.length / 8)),
    ref: ext.toUpperCase(),
  };
}

async function extractXlsx(buffer: Buffer): Promise<{ text: string; sections: number; ref: string }> {
  const zip = await JSZip.loadAsync(buffer);
  const sheetFiles = Object.keys(zip.files).filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p));
  const sharedStringsFile = zip.files['xl/sharedStrings.xml'];
  let text = '';
  if (sharedStringsFile) {
    const xml = await sharedStringsFile.async('string');
    const strings = extractXmlTagsText(xml, 't');
    text = normalizeWhitespace(strings.join('\n'));
  }
  if (!text) {
    const chunks: string[] = [];
    for (const path of sheetFiles.sort()) {
      const xml = await zip.files[path].async('string');
      chunks.push(extractXmlTagsText(xml, 'v').join(', '));
    }
    text = normalizeWhitespace(chunks.join('\n\n'));
  }
  return {
    text,
    sections: Math.max(1, sheetFiles.length),
    ref: `${Math.max(1, sheetFiles.length)} sheet`,
  };
}

function extractRtfText(raw: string): string {
  return normalizeWhitespace(
    raw
      .replace(/\\par[d]?/gi, '\n')
      .replace(/\\tab/gi, ' ')
      .replace(/\\'[0-9a-f]{2}/gi, '')
      .replace(/\\[a-z]+-?\d* ?/gi, '')
      .replace(/[{}]/g, '')
  );
}

function extractHtmlText(raw: string): string {
  return normalizeWhitespace(
    decodeXmlEntities(
      raw
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<\/(p|div|li|h[1-6]|tr|br)>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
    )
  );
}

function extractLegacyPrintableRuns(buffer: Buffer): string {
  const utf16 = buffer.toString('utf16le');
  const utf16Runs = utf16.match(/[A-Za-z0-9À-ÿ][A-Za-z0-9À-ÿ .,;:!?()\/\-'"\n]{20,}/g) || [];
  const latin = buffer.toString('latin1');
  const asciiRuns = latin.match(/[A-Za-z0-9][A-Za-z0-9 .,;:!?()\/\-'"\n]{20,}/g) || [];
  const best = utf16Runs.join('\n').length > asciiRuns.join('\n').length ? utf16Runs : asciiRuns;
  const cleaned = best
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => !/^[A-Z0-9_]+$/.test(s) && s.split(' ').length >= 3);
  return normalizeWhitespace(cleaned.slice(0, 200).join('\n\n'));
}

async function transcribeBinaryWithAi(
  base64Data: string,
  mimeType: string,
  filename: string
): Promise<string> {
  const prompt = `Extract clean, structured study notes text from this uploaded course material (${filename}). Preserve headings, bullet points, definitions, and formulas. Output plain text/markdown only, no em dashes or emojis.`;

  if (isGeminiConfigured()) {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
      const res = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: [
          { text: prompt },
          { inlineData: { mimeType, data: base64Data } },
        ] as never,
      });
      const text = res.text?.trim() || '';
      if (text) return normalizeWhitespace(text);
    } catch {
      // Fall through to OpenRouter image fallback if applicable.
    }
  }

  if (mimeType.startsWith('image/')) {
    const orRes = await callOpenRouterChat({
      prompt,
      imageDataUrl: `data:${mimeType};base64,${base64Data}`,
      timeoutMs: 30000,
    });
    if (orRes?.text?.trim()) return normalizeWhitespace(orRes.text);
  }

  return '';
}

export async function extractMaterialDocument(params: {
  filename: string;
  mimeType: string;
  buffer: Buffer;
  aliasId?: string;
}): Promise<ExtractedMaterialResult> {
  const ext = (params.filename.split('.').pop() || 'txt').toLowerCase();
  const format = ext.toUpperCase();
  const safeAlias = params.aliasId || 'STUDENT_001';
  const base64Data = params.buffer.toString('base64');

  let content = '';
  let sections = 1;
  let locationRef = format;

  if (ext === 'pdf' || params.mimeType === 'application/pdf') {
    content = await extractPdfTextFromBase64(base64Data);
    if (content.length < 40) {
      const aiText = await transcribeBinaryWithAi(base64Data, 'application/pdf', params.filename);
      if (aiText) content = aiText;
    }
    sections = Math.max(1, content ? content.split(/\n\n+/).length : 1);
    locationRef = 'Dokumen PDF';
  } else if (ext === 'pptx') {
    const parsed = await extractPptx(params.buffer);
    content = parsed.text;
    sections = parsed.sections;
    locationRef = parsed.ref;
  } else if (ext === 'docx') {
    const parsed = await extractDocx(params.buffer);
    content = parsed.text;
    sections = parsed.sections;
    locationRef = parsed.ref;
  } else if (ext === 'odt' || ext === 'odp') {
    const parsed = await extractOdf(params.buffer, ext);
    content = parsed.text;
    sections = parsed.sections;
    locationRef = parsed.ref;
  } else if (ext === 'xlsx') {
    const parsed = await extractXlsx(params.buffer);
    content = parsed.text;
    sections = parsed.sections;
    locationRef = parsed.ref;
  } else if (ext === 'rtf') {
    content = extractRtfText(params.buffer.toString('utf8'));
    sections = Math.max(1, content.split(/\n\n+/).length);
    locationRef = 'Dokumen RTF';
  } else if (ext === 'html' || ext === 'htm' || ext === 'xml') {
    content = extractHtmlText(params.buffer.toString('utf8'));
    sections = Math.max(1, content.split(/\n\n+/).length);
    locationRef = `Dokumen ${format}`;
  } else if (
    ['txt', 'md', 'csv', 'json'].includes(ext) ||
    params.mimeType.startsWith('text/')
  ) {
    content = normalizeWhitespace(params.buffer.toString('utf8'));
    sections = Math.max(1, content.split(/\n\n+/).length);
    locationRef = 'Dokumen Teks';
  } else if (params.mimeType.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
    const resolvedMime = params.mimeType.startsWith('image/')
      ? params.mimeType
      : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
    content = await transcribeBinaryWithAi(base64Data, resolvedMime, params.filename);
    sections = Math.max(1, content ? content.split(/\n\n+/).length : 1);
    locationRef = 'Gambar Materi';
  } else if (ext === 'doc' || ext === 'ppt' || ext === 'xls') {
    content = extractLegacyPrintableRuns(params.buffer);
    if (content.length < 60 && isGeminiConfigured()) {
      const fallbackMime =
        params.mimeType || 'application/octet-stream';
      const aiText = await transcribeBinaryWithAi(base64Data, fallbackMime, params.filename);
      if (aiText) content = aiText;
    }
    sections = Math.max(1, content ? Math.ceil(content.split(/\n\n+/).length / 3) : 1);
    locationRef = `Dokumen ${format}`;
  } else {
    content = extractLegacyPrintableRuns(params.buffer);
    sections = Math.max(1, content ? Math.ceil(content.split(/\n\n+/).length / 3) : 1);
    locationRef = `Dokumen ${format}`;
  }

  if (!content.trim()) {
    throw new Error(
      ext === 'doc' || ext === 'ppt' || ext === 'xls'
        ? `Format lama (.${ext}) sulit dibaca. Simpan ulang sebagai .docx, .pptx, atau .pdf lalu unggah kembali.`
        : `Tidak ada teks yang berhasil diekstrak dari ${params.filename}. Tempel isi materi secara manual jika dokumen berupa hasil scan.`
    );
  }

  const sanitized = sanitizeForAi(content, safeAlias).sanitized.slice(0, MAX_CONTENT_CHARS);

  return {
    filename: params.filename,
    format,
    sections,
    location_ref: locationRef,
    content: sanitized,
  };
}
