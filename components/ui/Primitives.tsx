'use client';

import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/icons/NehraIcons';
import { useI18n } from '@/lib/i18n/context';
import type { ThemeMode } from '@/lib/types/domain';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium transition-colors rounded-[8px] whitespace-nowrap';
  const sizeCls = size === 'sm' ? 'px-3 py-1.5 text-[12px] min-h-[34px]' : 'px-4 py-2 text-[13px] min-h-[40px]';

  const variantStyles: Record<ButtonVariant, React.CSSProperties> = {
    primary: {
      backgroundColor: 'var(--accent-jade)',
      color: 'var(--ink-on-accent)',
      border: '1px solid transparent',
    },
    secondary: {
      backgroundColor: 'var(--bg-surface)',
      color: 'var(--ink-primary)',
      border: '1px solid var(--border-hairline)',
    },
    ghost: {
      backgroundColor: 'transparent',
      color: 'var(--ink-secondary)',
      border: '1px solid transparent',
    },
    danger: {
      backgroundColor: 'var(--status-danger-soft)',
      color: 'var(--status-danger)',
      border: '1px solid transparent',
    },
  };

  return (
    <button
      {...props}
      style={{ ...variantStyles[variant], ...props.style }}
      className={`${base} ${sizeCls} hover:opacity-90 ${className}`}
    >
      {children}
    </button>
  );
}

export function Badge({
  tone = 'neutral',
  children,
  className = '',
}: {
  tone?: 'neutral' | 'jade' | 'amber' | 'danger';
  children: React.ReactNode;
  className?: string;
}) {
  const styles: Record<string, React.CSSProperties> = {
    neutral: { backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-secondary)' },
    jade: { backgroundColor: 'var(--accent-jade-soft)', color: 'var(--accent-jade-ink)' },
    amber: { backgroundColor: 'var(--signal-amber-soft)', color: 'var(--signal-amber)' },
    danger: { backgroundColor: 'var(--status-danger-soft)', color: 'var(--status-danger)' },
  };
  return (
    <span
      style={styles[tone]}
      className={`inline-flex items-center px-2 py-0.5 rounded-[6px] text-[11px] font-medium whitespace-nowrap ${className}`}
    >
      {children}
    </span>
  );
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--overlay-scrim)' }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col rounded-[12px] overflow-hidden`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-hairline)',
          boxShadow: 'var(--shadow-float)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-4 flex items-start justify-between gap-4 shrink-0"
          style={{ borderBottom: '1px solid var(--border-hairline)' }}
        >
          <div className="min-w-0">
            <h2 className="font-display text-[20px] font-medium leading-tight" style={{ color: 'var(--ink-primary)' }}>
              {title}
            </h2>
            {subtitle && (
              <p className="text-[12px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="p-2 rounded-[8px] shrink-0"
            style={{ color: 'var(--ink-secondary)', backgroundColor: 'transparent' }}
          >
            <Icon name="close" className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

const THEME_KEY = 'nehra_theme';
const THEME_EVENT = 'nehra-theme-change';

let memoryTheme: ThemeMode | null = null;

function subscribeTheme(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(THEME_EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(THEME_EVENT, cb);
  };
}

function getThemeSnapshot(): ThemeMode {
  if (memoryTheme) return memoryTheme;
  try {
    return window.localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function getThemeServerSnapshot(): ThemeMode {
  return 'light';
}

export function useTheme() {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getThemeServerSnapshot
  );

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const setTheme = (next: ThemeMode) => {
    memoryTheme = next;
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage error; memoryTheme keeps toggle working.
    }
    document.documentElement.setAttribute('data-theme', next);
    window.dispatchEvent(new Event(THEME_EVENT));
  };

  return { theme, setTheme };
}

export function ThemeToggle({ onChange }: { onChange?: (mode: ThemeMode) => void }) {
  const { t } = useI18n();
  const { theme, setTheme } = useTheme();

  const toggle = () => {
    const next: ThemeMode = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    onChange?.(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === 'light' ? t.topbar.darkMode : t.topbar.lightMode}
      title={theme === 'light' ? t.topbar.darkMode : t.topbar.lightMode}
      className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] transition-colors"
      style={{
        backgroundColor: 'var(--bg-subtle)',
        color: 'var(--ink-primary)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      <Icon name={theme === 'light' ? 'moon' : 'sun'} className="w-4 h-4" />
    </button>
  );
}

export function LocaleToggle({ onChange }: { onChange?: (loc: 'id' | 'en') => void }) {
  const { locale, setLocale } = useI18n();
  const toggle = () => {
    const next = locale === 'id' ? 'en' : 'id';
    setLocale(next);
    onChange?.(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Switch language"
      className="h-9 px-2.5 inline-flex items-center justify-center rounded-[8px] text-[12px] font-mono-data font-medium"
      style={{
        backgroundColor: 'var(--bg-subtle)',
        color: 'var(--ink-primary)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      {locale.toUpperCase()}
    </button>
  );
}

export function StateBlock({
  title,
  description,
  action,
  tone = 'empty',
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  tone?: 'empty' | 'error';
}) {
  return (
    <div
      className="rounded-[12px] p-8 text-center flex flex-col items-center gap-3"
      style={{
        backgroundColor: tone === 'error' ? 'var(--status-danger-soft)' : 'var(--bg-canvas)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      <h3
        className="font-display text-[19px] font-medium"
        style={{ color: tone === 'error' ? 'var(--status-danger)' : 'var(--ink-primary)' }}
      >
        {title}
      </h3>
      <p className="text-[13px] max-w-md" style={{ color: 'var(--ink-secondary)' }}>
        {description}
      </p>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function TextField({
  label,
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={props.id} className="block text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
          {label}
        </label>
      )}
      <input
        {...props}
        className={`w-full px-3 py-2 text-[13px] rounded-[8px] min-h-[40px] ${className}`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--ink-primary)',
          border: '1px solid var(--border-hairline)',
          ...props.style,
        }}
      />
    </div>
  );
}

export function PasswordField({
  label,
  className = '',
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { label?: string }) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={props.id} className="block text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
          {label}
        </label>
      )}
      <div className="relative">
        <input
          {...props}
          type={visible ? 'text' : 'password'}
          className={`w-full pl-3 pr-10 py-2 text-[13px] rounded-[8px] min-h-[40px] ${className}`}
          style={{
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--ink-primary)',
            border: '1px solid var(--border-hairline)',
            ...props.style,
          }}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? t.auth.hidePassword : t.auth.showPassword}
          aria-pressed={visible}
          title={visible ? t.auth.hidePassword : t.auth.showPassword}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 inline-flex items-center justify-center rounded-[6px]"
          style={{ color: 'var(--ink-muted)', backgroundColor: 'transparent' }}
        >
          <Icon name={visible ? 'eyeOff' : 'eye'} className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export function TextArea({
  label,
  className = '',
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={props.id} className="block text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
          {label}
        </label>
      )}
      <textarea
        {...props}
        className={`w-full px-3 py-2 text-[13px] rounded-[8px] ${className}`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--ink-primary)',
          border: '1px solid var(--border-hairline)',
          ...props.style,
        }}
      />
    </div>
  );
}

