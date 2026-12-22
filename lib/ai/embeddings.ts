import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { isGeminiConfigured } from '@/lib/config/env';
import { sanitizeForAi } from '@/lib/domain/privacy';

export const EMBEDDING_MODEL = 'gemini-embedding-001';
export const EMBEDDING_DIM = 768;

const BATCH_SIZE = 16;

function getClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) return null;
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
}

export function toPgVectorLiteral(vec: number[]): string {
  return `[${vec.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0)).join(',')}]`;
}

export async function embedDocumentChunks(
  texts: string[],
  aliasId = 'STUDENT_001'
): Promise<number[][] | null> {
  if (texts.length === 0) return [];
  const ai = getClient();
  if (!ai) return null;

  const allVectors: number[][] = [];
  try {
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts
        .slice(i, i + BATCH_SIZE)
        .map((t) => sanitizeForAi(t, aliasId).sanitized.slice(0, 6000));

      const res = await ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: batch,
        config: {
          outputDimensionality: EMBEDDING_DIM,
          taskType: 'RETRIEVAL_DOCUMENT',
        },
      });

      const vectors = (res.embeddings || []).map((item) => item.values || []);
      if (vectors.length !== batch.length || vectors.some((v) => v.length !== EMBEDDING_DIM)) {
        return null;
      }
      allVectors.push(...vectors);
    }
    return allVectors;
  } catch {
    return null;
  }
}

export async function embedQueryText(
  query: string,
  aliasId = 'STUDENT_001'
): Promise<number[] | null> {
  const ai = getClient();
  if (!ai) return null;

  const sanitized = sanitizeForAi(query, aliasId).sanitized.trim().slice(0, 4000);
  if (!sanitized) return null;

  try {
    const res = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: sanitized,
      config: {
        outputDimensionality: EMBEDDING_DIM,
        taskType: 'RETRIEVAL_QUERY',
      },
    });
    const values = res.embeddings?.[0]?.values;
    if (!values || values.length !== EMBEDDING_DIM) return null;
    return values;
  } catch {
    return null;
  }
}
