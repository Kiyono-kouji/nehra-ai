'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/icons/NehraIcons';
import { Badge, Button, Modal, SelectField, StateBlock, TextField } from '@/components/ui/Primitives';
import { DatePickerField } from '@/components/ui/DatePickerField';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import { formatTokenCount, PLAN_DEFINITIONS } from '@/lib/config/plans';
import { buildGoogleCalendarSessionUrl } from '@/lib/domain/calendar-export';
import { buildReplacementSession } from '@/lib/domain/scheduler';
import { formatDisplayDate, formatTimeRange } from '@/lib/domain/time';
import { useI18n } from '@/lib/i18n/context';
import type { StudySessionItem } from '@/lib/types/domain';

type FilterId = 'all' | 'pending' | 'completed' | 'partial' | 'missed' | 'rescheduled';

export function StudyPlanView() {
  const { locale, t } = useI18n();
  const { user, activeSemester, updateActiveSemester, showToast } = useWorkspace();
  const planLimit = PLAN_DEFINITIONS[user.plan].limits.aiTokens;
  const tokensUsed = user.usage.aiTokens;
  const tokensRemaining = Math.max(0, planLimit - tokensUsed);
  const tokenPct = Math.min(100, Math.round((tokensUsed / Math.max(1, planLimit)) * 100));

  const [filter, setFilter] = useState<FilterId>('all');
  const [courseFilter, setCourseFilter] = useState<string>('ALL');
  const [selectedCourseCode, setSelectedCourseCode] = useState<string>('AUTO');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedTime, setSelectedTime] = useState<string>('AUTO');
  const [selectedDuration, setSelectedDuration] = useState<number>(60);
  const [genLoading, setGenLoading] = useState(false);
  const [partialTarget, setPartialTarget] = useState<StudySessionItem | null>(null);
  const [actualInput, setActualInput] = useState('30');
  const [highlightedUid, setHighlightedUid] = useState<string | null>(null);

  const ds = activeSemester.data;

  const availableCourses = useMemo(() => {
    const map = new Map<string, { course_code: string; course_name: string; sks: number }>();
    for (const c of ds.courses) {
      map.set(c.course_code.toUpperCase(), {
        course_code: c.course_code,
        course_name: c.course_name,
        sks: c.sks,
      });
    }
    for (const s of ds.schedule) {
      const code = s.course_code.toUpperCase();
      if (!map.has(code)) {
        map.set(code, {
          course_code: s.course_code,
          course_name: s.course_name || s.course_code,
          sks: s.sks,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.course_code.localeCompare(b.course_code));
  }, [ds.courses, ds.schedule]);

  const sessionCourseCodes = useMemo(
    () => Array.from(new Set(ds.studyPlan.map((s) => s.course_code.toUpperCase()))).sort(),
    [ds.studyPlan]
  );

  const counts: Record<FilterId, number> = {
    all: ds.studyPlan.length,
    pending: ds.studyPlan.filter((s) => s.status === 'pending').length,
    completed: ds.studyPlan.filter((s) => s.status === 'completed' || s.status === 'extended').length,
    partial: ds.studyPlan.filter((s) => s.status === 'partial').length,
    missed: ds.studyPlan.filter((s) => s.status === 'missed').length,
    rescheduled: ds.studyPlan.filter((s) => s.change === 'rescheduled').length,
  };

  const filtered = ds.studyPlan.filter((s) => {
    if (courseFilter !== 'ALL' && s.course_code.toUpperCase() !== courseFilter) return false;
    if (filter === 'all') return true;
    if (filter === 'completed') return s.status === 'completed' || s.status === 'extended';
    if (filter === 'rescheduled') return s.change === 'rescheduled';
    return s.status === filter;
  });

  const grouped = filtered.reduce<Record<string, StudySessionItem[]>>((acc, s) => {
    if (!acc[s.date]) acc[s.date] = [];
    acc[s.date].push(s);
    return acc;
  }, {});
  const sortedDates = Object.keys(grouped).sort();

  const handleMarkFull = (uid: string) => {
    updateActiveSemester((sem) => ({
      ...sem,
      data: {
        ...sem.data,
        studyPlan: sem.data.studyPlan.map((s) =>
          s._uid === uid ? { ...s, status: 'completed', actual_min: s.planned_min, remaining_min: 0 } : s
        ),
      },
    }));
    showToast(t.studyPlan.markFull, 'jade');
  };

  const handleMarkMissed = (row: StudySessionItem) => {
    const built = buildReplacementSession(ds, row, row.planned_min, activeSemester.learnedRules);
    updateActiveSemester((sem) => {
      const updated = sem.data.studyPlan.map((s) => {
        if (s._uid !== row._uid) return s;
        return {
          ...(built ? built.updatedOriginal : s),
          status: 'missed' as const,
          actual_min: 0,
          remaining_min: s.planned_min,
        };
      });
      return {
        ...sem,
        data: {
          ...sem.data,
          studyPlan: built ? [...updated, built.replacement] : updated,
        },
      };
    });
    if (built) {
      setHighlightedUid(built.replacement._uid);
      showToast(
        `${built.replacement.session_id} -> ${built.replacement.date} ${built.replacement.start_time}`,
        'amber'
      );
      window.setTimeout(() => {
        document.getElementById(`session-${built.replacement._uid}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    }
  };

  const handleConfirmPartial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partialTarget) return;
    const actual = Math.max(0, Math.min(partialTarget.planned_min, Number(actualInput) || 0));
    const remaining = Math.max(0, partialTarget.planned_min - actual);
    const built =
      remaining > 0
        ? buildReplacementSession(ds, partialTarget, remaining, activeSemester.learnedRules)
        : null;

    updateActiveSemester((sem) => {
      const updated = sem.data.studyPlan.map((s) => {
        if (s._uid !== partialTarget._uid) return s;
        return {
          ...(built ? built.updatedOriginal : s),
          status: remaining === 0 ? ('completed' as const) : ('partial' as const),
          actual_min: actual,
          remaining_min: remaining,
        };
      });
      return {
        ...sem,
        data: {
          ...sem.data,
          studyPlan: built ? [...updated, built.replacement] : updated,
        },
      };
    });

    setPartialTarget(null);
    if (built) {
      setHighlightedUid(built.replacement._uid);
      showToast(
        `${built.replacement.session_id} (${remaining}m) -> ${built.replacement.date} ${built.replacement.start_time}`,
        'jade'
      );
      window.setTimeout(() => {
        document.getElementById(`session-${built.replacement._uid}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    }
  };

  const handleGenerateNext = async () => {
    setGenLoading(true);
    try {
      const res = await fetch('/api/ai/generate-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: ds,
          today: activeSemester.today,
          activeLocation: activeSemester.activeLocation,
          learnedRules: activeSemester.learnedRules,
          courseCode: selectedCourseCode,
          durationMin: selectedDuration,
          ...(selectedDate ? { preferredDate: selectedDate } : {}),
          ...(selectedDate && selectedTime !== 'AUTO' ? { preferredStartTime: selectedTime } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t.common.errorGeneric);
      updateActiveSemester((sem) => ({
        ...sem,
        data: { ...sem.data, studyPlan: [...sem.data.studyPlan, json.session] },
      }));
      setHighlightedUid(json.session._uid);
      showToast(
        `${json.session.session_id}: ${json.session.course_code} (${json.session.date} ${json.session.start_time})`,
        'jade'
      );
      window.setTimeout(() => {
        document.getElementById(`session-${json.session._uid}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.common.errorGeneric, 'danger');
    } finally {
      setGenLoading(false);
    }
  };

  const statusTone = (status: string): 'jade' | 'amber' | 'danger' | 'neutral' => {
    if (status === 'completed' || status === 'extended') return 'jade';
    if (status === 'missed') return 'danger';
    if (status === 'partial') return 'amber';
    return 'neutral';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] font-medium tracking-tight">{t.studyPlan.title}</h1>
        <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
          {t.studyPlan.subtitle}
        </p>
      </div>

      {/* Monthly AI Token Usage Strip */}
      <div
        className="rounded-[10px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
      >
        <div className="min-w-0 space-y-1 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-[12.5px]">
            <span className="font-medium" style={{ color: 'var(--ink-primary)' }}>
              {t.studyPlan.tokenUsageTitle}
            </span>
            <span className="font-mono-data tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
              <strong style={{ color: 'var(--ink-primary)' }}>{formatTokenCount(tokensUsed)}</strong> / {formatTokenCount(planLimit)} ({tokenPct}%)
              {' '}| {formatTokenCount(tokensRemaining)} {t.studyPlan.remainingShort}
            </span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <div
              className="h-full rounded-full"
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
          <div className="text-[11.5px]" style={{ color: 'var(--ink-muted)' }}>
            {t.studyPlan.tokenUsageHint} (In {formatTokenCount(user.usage.inputTokens)} | Out {formatTokenCount(user.usage.outputTokens)})
          </div>
        </div>
        <Link
          href="/billing"
          className="shrink-0 inline-flex items-center justify-center px-3 py-1.5 rounded-[8px] text-[12px] font-medium min-h-[34px] hover:opacity-90"
          style={{
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--ink-primary)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          {t.studyPlan.manageTokensLink}
        </Link>
      </div>

      {/* Generate Session Bar */}
      <div
        className="rounded-[12px] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
        style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
      >
        <div className="sm:col-span-2 lg:col-span-4">
          <SelectField
            id="study-target-course"
            label={t.studyPlan.targetCourseLabel}
            value={selectedCourseCode}
            onChange={(e) => setSelectedCourseCode(e.target.value)}
          >
            <option value="AUTO">{t.studyPlan.autoCourseOption}</option>
            {availableCourses.map((c) => (
              <option key={c.course_code} value={c.course_code}>
                {c.course_code}: {c.course_name} ({c.sks} SKS)
              </option>
            ))}
          </SelectField>
        </div>
        <div className="lg:col-span-3">
          <DatePickerField
            id="study-target-date"
            label={t.studyPlan.targetDateLabel}
            placeholder={t.studyPlan.autoDatePlaceholder}
            value={selectedDate}
            onChange={setSelectedDate}
            holidays={ds.calendar?.holidays || []}
            todayIso={activeSemester.today}
          />
        </div>
        <div className="lg:col-span-2">
          <SelectField
            id="study-target-time"
            label={t.studyPlan.targetTimeLabel}
            value={selectedTime}
            onChange={(e) => setSelectedTime(e.target.value)}
            disabled={!selectedDate}
          >
            <option value="AUTO">{t.studyPlan.autoTimeOption}</option>
            {['07:00', '08:00', '09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00', '18:00', '19:00', '20:00'].map((tm) => (
              <option key={tm} value={tm}>
                {tm}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="lg:col-span-1">
          <SelectField
            id="study-target-duration"
            label={t.studyPlan.durationLabel}
            value={String(selectedDuration)}
            onChange={(e) => setSelectedDuration(Number(e.target.value))}
          >
            {[45, 60, 90, 120].map((min) => (
              <option key={min} value={String(min)}>
                {min}m
              </option>
            ))}
          </SelectField>
        </div>
        <div className="sm:col-span-2 lg:col-span-2">
          <Button
            variant="primary"
            className="w-full"
            onClick={handleGenerateNext}
            disabled={genLoading}
          >
            {genLoading ? t.semester.processing : t.studyPlan.generateAi}
          </Button>
        </div>
      </div>

      {/* Filter pills + Class filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(['all', 'pending', 'completed', 'partial', 'missed', 'rescheduled'] as FilterId[]).map((id) => {
            const active = filter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className="px-3 py-1.5 rounded-[8px] text-[12.5px] shrink-0 min-h-[36px]"
                style={{
                  backgroundColor: active ? 'var(--ink-primary)' : 'var(--bg-canvas)',
                  color: active ? 'var(--bg-surface)' : 'var(--ink-secondary)',
                  border: '1px solid var(--border-hairline)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                {t.studyPlan.filters[id]} ({counts[id]})
              </button>
            );
          })}
        </div>

        {sessionCourseCodes.length > 0 && (
          <SelectField
            aria-label={t.studyPlan.targetCourseLabel}
            size="sm"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="min-w-[140px]"
            popoverClassName="min-w-[160px]"
          >
            <option value="ALL">{t.studyPlan.allCoursesFilter}</option>
            {sessionCourseCodes.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </SelectField>
        )}
      </div>

      {sortedDates.length === 0 ? (
        <StateBlock
          title={t.studyPlan.emptyTitle}
          description={t.studyPlan.emptyDesc}
          action={
            <Button variant="primary" onClick={handleGenerateNext}>
              {t.studyPlan.generateAi}
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {sortedDates.map((date) => {
            const list = grouped[date].slice().sort((a, b) => a.start_time.localeCompare(b.start_time));
            const dayTotal = ds.studyPlan
              .filter((s) => s.date === date)
              .reduce((acc, s) => acc + (Number(s.planned_min) || 0), 0);
            const pct = Math.min(100, Math.round((dayTotal / 240) * 100));

            return (
              <section key={date} className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="font-display text-[19px] font-medium">
                    {formatDisplayDate(date, locale)}
                  </h2>
                  <div className="flex items-center gap-3 text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                    <span className="font-mono-data">{dayTotal} / 240m</span>
                    <div className="w-28 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: dayTotal > 240 ? 'var(--status-danger)' : 'var(--accent-jade)',
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  {list.map((s) => {
                    const isHighlighted = highlightedUid === s._uid;
                    const canCheckIn = s.status === 'pending' || s.status === 'partial' || s.status === 'missed';
                    return (
                      <div
                        key={s._uid}
                        id={`session-${s._uid}`}
                        className={`rounded-[10px] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${isHighlighted ? 'reschedule-pulse' : ''}`}
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: `1px solid ${isHighlighted ? 'var(--accent-jade)' : 'var(--border-hairline)'}`,
                        }}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono-data text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                              {s.session_id}
                            </span>
                            <Badge tone="jade">{s.course_code}</Badge>
                            <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                            {s.change === 'rescheduled' && <Badge tone="amber">rescheduled</Badge>}
                          </div>
                          <div className="text-[14px] font-medium">{s.topic}</div>
                          <div className="text-[12px] font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                            {formatTimeRange(s.start_time, s.end_time)} | {s.planned_min}m
                            {s.rescheduled_to && (
                              <span style={{ color: 'var(--accent-jade)' }}>
                                {' '}| Pengganti: {s.rescheduled_to.session_id} ({s.rescheduled_to.date} {s.rescheduled_to.start_time})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          <a
                            href={buildGoogleCalendarSessionUrl(s)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={t.schedule.addToGcalSingle}
                            aria-label={`${t.schedule.addToGcalSingle} ${s.session_id}`}
                            className="inline-flex items-center justify-center h-[34px] w-[34px] rounded-[8px] transition-colors hover:opacity-90"
                            style={{
                              backgroundColor: 'var(--bg-canvas)',
                              color: 'var(--ink-secondary)',
                              border: '1px solid var(--border-hairline)',
                            }}
                          >
                            <Icon name="calendar" className="w-3.5 h-3.5" />
                          </a>
                          {canCheckIn && (
                            <>
                              <Button size="sm" variant="primary" onClick={() => handleMarkFull(s._uid)}>
                                {t.studyPlan.markFull}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setPartialTarget(s);
                                  setActualInput(String(Math.round(s.planned_min / 2)));
                                }}
                              >
                                {t.studyPlan.markPartial}
                              </Button>
                              <Button size="sm" variant="danger" onClick={() => handleMarkMissed(s)}>
                                {t.studyPlan.markMissed}
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Partial Check-in Modal */}
      <Modal
        open={Boolean(partialTarget)}
        title={t.studyPlan.partialModalTitle}
        subtitle={partialTarget ? `${partialTarget.session_id}: ${partialTarget.topic} (${partialTarget.planned_min}m)` : ''}
        onClose={() => setPartialTarget(null)}
      >
        <form onSubmit={handleConfirmPartial} className="space-y-4">
          <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
            {t.studyPlan.partialModalDesc}
          </p>
          <TextField
            id="partial-minutes"
            label={t.studyPlan.actualMinutes}
            type="number"
            min={0}
            max={partialTarget?.planned_min || 120}
            value={actualInput}
            onChange={(e) => setActualInput(e.target.value)}
            required
          />
          {partialTarget && (
            <div className="p-3 rounded-[8px] text-[12.5px] font-mono-data" style={{ backgroundColor: 'var(--bg-canvas)' }}>
              Sisa yang dijadwalkan ulang: {Math.max(0, partialTarget.planned_min - (Number(actualInput) || 0))} menit
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPartialTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary">
              {t.studyPlan.saveReschedule}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
