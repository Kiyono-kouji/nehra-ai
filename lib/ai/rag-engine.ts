import 'server-only';
import {
  chunkMaterialText,
  cosineSimilarity,
  formatChunksForPrompt,
  rankChunksLexical,
  type ChunkCandidate,
  type RankedChunk,
} from '@/lib/domain/rag';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type {
  MaterialItem,
  RagCitation,
  RagExecutionPath,
  RagRetrievalMeta,
  RagRetrievalPreference,
  RagStrategyMode,
} from '@/lib/types/domain';
import { embedDocumentChunks, embedQueryText, toPgVectorLiteral } from './embeddings';

export const RAG_BRANCH_STRATEGY: RagStrategyMode = 'hybrid-rag';
export const HYBRID_QUESTION_CHAR_THRESHOLD = 18_000;
export const HYBRID_SUMMARY_CHAR_THRESHOLD = 24_000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_INDEXED_CHUNKS_PER_SEMESTER = 160;
const MAX_MEMORY_VECTOR_CHUNKS = 48;

function flattenMaterialsToChunks(materials: MaterialItem[], maxTotal = 200): ChunkCandidate[] {
  const chunks: ChunkCandidate[] = [];
  for (const m of materials) {
    if (chunks.length >= maxTotal) break;
    const perFileMax = Math.max(1, Math.min(80, maxTotal - chunks.length));
    const built = chunkMaterialText(m.content || '', { maxChunks: perFileMax });
    for (const c of built) {
      chunks.push({
        course_code: String(m.course_code || 'UMUM').toUpperCase(),
        filename: m.filename || 'Materi.txt',
        chunkIndex: c.chunkIndex,
        content: c.content,
      });
    }
  }
  return chunks;
}

function buildEffectiveQuery(
  mode: 'summarize' | 'question' | 'generate_sessions',
  rawQuery: string
): string {
  const trimmed = String(rawQuery || '').trim();
  if (mode === 'question' && trimmed) return trimmed;
  if (mode === 'summarize') {
    return trimmed
      ? `ringkasan konsep utama ${trimmed}`
      : 'ringkasan topik utama konsep definisi rumus capaian pembelajaran summary key concepts';
  }
  if (mode === 'generate_sessions') {
    return trimmed
      ? `topik belajar ujian latihan soal ${trimmed}`
      : 'bab inti latihan soal materi ujian prasyarat core chapters exam topics';
  }
  return 'konsep utama materi kuliah key concepts';
}

function toCitations(ranked: RankedChunk[]): {
  citations: RagCitation[];
  promptBlocks: Array<{
    ref: string;
    course_code: string;
    filename: string;
    chunkIndex: number;
    content: string;
  }>;
} {
  const citations: RagCitation[] = [];
  const promptBlocks: Array<{
    ref: string;
    course_code: string;
    filename: string;
    chunkIndex: number;
    content: string;
  }> = [];

  ranked.forEach((item, idx) => {
    const ref = `S${idx + 1}`;
    const excerptClean = item.content.replace(/\s+/g, ' ').trim();
    citations.push({
      ref,
      course_code: item.course_code,
      filename: item.filename,
      chunkIndex: item.chunkIndex,
      similarity: Math.max(0, Math.min(1, Number((item.similarity || 0).toFixed(3)))),
      excerpt: excerptClean.length > 150 ? `${excerptClean.slice(0, 147)}...` : excerptClean,
    });
    promptBlocks.push({
      ref,
      course_code: item.course_code,
      filename: item.filename,
      chunkIndex: item.chunkIndex,
      content: item.content,
    });
  });

  return { citations, promptBlocks };
}

/**
 * Indexes all semester materials into Supabase pgvector (public.material_chunks).
 * Gracefully no-ops if the pgvector migration has not yet been applied.
 */
export async function indexSemesterMaterialsForRag(
  userId: string,
  semesterId: string,
  materials: MaterialItem[],
  aliasId = 'STUDENT_001'
): Promise<void> {
  if (!UUID_RE.test(semesterId)) return;
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return;

    const delRes = await supabase
      .from('material_chunks')
      .delete()
      .eq('semester_id', semesterId)
      .eq('user_id', userId);
    if (delRes.error) return;

    const candidates = flattenMaterialsToChunks(materials, MAX_INDEXED_CHUNKS_PER_SEMESTER);
    if (candidates.length === 0) return;

    const embeddings = await embedDocumentChunks(
      candidates.map((c) => `${c.course_code} | ${c.filename}\n${c.content}`),
      aliasId
    );
    if (!embeddings || embeddings.length !== candidates.length) return;

    const rows = candidates.map((c, idx) => ({
      semester_id: semesterId,
      user_id: userId,
      course_code: c.course_code,
      filename: c.filename,
      chunk_index: c.chunkIndex,
      content: c.content,
      token_estimate: Math.max(1, Math.ceil(c.content.length / 4)),
      embedding: toPgVectorLiteral(embeddings[idx]),
    }));

    for (let i = 0; i < rows.length; i += 40) {
      const { error } = await supabase.from('material_chunks').insert(rows.slice(i, i + 40));
      if (error) return;
    }
  } catch {
    // Non-fatal: retrieval falls back to in-memory vector / lexical chunk search.
  }
}

