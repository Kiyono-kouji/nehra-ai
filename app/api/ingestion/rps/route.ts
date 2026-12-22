import { NextResponse } from 'next/server';
import { extractRpsWithGemini, type FileInputPayload } from '@/lib/ai/gemini';
import {
  checkTokenQuota,
  getAuthenticatedSupabaseUser,
  recordAiTokenUsage,
  requireApiAuth,
} from '@/lib/supabase/repository';

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const formData = await request.formData();
    const pastedText = String(formData.get('text') || '');
    const file = formData.get('file');
    const aliasId = String(formData.get('aliasId') || 'STUDENT_001');
    const targetSemester = String(formData.get('targetSemester') || '').trim() || undefined;

    let payload: FileInputPayload = {
      filename: 'RPS_Manual.txt',
      mimeType: 'text/plain',
      textContent: pastedText,
    };

    if (file instanceof File && file.size > 0) {
      if (file.size > 15 * 1024 * 1024) {
        return NextResponse.json({ error: 'File size exceeds 15 MB limit.' }, { status: 400 });
      }
      const isText =
        file.type.startsWith('text/') ||
        /\.(txt|md|csv)$/i.test(file.name);
      if (isText) {
        payload = {
          filename: file.name,
          mimeType: file.type || 'text/plain',
          textContent: `${pastedText}\n${await file.text()}`.trim(),
        };
      } else {
        const buf = Buffer.from(await file.arrayBuffer());
        payload = {
          filename: file.name,
          mimeType: file.type || 'application/pdf',
          base64Data: buf.toString('base64'),
          textContent: pastedText,
        };
      }
    }

    if (!payload.textContent?.trim() && !payload.base64Data) {
      return NextResponse.json(
        { error: 'Upload an RPS file or paste syllabus text first.' },
        { status: 400 }
      );
    }

    const supaUser = await getAuthenticatedSupabaseUser();
    if (supaUser) {
      const quota = await checkTokenQuota(supaUser.id);
      if (!quota.allowed) {
        return NextResponse.json(
          {
            error: 'Monthly AI token limit reached. Upgrade your plan in Plans and Billing to continue.',
            quotaExceeded: true,
            quota,
          },
          { status: 429 }
        );
      }
    }

    const result = await extractRpsWithGemini(payload, 'gemini-3.5-flash-lite', aliasId, targetSemester);
    if (supaUser) {
      await recordAiTokenUsage(supaUser.id, result.tokenUsage, 'usage_image_scans');
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to extract RPS.' },
      { status: 500 }
    );
  }
}
