import { NextResponse } from 'next/server';
import { extractClassScheduleWithGemini, type FileInputPayload } from '@/lib/ai/gemini';
import { ISO_DATE_RE } from '@/lib/domain/time';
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
    const contentType = request.headers.get('content-type') || '';
    let text = '';
    let weekStart = '2026-11-23';
    let aliasId = 'STUDENT_001';
    let image: FileInputPayload | undefined;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      text = String(formData.get('text') || '');
      const rawWeek = String(formData.get('weekStart') || '');
      if (ISO_DATE_RE.test(rawWeek)) weekStart = rawWeek;
      aliasId = String(formData.get('aliasId') || 'STUDENT_001');
      const file = formData.get('file');
      if (file instanceof File && file.size > 0) {
        if (file.size > 10 * 1024 * 1024) {
          return NextResponse.json({ error: 'Image size exceeds 10 MB limit.' }, { status: 400 });
        }
        const buf = Buffer.from(await file.arrayBuffer());
        image = {
          filename: file.name,
          mimeType: file.type || 'image/jpeg',
          base64Data: buf.toString('base64'),
        };
      }
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        text?: string;
        weekStart?: string;
        aliasId?: string;
      };
      text = String(body.text || '');
      if (body.weekStart && ISO_DATE_RE.test(body.weekStart)) weekStart = body.weekStart;
      if (body.aliasId) aliasId = body.aliasId;
    }

    if (!text.trim() && !image?.base64Data) {
      return NextResponse.json(
        { error: 'Enter your class schedule or upload a KRS image first.' },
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

    const result = await extractClassScheduleWithGemini({
      text,
      image,
      weekStart,
      aliasId,
    });

    if (supaUser) {
      await recordAiTokenUsage(supaUser.id, result.tokenUsage, 'usage_image_scans');
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to parse class schedule.' },
      { status: 500 }
    );
  }
}