function buildFullContext(materials: MaterialItem[]): string {
  return materials
    .map((m) => `[${String(m.course_code || 'UMUM').toUpperCase()} - ${m.filename}]\n${m.content}`)
    .join('\n\n')
    .slice(0, HYBRID_SUMMARY_CHAR_THRESHOLD);
}

export async function retrieveMaterialContext(params: {
  userId?: string;
  semesterId?: string;
  query: string;
  mode: 'summarize' | 'question' | 'generate_sessions';
  materials: MaterialItem[];
  courseCode?: string;
  filename?: string;
  aliasId: string;
  topK?: number;
  retrievalPreference?: RagRetrievalPreference;
}): Promise<{ promptContext: string; ragMeta: RagRetrievalMeta }> {
  const sourceChars = params.materials.reduce((sum, m) => sum + (m.content?.length || 0), 0);
  const preference: RagRetrievalPreference = params.retrievalPreference || 'auto';
  const isSummaryLike = params.mode === 'summarize' || params.mode === 'generate_sessions';

  let useFullContext = false;
  let routeReason: RagRetrievalMeta['reason'] = 'large_corpus_rag';

  if (preference === 'full-context') {
    useFullContext = true;
    routeReason = 'manual_override';
  } else if (preference === 'vector-rag') {
    useFullContext = false;
    routeReason = 'manual_override';
  } else if (isSummaryLike && sourceChars <= HYBRID_SUMMARY_CHAR_THRESHOLD) {
    useFullContext = true;
    routeReason = 'summary_full_context';
  } else if (!isSummaryLike && sourceChars < HYBRID_QUESTION_CHAR_THRESHOLD) {
    useFullContext = true;
    routeReason = 'below_threshold';
  } else {
    useFullContext = false;
    routeReason = 'large_corpus_rag';
  }

  if (useFullContext) {
    const promptContext = buildFullContext(params.materials);
    return {
      promptContext,
      ragMeta: {
        strategy: RAG_BRANCH_STRATEGY,
        executionPath: 'full-context',
        reason: routeReason,
        chunksRetrieved: 0,
        totalChunksScanned: 0,
        sourceChars,
        sentChars: promptContext.length,
        citations: [],
      },
    };
  }

  const k = Math.max(1, Math.min(12, params.topK ?? (params.mode === 'question' ? 6 : 8)));
  const effectiveQuery = buildEffectiveQuery(params.mode, params.query);
  const allCandidates = flattenMaterialsToChunks(params.materials, 240);

  let ranked: RankedChunk[] = [];
  let executionPath: RagExecutionPath = 'lexical-fallback';
  let totalChunksScanned = allCandidates.length;

  const queryVec = await embedQueryText(effectiveQuery, params.aliasId);

  // 1. Primary path: Supabase pgvector HNSW RPC (RLS + auth.uid() isolated)
  if (queryVec && params.userId && params.semesterId && UUID_RE.test(params.semesterId)) {
    try {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const rpcRes = await supabase.rpc('match_material_chunks', {
          query_embedding: toPgVectorLiteral(queryVec),
          p_semester_id: params.semesterId,
          p_course_code: params.courseCode ? params.courseCode.toUpperCase() : null,
          p_filename: params.filename || null,
          match_count: k,
        });
        if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length > 0) {
          ranked = (rpcRes.data as Array<{
            course_code: string;
            filename: string;
            chunk_index: number;
            content: string;
            similarity: number;
          }>).map((row) => ({
            course_code: row.course_code,
            filename: row.filename,
            chunkIndex: Number(row.chunk_index || 0),
            content: row.content,
            similarity: Number(row.similarity || 0),
          }));
          executionPath = 'pgvector';
          totalChunksScanned = Math.max(allCandidates.length, ranked.length);
        }
      }
    } catch {
      // Fall through to in-memory vector search
    }
  }

  // 2. Fallback path: in-memory vector cosine search (when pgvector table not yet indexed/migrated)
  if (ranked.length === 0 && queryVec && allCandidates.length > 0) {
    const subset = allCandidates.slice(0, MAX_MEMORY_VECTOR_CHUNKS);
    const chunkVectors = await embedDocumentChunks(
      subset.map((c) => `${c.course_code} | ${c.filename}\n${c.content}`),
      params.aliasId
    );
    if (chunkVectors && chunkVectors.length === subset.length) {
      ranked = subset
        .map((c, idx) => ({
          ...c,
          similarity: cosineSimilarity(queryVec, chunkVectors[idx]),
        }))
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, k);
      executionPath = 'vector-memory';
      totalChunksScanned = subset.length;
    }
  }

  // 3. Final fallback: TF-IDF lexical chunk ranking (zero network / offline safe)
  if (ranked.length === 0 && allCandidates.length > 0) {
    ranked = rankChunksLexical(effectiveQuery, allCandidates, k);
    executionPath = 'lexical-fallback';
    totalChunksScanned = allCandidates.length;
  }

  const { citations, promptBlocks } = toCitations(ranked);
  const promptContext = formatChunksForPrompt(promptBlocks);

  return {
    promptContext,
    ragMeta: {
      strategy: RAG_BRANCH_STRATEGY,
      executionPath,
      reason: routeReason,
      chunksRetrieved: citations.length,
      totalChunksScanned,
      sourceChars,
      sentChars: promptContext.length,
      citations,
    },
  };
}
