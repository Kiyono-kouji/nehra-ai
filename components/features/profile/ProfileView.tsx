'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/icons/NehraIcons';
import { getPlanName, useWorkspace } from '@/components/shell/WorkspaceProvider';
import { Badge, Button, PasswordField, TextField, useTheme } from '@/components/ui/Primitives';
import { MajorSelect } from '@/components/ui/MajorSelect';
import { formatTokenCount, getPlanDefinition } from '@/lib/config/plans';
import { useI18n } from '@/lib/i18n/context';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { Locale, ThemeMode } from '@/lib/types/domain';

export function ProfileView() {
  const { locale, setLocale, t } = useI18n();
  const { theme, setTheme } = useTheme();
  const {
    user,
    semesters,
    activeSemester,
    services,
    mode,
    updateUser,
    showToast,
  } = useWorkspace();

  const [fullNameDraft, setFullNameDraft] = useState<string | null>(null);
  const [campusDraft, setCampusDraft] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const fullNameValue = fullNameDraft ?? user.fullName;
  const campusValue = campusDraft ?? user.campus;
  const isDirty =
    (fullNameDraft !== null && fullNameDraft.trim() !== user.fullName) ||
    (campusDraft !== null && campusDraft.trim() !== user.campus);

  const initials = (user.fullName || user.email || 'NA').trim().slice(0, 2).toUpperCase();
  const planDef = getPlanDefinition(user.plan);

  const formattedExpiry = user.planExpiresAt
    ? new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
        dateStyle: 'medium',
      }).format(new Date(user.planExpiresAt))
    : t.profile.noExpiry;

  const tokenLimit = planDef.limits.aiTokens;
  const tokensUsed = user.usage.aiTokens;
  const tokenPct = Math.min(100, Math.round((tokensUsed / Math.max(1, tokenLimit)) * 100));

  const activityRows = [
    { label: t.billing.quotaChat, used: user.usage.aiChats },
    { label: t.billing.quotaScan, used: user.usage.imageScans },
    { label: t.billing.quotaMaterial, used: user.usage.materialQueries },
    { label: t.billing.quotaVerifier, used: user.usage.verifierRuns },
  ];

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = fullNameValue.trim();
    const trimmedCampus = campusValue.trim();
    if (!trimmedName) return;

    setSavingProfile(true);
    try {
      const res = await fetch('/api/workspace', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: trimmedName, campus: trimmedCampus }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || t.profile.saveError);
      }
      updateUser((u) => ({
        ...u,
        fullName: trimmedName,
        campus: trimmedCampus,
      }));
      setFullNameDraft(null);
      setCampusDraft(null);
      showToast(t.profile.savedToast, 'jade');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.profile.saveError, 'danger');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSelectLocale = (next: Locale) => {
    if (next === locale) return;
    setLocale(next);
    updateUser((u) => ({ ...u, preferredLocale: next }));
    void fetch('/api/workspace', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferredLocale: next }),
    });
    showToast(t.profile.prefSavedToast, 'jade');
  };

  const handleSelectTheme = (next: ThemeMode) => {
    if (next === theme) return;
    setTheme(next);
    updateUser((u) => ({ ...u, preferredTheme: next }));
    void fetch('/api/workspace', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferredTheme: next }),
    });
    showToast(t.profile.prefSavedToast, 'jade');
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    if (newPassword.length < 6) {
      setPasswordError(t.profile.passwordMinLength);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t.auth.passwordMismatch);
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setPasswordError(t.profile.passwordDemoNotice);
      return;
    }

    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);
      setNewPassword('');
      setConfirmPassword('');
      showToast(t.profile.passwordUpdatedToast, 'jade');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4 min-w-0">
        <div
          className="w-12 h-12 rounded-[10px] font-mono-data text-[16px] font-semibold inline-flex items-center justify-center shrink-0"
          style={{
            backgroundColor: 'var(--accent-jade-soft)',
            color: 'var(--accent-jade-ink)',
            border: '1px solid var(--border-hairline)',
          }}
          aria-hidden="true"
        >
          {initials}
        </div>
        <div className="min-w-0">
          <h1 className="font-display text-[30px] font-medium tracking-tight leading-tight">
            {t.profile.title}
          </h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
            {t.profile.subtitle}
          </p>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          className="rounded-[12px] p-4 space-y-1.5"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
            {t.profile.planLabel}
          </div>
          <div className="text-[16px] font-semibold truncate" style={{ color: 'var(--ink-primary)' }}>
            {getPlanName(user.plan, locale)}
          </div>
          <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
            {user.planExpiresAt ? `${t.profile.expiresOn} ${formattedExpiry}` : t.profile.noExpiry}
          </div>
        </div>

        <div
          className="rounded-[12px] p-4 space-y-1.5"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
            {t.profile.aliasLabel}
          </div>
          <div className="font-mono-data text-[15px] font-semibold truncate" style={{ color: 'var(--ink-primary)' }}>
            {user.aliasId}
          </div>
          <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
            {t.profile.connectionLabel}: {mode === 'supabase' ? t.profile.cloudSynced : t.profile.localDemo}
          </div>
        </div>

        <div
          className="rounded-[12px] p-4 space-y-1.5"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
            {t.profile.semestersLabel}
          </div>
          <div className="font-mono-data text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            {semesters.length} / {planDef.limits.maxProfiles}
          </div>
          <div className="text-[11.5px] truncate" style={{ color: 'var(--ink-secondary)' }}>
            {t.profile.activeSemester}: {activeSemester.name}
          </div>
        </div>

        <div
          className="rounded-[12px] p-4 space-y-1.5"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
            {t.profile.connectionLabel}
          </div>
          <div>
            <Badge tone={services.aiActive ? 'jade' : 'amber'}>
              {services.aiActive ? t.topbar.liveBadge : t.topbar.demoBadge}
            </Badge>
          </div>
          <div className="text-[11.5px] truncate" style={{ color: 'var(--ink-secondary)' }}>
            {user.email}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column */}
        <div className="lg:col-span-7 space-y-6">
          {/* Identity Form */}
          <section
            className="rounded-[12px] p-5 sm:p-6 space-y-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span style={{ color: 'var(--accent-jade)' }}>
                  <Icon name="user" className="w-4 h-4" />
                </span>
                <h2 className="font-display text-[21px] font-medium leading-tight">
                  {t.profile.identityTitle}
                </h2>
              </div>
              <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                {t.profile.identityDesc}
              </p>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <TextField
                id="profile-full-name"
                label={t.profile.fullNameLabel}
                placeholder={t.profile.fullNamePlaceholder}
                value={fullNameValue}
                onChange={(e) => setFullNameDraft(e.target.value)}
                required
              />

              <MajorSelect
                id="profile-campus"
                label={t.profile.campusLabel}
                placeholder={t.profile.campusPlaceholder}
                value={campusValue}
                onChange={(val) => setCampusDraft(val)}
                required
              />

              <div className="space-y-1">
                <TextField
                  id="profile-email"
                  label={t.profile.emailLabel}
                  value={user.email}
                  disabled
                  readOnly
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--ink-secondary)',
                    cursor: 'not-allowed',
                  }}
                />
                <p className="text-[11.5px]" style={{ color: 'var(--ink-muted)' }}>
                  {t.profile.emailReadonlyHint}
                </p>
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={savingProfile || !fullNameValue.trim() || !isDirty}
                >
                  <Icon name="check" className="w-4 h-4" />
                  <span>{savingProfile ? t.profile.saving : t.profile.saveProfile}</span>
                </Button>
              </div>
            </form>
          </section>

          {/* Security / Password */}
          <section
            className="rounded-[12px] p-5 sm:p-6 space-y-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span style={{ color: 'var(--accent-jade)' }}>
                  <Icon name="shield" className="w-4 h-4" />
                </span>
                <h2 className="font-display text-[21px] font-medium leading-tight">
                  {t.profile.securityTitle}
                </h2>
              </div>
              <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                {t.profile.securityDesc}
              </p>
            </div>

            {user.authMode === 'demo' ? (
              <div
                className="rounded-[8px] px-3.5 py-3 text-[13px]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--ink-secondary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                {t.profile.passwordDemoNotice}
              </div>
            ) : (
              <form onSubmit={handleUpdatePassword} className="space-y-4">
                <PasswordField
                  id="profile-new-password"
                  label={t.profile.newPassword}
                  placeholder={t.profile.newPasswordPlaceholder}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (passwordError) setPasswordError(null);
                  }}
                  required
                />

                <PasswordField
                  id="profile-confirm-password"
                  label={t.profile.confirmNewPassword}
                  placeholder={t.auth.confirmPasswordPlaceholder}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (passwordError) setPasswordError(null);
                  }}
                  required
                />

                {passwordError && (
                  <p
                    role="alert"
                    className="rounded-[8px] px-3 py-2 text-[12.5px]"
                    style={{
                      backgroundColor: 'var(--status-danger-soft)',
                      color: 'var(--status-danger)',
                    }}
                  >
                    {passwordError}
                  </p>
                )}

                <div className="flex justify-end pt-1">
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={savingPassword || !newPassword || !confirmPassword}
                  >
                    <span>{savingPassword ? t.profile.updatingPassword : t.profile.updatePassword}</span>
                  </Button>
                </div>
              </form>
            )}
          </section>
        </div>

        {/* Right Column */}
        <div className="lg:col-span-5 space-y-6">
          {/* Preferences */}
          <section
            className="rounded-[12px] p-5 sm:p-6 space-y-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div className="space-y-1">
              <h2 className="font-display text-[21px] font-medium leading-tight">
                {t.profile.preferencesTitle}
              </h2>
              <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                {t.profile.preferencesDesc}
              </p>
            </div>

            {/* Language Selector */}
            <div className="space-y-2">
              <div className="text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                {t.profile.languageLabel}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { code: 'id', label: t.profile.langId },
                  { code: 'en', label: t.profile.langEn },
                ] as const).map((opt) => {
                  const selected = locale === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => handleSelectLocale(opt.code)}
                      aria-pressed={selected}
                      className="rounded-[8px] px-3 py-2.5 text-left transition-colors min-h-[44px] flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: selected ? 'var(--accent-jade-soft)' : 'var(--bg-canvas)',
                        border: `1px solid ${selected ? 'var(--accent-jade)' : 'var(--border-hairline)'}`,
                        color: selected ? 'var(--accent-jade-ink)' : 'var(--ink-primary)',
                      }}
                    >
                      <span className="text-[12.5px] font-medium truncate">{opt.label}</span>
                      <span className="font-mono-data text-[11px] shrink-0">
                        {opt.code.toUpperCase()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Theme Selector */}
            <div className="space-y-2">
              <div className="text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                {t.profile.themeLabel}
              </div>
              <div className="space-y-2">
                {([
                  {
                    mode: 'light',
                    title: t.profile.themeLight,
                    desc: t.profile.themeLightDesc,
                    icon: 'sun',
                    swatch: '#F6F4EF',
                  },
                  {
                    mode: 'dark',
                    title: t.profile.themeDark,
                    desc: t.profile.themeDarkDesc,
                    icon: 'moon',
                    swatch: '#121110',
                  },
                ] as const).map((opt) => {
                  const selected = theme === opt.mode;
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() => handleSelectTheme(opt.mode)}
                      aria-pressed={selected}
                      className="w-full rounded-[8px] p-3 text-left transition-colors flex items-center gap-3"
                      style={{
                        backgroundColor: selected ? 'var(--accent-jade-soft)' : 'var(--bg-canvas)',
                        border: `1px solid ${selected ? 'var(--accent-jade)' : 'var(--border-hairline)'}`,
                      }}
                    >
                      <span
                        className="w-7 h-7 rounded-full shrink-0 inline-flex items-center justify-center"
                        style={{
                          backgroundColor: opt.swatch,
                          border: '1px solid var(--border-strong)',
                          color: opt.mode === 'light' ? '#1C1B18' : '#ECEAE4',
                        }}
                        aria-hidden="true"
                      >
                        <Icon name={opt.icon} className="w-3.5 h-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className="block text-[13px] font-medium"
                          style={{ color: selected ? 'var(--accent-jade-ink)' : 'var(--ink-primary)' }}
                        >
                          {opt.title}
                        </span>
                        <span
                          className="block text-[11.5px]"
                          style={{ color: 'var(--ink-secondary)' }}
                        >
                          {opt.desc}
                        </span>
                      </span>
                      {selected && (
                        <span className="shrink-0" style={{ color: 'var(--accent-jade-ink)' }}>
                          <Icon name="check" className="w-4 h-4" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Plan & Monthly Quota */}
          <section
            className="rounded-[12px] p-5 sm:p-6 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <h2 className="font-display text-[21px] font-medium leading-tight">
                  {t.profile.planSummaryTitle}
                </h2>
                <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                  {t.profile.planSummaryDesc}
                </p>
              </div>
              <Badge tone={user.plan === 'free' ? 'neutral' : 'jade'}>
                {getPlanName(user.plan, locale)}
              </Badge>
            </div>

            <div className="space-y-3 pt-1">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-medium" style={{ color: 'var(--ink-primary)' }}>
                    {t.billing.quotaTokensTitle}
                  </span>
                  <span className="font-mono-data tabular-nums" style={{ color: 'var(--ink-primary)' }}>
                    {formatTokenCount(tokensUsed)} / {formatTokenCount(tokenLimit)} ({tokenPct}%)
                  </span>
                </div>
                <div
                  className="h-2 rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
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
                <div className="text-[11.5px] font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                  In {formatTokenCount(user.usage.inputTokens)} | Out {formatTokenCount(user.usage.outputTokens)}
                </div>
              </div>

              <div
                className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-2.5 text-[12px]"
                style={{ borderTop: '1px solid var(--border-hairline)' }}
              >
                {activityRows.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-2">
                    <span className="truncate" style={{ color: 'var(--ink-secondary)' }}>{row.label}</span>
                    <span className="font-mono-data tabular-nums" style={{ color: 'var(--ink-primary)' }}>
                      {row.used}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-2">
              <Link
                href="/billing"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-[13px] font-medium rounded-[8px] min-h-[40px] transition-colors hover:opacity-90"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <Icon name="card" className="w-4 h-4" />
                <span>{t.profile.manageBilling}</span>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