export interface SelectOptionItem {
  value: string;
  label: string;
  disabled?: boolean;
}

function extractTextContent(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractTextContent).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractTextContent(node.props.children);
  }
  return '';
}

function extractSelectOptions(children: React.ReactNode): SelectOptionItem[] {
  const result: SelectOptionItem[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement<{ value?: string | number; disabled?: boolean; children?: React.ReactNode }>(child)) {
      return;
    }
    if (child.type === 'option') {
      const text = extractTextContent(child.props.children).trim();
      const val =
        child.props.value !== undefined ? String(child.props.value) : text;
      result.push({
        value: val,
        label: text || val,
        disabled: Boolean(child.props.disabled),
      });
    } else if (child.type === React.Fragment || child.type === 'optgroup') {
      result.push(...extractSelectOptions(child.props.children));
    }
  });
  return result;
}

export function SelectField({
  id,
  label,
  className = '',
  popoverClassName = '',
  children,
  options: optionsProp,
  value,
  onChange,
  disabled = false,
  required = false,
  size = 'md',
  style,
  'aria-label': ariaLabel,
}: {
  id?: string;
  label?: string;
  className?: string;
  popoverClassName?: string;
  children?: React.ReactNode;
  options?: SelectOptionItem[];
  value?: string | number;
  onChange?: (e: { target: { value: string } }) => void;
  disabled?: boolean;
  required?: boolean;
  size?: 'sm' | 'md';
  style?: React.CSSProperties;
  'aria-label'?: string;
}) {
  const generatedId = useId();
  const triggerId = id || generatedId;
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const wasOpenRef = useRef(false);

  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [menuPos, setMenuPos] = useState<React.CSSProperties | null>(null);

  const options = useMemo(
    () => (optionsProp && optionsProp.length > 0 ? optionsProp : extractSelectOptions(children)),
    [children, optionsProp]
  );

  const currentValue = value !== undefined ? String(value) : '';
  const selectedOption = useMemo(
    () => options.find((o) => o.value === currentValue) || options[0] || null,
    [currentValue, options]
  );

  const computePosition = useCallback((): React.CSSProperties | null => {
    if (typeof window === 'undefined') return null;
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const gap = 6;
    const margin = 12;
    const estimatedHeight = Math.min(240, Math.max(44, options.length * 36 + 10));
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(240, (openUpward ? spaceAbove : spaceBelow) - gap));
    const minWidth = Math.max(rect.width, 76);
    const maxWidth = Math.min(360, window.innerWidth - margin * 2);
    const measuredWidth = menuRef.current?.offsetWidth || minWidth;
    const effectiveWidth = Math.min(maxWidth, Math.max(minWidth, measuredWidth));
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - effectiveWidth - margin));

    return {
      position: 'fixed',
      left,
      minWidth,
      width: 'max-content',
      maxWidth,
      maxHeight,
      zIndex: 80,
      ...(openUpward
        ? { bottom: window.innerHeight - rect.top + gap }
        : { top: rect.bottom + gap }),
    };
  }, [options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!containerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onReposition = () => {
      const next = computePosition();
      if (next) setMenuPos(next);
    };
    const rafId = window.requestAnimationFrame(onReposition);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', onReposition, true);
    window.addEventListener('resize', onReposition);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', onPointerDown);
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

  const openMenu = useCallback(() => {
    if (disabled || options.length === 0) return;
    const idx = options.findIndex((o) => o.value === currentValue && !o.disabled);
    const firstEnabled = options.findIndex((o) => !o.disabled);
    setHighlightIdx(idx >= 0 ? idx : Math.max(0, firstEnabled));
    setMenuPos(computePosition());
    setOpen(true);
  }, [computePosition, currentValue, disabled, options]);

  const selectOption = useCallback(
    (opt: SelectOptionItem) => {
      if (opt.disabled) return;
      onChange?.({ target: { value: opt.value } });
      setOpen(false);
    },
    [onChange]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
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

    if (options.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (highlightIdx + 1) % options.length;
      setHighlightIdx(next);
      optionRefs.current[next]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = (highlightIdx - 1 + options.length) % options.length;
      setHighlightIdx(next);
      optionRefs.current[next]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHighlightIdx(0);
      optionRefs.current[0]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = options.length - 1;
      setHighlightIdx(last);
      optionRefs.current[last]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const target = options[highlightIdx];
      if (target && !target.disabled) selectOption(target);
    }
  };

  const sizeCls =
    size === 'sm'
      ? 'h-9 px-2.5 text-[12.5px] font-medium'
      : 'w-full px-3 py-2 text-[13px] min-h-[40px]';

  return (
    <div
      ref={containerRef}
      className={`${label ? 'space-y-1.5' : ''} relative`}
      onKeyDown={handleKeyDown}
    >
      {label && (
        <label
          htmlFor={triggerId}
          className="block text-[12px] font-medium"
          style={{ color: 'var(--ink-secondary)' }}
        >
          {label}
        </label>
      )}

      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={currentValue}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => (open ? setOpen(false) : openMenu())}
        className={`rounded-[8px] flex items-center justify-between gap-2 text-left transition-colors ${sizeCls} ${className}`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--ink-primary)',
          border: `1px solid ${open ? 'var(--border-strong)' : 'var(--border-hairline)'}`,
          ...style,
        }}
      >
        <span className="truncate">{selectedOption?.label || currentValue}</span>
        <span
          className={`shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--ink-muted)' }}
        >
          <Icon name="chevronDown" className="w-3.5 h-3.5" />
        </span>
      </button>

      {typeof document !== 'undefined' && open && menuPos
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={label || ariaLabel}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={handleKeyDown}
              className={`rounded-[10px] overflow-x-hidden overflow-y-auto p-1 space-y-0.5 ${popoverClassName}`}
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-hairline)',
                boxShadow: 'var(--shadow-float)',
                ...menuPos,
              }}
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === currentValue;
                const isHighlighted = highlightIdx === idx;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseEnter={() => !opt.disabled && setHighlightIdx(idx)}
                    onClick={() => selectOption(opt)}
                    className="w-full px-2.5 py-2 rounded-[6px] text-left flex items-center justify-between gap-2 text-[12.5px] transition-colors"
                    style={{
                      backgroundColor: isSelected
                        ? 'var(--accent-jade-soft)'
                        : isHighlighted
                          ? 'var(--bg-subtle)'
                          : 'transparent',
                      color: opt.disabled
                        ? 'var(--ink-muted)'
                        : isSelected
                          ? 'var(--accent-jade-ink)'
                          : 'var(--ink-primary)',
                      fontWeight: isSelected ? 600 : 400,
                    }}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && (
                      <span className="shrink-0">
                        <Icon name="check" className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
