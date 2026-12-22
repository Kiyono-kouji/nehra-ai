import 'server-only';
import { extractText } from 'unpdf';

export async function extractPdfTextFromBase64(base64Data: string): Promise<string> {
  try {
    const bytes = new Uint8Array(Buffer.from(base64Data, 'base64'));
    const result = await extractText(bytes, { mergePages: true });
    if (typeof result.text === 'string') return result.text.trim();
    if (Array.isArray(result.text)) return (result.text as string[]).join('\n\n').trim();
    return '';
  } catch {
    return '';
  }
}

/**
 * Preserves curriculum tables (often located at the end of a multi-semester handbook)
 * alongside a trimmed slice of academic regulations from the front.
 */
export function selectCurriculumRelevantText(fullText: string, maxChars = 28000): string {
  const clean = fullText.trim();
  if (clean.length <= maxChars) return clean;

  const curriculumMatch = clean.match(
    /(STRUKTUR\s+KURIKULUM|DAFTAR\s+MATA\s+KULIAH|KODE\s+MK\b|KURIKULUM\s+(?:PRODI|PROGRAM))/i
  );

  if (!curriculumMatch || curriculumMatch.index === undefined) {
    const headLen = Math.floor(maxChars * 0.4);
    const tailLen = maxChars - headLen - 40;
    return `${clean.slice(0, headLen)}\n\n[...middle trimmed...]\n\n${clean.slice(-tailLen)}`;
  }

  // Start slightly before the matched heading to keep context intact
  const tableStart = Math.max(0, curriculumMatch.index - 200);
  const tableSlice = clean.slice(tableStart);
  const rulesBudget = Math.max(3000, maxChars - tableSlice.length - 60);

  const rulesMatch = clean.match(/(KETENTUAN\s+AKADEMIK|EVALUASI\s+KEMAMPUAN|YUDISIUM)/i);
  const rulesStart = rulesMatch?.index !== undefined ? Math.max(0, rulesMatch.index - 80) : 0;
  const rulesSlice = clean.slice(rulesStart, Math.min(tableStart, rulesStart + rulesBudget));

  if (!rulesSlice.trim()) {
    return tableSlice.slice(-maxChars);
  }
  return `${rulesSlice}\n\n[...curriculum section...]\n\n${tableSlice}`.slice(0, maxChars + 4000);
}
