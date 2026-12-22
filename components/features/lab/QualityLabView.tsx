'use client';

import React, { useState } from 'react';
import { Icon } from '@/components/icons/NehraIcons';
import { Badge, Button, Modal } from '@/components/ui/Primitives';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import { getNextSessionId } from '@/lib/domain/scheduler';
import {
  autoFixSemesterData,
  buildValidationPresetRow,
  QUALITY_DIMENSIONS,
  studyPlanToCsv,
} from '@/lib/domain/validator';
import { useI18n } from '@/lib/i18n/context';

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function QualityLabView() {
  const { locale, t } = useI18n();
  const { user, activeSemester, qualityReport, updateActiveSemester, updateUser, showToast } = useWorkspace();

  const [testOpen, setTestOpen] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifierSummary, setVerifierSummary] = useState('');

  const handleInjectPreset = (preset: 'sks' | 'overlap' | 'duration9h' | 'ampm' | 'pii' | 'security') => {
    const row = buildValidationPresetRow(preset, getNextSessionId(activeSemester.data.studyPlan));
    updateActiveSemester((sem) => ({
      ...sem,
      data: { ...sem.data, studyPlan: [...sem.data.studyPlan, row] },
    }));
    setTestOpen(false);
    showToast(`Injected test row ${row.session_id} (${preset}).`, 'amber');
  };

  const handleAutoFix = () => {
    const { fixedData, fixedCount, droppedIds } = autoFixSemesterData(activeSemester.data);
    updateActiveSemester((sem) => ({
      ...sem,
      data: fixedData,
      llmVerdicts: {},
    }));
    showToast(
      `Perbaikan selesai: ${fixedCount} perubahan${droppedIds.length ? `, ${droppedIds.length} baris manipulatif dibuang` : ''}.`,
      'jade'
    );
  };

  const handleRunVerifier = async () => {
    setVerifying(true);
    try {
      const res = await fetch('/api/ai/verify-quality', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: activeSemester.data,
          locale,
          planId: user.plan,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t.common.errorGeneric);
      updateActiveSemester((sem) => ({ ...sem, llmVerdicts: json.verdicts || {} }));
      setVerifierSummary(json.summary);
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
          verifierRuns: u.usage.verifierRuns + 1,
        },
      }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.common.errorGeneric, 'danger');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] font-medium tracking-tight">{t.lab.qualityTitle}</h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
            {t.lab.qualityDesc}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setTestOpen(true)}>
            {t.lab.testRow}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void handleRunVerifier()} disabled={verifying}>
            {verifying ? t.semester.processing : t.lab.runGemini}
          </Button>
          <Button size="sm" variant="primary" onClick={handleAutoFix}>
            {t.lab.autoFix}
          </Button>
        </div>
      </div>

      {verifierSummary && (
        <div className="p-3.5 rounded-[8px] text-[13px]" style={{ backgroundColor: 'var(--accent-jade-soft)', color: 'var(--accent-jade-ink)' }}>
          {verifierSummary}
        </div>
      )}

      {/* 6 Dimensions Matrix */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {QUALITY_DIMENSIONS.map((dim) => {
          const count = qualityReport.dimCounts[dim] || 0;
          const ok = count === 0;
          return (
            <div
              key={dim}
              className="rounded-[10px] p-4 flex items-center justify-between gap-2"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <span className="text-[13px] font-medium">{dim}</span>
              <Badge tone={ok ? 'jade' : 'danger'}>{ok ? 'Pass' : `${count} issue`}</Badge>
            </div>
          );
        })}
      </div>

      {/* Export bar */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="text-[13px] font-mono-data" style={{ color: 'var(--ink-secondary)' }}>
          Score: {qualityReport.score}% | {qualityReport.goodRows}/{qualityReport.totalRows} rows valid
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => downloadFile('nehra_semester_clean.json', JSON.stringify(activeSemester.data, null, 2), 'application/json')}
          >
            <Icon name="download" className="w-3.5 h-3.5" />
            <span>{t.lab.exportJson}</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => downloadFile('nehra_study_plan.csv', studyPlanToCsv(activeSemester.data), 'text/csv;charset=utf-8;')}
          >
            <Icon name="download" className="w-3.5 h-3.5" />
            <span>{t.lab.exportCsv}</span>
          </Button>
        </div>
      </div>

      {/* Report table */}
      <div className="rounded-[12px] overflow-x-auto" style={{ border: '1px solid var(--border-hairline)' }}>
        <table className="w-full text-[12.5px] text-left">
          <thead style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-muted)' }}>
            <tr style={{ borderBottom: '1px solid var(--border-hairline)' }}>
              <th className="p-3 font-medium">Tabel</th>
              <th className="p-3 font-medium">ID</th>
              <th className="p-3 font-medium">Ringkasan</th>
              <th className="p-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {qualityReport.rowReports.map((r) => (
              <tr key={`${r.table}-${r.uid}`} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                <td className="p-3 font-mono-data whitespace-nowrap">{r.table}</td>
                <td className="p-3 font-mono-data whitespace-nowrap">{r.id}</td>
                <td className="p-3">
                  <div className="font-medium">{r.summary}</div>
                  {r.issues.length > 0 && (
                    <div className="mt-1 space-y-0.5 text-[12px]" style={{ color: 'var(--status-danger)' }}>
                      {r.issues.map((iss, idx) => (
                        <div key={idx}>[{iss.rule}] {iss.detail}</div>
                      ))}
                    </div>
                  )}
                </td>
                <td className="p-3 whitespace-nowrap">
                  <Badge tone={r.ok ? 'jade' : 'danger'}>{r.ok ? 'Valid' : 'Issue'}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={testOpen} title={t.lab.testRow} onClose={() => setTestOpen(false)}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            { id: 'sks' as const, label: 'Anomali Bobot SKS (99)' },
            { id: 'overlap' as const, label: 'Bentrok Jadwal Kuliah' },
            { id: 'duration9h' as const, label: 'Durasi Tidak Wajar (9 Jam)' },
            { id: 'ampm' as const, label: 'Salah Format Jam AM/PM' },
            { id: 'pii' as const, label: 'Kebocoran Email Pribadi' },
            { id: 'security' as const, label: 'Prompt Injection Manipulatif' },
          ].map((p) => (
            <Button key={p.id} variant="secondary" onClick={() => handleInjectPreset(p.id)}>
              {p.label}
            </Button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
