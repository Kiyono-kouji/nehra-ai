'use client';

import React, { useState } from 'react';
import { Badge, Button, TextField } from '@/components/ui/Primitives';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import { MODEL_PRICES } from '@/lib/config/plans';
import { useI18n } from '@/lib/i18n/context';

export function ModelsCompareView() {
  const { t } = useI18n();
  const { user, activeSemester, showToast } = useWorkspace();
  const [outTokens, setOutTokens] = useState(500);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, string>>({});

  const approxInTokens = Math.ceil(JSON.stringify(activeSemester.data).length / 4) + 250;
  const calcUsd = (inP: number, outP: number) =>
    (approxInTokens * inP + outTokens * outP) / 1e6;
  const minCost = Math.min(...MODEL_PRICES.map((p) => calcUsd(p.inputPerMillionUsd, p.outputPerMillionUsd)));

  const handleBenchmark = async (modelId: string) => {
    setTestingId(modelId);
    try {
      const res = await fetch('/api/ai/compare-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modelId,
          data: activeSemester.data,
          today: activeSemester.today,
          aliasId: user.aliasId,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t.common.errorGeneric);
      setResults((prev) => ({
        ...prev,
        [modelId]: `${json.latencyMs}ms | ${json.inputTokens}+${json.outputTokens} tok | $${json.costUsd.toFixed(6)} (${json.mode})`,
      }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.common.errorGeneric, 'danger');
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] sm:text-[30px] font-medium tracking-tight">{t.lab.modelsTitle}</h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
            {t.lab.modelsDesc}
          </p>
        </div>
        <div className="w-40">
          <TextField
            id="out-tok"
            label={t.admin.outputTokensLabel}
            type="number"
            min={50}
            max={4000}
            value={outTokens}
            onChange={(e) => setOutTokens(Math.max(50, Number(e.target.value) || 500))}
          />
        </div>
      </div>

      <p className="text-[12.5px] font-mono-data" style={{ color: 'var(--ink-muted)' }}>
        {t.admin.estPromptTokensLabel}: {approxInTokens} tokens
      </p>

      <div
        className="rounded-[12px] overflow-x-auto px-4 py-2"
        style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
      >
        <table className="w-full text-[13px] text-left">
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-strong)', color: 'var(--ink-muted)' }}>
              <th className="py-2.5 pr-3 font-normal">{t.admin.colModel}</th>
              <th className="py-2.5 pr-3 font-normal">{t.admin.colProvider}</th>
              <th className="py-2.5 pr-3 font-normal text-right">In / 1M</th>
              <th className="py-2.5 pr-3 font-normal text-right">Out / 1M</th>
              <th className="py-2.5 pr-3 font-normal text-right">{t.admin.colPerQuery}</th>
              <th className="py-2.5 pr-3 font-normal text-right">{t.admin.colPer1000}</th>
              <th className="py-2.5 font-normal text-right">{t.admin.colBenchmark}</th>
            </tr>
          </thead>
          <tbody>
            {MODEL_PRICES.map((m) => {
              const cost = calcUsd(m.inputPerMillionUsd, m.outputPerMillionUsd);
              const isMin = cost === minCost;
              const isTestable =
                m.provider === 'Google' || m.provider === 'Groq' || m.provider === 'OpenRouter';
              return (
                <tr
                  key={m.id}
                  style={{
                    borderBottom: '1px solid var(--border-hairline)',
                    backgroundColor: isMin ? 'var(--accent-jade-soft)' : undefined,
                  }}
                >
                  <td className="py-2.5 pr-3 font-mono-data font-medium">{m.id}</td>
                  <td className="py-2.5 pr-3">{m.provider}</td>
                  <td className="py-2.5 pr-3 text-right font-mono-data tabular-nums">${m.inputPerMillionUsd.toFixed(2)}</td>
                  <td className="py-2.5 pr-3 text-right font-mono-data tabular-nums">${m.outputPerMillionUsd.toFixed(2)}</td>
                  <td className="py-2.5 pr-3 text-right font-mono-data tabular-nums">${cost.toFixed(6)}</td>
                  <td className="py-2.5 pr-3 text-right font-mono-data tabular-nums">${(cost * 1000).toFixed(2)}</td>
                  <td className="py-2.5 text-right">
                    {isTestable ? (
                      <div className="flex items-center justify-end gap-2 flex-wrap">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={testingId === m.id}
                          onClick={() => void handleBenchmark(m.id)}
                        >
                          {testingId === m.id ? '...' : t.lab.testModel}
                        </Button>
                        {results[m.id] && <span className="font-mono-data text-[11px]">{results[m.id]}</span>}
                      </div>
                    ) : (
                      <Badge tone="neutral">{t.admin.estimateBadge}</Badge>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
