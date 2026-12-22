'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/icons/NehraIcons';
import { PCU_MAJORS_FALLBACK, type MajorOption } from '@/lib/config/pcu-majors';
import { useI18n } from '@/lib/i18n/context';

interface MajorSelectProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
}

export function MajorSelect({
  id,
  label,
  placeholder,
  value,
  onChange,
  required = false,
  disabled = false,
}: MajorSelectProps) {
  const { t } = useI18n();
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const wasOpenRef = useRef(false);

  const [majors, setMajors] = useState<MajorOption[]>(PCU_MAJORS_FALLBACK);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);

  useEffect(() => {
    let active = true;
    const loadMajors = async () => {
      try {
        const res = await fetch('/api/majors', { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as { majors?: MajorOption[] };
        if (active && Array.isArray(json.majors) && json.majors.length > 0) {
          setMajors(json.majors);
        }
      } catch {
        // Keep fallback catalog if network fails.
      }
    };
    void loadMajors();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      const frame = window.requestAnimationFrame(() => {
        searchRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(frame);
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef.current?.focus();
    }
  }, [open]);

  const selectedMajor = useMemo(
    () => majors.find((m) => m.name === value) || null,
    [majors, value]
  );

  const hasLegacyValue = Boolean(value && !selectedMajor);

  const filteredMajors = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = hasLegacyValue
      ? [{ id: 'legacy-current', name: value, faculty: '', degree_level: '' }, ...majors]
      : majors;
    if (!q) return base;
    return base.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.faculty.toLowerCase().includes(q) ||
        m.degree_level.toLowerCase().includes(q)
    );
  }, [hasLegacyValue, majors, query, value]);

  const grouped = useMemo(() => {
    const map = new Map<string, Array<MajorOption & { flatIndex: number }>>();
    filteredMajors.forEach((m, flatIndex) => {
      const key = m.faculty;
      const list = map.get(key);
      const entry = { ...m, flatIndex };
      if (list) list.push(entry);
      else map.set(key, [entry]);
    });
    return Array.from(map.entries());
  }, [filteredMajors]);

  const openMenu = useCallback(() => {
    if (disabled) return;
    setQuery('');
    const currentIdx = majors.findIndex((m) => m.name === value);
    setHighlightIdx(currentIdx >= 0 ? currentIdx : 0);
    setOpen(true);
  }, [disabled, majors, value]);

  const selectOption = useCallback(
    (name: string) => {
      onChange(name);
      setOpen(false);
      setQuery('');
    },
    [onChange]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }

    if (filteredMajors.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (highlightIdx + 1) % filteredMajors.length;
      setHighlightIdx(next);
      optionRefs.current[next]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = (highlightIdx - 1 + filteredMajors.length) % filteredMajors.length;
      setHighlightIdx(next);
      optionRefs.current[next]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHighlightIdx(0);
      optionRefs.current[0]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = filteredMajors.length - 1;
      setHighlightIdx(last);
      optionRefs.current[last]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredMajors[highlightIdx];
      if (target) selectOption(target.name);
    }
  };

  return (
    <div ref={containerRef} className="space-y-1.5 relative" onKeyDown={handleKeyDown}>
      <label
        htmlFor={id}
        className="block text-[12px] font-medium"
        style={{ color: 'var(--ink-secondary)' }}
      >
        {label}
      </label>

      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => (open ? setOpen(false) : openMenu())}
        className="w-full px-3 py-2 text-[13px] rounded-[8px] min-h-[40px] flex items-center justify-between gap-2 text-left transition-colors"
        style={{
          backgroundColor: 'var(--bg-surface)',
          color: value ? 'var(--ink-primary)' : 'var(--ink-muted)',
          border: `1px solid ${open ? 'var(--border-strong)' : 'var(--border-hairline)'}`,
        }}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          <span className="truncate">{value || placeholder}</span>
          {selectedMajor?.degree_level && (
            <span
              className="font-mono-data text-[10.5px] px-1.5 py-0.5 rounded-[4px] shrink-0"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--ink-secondary)',
              }}
            >
              {selectedMajor.degree_level}
            </span>
          )}
        </span>
        <span
          className={`shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--ink-muted)' }}
        >
          <Icon name="chevronDown" className="w-4 h-4" />
        </span>
      </button>

      {open && (
        <div
          className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-[10px] overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-hairline)',
            boxShadow: 'var(--shadow-float)',
          }}
        >
          {/* Search Bar */}
          <div
            className="p-2 flex items-center gap-2"
            style={{ borderBottom: '1px solid var(--border-hairline)' }}
          >
            <span className="pl-1 shrink-0" style={{ color: 'var(--ink-muted)' }}>
              <Icon name="search" className="w-3.5 h-3.5" />
            </span>
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlightIdx(0);
              }}
              placeholder={t.auth.searchMajorPlaceholder}
              aria-label={t.auth.searchMajorPlaceholder}
              className="w-full py-1 px-1.5 rounded-[6px] text-[12.5px] bg-transparent"
              style={{ color: 'var(--ink-primary)' }}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setHighlightIdx(0);
                  searchRef.current?.focus();
                }}
                aria-label={t.common.close}
                className="p-1 rounded-[4px] shrink-0"
                style={{ color: 'var(--ink-muted)' }}
              >
                <Icon name="close" className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Options List */}
          <div
            id={listboxId}
            role="listbox"
            aria-label={label}
            className="max-h-[264px] overflow-y-auto p-1.5 space-y-2"
          >
            {filteredMajors.length === 0 ? (
              <div
                className="px-3 py-6 text-center text-[12.5px]"
                style={{ color: 'var(--ink-muted)' }}
              >
                {t.auth.noMajorResults}
              </div>
            ) : (
              grouped.map(([faculty, list], groupIdx) => (
                <div
                  key={faculty || 'current'}
                  className={groupIdx > 0 ? 'pt-2' : undefined}
                  style={
                    groupIdx > 0
                      ? { borderTop: '1px solid var(--border-hairline)' }
                      : undefined
                  }
                >
                  {faculty && (
                    <div
                      className="px-2.5 pb-1 text-[11px] font-medium"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      {faculty}
                    </div>
                  )}
                  <div className="space-y-0.5">
                    {list.map((m) => {
                      const isSelected = value === m.name;
                      const isHighlighted = highlightIdx === m.flatIndex;
                      return (
                        <button
                          key={m.id}
                          ref={(el) => {
                            optionRefs.current[m.flatIndex] = el;
                          }}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onMouseEnter={() => setHighlightIdx(m.flatIndex)}
                          onClick={() => selectOption(m.name)}
                          className="w-full px-2.5 py-2 rounded-[6px] text-left flex items-center justify-between gap-2 text-[12.5px] transition-colors"
                          style={{
                            backgroundColor: isSelected
                              ? 'var(--accent-jade-soft)'
                              : isHighlighted
                                ? 'var(--bg-subtle)'
                                : 'transparent',
                            color: isSelected
                              ? 'var(--accent-jade-ink)'
                              : 'var(--ink-primary)',
                            fontWeight: isSelected ? 600 : 400,
                          }}
                        >
                          <span className="truncate">{m.name}</span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            {m.degree_level && (
                              <span
                                className="font-mono-data text-[10.5px]"
                                style={{
                                  color: isSelected
                                    ? 'var(--accent-jade-ink)'
                                    : 'var(--ink-muted)',
                                }}
                              >
                                {m.degree_level}
                              </span>
                            )}
                            {isSelected && <Icon name="check" className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
