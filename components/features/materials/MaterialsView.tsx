'use client';

import React, { useMemo, useState } from 'react';
import { Icon } from '@/components/icons/NehraIcons';
import {
  Badge,
  Button,
  Modal,
  SelectField,
  StateBlock,
  TextArea,
  TextField,
} from '@/components/ui/Primitives';
import { SimpleMarkdown } from '@/components/ui/SimpleMarkdown';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import { useI18n } from '@/lib/i18n/context';
import type { RagRetrievalMeta, RagRetrievalPreference } from '@/lib/types/domain';

const ACCEPTED_TYPES =
  '.pdf,.ppt,.pptx,.doc,.docx,.odt,.odp,.xls,.xlsx,.rtf,.txt,.md,.csv,.json,.html,.htm,.xml,image/*';

export function MaterialsView() {
  const { locale, t } = useI18n();
  const { user, activeSemester, updateActiveSemester, updateUser, showToast } = useWorkspace();

  const [courseFilter, setCourseFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState<string>('ALL');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [lastTokens, setLastTokens] = useState<{ inputTokens: number; outputTokens: number; totalTokens: number } | null>(null);
  const [lastRagMeta, setLastRagMeta] = useState<RagRetrievalMeta | null>(null);
  const [retrievalPref, setRetrievalPref] = useState<RagRetrievalPreference>('auto');
  const [busy, setBusy] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [newCourse, setNewCourse] = useState(activeSemester.data.courses[0]?.course_code || 'UMUM');
  const [newFilename, setNewFilename] = useState('');
  const [newFormat, setNewFormat] = useState('TXT');
  const [newSections, setNewSections] = useState(1);
  const [newLocationRef, setNewLocationRef] = useState('Dokumen Unggahan');
  const [newContent, setNewContent] = useState('');

  const availableCourses = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of activeSemester.data.courses) {
      map.set(c.course_code.toUpperCase(), c.course_name || c.course_code);
    }
    for (const s of activeSemester.data.schedule) {
      const code = s.course_code.toUpperCase();
      if (!map.has(code)) map.set(code, s.course_name || s.course_code);
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [activeSemester.data.courses, activeSemester.data.schedule]);

  const materials = activeSemester.data.materials;
  const courseCodes = ['ALL', ...Array.from(new Set(materials.map((m) => m.course_code)))];
  const filtered =
    courseFilter === 'ALL' ? materials : materials.filter((m) => m.course_code === courseFilter);

  const handleRunAi = async (mode: 'summarize' | 'question' | 'generate_sessions') => {
    const targets = selectedId === 'ALL' ? filtered : materials.filter((m) => m.id === selectedId);
    if (!targets.length) return;
    const selectedSingle = selectedId !== 'ALL' ? targets[0] : null;
    setBusy(true);
    try {
      const res = await fetch('/api/ai/materials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          question,
          materials: targets,
          locale,
          planId: user.plan,
          aliasId: user.aliasId,
          semesterId: activeSemester.id,
          courseCode: courseFilter !== 'ALL' ? courseFilter : undefined,
          filename: selectedSingle?.filename,
          retrievalPreference: retrievalPref,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t.common.errorGeneric);
      setAnswer(json.answer);
      setLastTokens(json.tokenUsage || null);
      setLastRagMeta(json.ragMeta || null);
      const addIn = Math.max(0, Number(json.tokenUsage?.inputTokens || 0));
      const addOut = Math.max(0, Number(json.tokenUsage?.outputTokens || 0));
      const addTotal = Math.max(0, Number(json.tokenUsage?.totalTokens || addIn + addOut));
      updateUser((u) => ({
        ...u,
        usage: {
          ...u.usage,
          aiTokens: u.usage.aiTokens + addTotal,
          inputTokens: u.usage.inputTokens + addIn,
          outputTokens: u.usage.outputTokens + addOut,
          materialQueries: u.usage.materialQueries + 1,
        },
      }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.common.errorGeneric, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtractError('');
    setExtracting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('aliasId', user.aliasId);
      const res = await fetch('/api/ingestion/material', { method: 'POST', body: fd });
      const json = (await res.json()) as {
        filename?: string;
        format?: string;
        sections?: number;
        location_ref?: string;
        content?: string;
        error?: string;
      };
      if (!res.ok || !json.content) {
        throw new Error(json.error || t.common.errorGeneric);
      }
      setNewFilename(json.filename || file.name);
      setNewFormat(json.format || file.name.split('.').pop()?.toUpperCase() || 'DOC');
      setNewSections(Math.max(1, Number(json.sections) || 1));
      setNewLocationRef(json.location_ref || 'Dokumen Unggahan');
      setNewContent(json.content);
      showToast(t.materials.extractSuccess, 'jade');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.errorGeneric;
      setExtractError(msg);
      showToast(msg, 'danger');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const handleSaveMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFilename.trim() || !newContent.trim()) return;
    updateActiveSemester((sem) => ({
      ...sem,
      data: {
        ...sem.data,
        materials: [
          ...sem.data.materials,
          {
            id: `MAT_${Date.now()}`,
            course_code: newCourse.trim().toUpperCase() || 'UMUM',
            filename: newFilename.trim(),
            format: newFormat || newFilename.split('.').pop()?.toUpperCase() || 'TXT',
            sections: Math.max(1, newSections || newContent.split('\n\n').length),
            location_ref: newLocationRef || 'Catatan Manual',
            content: newContent.trim(),
          },
        ],
      },
    }));
    setAddOpen(false);
    setNewFilename('');
    setNewContent('');
    setNewFormat('TXT');
    setNewSections(1);
    setNewLocationRef('Dokumen Unggahan');
    setExtractError('');
    showToast(t.materials.addMaterial, 'jade');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] font-medium tracking-tight">{t.materials.title}</h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
            {t.materials.subtitle}
          </p>
        </div>
        <Button
          variant="primary"
          onClick={() => {
            setExtractError('');
            setAddOpen(true);
          }}
        >
          <Icon name="plus" className="w-4 h-4" />
          <span>{t.materials.addMaterial}</span>
        </Button>
      </div>

      {materials.length === 0 ? (
        <StateBlock
          title={t.materials.emptyTitle}
          description={t.materials.emptyDesc}
          action={
            <Button variant="primary" onClick={() => setAddOpen(true)}>
              {t.materials.addMaterial}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Material list */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {courseCodes.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    setCourseFilter(code);
                    setSelectedId('ALL');
                  }}
                  className="px-2.5 py-1 rounded-[6px] text-[12px] font-mono-data"
                  style={{
                    backgroundColor: courseFilter === code ? 'var(--ink-primary)' : 'var(--bg-canvas)',
                    color: courseFilter === code ? 'var(--bg-surface)' : 'var(--ink-secondary)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  {code === 'ALL' ? `${t.materials.allCourses} (${materials.length})` : code}
                </button>
              ))}
            </div>
            <div className="space-y-2">
              {filtered.map((m) => {
                const selected = selectedId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedId(selected ? 'ALL' : m.id)}
                    className="w-full text-left p-3.5 rounded-[10px] space-y-1 transition-colors"
                    style={{
                      backgroundColor: selected ? 'var(--accent-jade-soft)' : 'var(--bg-surface)',
                      border: `1px solid ${selected ? 'var(--accent-jade)' : 'var(--border-hairline)'}`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="jade">{m.course_code}</Badge>
                      <span className="font-mono-data text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                        {m.format}
                      </span>
                    </div>
                    <div className="text-[13.5px] font-medium truncate">{m.filename}</div>
                    <div className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                      {m.sections} {locale === 'en' ? 'sections' : 'bagian'}
                      {m.location_ref ? ` | ${m.location_ref}` : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* AI Workbench */}
          <section
            className="lg:col-span-7 rounded-[12px] p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-display text-[20px] font-medium">{t.materials.workbenchTitle}</h2>
              {selectedId !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedId('ALL')}
                  className="text-[12px] underline"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  {t.materials.allCourses}
                </button>
              )}
            </div>

            <div className="space-y-2">
              <div
                className="inline-flex p-0.5 rounded-[8px] gap-0.5 flex-wrap"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
                role="group"
                aria-label={t.materials.ragModeLabel}
              >
                {(
                  [
                    { id: 'auto', label: t.materials.ragModeAuto },
                    { id: 'full-context', label: t.materials.ragModeFull },
                    { id: 'vector-rag', label: t.materials.ragModeVector },
                  ] as const
                ).map((opt) => {
                  const active = retrievalPref === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRetrievalPref(opt.id)}
                      className="px-2.5 py-1 rounded-[6px] text-[11.5px] font-medium transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                        color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <TextField
                id="mat-q"
                placeholder={t.materials.questionPlaceholder}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="primary" disabled={busy} onClick={() => void handleRunAi('question')}>
                  {t.materials.askQuestion}
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleRunAi('summarize')}>
                  {t.materials.summarize}
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleRunAi('generate_sessions')}>
                  {t.materials.generateSessions}
                </Button>
              </div>
            </div>

            {answer && (
              <div
                className="p-4 rounded-[8px] space-y-3"
                style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
              >
                {lastRagMeta && (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 pb-2.5 text-[11.5px]"
                    style={{ borderBottom: '1px solid var(--border-hairline)', color: 'var(--ink-secondary)' }}
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge tone={lastRagMeta.executionPath === 'pgvector' ? 'jade' : 'neutral'}>
                        {t.materials.ragHybridPrefix}{' '}
                        {lastRagMeta.executionPath === 'pgvector'
                          ? t.materials.ragBadgePgvector
                          : lastRagMeta.executionPath === 'vector-memory'
                            ? t.materials.ragBadgeVectorMem
                            : lastRagMeta.executionPath === 'full-context'
                              ? t.materials.ragBadgeFullContext
                              : t.materials.ragBadgeLexical}
                      </Badge>
                      {lastRagMeta.reason === 'summary_full_context' && (
                        <span style={{ color: 'var(--ink-muted)' }}>{t.materials.ragReasonSummary}</span>
                      )}
                      {lastRagMeta.reason === 'below_threshold' && (
                        <span style={{ color: 'var(--ink-muted)' }}>{t.materials.ragReasonSmall}</span>
                      )}
                      {lastRagMeta.reason === 'large_corpus_rag' && (
                        <span style={{ color: 'var(--ink-muted)' }}>{t.materials.ragReasonLarge}</span>
                      )}
                      {lastRagMeta.chunksRetrieved > 0 && (
                        <span className="font-mono-data tabular-nums">
                          {lastRagMeta.chunksRetrieved}/{lastRagMeta.totalChunksScanned} {t.materials.ragChunksUnit}
                        </span>
                      )}
                    </div>
                    {lastRagMeta.sourceChars > 0 && lastRagMeta.sentChars > 0 && lastRagMeta.sentChars < lastRagMeta.sourceChars && (
                      <span className="font-mono-data tabular-nums" style={{ color: 'var(--accent-jade-ink)' }}>
                        -{Math.round((1 - lastRagMeta.sentChars / lastRagMeta.sourceChars) * 100)}% {t.materials.ragCharsSaved}
                      </span>
                    )}
                  </div>
                )}

                <SimpleMarkdown text={answer} />

                {lastRagMeta && lastRagMeta.citations.length > 0 && (
                  <div
                    className="pt-2.5 space-y-1.5"
                    style={{ borderTop: '1px solid var(--border-hairline)' }}
                  >
                    <div className="text-[11.5px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                      {t.materials.ragCitationsTitle}
                    </div>
                    <div className="space-y-1.5">
                      {lastRagMeta.citations.map((cit) => (
                        <div
                          key={`${cit.ref}-${cit.filename}-${cit.chunkIndex}`}
                          className="rounded-[6px] px-2.5 py-2 text-[11.5px] space-y-0.5"
                          style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
                        >
                          <div className="flex items-center justify-between gap-2 font-mono-data">
                            <span className="font-semibold truncate" style={{ color: 'var(--ink-primary)' }}>
                              [{cit.ref}] {cit.course_code} | {cit.filename} (#{cit.chunkIndex + 1})
                            </span>
                            <span className="shrink-0 tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                              {Math.round(cit.similarity * 100)}%
                            </span>
                          </div>
                          <p className="truncate" style={{ color: 'var(--ink-secondary)' }}>
                            {cit.excerpt}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {lastTokens && lastTokens.totalTokens > 0 && (
                  <div className="pt-2 text-[11px] font-mono-data tabular-nums" style={{ color: 'var(--ink-muted)', borderTop: '1px solid var(--border-hairline)' }}>
                    +{lastTokens.totalTokens.toLocaleString(locale === 'en' ? 'en-US' : 'id-ID')} tok (In {lastTokens.inputTokens} | Out {lastTokens.outputTokens})
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      <Modal open={addOpen} title={t.materials.addMaterial} onClose={() => setAddOpen(false)}>
        <form onSubmit={handleSaveMaterial} className="space-y-3.5">
          <label
            className="flex flex-col items-center p-4 rounded-[8px] text-center transition-colors"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              border: '1px dashed var(--border-strong)',
              opacity: extracting ? 0.7 : 1,
            }}
          >
            <Icon name="upload" className="w-5 h-5 mb-1.5" />
            <span className="text-[12.5px] font-medium">
              {extracting ? t.materials.extractingFile : t.materials.uploadFormats}
            </span>
            <input
              type="file"
              accept={ACCEPTED_TYPES}
              className="hidden"
              disabled={extracting}
              onChange={handleFileUpload}
            />
          </label>

          {extractError && (
            <div
              className="p-3 rounded-[8px] text-[12.5px]"
              style={{ backgroundColor: 'var(--status-danger-soft)', color: 'var(--status-danger)' }}
            >
              {extractError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SelectField
              id="nm-course"
              label={t.materials.courseLabel}
              value={newCourse}
              onChange={(e) => setNewCourse(e.target.value)}
              required
            >
              <option value="UMUM">{t.materials.generalCourse}</option>
              {availableCourses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}: {c.name}
                </option>
              ))}
            </SelectField>
            <TextField
              id="nm-file"
              label={t.materials.docNameLabel}
              value={newFilename}
              onChange={(e) => setNewFilename(e.target.value)}
              required
            />
          </div>
          <TextArea
            id="nm-content"
            label={t.materials.contentLabel}
            rows={6}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary" disabled={extracting}>
              {t.common.save}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
