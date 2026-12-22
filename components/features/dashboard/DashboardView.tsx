'use client';

import React from 'react';
import Link from 'next/link';
import { Icon } from '@/components/icons/NehraIcons';
import { Badge, Button, StateBlock } from '@/components/ui/Primitives';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import { useI18n } from '@/lib/i18n/context';
import { dayLabel, formatDisplayDate, formatTimeRange, getWeekDates } from '@/lib/domain/time';

export function DashboardView() {
  const { locale, t } = useI18n();
  const {
    activeSemester,
    qualityReport,
    loading,
    error,
    reloadWorkspace,
    updateActiveSemester,
  } = useWorkspace();

  if (loading) {
    return (
      <div className="py-12 text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
        {t.common.loading}
      </div>
    );
  }

  if (error) {
    return (
      <StateBlock
        tone="error"
        title={t.common.errorGeneric}
        description={error}
        action={<Button onClick={() => void reloadWorkspace()}>{t.common.retry}</Button>}
      />
    );
  }

  const ds = activeSemester.data;
  const weekDays = getWeekDates(activeSemester.weekStart, false);
  const selectedDate = activeSemester.today || weekDays[0].date;

  const dayClasses = ds.schedule
    .filter((c) => c.date === selectedDate)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  const daySessions = ds.studyPlan
    .filter((s) => s.date === selectedDate)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));

  const uniqueCourseMap = new Map<string, { course_code: string; sks: number }>();
  for (const c of ds.courses) {
    const key = String(c.course_code || '').trim().toUpperCase();
    if (!key || uniqueCourseMap.has(key)) continue;
    uniqueCourseMap.set(key, { course_code: key, sks: Number(c.sks) || 0 });
  }
  for (const s of ds.schedule) {
    const key = String(s.course_code || '').trim().toUpperCase();
    if (!key || uniqueCourseMap.has(key)) continue;
    uniqueCourseMap.set(key, { course_code: key, sks: Number(s.sks) || 0 });
  }
  const uniqueCourses = Array.from(uniqueCourseMap.values());
  const totalSks = uniqueCourses.reduce((acc, c) => acc + c.sks, 0);
  const todayMinutes = daySessions.reduce((acc, s) => acc + (Number(s.planned_min) || 0), 0);
  const pendingCount = ds.studyPlan.filter((s) => s.status === 'pending').length;
  const completedCount = ds.studyPlan.filter(
    (s) => s.status === 'completed' || s.status === 'extended'
  ).length;

  const nearestDeadline = [...ds.deadlines]
    .filter((d) => !d.completed)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];

  const isEmpty = uniqueCourses.length === 0 && ds.schedule.length === 0;

  const statusTone = (status: string): 'jade' | 'amber' | 'danger' | 'neutral' => {
    if (status === 'completed' || status === 'extended') return 'jade';
    if (status === 'missed') return 'danger';
    if (status === 'partial') return 'amber';
    return 'neutral';
  };

  return (
    <div className="space-y-6">
      {/* Title Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] font-medium tracking-tight leading-tight">
            {t.dashboard.title}
          </h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
            {nearestDeadline
              ? locale === 'en'
                ? `Next priority: ${nearestDeadline.course_code} ${nearestDeadline.title} (${formatDisplayDate(nearestDeadline.due_date, locale, true)}).`
                : `Prioritas terdekat: ${nearestDeadline.course_code} ${nearestDeadline.title} (${formatDisplayDate(nearestDeadline.due_date, locale, true)}).`
              : t.dashboard.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/semester"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-[8px] text-[13px] font-medium min-h-[40px]"
            style={{
              backgroundColor: 'var(--accent-jade)',
              color: 'var(--ink-on-accent)',
            }}
          >
            <Icon name="upload" className="w-4 h-4" />
            <span>{t.nav.semester}</span>
          </Link>
        </div>
      </div>

      {/* Onboarding Banner if empty */}
      {isEmpty && (
        <StateBlock
          title={t.dashboard.setupBannerTitle}
          description={t.dashboard.setupBannerDesc}
          action={
            <Link
              href="/semester"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[8px] text-[13px] font-medium"
              style={{ backgroundColor: 'var(--accent-jade)', color: 'var(--ink-on-accent)' }}
            >
              {t.dashboard.setupBannerBtn}
            </Link>
          }
        />
      )}

      {/* Hairline-divided KPI Strip (zero icon-circle slop) */}
      <div
        className="grid grid-cols-2 lg:grid-cols-4 rounded-[12px] overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        {[
          {
            label: t.dashboard.kpiCourses,
            value: `${uniqueCourses.length}`,
            sub: `${totalSks} SKS`,
          },
          {
            label: t.dashboard.kpiLoad,
            value: `${todayMinutes} m`,
            sub: `/ 240 m ${t.studyPlan.dailyCap.toLowerCase()}`,
          },
          {
            label: t.dashboard.kpiPending,
            value: `${pendingCount}`,
            sub: locale === 'en' ? `${completedCount} completed` : `${completedCount} selesai`,
          },
          {
            label: t.dashboard.kpiQuality,
            value: `${qualityReport.score}%`,
            sub:
              qualityReport.totalIssues === 0
                ? locale === 'en'
                  ? 'All checks passed'
                  : 'Semua aturan lolos'
                : locale === 'en'
                  ? `${qualityReport.totalIssues} findings`
                  : `${qualityReport.totalIssues} temuan`,
            accent: qualityReport.score === 100 ? 'var(--accent-jade)' : 'var(--signal-amber)',
          },
        ].map((metric, idx) => (
          <div
            key={metric.label}
            className="p-4 sm:p-5"
            style={{
              borderLeft: idx > 0 ? '1px solid var(--border-hairline)' : undefined,
              borderTop: idx >= 2 ? '1px solid var(--border-hairline)' : undefined,
            }}
          >
            <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
              {metric.label}
            </div>
            <div
              className="text-[26px] font-semibold tabular-nums mt-1 leading-tight"
              style={{ color: metric.accent || 'var(--ink-primary)' }}
            >
              {metric.value}
            </div>
            <div className="text-[12px] mt-0.5 tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              {metric.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Day Selector Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {weekDays.map((d) => {
          const active = d.date === selectedDate;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => updateActiveSemester((sem) => ({ ...sem, today: d.date }))}
              className="px-3.5 py-2 rounded-[8px] text-[13px] shrink-0 transition-colors min-h-[40px]"
              style={{
                backgroundColor: active ? 'var(--ink-primary)' : 'var(--bg-canvas)',
                color: active ? 'var(--bg-surface)' : 'var(--ink-secondary)',
                border: '1px solid var(--border-hairline)',
                fontWeight: active ? 600 : 400,
              }}
            >
              {dayLabel(d.day, locale)}{' '}
              <span className="font-mono-data text-[11px] opacity-80">{d.date.slice(5)}</span>
            </button>
          );
        })}
      </div>

      {/* Agenda Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <section
          className="rounded-[12px] p-5 space-y-4"
          style={{ border: '1px solid var(--border-hairline)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[20px] font-medium">{t.dashboard.classesToday}</h2>
            <span className="font-mono-data text-[12px]" style={{ color: 'var(--ink-muted)' }}>
              {formatDisplayDate(selectedDate, locale, true)}
            </span>
          </div>
          {dayClasses.length === 0 ? (
            <p className="text-[13px] py-6 text-center" style={{ color: 'var(--ink-muted)' }}>
              {t.dashboard.noClasses}
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
              {dayClasses.map((cls) => (
                <div
                  key={cls.id}
                  className="py-3 flex items-start justify-between gap-3 first:pt-0 last:pb-0"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-data text-[11px] font-semibold px-1.5 py-0.5 rounded-[4px]" style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-primary)' }}>
                        {cls.course_code}
                      </span>
                      <span className="text-[13.5px] font-medium truncate">{cls.course_name}</span>
                    </div>
                    <div className="text-[12px] mt-1" style={{ color: 'var(--ink-muted)' }}>
                      {cls.room}
                    </div>
                  </div>
                  <span className="font-mono-data text-[12px] shrink-0" style={{ color: 'var(--ink-secondary)' }}>
                    {formatTimeRange(cls.start_time, cls.end_time)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section
          className="rounded-[12px] p-5 space-y-4"
          style={{ border: '1px solid var(--border-hairline)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[20px] font-medium">{t.dashboard.sessionsToday}</h2>
            <Link href="/study-plan" className="text-[12.5px] font-medium" style={{ color: 'var(--accent-jade)' }}>
              {t.nav.studyPlan}
            </Link>
          </div>
          {daySessions.length === 0 ? (
            <p className="text-[13px] py-6 text-center" style={{ color: 'var(--ink-muted)' }}>
              {t.dashboard.noSessions}
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
              {daySessions.map((s) => (
                <div
                  key={s._uid}
                  className="py-3 flex items-start justify-between gap-3 first:pt-0 last:pb-0"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-data text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                        {s.session_id}
                      </span>
                      <span className="text-[13.5px] font-medium">{s.topic}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                    </div>
                  </div>
                  <span className="font-mono-data text-[12px] shrink-0" style={{ color: 'var(--ink-secondary)' }}>
                    {formatTimeRange(s.start_time, s.end_time)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
