'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/icons/NehraIcons';
import { Badge, Button, SelectField, StateBlock, TextField } from '@/components/ui/Primitives';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import { formatRupiah, formatTokenCount, PLAN_DEFINITIONS } from '@/lib/config/plans';
import { useI18n } from '@/lib/i18n/context';
import type { AdminInsightsSnapshot, PlanId } from '@/lib/types/domain';

type AccountFilter = 'all' | 'free' | 'pro' | 'semester' | 'admin';

function csvEscape(raw: string | number | null | undefined): string {
  const val = String(raw ?? '');
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function AdminInsightsView() {
  const { locale, t } = useI18n();
  const { showToast } = useWorkspace();

  const [data, setData] = useState<AdminInsightsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [accountFilter, setAccountFilter] = useState<AccountFilter>('all');

  const loadInsights = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/insights', {
        method: 'GET',
        cache: 'no-store',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || t.common.errorGeneric);
      }
      setData(json as AdminInsightsSnapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t.common.errorGeneric]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/insights', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(json?.error || t.common.errorGeneric);
        }
        return json as AdminInsightsSnapshot;
      })
      .then((snapshot) => {
        if (!controller.signal.aborted) {
          setData(snapshot);
          setError(null);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : t.common.errorGeneric);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [t.common.errorGeneric]);

  const filteredAccounts = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.accounts.filter((acc) => {
      if (accountFilter === 'admin' && acc.role !== 'admin') return false;
      if (
        (accountFilter === 'free' || accountFilter === 'pro' || accountFilter === 'semester') &&
        acc.plan !== accountFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        acc.aliasId.toLowerCase().includes(q) ||
        acc.fullName.toLowerCase().includes(q) ||
        acc.campus.toLowerCase().includes(q)
      );
    });
  }, [accountFilter, data, searchQuery]);

  const handleExportCsv = () => {
    if (!data || filteredAccounts.length === 0) return;
    const header = [
      'alias_id',
      'full_name',
      'major',
      'role',
      'plan',
      'paid_active',
      'plan_expires_at',
      'ai_tokens',
      'input_tokens',
      'output_tokens',
      'ai_chats',
      'image_scans',
      'material_queries',
      'verifier_runs',
      'joined_date',
    ].join(',');
    const rows = filteredAccounts.map((acc) =>
      [
        acc.aliasId,
        acc.fullName,
        acc.campus || '-',
        acc.role,
        acc.plan,
        acc.isPaidActive ? 'yes' : 'no',
        acc.planExpiresAt ? acc.planExpiresAt.slice(0, 10) : '-',
        acc.aiTokens,
        acc.inputTokens,
        acc.outputTokens,
        acc.aiChats,
        acc.imageScans,
        acc.materialQueries,
        acc.verifierRuns,
        acc.createdAt.slice(0, 10),
      ]
        .map(csvEscape)
        .join(',')
    );
    const csv = `${header}\n${rows.join('\n')}\n`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nehra-admin-accounts-${data.generatedAt.slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(t.admin.exportSuccess, 'jade');
  };

  const planLabel = (plan: PlanId) => {
    const def = PLAN_DEFINITIONS[plan];
    return locale === 'en' ? def.nameEn : def.nameId;
  };

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="h-8 w-56 rounded-[8px]" style={{ backgroundColor: 'var(--bg-subtle)' }} />
        <div
          className="h-24 rounded-[12px]"
          style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
        />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div
            className="lg:col-span-7 h-64 rounded-[12px]"
            style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
          />
          <div
            className="lg:col-span-5 h-64 rounded-[12px]"
            style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
          />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <StateBlock
        tone="error"
        title={t.admin.errorTitle}
        description={error || t.common.errorGeneric}
        action={
          <Button variant="secondary" onClick={() => void loadInsights()}>
            {t.common.retry}
          </Button>
        }
      />
    );
  }

  const { summary } = data;
  const alertTotal = summary.highQuotaUsersCount + summary.expiringSoonCount;
  const updatedTime = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(data.generatedAt));

  // Finding summary sentence derived strictly from real figures
  const findingLine =
    locale === 'en'
      ? `${summary.totalUsers} accounts (${summary.paidActiveUsers} active paid, ${summary.paidConversionPct.toFixed(1)}%), ${formatRupiah(summary.settledRevenueIdr)} settled${alertTotal > 0 ? `. ${alertTotal} retention signal(s) need attention.` : '.'}`
      : `${summary.totalUsers} akun (${summary.paidActiveUsers} berbayar aktif, ${summary.paidConversionPct.toFixed(1)}%), pendapatan lunas ${formatRupiah(summary.settledRevenueIdr)}${alertTotal > 0 ? `. ${alertTotal} sinyal retensi perlu dipantau.` : '.'}`;

  // SVG bar chart geometry for 14-day signups
  const signupCounts = data.signupsByDay.map((d) => d.count);
  const total14d = signupCounts.reduce((acc, n) => acc + n, 0);
  const rawMax = Math.max(...signupCounts, 0);
  const chartStep = rawMax <= 4 ? 1 : Math.ceil(rawMax / 4);
  const maxTick = Math.max(4, chartStep * 4);
  const yTicks = [0, chartStep, chartStep * 2, chartStep * 3, maxTick].filter(
    (v, idx, arr) => v <= maxTick && arr.indexOf(v) === idx
  );
  const svgW = 560;
  const svgH = 192;
  const padL = 32;
  const padR = 12;
  const padT = 14;
  const padB = 28;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const slotW = plotW / Math.max(1, data.signupsByDay.length);
  const barW = Math.max(8, Math.min(24, slotW * 0.62));
  const activeDay = hoveredDayIdx !== null ? data.signupsByDay[hoveredDayIdx] : null;
  const xLabelIndices = new Set([0, 3, 6, 9, data.signupsByDay.length - 1]);

  const featureLabelMap: Record<AdminInsightsSnapshot['featureUsage'][number]['key'], string> = {
    aiChats: t.admin.featureChats,
    imageScans: t.admin.featureScans,
    materialQueries: t.admin.featureMaterials,
    verifierRuns: t.admin.featureVerifier,
  };
  const maxFeature = Math.max(1, ...data.featureUsage.map((f) => f.total));
  const maxMajor = Math.max(1, ...data.topMajors.map((m) => m.count));

  const serviceRows = [
    { name: 'Supabase', ok: data.services.supabase, detail: data.services.supabase ? t.admin.statusReady : t.admin.statusMissing },
    { name: 'Primary AI (Groq)', ok: data.services.groq, detail: data.services.groq ? t.admin.statusReady : t.admin.statusMissing },
    { name: 'Router AI (OpenRouter)', ok: data.services.openrouter, detail: data.services.openrouter ? t.admin.statusReady : t.admin.statusMissing },
    { name: 'Fallback AI (Gemini)', ok: data.services.gemini, detail: data.services.gemini ? t.admin.statusReady : t.admin.statusMissing },
    {
      name: 'Midtrans',
      ok: data.services.midtrans,
      detail: data.services.midtrans
        ? data.services.midtransProduction
          ? t.admin.statusLive
          : t.admin.statusSandbox
        : t.admin.statusMissing,
    },
  ];

  const orderStatusTone = (status: string): 'jade' | 'amber' | 'danger' | 'neutral' => {
    if (status === 'settlement' || status === 'capture') return 'jade';
    if (status === 'pending' || status === 'demo_paid') return 'amber';
    if (status === 'deny' || status === 'cancel' || status === 'expire') return 'danger';
    return 'neutral';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[28px] sm:text-[30px] font-medium tracking-tight">
            {t.admin.title}
          </h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
            {findingLine}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <span className="text-[12px] font-mono-data" style={{ color: 'var(--ink-muted)' }}>
            {t.admin.updatedAt} {updatedTime}
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={refreshing}
            onClick={() => void loadInsights()}
          >
            <Icon name="refresh" className="w-3.5 h-3.5" />
            <span>{refreshing ? t.admin.refreshing : t.admin.refreshBtn}</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={filteredAccounts.length === 0}
            onClick={handleExportCsv}
          >
            <Icon name="download" className="w-3.5 h-3.5" />
            <span>{t.admin.exportCsv}</span>
          </Button>
        </div>
      </div>

      {/* Block 1: Shared hairline KPI strip (Settled Revenue leads) */}
      <section
        aria-label={t.admin.kpiSectionLabel}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 rounded-[12px] overflow-hidden"
        style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
      >
        <div className="p-4 sm:p-5">
          <div className="text-[12.5px]" style={{ color: 'var(--ink-secondary)' }}>
            {t.admin.kpiSettledRevenue}
          </div>
          <div className="text-[26px] sm:text-[28px] font-semibold tabular-nums mt-1 leading-tight">
            {formatRupiah(summary.settledRevenueIdr)}
          </div>
          <div className="text-[11.5px] font-mono-data mt-1" style={{ color: 'var(--ink-muted)' }}>
            {summary.settledOrderCount} {t.admin.settledUnit}
            {summary.pendingOrderCount > 0 ? ` | ${summary.pendingOrderCount} pending` : ''}
            {summary.sandboxRevenueIdr > 0 ? ` | Demo ${formatRupiah(summary.sandboxRevenueIdr)}` : ''}
          </div>
        </div>

        <div
          className="p-4 sm:p-5"
          style={{ borderTop: '1px solid var(--border-hairline)', borderLeft: '1px solid var(--border-hairline)' }}
        >
          <div className="text-[12.5px]" style={{ color: 'var(--ink-secondary)' }}>
            {t.admin.kpiPaidConversion}
          </div>
          <div className="text-[22px] sm:text-[24px] font-medium tabular-nums mt-1 leading-tight">
            {summary.paidConversionPct.toFixed(1)}%
          </div>
          <div className="text-[11.5px] font-mono-data mt-1" style={{ color: 'var(--ink-muted)' }}>
            {summary.paidActiveUsers} / {summary.totalUsers} {t.admin.accountsUnit}
          </div>
        </div>

        <div
          className="p-4 sm:p-5"
          style={{ borderTop: '1px solid var(--border-hairline)', borderLeft: '1px solid var(--border-hairline)' }}
        >
          <div className="text-[12.5px]" style={{ color: 'var(--ink-secondary)' }}>
            {t.admin.kpiAiTokens}
          </div>
          <div className="text-[22px] sm:text-[24px] font-medium tabular-nums mt-1 leading-tight">
            {formatTokenCount(summary.totalAiTokens)}
          </div>
          <div className="text-[11.5px] font-mono-data mt-1" style={{ color: 'var(--ink-muted)' }}>
            In {formatTokenCount(summary.totalInputTokens)} | Out {formatTokenCount(summary.totalOutputTokens)} | {formatRupiah(summary.estimatedAiCostIdr)}
          </div>
        </div>

        <div
          className="p-4 sm:p-5"
          style={{ borderTop: '1px solid var(--border-hairline)', borderLeft: '1px solid var(--border-hairline)' }}
        >
          <div className="text-[12.5px]" style={{ color: 'var(--ink-secondary)' }}>
            {t.admin.kpiStudyCompletion}
          </div>
          <div className="text-[22px] sm:text-[24px] font-medium tabular-nums mt-1 leading-tight">
            {summary.studyCompletionPct.toFixed(1)}%
          </div>
          <div className="text-[11.5px] font-mono-data mt-1" style={{ color: 'var(--ink-muted)' }}>
            {summary.completedStudySessions} / {summary.totalStudySessions} {t.admin.sessionsUnit}
          </div>
        </div>
      </section>

      {/* Block 2: 14-day Signups + Plan Mix & Feature Usage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section
          className="lg:col-span-7 rounded-[12px] p-5 flex flex-col gap-4"
          style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
        >
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
            <div>
              <h2 className="text-[15px] font-semibold">{t.admin.signupsChartTitle}</h2>
              <p className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                {t.admin.signupsChartSub}
              </p>
            </div>
            <div className="text-[12.5px] font-mono-data shrink-0" style={{ color: 'var(--ink-primary)' }}>
              {activeDay
                ? `${activeDay.date}: ${activeDay.count}`
                : `${total14d} ${t.admin.total14dLabel}`}
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-auto min-w-[320px] block"
              role="img"
              aria-label={t.admin.signupsChartTitle}
            >
              {yTicks.map((tick) => {
                const y = padT + plotH - (tick / maxTick) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padL}
                      x2={svgW - padR}
                      y1={y}
                      y2={y}
                      stroke={tick === 0 ? 'var(--border-strong)' : 'var(--border-hairline)'}
                      strokeWidth={tick === 0 ? 1.5 : 1}
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="11"
                      fill="var(--ink-muted)"
                      className="font-mono-data"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {data.signupsByDay.map((entry, idx) => {
                const cx = padL + idx * slotW + slotW / 2;
                const x = cx - barW / 2;
                const barH = entry.count > 0 ? Math.max(2, (entry.count / maxTick) * plotH) : 0;
                const y = padT + plotH - barH;
                const isHovered = hoveredDayIdx === idx;
                return (
                  <g
                    key={entry.date}
                    onMouseEnter={() => setHoveredDayIdx(idx)}
                    onMouseLeave={() => setHoveredDayIdx(null)}
                  >
                    <rect
                      x={padL + idx * slotW}
                      y={padT}
                      width={slotW}
                      height={plotH}
                      fill="transparent"
                    />
                    {barH > 0 && (
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={barH}
                        rx={2}
                        fill="var(--accent-jade)"
                        opacity={hoveredDayIdx === null || isHovered ? 1 : 0.45}
                      />
                    )}
                    {xLabelIndices.has(idx) && (
                      <text
                        x={idx === 0 ? Math.max(cx, padL + 16) : idx === data.signupsByDay.length - 1 ? Math.min(cx, svgW - padR - 16) : cx}
                        y={svgH - 8}
                        textAnchor="middle"
                        fontSize="11"
                        fill="var(--ink-muted)"
                        className="font-mono-data"
                      >
                        {entry.date.slice(5)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <div
            className="pt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px]"
            style={{ borderTop: '1px solid var(--border-hairline)', color: 'var(--ink-secondary)' }}
          >
            <span>
              <strong className="font-mono-data" style={{ color: 'var(--ink-primary)' }}>{summary.totalSemesters}</strong> {t.admin.statSemesters}
            </span>
            <span>
              <strong className="font-mono-data" style={{ color: 'var(--ink-primary)' }}>{summary.totalCourses}</strong> {t.admin.statCourses}
            </span>
            <span>
              <strong className="font-mono-data" style={{ color: 'var(--ink-primary)' }}>{summary.totalSchedules}</strong> {t.admin.statSchedules}
            </span>
            <span>
              <strong className="font-mono-data" style={{ color: 'var(--ink-primary)' }}>{summary.totalMaterials}</strong> {t.admin.statMaterials}
            </span>
          </div>
        </section>

        <section
          className="lg:col-span-5 rounded-[12px] p-5 flex flex-col gap-5"
          style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
        >
          {/* Plan Mix */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold">{t.admin.planMixTitle}</h2>
              <span className="font-mono-data text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                {summary.totalUsers} {t.admin.accountsUnit}
              </span>
            </div>
            <div className="h-2.5 w-full flex rounded-[4px] overflow-hidden gap-0.5" style={{ backgroundColor: 'var(--bg-subtle)' }}>
              {data.planMix.map((row) => {
                if (row.count === 0) return null;
                const fill =
                  row.plan === 'semester'
                    ? 'var(--accent-jade)'
                    : row.plan === 'pro'
                      ? 'var(--accent-jade-ink)'
                      : 'var(--border-strong)';
                return (
                  <div
                    key={row.plan}
                    style={{ width: `${row.pct}%`, backgroundColor: fill }}
                    title={`${planLabel(row.plan)}: ${row.count} (${row.pct}%)`}
                  />
                );
              })}
            </div>
            <div className="space-y-1.5 text-[12.5px]">
              {data.planMix.map((row) => {
                const swatch =
                  row.plan === 'semester'
                    ? 'var(--accent-jade)'
                    : row.plan === 'pro'
                      ? 'var(--accent-jade-ink)'
                      : 'var(--border-strong)';
                return (
                  <div key={row.plan} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2" style={{ color: 'var(--ink-secondary)' }}>
                      <span className="w-2.5 h-2.5 rounded-[2px] shrink-0" style={{ backgroundColor: swatch }} />
                      <span>{planLabel(row.plan)}</span>
                    </span>
                    <span className="font-mono-data tabular-nums" style={{ color: 'var(--ink-primary)' }}>
                      {row.count} <span style={{ color: 'var(--ink-muted)' }}>({row.pct.toFixed(1)}%)</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Feature Usage */}
          <div className="space-y-3 pt-4" style={{ borderTop: '1px solid var(--border-hairline)' }}>
            <h2 className="text-[15px] font-semibold">{t.admin.featureUsageTitle}</h2>
            <div className="space-y-2.5">
              {data.featureUsage.map((item) => {
                const widthPct = item.total > 0 ? Math.max(2, (item.total / maxFeature) * 100) : 0;
                return (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span style={{ color: 'var(--ink-secondary)' }}>{featureLabelMap[item.key]}</span>
                      <span className="font-mono-data tabular-nums">{item.total}</span>
                    </div>
                    <div className="h-1.5 w-full rounded-[3px]" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                      {widthPct > 0 && (
                        <div
                          className="h-full rounded-[3px]"
                          style={{ width: `${widthPct}%`, backgroundColor: 'var(--accent-jade)' }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Block 3: Majors + Service Readiness | Retention Alerts + Recent Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section
          className="lg:col-span-6 rounded-[12px] p-5 flex flex-col gap-5"
          style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
        >
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold">{t.admin.topMajorsTitle}</h2>
              <span className="text-[12px] font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                {data.unsetMajorCount > 0 ? `${data.unsetMajorCount} ${t.admin.unsetMajor}` : `${data.topMajors.length}`}
              </span>
            </div>
            {data.topMajors.length === 0 ? (
              <p className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                {t.admin.noMajorsYet}
              </p>
            ) : (
              <div className="space-y-2">
                {data.topMajors.slice(0, 6).map((m) => (
                  <div key={m.major} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="truncate">{m.major}</span>
                      <span className="font-mono-data tabular-nums shrink-0">{m.count}</span>
                    </div>
                    <div className="h-1.5 w-full rounded-[3px]" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                      <div
                        className="h-full rounded-[3px]"
                        style={{ width: `${(m.count / maxMajor) * 100}%`, backgroundColor: 'var(--accent-jade)' }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-4" style={{ borderTop: '1px solid var(--border-hairline)' }}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold">{t.admin.servicesTitle}</h2>
              <span className="text-[12px] font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                ID {data.preferences.localeId} / EN {data.preferences.localeEn} | {t.admin.themeLightShort} {data.preferences.themeLight} / {t.admin.themeDarkShort} {data.preferences.themeDark}
              </span>
            </div>
            <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
              {serviceRows.map((svc) => (
                <div key={svc.name} className="py-2 flex items-center justify-between gap-2 text-[13px]">
                  <span style={{ color: 'var(--ink-secondary)' }}>{svc.name}</span>
                  <Badge tone={svc.ok ? (svc.detail === t.admin.statusSandbox ? 'amber' : 'jade') : 'danger'}>
                    {svc.detail}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          className="lg:col-span-6 rounded-[12px] p-5 flex flex-col gap-5"
          style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
        >
          <div className="space-y-3">
            <h2 className="text-[15px] font-semibold">{t.admin.alertsTitle}</h2>
            {data.alerts.expiringSoon.length === 0 && data.alerts.highQuota.length === 0 ? (
              <p className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                {t.admin.noAlerts}
              </p>
            ) : (
              <div className="space-y-2">
                {data.alerts.expiringSoon.map((item) => (
                  <div
                    key={`exp-${item.aliasId}`}
                    className="py-2 px-3 rounded-[8px] flex items-center justify-between gap-2 text-[12.5px]"
                    style={{ backgroundColor: 'var(--signal-amber-soft)', color: 'var(--signal-amber)' }}
                  >
                    <span className="truncate">
                      <strong className="font-mono-data">{item.aliasId}</strong> ({planLabel(item.plan)})
                    </span>
                    <span className="font-mono-data shrink-0">
                      {item.daysLeft} {t.deadlines.daysLeft}
                    </span>
                  </div>
                ))}
                {data.alerts.highQuota.map((item) => (
                  <div
                    key={`quota-${item.aliasId}`}
                    className="py-2 px-3 rounded-[8px] flex items-center justify-between gap-2 text-[12.5px]"
                    style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
                  >
                    <span className="truncate">
                      <strong className="font-mono-data">{item.aliasId}</strong> ({item.fullName})
                    </span>
                    <span className="font-mono-data shrink-0" style={{ color: 'var(--signal-amber)' }}>
                      {formatTokenCount(item.aiTokens)} / {formatTokenCount(item.limit)} ({item.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-4" style={{ borderTop: '1px solid var(--border-hairline)' }}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold">{t.admin.recentOrdersTitle}</h2>
              <span className="text-[12px] font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                {data.recentOrders.length}
              </span>
            </div>
            {data.recentOrders.length === 0 ? (
              <p className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                {t.billing.noOrders}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px] text-left">
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-strong)', color: 'var(--ink-muted)' }}>
                      <th className="py-2 pr-2 font-normal">{t.admin.colOrder}</th>
                      <th className="py-2 pr-2 font-normal">{t.admin.colPlan}</th>
                      <th className="py-2 pr-2 font-normal text-right">{t.admin.colAmount}</th>
                      <th className="py-2 font-normal text-right">{t.admin.colStatus}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentOrders.slice(0, 6).map((o) => (
                      <tr key={o.orderId} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                        <td className="py-2 pr-2">
                          <div className="font-mono-data text-[11.5px] truncate max-w-[160px]" title={o.orderId}>
                            {o.orderId}
                          </div>
                          <div className="text-[11px] font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                            {o.userAlias} | {o.createdAt.slice(0, 10)}
                          </div>
                        </td>
                        <td className="py-2 pr-2 whitespace-nowrap">{o.planId}</td>
                        <td className="py-2 pr-2 text-right font-mono-data tabular-nums whitespace-nowrap">
                          {formatRupiah(o.grossAmount)}
                        </td>
                        <td className="py-2 text-right">
                          <Badge tone={orderStatusTone(o.status)}>{o.status}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Block 4: Accounts Directory */}
      <section
        className="rounded-[12px] p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold">{t.admin.accountsTitle}</h2>
            <p className="text-[12px] font-mono-data mt-0.5" style={{ color: 'var(--ink-muted)' }}>
              {filteredAccounts.length} / {data.accounts.length} {t.admin.accountsUnit}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <div className="w-full sm:w-64">
              <TextField
                id="admin-account-search"
                aria-label={t.admin.searchPlaceholder}
                placeholder={t.admin.searchPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <SelectField
              aria-label={t.admin.filterLabel}
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value as AccountFilter)}
              className="w-full sm:w-44"
            >
              <option value="all">{t.admin.filterAll}</option>
              <option value="free">{PLAN_DEFINITIONS.free[locale === 'en' ? 'nameEn' : 'nameId']}</option>
              <option value="pro">{PLAN_DEFINITIONS.pro[locale === 'en' ? 'nameEn' : 'nameId']}</option>
              <option value="semester">{PLAN_DEFINITIONS.semester[locale === 'en' ? 'nameEn' : 'nameId']}</option>
              <option value="admin">{t.admin.filterAdmin}</option>
            </SelectField>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-strong)', color: 'var(--ink-muted)' }}>
                <th className="py-2.5 pr-3 font-normal">{t.admin.colAccount}</th>
                <th className="py-2.5 pr-3 font-normal">{t.admin.colMajor}</th>
                <th className="py-2.5 pr-3 font-normal">{t.admin.colPlan}</th>
                <th className="py-2.5 pr-3 font-normal">{t.admin.colExpiry}</th>
                <th className="py-2.5 pr-3 font-normal text-right">{t.admin.colUsage}</th>
                <th className="py-2.5 font-normal text-right">{t.admin.colJoined}</th>
              </tr>
            </thead>
            <tbody>
              {filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                    {t.admin.noAccountsMatch}
                  </td>
                </tr>
              ) : (
                filteredAccounts.map((acc) => (
                  <tr key={acc.id} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium">{acc.fullName}</div>
                      <div className="font-mono-data text-[11.5px]" style={{ color: 'var(--ink-muted)' }}>
                        {acc.aliasId}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3" style={{ color: acc.campus ? 'var(--ink-primary)' : 'var(--ink-muted)' }}>
                      {acc.campus || '-'}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge tone={acc.plan === 'free' ? 'neutral' : acc.isPaidActive ? 'jade' : 'amber'}>
                          {planLabel(acc.plan)}
                        </Badge>
                        {acc.role === 'admin' && <Badge tone="neutral">Admin</Badge>}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono-data text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                      {acc.planExpiresAt ? acc.planExpiresAt.slice(0, 10) : '-'}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-data tabular-nums text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                      {formatTokenCount(acc.aiTokens)}
                    </td>
                    <td className="py-2.5 text-right font-mono-data tabular-nums text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                      {acc.createdAt.slice(0, 10)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
