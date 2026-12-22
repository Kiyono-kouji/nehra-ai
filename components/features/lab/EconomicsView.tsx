'use client';

import React, { useState } from 'react';
import { Icon } from '@/components/icons/NehraIcons';
import { Button, TextField } from '@/components/ui/Primitives';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import { formatRupiah, formatTokenCount, PLAN_DEFINITIONS } from '@/lib/config/plans';
import { computeUnitEconomics, DEFAULT_ECONOMICS_INPUTS } from '@/lib/domain/economics';
import { useI18n } from '@/lib/i18n/context';
import type { AdminInsightsSnapshot } from '@/lib/types/domain';

export function EconomicsView() {
  const { locale, t } = useI18n();
  const { showToast } = useWorkspace();
  const [inputs, setInputs] = useState(DEFAULT_ECONOMICS_INPUTS);
  const [syncing, setSyncing] = useState(false);
  const econ = computeUnitEconomics(inputs);

  const setNum = (field: keyof typeof inputs, val: number) => {
    setInputs((prev) => ({ ...prev, [field]: val }));
  };

  const selectPlan = (planId: 'pro' | 'semester') => {
    setInputs((prev) => ({
      ...prev,
      planId,
      proPriceIdr: PLAN_DEFINITIONS[planId].grossAmountIdr,
    }));
  };

  const handleSyncLive = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/admin/insights', { cache: 'no-store' });
      const json = (await res.json().catch(() => null)) as (AdminInsightsSnapshot & { error?: string }) | null;
      if (!res.ok || !json?.summary) {
        throw new Error(json?.error || t.common.errorGeneric);
      }
      const nextStudents = Math.max(10, json.summary.totalUsers);
      const nextConv = Math.max(1, Math.min(100, Math.round(json.summary.paidConversionPct || 0)));
      setInputs((prev) => ({
        ...prev,
        totalStudents: nextStudents,
        paidConvPct: nextConv,
      }));
      showToast(
        `${t.admin.syncLiveDone}: ${json.summary.totalUsers} ${t.admin.accountsUnit}, ${json.summary.paidConversionPct.toFixed(1)}%`,
        'jade'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.common.errorGeneric, 'danger');
    } finally {
      setSyncing(false);
    }
  };

  const periodLabel =
    locale === 'en'
      ? econ.durationMonths > 1
        ? `${econ.durationMonths} mos`
        : '1 mo'
      : `${econ.durationMonths} bln`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] font-medium tracking-tight">{t.lab.economicsTitle}</h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
            {t.lab.economicsDesc}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            disabled={syncing}
            onClick={() => void handleSyncLive()}
          >
            <Icon name="refresh" className="w-3.5 h-3.5" />
            <span>{syncing ? t.admin.refreshing : t.admin.syncLiveBtn}</span>
          </Button>
          {(['pro', 'semester'] as const).map((planId) => {
            const def = PLAN_DEFINITIONS[planId];
            const name = locale === 'en' ? def.nameEn : def.nameId;
            return (
              <Button
                key={planId}
                size="sm"
                variant={inputs.planId === planId ? 'primary' : 'secondary'}
                onClick={() => selectPlan(planId)}
              >
                {name} ({formatRupiah(def.grossAmountIdr)})
              </Button>
            );
          })}
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <TextField
          id="ec-price"
          label={`Harga Paket / ${periodLabel} (Rp)`}
          type="number"
          step={1000}
          value={inputs.proPriceIdr}
          onChange={(e) => setNum('proPriceIdr', Math.max(10000, Number(e.target.value) || 49000))}
        />
        <TextField
          id="ec-students"
          label="Total Mahasiswa Aktif"
          type="number"
          step={100}
          value={inputs.totalStudents}
          onChange={(e) => setNum('totalStudents', Math.max(10, Number(e.target.value) || 1000))}
        />
        <TextField
          id="ec-conv"
          label={`Konversi Paid (${inputs.paidConvPct}%)`}
          type="range"
          min={3}
          max={40}
          value={inputs.paidConvPct}
          onChange={(e) => setNum('paidConvPct', Number(e.target.value))}
        />
        <TextField
          id="ec-util"
          label={`Pemakaian Kuota (${inputs.quotaUsagePct}%)`}
          type="range"
          min={15}
          max={100}
          step={5}
          value={inputs.quotaUsagePct}
          onChange={(e) => setNum('quotaUsagePct', Number(e.target.value))}
        />
      </div>

      {/* KPI Strip */}
      <div
        className="grid grid-cols-2 lg:grid-cols-4 rounded-[12px] overflow-hidden"
        style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
      >
        {[
          { label: 'HPP User Gratis', val: formatRupiah(econ.freeAvgAiIdr), sub: `Max: ${formatRupiah(econ.freeMaxAiIdr)}` },
          { label: 'HPP Lengkap / Paid', val: formatRupiah(econ.totalHppPerPaidAvgIdr), sub: `Subsidi 1:${econ.freePerPaidRatio.toFixed(1)}` },
          {
            label: 'Margin / User Paid',
            val: `${econ.marginPct.toFixed(1)}%`,
            sub: formatRupiah(econ.netProfitPerPaidIdr),
            color: econ.netProfitPerPaidIdr >= 0 ? 'var(--accent-jade)' : 'var(--status-danger)',
          },
          {
            label: 'Laba Bersih / Bulan',
            val: formatRupiah(econ.monthlyNetProfitIdr),
            sub: `Impas: ${formatRupiah(econ.breakEvenPriceIdr)}`,
            color: econ.monthlyNetProfitIdr >= 0 ? 'var(--accent-jade)' : 'var(--status-danger)',
          },
        ].map((k, idx) => (
          <div
            key={k.label}
            className="p-4 sm:p-5"
            style={{ borderLeft: idx > 0 ? '1px solid var(--border-hairline)' : undefined }}
          >
            <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>{k.label}</div>
            <div className="text-[22px] font-semibold tabular-nums mt-1" style={{ color: k.color || 'var(--ink-primary)' }}>{k.val}</div>
            <div className="text-[11.5px] font-mono-data mt-0.5" style={{ color: 'var(--ink-muted)' }}>{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Cost breakdown */}
      <div
        className="rounded-[12px] overflow-x-auto px-4 py-2"
        style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
      >
        <table className="w-full text-[13px] text-left">
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-strong)', color: 'var(--ink-muted)' }}>
              <th className="py-2.5 pr-3 font-normal">{t.admin.econColComponent}</th>
              <th className="py-2.5 pr-3 font-normal text-right">{t.admin.econColUnitCost}</th>
              <th className="py-2.5 pr-3 font-normal text-right">{t.admin.econColAvg} ({periodLabel})</th>
              <th className="py-2.5 font-normal text-right">{t.admin.econColWorst}</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderBottom: '1px solid var(--border-hairline)' }}>
              <td className="py-2.5 pr-3 font-medium">AI Token Cost ({formatTokenCount(econ.paidTokenLimit)} tok / bln)</td>
              <td className="py-2.5 pr-3 text-right font-mono-data tabular-nums">Rp{econ.costPer1kFlashIdr.toFixed(1)} / 1k tok</td>
              <td className="py-2.5 pr-3 text-right font-mono-data tabular-nums">{formatRupiah(econ.proAvgAiIdr)}</td>
              <td className="py-2.5 text-right font-mono-data tabular-nums">{formatRupiah(econ.proMaxAiIdr)}</td>
            </tr>
            <tr style={{ borderBottom: '1px solid var(--border-hairline)' }}>
              <td className="py-2.5 pr-3 font-medium">Midtrans QRIS (1.5%) + Server</td>
              <td className="py-2.5 pr-3 text-right font-mono-data tabular-nums">1.5% + {formatRupiah(inputs.serverPerPaidIdr)}/bln</td>
              <td className="py-2.5 pr-3 text-right font-mono-data tabular-nums">{formatRupiah(econ.qrisFeeIdr + econ.serverTotalIdr)}</td>
              <td className="py-2.5 text-right font-mono-data tabular-nums">{formatRupiah(econ.qrisFeeIdr + econ.serverTotalIdr)}</td>
            </tr>
            <tr style={{ borderBottom: '1px solid var(--border-hairline)' }}>
              <td className="py-2.5 pr-3 font-medium">{t.admin.econFreeSubsidy}</td>
              <td className="py-2.5 pr-3 text-right font-mono-data tabular-nums">1:{econ.freePerPaidRatio.toFixed(1)}</td>
              <td className="py-2.5 pr-3 text-right font-mono-data tabular-nums">{formatRupiah(econ.freeSubsidyPerPaidIdr)}</td>
              <td className="py-2.5 text-right font-mono-data tabular-nums">{formatRupiah(econ.freePerPaidRatio * econ.freeMaxAiIdr * econ.durationMonths)}</td>
            </tr>
            <tr>
              <td className="py-3 pr-3 font-semibold">{t.admin.econNetProfit}</td>
              <td className="py-3 pr-3 text-right font-mono-data tabular-nums">{formatRupiah(inputs.proPriceIdr)}</td>
              <td className="py-3 pr-3 text-right font-mono-data tabular-nums font-semibold" style={{ color: 'var(--accent-jade)' }}>
                {formatRupiah(econ.netProfitPerPaidIdr)} ({econ.marginPct.toFixed(1)}%)
              </td>
              <td className="py-3 text-right font-mono-data tabular-nums font-semibold" style={{ color: econ.worstProfitPerPaidIdr >= 0 ? 'var(--accent-jade)' : 'var(--status-danger)' }}>
                {formatRupiah(econ.worstProfitPerPaidIdr)} ({econ.worstMarginPct.toFixed(1)}%)
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
