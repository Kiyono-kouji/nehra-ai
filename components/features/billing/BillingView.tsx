'use client';

import React, { useState } from 'react';
import Script from 'next/script';
import { Icon } from '@/components/icons/NehraIcons';
import { Badge, Button } from '@/components/ui/Primitives';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import {
  computeNewPlanExpiry,
  evaluatePlanSwitch,
  formatRupiah,
  formatTokenCount,
  isPaidPlanActive,
  PLAN_DEFINITIONS,
} from '@/lib/config/plans';
import { useI18n } from '@/lib/i18n/context';
import type { PlanId } from '@/lib/types/domain';

declare global {
  interface Window {
    snap?: {
      pay: (
        token: string,
        callbacks?: {
          onSuccess?: () => void;
          onPending?: () => void;
          onError?: () => void;
          onClose?: () => void;
        }
      ) => void;
    };
  }
}

export function BillingView() {
  const { locale, t } = useI18n();
  const { user, orders, services, updateUser, addOrder, showToast } = useWorkspace();
  const [busyPlan, setBusyPlan] = useState<string | null>(null);

  const activePlan = PLAN_DEFINITIONS[user.plan];
  const paidActive = isPaidPlanActive(user.plan, user.planExpiresAt);
  const formattedExpiry = user.planExpiresAt
    ? new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date(user.planExpiresAt))
    : null;
  const snapScriptUrl = services.midtransProduction
    ? 'https://app.midtrans.com/snap/snap.js'
    : 'https://app.sandbox.midtrans.com/snap/snap.js';

  const handleCheckout = async (planId: Exclude<PlanId, 'free'>) => {
    const precheck = evaluatePlanSwitch(user.plan, user.planExpiresAt, planId);
    if (!precheck.allowed) {
      showToast(t.billing.downgradeLockedNote, 'amber');
      return;
    }

    setBusyPlan(planId);
    try {
      const res = await fetch('/api/payments/midtrans/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId,
          customerName: user.fullName,
          customerEmail: user.email,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t.common.errorGeneric);

      if (json.mode === 'midtrans' && json.token) {
        addOrder({
          id: json.orderId,
          order_id: json.orderId,
          plan_id: planId,
          gross_amount: json.grossAmount,
          status: 'pending',
          snap_token: json.token,
          redirect_url: json.redirectUrl,
          created_at: new Date().toISOString(),
        });

        if (window.snap?.pay) {
          window.snap.pay(json.token, {
            onSuccess: () => {
              updateUser((u) => ({
                ...u,
                plan: planId,
                planExpiresAt: computeNewPlanExpiry(u.plan, u.planExpiresAt, planId).toISOString(),
              }));
              showToast('Pembayaran Midtrans diterima. Paket diperbarui.', 'jade');
            },
            onPending: () => {
              showToast('Transaksi menunggu pembayaran di Midtrans.', 'amber');
            },
            onError: () => {
              showToast('Pembayaran gagal diproses.', 'danger');
            },
          });
        } else if (json.redirectUrl) {
          window.open(json.redirectUrl, '_blank', 'noopener,noreferrer');
        }
      } else {
        // Local verifiable sandbox demo checkout
        addOrder({
          id: json.orderId,
          order_id: json.orderId,
          plan_id: planId,
          gross_amount: json.grossAmount,
          status: 'demo_paid',
          payment_type: 'qris_sandbox_demo',
          paid_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
        });
        updateUser((u) => ({
          ...u,
          plan: planId,
          planExpiresAt: computeNewPlanExpiry(u.plan, u.planExpiresAt, planId).toISOString(),
        }));
        showToast(
          locale === 'en'
            ? `Sandbox demo paid: ${json.orderId}. Plan switched to ${PLAN_DEFINITIONS[planId].nameEn}.`
            : `Simulasi sandbox berhasil: ${json.orderId}. Paket aktif beralih ke ${PLAN_DEFINITIONS[planId].nameId}.`,
          'jade'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.common.errorGeneric, 'danger');
    } finally {
      setBusyPlan(null);
    }
  };

  const tokenLimit = activePlan.limits.aiTokens;
  const tokensUsed = user.usage.aiTokens;
  const tokensRemaining = Math.max(0, tokenLimit - tokensUsed);
  const tokenPct = Math.min(100, Math.round((tokensUsed / Math.max(1, tokenLimit)) * 100));
  const numFmt = locale === 'en' ? 'en-US' : 'id-ID';

  return (
    <div className="space-y-6">
      {services.midtrans && services.midtransClientKey && (
        <Script
          src={snapScriptUrl}
          data-client-key={services.midtransClientKey}
          strategy="lazyOnload"
        />
      )}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] font-medium tracking-tight">{t.billing.title}</h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
            {t.billing.subtitle}
          </p>
        </div>
        <Badge tone={services.midtrans ? 'jade' : 'amber'}>
          {services.midtrans ? (services.midtransProduction ? 'Midtrans Live' : 'Midtrans Sandbox') : t.topbar.demoBadge}
        </Badge>
      </div>

      {!services.midtrans && (
        <div
          className="p-4 rounded-[10px] text-[13px]"
          style={{ backgroundColor: 'var(--signal-amber-soft)', color: 'var(--signal-amber)' }}
        >
          {t.billing.midtransDemoNotice}
        </div>
      )}

      {paidActive && (
        <div
          className="p-4 rounded-[10px] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]"
          style={{
            backgroundColor: 'var(--accent-jade-soft)',
            color: 'var(--accent-jade-ink)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div className="font-medium">
            {t.billing.currentPlan}: {locale === 'en' ? activePlan.nameEn : activePlan.nameId}
            {formattedExpiry ? ` (${t.billing.activeUntilLabel} ${formattedExpiry})` : ''}
          </div>
          <span className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
            {t.billing.downgradeLockedNote}
          </span>
        </div>
      )}

      {/* Token Quota Meter */}
      <section
        className="rounded-[12px] p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">{t.billing.quotaTokensTitle}</h2>
            <p className="text-[12.5px] mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
              {t.billing.quotaTokensDesc}
            </p>
          </div>
          <div className="text-left sm:text-right font-mono-data tabular-nums shrink-0">
            <span className="text-[18px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              {tokensUsed.toLocaleString(numFmt)}
            </span>
            <span className="text-[12.5px]" style={{ color: 'var(--ink-muted)' }}>
              {' '}/ {tokenLimit.toLocaleString(numFmt)} {t.assistant.tokensUnit} ({tokenPct}%)
            </span>
          </div>
        </div>

        <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${tokenPct}%`,
              backgroundColor:
                tokenPct >= 95
                  ? 'var(--status-danger)'
                  : tokenPct >= 80
                    ? 'var(--signal-amber)'
                    : 'var(--accent-jade)',
            }}
          />
        </div>

        <div
          className="grid grid-cols-1 sm:grid-cols-3 pt-3 gap-3 text-[12.5px]"
          style={{ borderTop: '1px solid var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between sm:block">
            <div style={{ color: 'var(--ink-muted)' }}>{t.billing.inputTokensLabel}</div>
            <div className="font-mono-data tabular-nums font-medium mt-0.5">
              {user.usage.inputTokens.toLocaleString(numFmt)} ({formatTokenCount(user.usage.inputTokens)})
            </div>
          </div>
          <div className="flex items-center justify-between sm:block">
            <div style={{ color: 'var(--ink-muted)' }}>{t.billing.outputTokensLabel}</div>
            <div className="font-mono-data tabular-nums font-medium mt-0.5">
              {user.usage.outputTokens.toLocaleString(numFmt)} ({formatTokenCount(user.usage.outputTokens)})
            </div>
          </div>
          <div className="flex items-center justify-between sm:block">
            <div style={{ color: 'var(--ink-muted)' }}>{t.billing.remainingTokensLabel}</div>
            <div className="font-mono-data tabular-nums font-medium mt-0.5" style={{ color: 'var(--accent-jade)' }}>
              {tokensRemaining.toLocaleString(numFmt)} ({formatTokenCount(tokensRemaining)})
            </div>
          </div>
        </div>

        <div className="text-[11.5px] font-mono-data" style={{ color: 'var(--ink-muted)' }}>
          {t.billing.activitySummaryLabel}: {t.billing.quotaChat} {user.usage.aiChats} | {t.billing.quotaScan} {user.usage.imageScans} | {t.billing.quotaMaterial} {user.usage.materialQueries} | {t.billing.quotaVerifier} {user.usage.verifierRuns}
        </div>
      </section>

      {/* Plan Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {(['free', 'pro', 'semester'] as PlanId[]).map((pid) => {
          const pl = PLAN_DEFINITIONS[pid];
          const switchCheck = evaluatePlanSwitch(user.plan, user.planExpiresAt, pid);
          const isCurrent = user.plan === pid && (pid === 'free' || paidActive);
          const isDowngradeLocked = switchCheck.reason === 'downgrade_locked';
          const features = locale === 'en' ? pl.featuresEn : pl.featuresId;
          return (
            <div
              key={pid}
              className="rounded-[12px] p-5 flex flex-col justify-between gap-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: `1px solid ${isCurrent ? 'var(--accent-jade)' : 'var(--border-hairline)'}`,
              }}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={pid === 'free' ? 'neutral' : 'jade'}>{pl.shortBadge}</Badge>
                  {isCurrent && <Badge tone="jade">{t.billing.currentPlan}</Badge>}
                </div>
                <div>
                  <h2 className="font-display text-[22px] font-medium">
                    {locale === 'en' ? pl.nameEn : pl.nameId}
                  </h2>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="text-[24px] font-semibold tabular-nums">{formatRupiah(pl.grossAmountIdr)}</span>
                    <span className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                      {pid === 'semester' ? '/ 4 bln' : '/ bln'}
                    </span>
                  </div>
                </div>
                <ul className="space-y-2 pt-3 text-[13px]" style={{ borderTop: '1px solid var(--border-hairline)', color: 'var(--ink-secondary)' }}>
                  {features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <span className="mt-0.5 shrink-0" style={{ color: 'var(--accent-jade)' }}>
                        <Icon name="check" className="w-3.5 h-3.5" />
                      </span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {pid === 'free' ? (
                <Button
                  variant="secondary"
                  disabled={!switchCheck.allowed}
                  onClick={() => {
                    if (!switchCheck.allowed) return;
                    updateUser((u) => ({ ...u, plan: 'free', planExpiresAt: null }));
                    showToast(t.billing.switchedToStarter, 'neutral');
                  }}
                >
                  {isCurrent
                    ? t.billing.currentPlan
                    : isDowngradeLocked
                      ? t.billing.lockedUntilExpiry
                      : t.billing.selectStarterBtn}
                </Button>
              ) : (
                <Button
                  variant={!switchCheck.allowed ? 'secondary' : 'primary'}
                  disabled={!switchCheck.allowed || busyPlan === pid}
                  onClick={() => void handleCheckout(pid)}
                >
                  {isCurrent
                    ? t.billing.currentPlan
                    : isDowngradeLocked
                      ? t.billing.lockedUntilExpiry
                      : switchCheck.reason === 'upgrade'
                        ? t.billing.upgradePlanBtn
                        : services.midtrans
                          ? t.billing.upgradeWithMidtrans
                          : t.billing.simulateSandbox}
                </Button>
              )}
            </div>
          );
        })}
      </div>

      {/* Orders table */}
      <section className="rounded-[12px] p-5 space-y-3" style={{ border: '1px solid var(--border-hairline)' }}>
        <h2 className="font-display text-[20px] font-medium">{t.billing.ordersTitle}</h2>
        {orders.length === 0 ? (
          <p className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
            {t.billing.noOrders}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] text-left">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-hairline)', color: 'var(--ink-muted)' }}>
                  <th className="py-2 pr-3 font-medium">Order ID</th>
                  <th className="py-2 pr-3 font-medium">Paket</th>
                  <th className="py-2 pr-3 font-medium">Nominal</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.order_id} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                    <td className="py-2.5 pr-3 font-mono-data text-[12px]">{o.order_id}</td>
                    <td className="py-2.5 pr-3">{o.plan_id}</td>
                    <td className="py-2.5 pr-3 font-mono-data">{formatRupiah(o.gross_amount)}</td>
                    <td className="py-2.5">
                      <Badge tone={o.status === 'settlement' || o.status === 'capture' || o.status === 'demo_paid' ? 'jade' : 'amber'}>
                        {o.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
