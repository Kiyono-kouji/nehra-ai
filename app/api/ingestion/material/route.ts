import { NextResponse } from 'next/server';
import { extractMaterialDocument } from '@/lib/ai/document-extract';
import { requireApiAuth } from '@/lib/supabase/repository';

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const aliasId = String(formData.get('aliasId') || 'STUDENT_001');

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: 'File dokumen wajib diunggah.' }, { status: 400 });
    }

    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json({ error: 'Ukuran file melebihi batas 15 MB.' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const extracted = await extractMaterialDocument({
      filename: file.name,
      mimeType: file.type || 'application/octet-stream',
      buffer,
      aliasId,
    });

    return NextResponse.json(extracted);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal mengekstrak dokumen materi.' },
      { status: 400 }
    );
  }
}
