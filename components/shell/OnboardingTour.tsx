'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, NehraMark, type IconName } from '@/components/icons/NehraIcons';
import { Button } from '@/components/ui/Primitives';
import { useI18n } from '@/lib/i18n/context';
import { useWorkspace } from './WorkspaceProvider';

const STEP_ICONS: Record<string, IconName> = {
  'semester-switcher': 'calendar',
  'nav-semester': 'folder',
  'nav-study-plan': 'list',
  'nav-assistant': 'message',
  'nav-profile': 'user',
};

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

export function OnboardingTour() {
  const router = useRouter();
  const { locale, t } = useI18n();
  const { onboardingOpen, completeOnboardingTour } = useWorkspace();

  const cardRef = useRef<HTMLDivElement>(null);
  const [stepIdx, setStepIdx] = useState(0); // 0 = Welcome, 1..N = spotlight steps
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [cardSize, setCardSize] = useState<{ w: number; h: number }>({ w: 380, h: 380 });
  const [viewport, setViewport] = useState<{ w: number; h: number }>({ w: 1280, h: 800 });

  const steps = t.onboarding.steps;
  const totalSteps = steps.length;
  const isWelcome = stepIdx === 0;
  const isLast = stepIdx === totalSteps;
  const activeStep = !isWelcome ? steps[stepIdx - 1] : null;

  useEffect(() => {
    if (!onboardingOpen) return;

    const measureCard = () => {
      const node = cardRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCardSize((prev) =>
          Math.abs(prev.w - rect.width) > 1 || Math.abs(prev.h - rect.height) > 1
            ? { w: Math.ceil(rect.width), h: Math.ceil(rect.height) }
            : prev
        );
      }
    };

    const measure = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      measureCard();
      if (stepIdx === 0 || !activeStep) {
        setTargetRect(null);
        return;
      }
      const el = document.querySelector(`[data-tour="${activeStep.id}"]`) as HTMLElement | null;
      if (!el) {
        setTargetRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) {
        setTargetRect(null);
        return;
      }
      setTargetRect({
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
        right: r.right,
        bottom: r.bottom,
      });
    };

    const rafId = window.requestAnimationFrame(measure);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && cardRef.current) {
      ro = new ResizeObserver(measureCard);
      ro.observe(cardRef.current);
    }
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [activeStep, locale, onboardingOpen, stepIdx]);

  useEffect(() => {
    if (!onboardingOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setStepIdx(0);
        completeOnboardingTour();
      } else if (e.key === 'ArrowRight' && stepIdx < totalSteps) {
        e.preventDefault();
        setStepIdx((s) => Math.min(totalSteps, s + 1));
      } else if (e.key === 'ArrowLeft' && stepIdx > 0) {
        e.preventDefault();
        setStepIdx((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [completeOnboardingTour, onboardingOpen, stepIdx, totalSteps]);

  if (!onboardingOpen) return null;

  const handleClose = () => {
    setStepIdx(0);
    completeOnboardingTour();
  };

  const handleGoToSetup = () => {
    setStepIdx(0);
    completeOnboardingTour();
    router.push('/semester');
  };

  // Centered Welcome dialog
  if (isWelcome) {
    return (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center p-4"
        style={{ backgroundColor: 'var(--overlay-scrim)' }}
        role="dialog"
        aria-modal="true"
        aria-label={t.onboarding.welcomeTitle}
      >
        <div
          className="w-full max-w-md max-h-[calc(100dvh-32px)] overflow-y-auto rounded-[12px] p-6 space-y-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-hairline)',
            boxShadow: 'var(--shadow-float)',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <NehraMark className="w-7 h-7 shrink-0" />
              <span
                className="font-mono-data text-[11px] px-2 py-0.5 rounded-[6px]"
                style={{
                  backgroundColor: 'var(--accent-jade-soft)',
                  color: 'var(--accent-jade-ink)',
                }}
              >
                {t.onboarding.timeEstimate}
              </span>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label={t.onboarding.skip}
              className="p-1.5 rounded-[6px]"
              style={{ color: 'var(--ink-muted)' }}
            >
              <Icon name="close" className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2">
            <h2
              className="font-display text-[24px] font-medium leading-tight"
              style={{ color: 'var(--ink-primary)' }}
            >
              {t.onboarding.welcomeTitle}
            </h2>
            <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
              {t.onboarding.welcomeDesc}
            </p>
          </div>

          <ol className="space-y-2 pt-1">
            {[
              { num: '01', label: t.onboarding.welcomeStep1 },
              { num: '02', label: t.onboarding.welcomeStep2 },
              { num: '03', label: t.onboarding.welcomeStep3 },
            ].map((item) => (
              <li
                key={item.num}
                className="flex items-center gap-3 px-3 py-2 rounded-[8px] text-[13px]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  border: '1px solid var(--border-hairline)',
                  color: 'var(--ink-primary)',
                }}
              >
                <span className="font-mono-data text-[11.5px] font-semibold" style={{ color: 'var(--accent-jade)' }}>
                  {item.num}
                </span>
                <span className="font-medium">{item.label}</span>
              </li>
            ))}
          </ol>

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={handleClose}>
              {t.onboarding.skip}
            </Button>
            <Button type="button" variant="primary" onClick={() => setStepIdx(1)}>
              {t.onboarding.start}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Spotlight + positioned popover for desktop; centered card fallback on narrow screens
  const canSpotlight = Boolean(targetRect && viewport.w >= 1024);
  const safeMargin = 16;
  const cardWidth = Math.min(380, viewport.w - safeMargin * 2);
  const actualH = Math.min(cardSize.h, viewport.h - safeMargin * 2);
  const pad = 6;

  let cardStyle: React.CSSProperties = {
    backgroundColor: 'var(--bg-surface)',
    border: '1px solid var(--border-hairline)',
    boxShadow: 'var(--shadow-float)',
  };

  if (canSpotlight && targetRect && activeStep) {
    if (activeStep.id === 'semester-switcher') {
      const rawTop = targetRect.bottom + 14;
      const top = Math.max(
        safeMargin,
        Math.min(viewport.h - actualH - safeMargin, rawTop)
      );
      const left = Math.max(
        safeMargin,
        Math.min(viewport.w - cardWidth - safeMargin, targetRect.left)
      );
      cardStyle = { ...cardStyle, position: 'fixed', top, left, width: cardWidth };
    } else {
      const rawTop =
        targetRect.top > viewport.h / 2
          ? targetRect.bottom - actualH
          : targetRect.top - 12;
      const top = Math.max(
        safeMargin,
        Math.min(viewport.h - actualH - safeMargin, rawTop)
      );
      const left = Math.max(
        safeMargin,
        Math.min(viewport.w - cardWidth - safeMargin, targetRect.right + 16)
      );
      cardStyle = { ...cardStyle, position: 'fixed', top, left, width: cardWidth };
    }
  }

  const iconName = (activeStep && STEP_ICONS[activeStep.id]) || 'folder';

  return (
    <div
      className={`fixed inset-0 z-[70] ${canSpotlight ? '' : 'flex items-center justify-center p-4'}`}
      style={!canSpotlight ? { backgroundColor: 'var(--overlay-scrim)' } : undefined}
      role="dialog"
      aria-modal="true"
      aria-label={activeStep?.title}
    >
      {/* Dim overlay with transparent spotlight cutout */}
      {canSpotlight && targetRect && (
        <>
          <div
            className="fixed inset-0"
            onClick={handleClose}
            aria-hidden="true"
          />
          <div
            aria-hidden="true"
            className="fixed pointer-events-none rounded-[10px] transition-all duration-150"
            style={{
              top: targetRect.top - pad,
              left: targetRect.left - pad,
              width: targetRect.width + pad * 2,
              height: targetRect.height + pad * 2,
              border: '2px solid var(--accent-jade)',
              boxShadow: '0 0 0 9999px var(--overlay-scrim)',
            }}
          />
        </>
      )}

      <div
        ref={cardRef}
        className={`rounded-[12px] p-5 space-y-4 z-10 max-h-[calc(100dvh-32px)] overflow-y-auto ${canSpotlight ? '' : 'w-full max-w-sm relative'}`}
        style={cardStyle}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span
              className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--accent-jade-soft)',
                color: 'var(--accent-jade-ink)',
              }}
            >
              <Icon name={iconName} className="w-4 h-4" />
            </span>
            <span className="font-mono-data text-[11.5px]" style={{ color: 'var(--ink-muted)' }}>
              {t.onboarding.stepOf} {stepIdx} / {totalSteps}
            </span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="text-[12px] font-medium px-1.5 py-0.5 rounded-[4px]"
            style={{ color: 'var(--ink-muted)' }}
          >
            {t.onboarding.skip}
          </button>
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-[20px] font-medium leading-tight" style={{ color: 'var(--ink-primary)' }}>
            {activeStep?.title}
          </h2>
          <p className="text-[13px] leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
            {activeStep?.desc}
          </p>
        </div>

        {activeStep?.tip && (
          <div
            className="px-3 py-2 rounded-[8px] text-[12px]"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--ink-secondary)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            {activeStep.tip}
          </div>
        )}

        {/* Progress dots */}
        <div className="flex items-center justify-center gap-1.5 pt-0.5">
          {steps.map((s, idx) => {
            const active = idx + 1 === stepIdx;
            return (
              <button
                key={s.id}
                type="button"
                aria-label={`${t.onboarding.stepOf} ${idx + 1}`}
                onClick={() => setStepIdx(idx + 1)}
                className="h-1.5 rounded-full transition-all"
                style={{
                  width: active ? 20 : 6,
                  backgroundColor: active ? 'var(--accent-jade)' : 'var(--border-strong)',
                }}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
          >
            {t.onboarding.back}
          </Button>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {isLast ? (
              <>
                <Button type="button" size="sm" variant="secondary" onClick={handleClose}>
                  {t.onboarding.finish}
                </Button>
                <Button type="button" size="sm" variant="primary" onClick={handleGoToSetup}>
                  {t.onboarding.goToSetup}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => setStepIdx((s) => Math.min(totalSteps, s + 1))}
              >
                {t.onboarding.next}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
