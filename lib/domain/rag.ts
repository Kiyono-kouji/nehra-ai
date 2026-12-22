export interface TextChunk {
  chunkIndex: number;
  content: string;
  charCount: number;
  tokenEstimate: number;
}

export interface ChunkCandidate {
  course_code: string;
  filename: string;
  chunkIndex: number;
  content: string;
}

export interface RankedChunk extends ChunkCandidate {
  similarity: number;
}

const STOPWORDS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'pada', 'adalah', 'ini', 'itu',
  'atau', 'juga', 'akan', 'bisa', 'dapat', 'dalam', 'sebagai', 'oleh', 'agar', 'tidak',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'what',
  'how', 'why', 'when', 'where', 'into', 'about', 'have', 'has', 'had', 'not', 'but',
  'apa', 'bagaimana', 'kenapa', 'mengapa', 'kapan', 'dimana', 'tolong', 'jelaskan',
  'ringkas', 'materi', 'kuliah', 'explain', 'summarize', 'notes', 'please',
]);

function splitOversizedSegment(segment: string, chunkSize: number, overlap: number): string[] {
  const clean = segment.trim();
  if (clean.length <= chunkSize) return clean ? [clean] : [];
  const step = Math.max(120, chunkSize - overlap);
  const slices: string[] = [];
  for (let start = 0; start < clean.length; start += step) {
    const end = Math.min(clean.length, start + chunkSize);
    const piece = clean.slice(start, end).trim();
    if (piece) slices.push(piece);
    if (end >= clean.length) break;
  }
  return slices;
}

export function chunkMaterialText(
  text: string,
  opts: { chunkSize?: number; overlap?: number; maxChunks?: number } = {}
): TextChunk[] {
  const chunkSize = Math.max(300, opts.chunkSize ?? 1100);
  const overlap = Math.max(0, Math.min(chunkSize - 100, opts.overlap ?? 180));
  const maxChunks = Math.max(1, opts.maxChunks ?? 80);

  const normalized = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const units: string[] = [];
  for (const para of paragraphs) {
    if (para.length <= chunkSize) {
      units.push(para);
      continue;
    }
    const sentences = para.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
    for (const s of sentences) {
      units.push(...splitOversizedSegment(s, chunkSize, overlap));
    }
  }

  const rawChunks: string[] = [];
  let current = '';

  for (const unit of units) {
    if (rawChunks.length >= maxChunks) break;
    const candidate = current ? `${current}\n\n${unit}` : unit;
    if (candidate.length <= chunkSize) {
      current = candidate;
      continue;
    }
    if (current) {
      rawChunks.push(current);
      if (rawChunks.length >= maxChunks) {
        current = '';
        break;
      }
      const tail = overlap > 0 ? current.slice(-overlap).trim() : '';
      const withOverlap = tail ? `${tail}\n\n${unit}` : unit;
      if (withOverlap.length <= chunkSize) {
        current = withOverlap;
      } else {
        rawChunks.push(...splitOversizedSegment(unit, chunkSize, overlap));
        current = '';
      }
    } else {
      rawChunks.push(...splitOversizedSegment(unit, chunkSize, overlap));
      current = '';
    }
  }

  if (current && rawChunks.length < maxChunks) {
    rawChunks.push(current);
  }

  return rawChunks.slice(0, maxChunks).map((content, chunkIndex) => ({
    chunkIndex,
    content,
    charCount: content.length,
    tokenEstimate: Math.max(1, Math.ceil(content.length / 4)),
  }));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

function tokenizeKeywords(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok));
}

export function rankChunksLexical(
  query: string,
  chunks: ChunkCandidate[],
  topK: number
): RankedChunk[] {
  if (chunks.length === 0) return [];
  const k = Math.max(1, topK);
  const queryTokens = tokenizeKeywords(query);
  const uniqueQuery = Array.from(new Set(queryTokens));
  const cleanPhrase = String(query || '').trim().toLowerCase();

  if (uniqueQuery.length === 0) {
    return chunks.slice(0, k).map((c, idx) => ({
      ...c,
      similarity: Math.max(0.15, Number((0.6 - idx * 0.05).toFixed(3))),
    }));
  }

  const docFreq = new Map<string, number>();
  const tokenizedDocs = chunks.map((chunk) => {
    const tokens = tokenizeKeywords(`${chunk.course_code} ${chunk.filename} ${chunk.content}`);
    const freq = new Map<string, number>();
    for (const tok of tokens) {
      freq.set(tok, (freq.get(tok) || 0) + 1);
    }
    for (const q of uniqueQuery) {
      if (freq.has(q)) docFreq.set(q, (docFreq.get(q) || 0) + 1);
    }
    return { freq, length: Math.max(1, tokens.length), lower: chunk.content.toLowerCase() };
  });

  const totalDocs = chunks.length;
  const rawScores = chunks.map((chunk, idx) => {
    const doc = tokenizedDocs[idx];
    let score = 0;
    for (const q of uniqueQuery) {
      const tf = doc.freq.get(q) || 0;
      if (tf === 0) continue;
      const df = docFreq.get(q) || 1;
      const idf = Math.log(1 + (totalDocs + 1) / (df + 0.5));
      score += (1 + Math.log(tf)) * idf;
    }
    if (cleanPhrase.length >= 4 && doc.lower.includes(cleanPhrase)) {
      score += 2.5;
    }
    score /= Math.log(10 + doc.length);
    return { chunk, score };
  });

  const maxScore = Math.max(...rawScores.map((r) => r.score), 0);
  const sorted = rawScores
    .sort((a, b) => b.score - a.score || a.chunk.chunkIndex - b.chunk.chunkIndex)
    .slice(0, k);

  return sorted.map(({ chunk, score }, idx) => ({
    ...chunk,
    similarity:
      maxScore > 0
        ? Math.max(0, Math.min(1, Number((score / maxScore).toFixed(3))))
        : Math.max(0.1, Number((0.4 - idx * 0.04).toFixed(3))),
  }));
}

export function formatChunksForPrompt(
  chunks: Array<{
    ref: string;
    course_code: string;
    filename: string;
    chunkIndex: number;
    content: string;
  }>
): string {
  return chunks
    .map(
      (c) =>
        `[${c.ref}] (${c.course_code} | ${c.filename} | Chunk #${c.chunkIndex + 1})\n${c.content}`
    )
    .join('\n\n');
}
