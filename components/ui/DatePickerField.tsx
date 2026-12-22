'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/icons/NehraIcons';
import { useI18n } from '@/lib/i18n/context';
import type { AcademicHoliday } from '@/lib/types/domain';

interface DatePickerFieldProps {
  id?: string;
  label: string;
  value: string;
  placeholder: string;
  onChange: (isoDate: string) => void;
  holidays?: AcademicHoliday[];
  allowClear?: boolean;
  todayIso?: string;
}

function parseIso(iso: string): { year: number; month: number; day: number } | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
}

function formatIso(year: number, monthIndex: number, day: number): string {
  const d = new Date(Date.UTC(year, monthIndex, day));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

function isHolidayMatch(iso: string, holidays: AcademicHoliday[]): string | null {
  for (const h of holidays) {
    if (h.kind !== 'holiday') continue;
    if (h.endDate ? iso >= h.date && iso <= h.endDate : iso === h.date) {
      return h.label;
    }
  }
  return null;
}

export function DatePickerField({
  id,
  label,
  value,
  placeholder,
  onChange,
  holidays = [],
  allowClear = true,
  todayIso,
}: DatePickerFieldProps) {
  const { locale, t } = useI18n();
  const generatedId = useId();
  const triggerId = id || generatedId;
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);

  const initialParsed = useMemo(() => {
    const p = parseIso(value) || parseIso(todayIso || '');
    if (p) return { year: p.year, month: p.month };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [todayIso, value]);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialParsed.year);
  const [viewMonth, setViewMonth] = useState(initialParsed.month);
  const [popoverPos, setPopoverPos] = useState<React.CSSProperties | null>(null);

  const resolvedToday = useMemo(() => {
    if (todayIso && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)) return todayIso;
    const now = new Date();
    return formatIso(now.getFullYear(), now.getMonth(), now.getDate());
  }, [todayIso]);

  const computePosition = useCallback((): React.CSSProperties | null => {
    if (typeof window === 'undefined') return null;
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const gap = 6;
    const margin = 12;
    const width = Math.min(300, window.innerWidth - margin * 2);
    const estimatedHeight = 336;
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));

    return {
      position: 'fixed',
      left,
      width,
      maxHeight: Math.max(240, (openUpward ? spaceAbove : spaceBelow) - gap),
      overflowY: 'auto',
      zIndex: 80,
      ...(openUpward
        ? { bottom: window.innerHeight - rect.top + gap }
        : { top: rect.bottom + gap }),
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!containerRef.current?.contains(target) && !popoverRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    const onReposition = () => {
      const next = computePosition();
      if (next) setPopoverPos(next);
    };
    const rafId = window.requestAnimationFrame(onReposition);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onReposition, true);
    window.addEventListener('resize', onReposition);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onReposition, true);
      window.removeEventListener('resize', onReposition);
    };
  }, [computePosition, open]);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      return;
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef.current?.focus();
    }
  }, [open]);

  const openCalendar = () => {
    const p = parseIso(value) || parseIso(resolvedToday);
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
    }
    setPopoverPos(computePosition());
    setOpen(true);
  };

  const stepMonth = (delta: number) => {
    const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
  };

  const monthTitle = useMemo(() => {
    const d = new Date(Date.UTC(viewYear, viewMonth, 1));
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(d);
  }, [locale, viewMonth, viewYear]);

  const displayLabel = useMemo(() => {
    const p = parseIso(value);
    if (!p) return '';
    const d = new Date(Date.UTC(p.year, p.month, p.day));
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(d);
  }, [locale, value]);

  const weekdays =
    locale === 'en'
      ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
      : ['Sn', 'Sl', 'Rb', 'Km', 'Jm', 'Sb', 'Mg'];

  const calendarCells = useMemo(() => {
    const firstDay = new Date(Date.UTC(viewYear, viewMonth, 1));
    const mondayOffset = (firstDay.getUTCDay() + 6) % 7;
    const cells: Array<{
      iso: string;
      day: number;
      inMonth: boolean;
      holidayLabel: string | null;
    }> = [];
    for (let i = 0; i < 42; i++) {
      const cellDate = new Date(Date.UTC(viewYear, viewMonth, 1 - mondayOffset + i));
      const iso = formatIso(
        cellDate.getUTCFullYear(),
        cellDate.getUTCMonth(),
        cellDate.getUTCDate()
      );
      cells.push({
        iso,
        day: cellDate.getUTCDate(),
        inMonth: cellDate.getUTCMonth() === viewMonth,
        holidayLabel: isHolidayMatch(iso, holidays),
      });
    }
    return cells;
  }, [holidays, viewMonth, viewYear]);

  return (
    <div ref={containerRef} className="space-y-1.5 relative">
      <label
        htmlFor={triggerId}
        className="block text-[12px] font-medium"
        style={{ color: 'var(--ink-secondary)' }}
      >
        {label}
      </label>

      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openCalendar())}
        className="w-full px-3 py-2 text-[13px] rounded-[8px] min-h-[40px] flex items-center justify-between gap-2 text-left transition-colors"
        style={{
          backgroundColor: 'var(--bg-surface)',
          color: value ? 'var(--ink-primary)' : 'var(--ink-muted)',
          border: `1px solid ${open ? 'var(--border-strong)' : 'var(--border-hairline)'}`,
        }}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          <span className="shrink-0" style={{ color: value ? 'var(--accent-jade)' : 'var(--ink-muted)' }}>
            <Icon name="calendar" className="w-4 h-4" />
          </span>
          <span className="truncate">{displayLabel || placeholder}</span>
        </span>
        <span
          className={`shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--ink-muted)' }}
        >
          <Icon name="chevronDown" className="w-3.5 h-3.5" />
        </span>
      </button>

      {typeof document !== 'undefined' && open && popoverPos
        ? createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={label}
              onClick={(e) => e.stopPropagation()}
              className="rounded-[10px] p-3 space-y-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-hairline)',
                boxShadow: 'var(--shadow-float)',
                ...popoverPos,
              }}
            >
          {/* Month Header */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              aria-label={locale === 'en' ? 'Previous month' : 'Bulan sebelumnya'}
              className="w-8 h-8 rounded-[6px] inline-flex items-center justify-center transition-colors"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--ink-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <Icon name="chevronLeft" className="w-4 h-4" />
            </button>
            <span className="text-[13px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              {monthTitle}
            </span>
            <button
              type="button"
              onClick={() => stepMonth(1)}
              aria-label={locale === 'en' ? 'Next month' : 'Bulan berikutnya'}
              className="w-8 h-8 rounded-[6px] inline-flex items-center justify-center transition-colors"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--ink-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <Icon name="chevronRight" className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {weekdays.map((wd) => (
              <div
                key={wd}
                className="text-[11px] font-medium py-1"
                style={{ color: 'var(--ink-muted)' }}
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell) => {
              const isSelected = cell.iso === value;
              const isToday = cell.iso === resolvedToday;
              const isHoliday = Boolean(cell.holidayLabel);
              return (
                <button
                  key={cell.iso}
                  type="button"
                  title={cell.holidayLabel || cell.iso}
                  disabled={isHoliday}
                  onClick={() => {
                    onChange(cell.iso);
                    setOpen(false);
                  }}
                  className="h-8 rounded-[6px] font-mono-data text-[12px] flex items-center justify-center relative transition-colors"
                  style={{
                    backgroundColor: isSelected
                      ? 'var(--accent-jade)'
                      : isHoliday
                        ? 'var(--signal-amber-soft)'
                        : 'transparent',
                    color: isSelected
                      ? 'var(--ink-on-accent)'
                      : isHoliday
                        ? 'var(--signal-amber)'
                        : cell.inMonth
                          ? 'var(--ink-primary)'
                          : 'var(--ink-muted)',
                    opacity: !cell.inMonth && !isSelected ? 0.55 : 1,
                    border:
                      isToday && !isSelected
                        ? '1px solid var(--accent-jade)'
                        : '1px solid transparent',
                    fontWeight: isSelected || isToday ? 600 : 400,
                  }}
                >
                  <span>{cell.day}</span>
                </button>
              );
            })}
          </div>

          {/* Footer Actions */}
          <div
            className="pt-2 flex items-center justify-between gap-2 text-[12px]"
            style={{ borderTop: '1px solid var(--border-hairline)' }}
          >
            <button
              type="button"
              onClick={() => {
                onChange(resolvedToday);
                setOpen(false);
              }}
              className="px-2.5 py-1 rounded-[6px] font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--ink-primary)',
              }}
            >
              {t.studyPlan.todayBtn}
            </button>
            {allowClear && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
                className="px-2.5 py-1 rounded-[6px] font-medium"
                style={{ color: 'var(--ink-secondary)' }}
              >
                {t.studyPlan.clearAutoBtn}
              </button>
            )}
          </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
