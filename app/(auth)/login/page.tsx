'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { NehraMark } from '@/components/icons/NehraIcons';
import { Button, LocaleToggle, PasswordField, TextField, ThemeToggle } from '@/components/ui/Primitives';
import { MajorSelect } from '@/components/ui/MajorSelect';
import { isSupabaseConfigured } from '@/lib/config/env';
import { useI18n } from '@/lib/i18n/context';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const router = useRouter();
  const { locale, t } = useI18n();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [campus, setCampus] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const hasSupabase = isSupabaseConfigured();

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setErrorMsg(
          locale === 'en'
            ? 'Supabase env keys are not configured yet. Use Demo Mode below or fill .env.local.'
            : 'Kunci Supabase belum diset di .env.local. Gunakan Mode Demo di bawah untuk mencoba langsung.'
        );
        return;
      }

      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        try {
          window.localStorage.removeItem('nehra_workspace_v1');
        } catch {
          // Ignore storage failures.
        }
        const rawNext = new URLSearchParams(window.location.search).get('next') || '/';
        const nextPath = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';
        router.replace(nextPath);
        router.refresh();
      } else {
        if (password !== confirmPassword) {
          setErrorMsg(t.auth.passwordMismatch);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName, campus },
          },
        });
        if (error) throw error;
        if (data.session) {
          try {
            window.localStorage.removeItem('nehra_workspace_v1');
          } catch {
            // Ignore storage failures.
          }
          router.replace('/');
          router.refresh();
          return;
        }
        setInfoMsg(
          locale === 'en'
            ? 'Account created. Check your inbox to confirm your email or sign in.'
            : 'Akun berhasil dibuat. Cek email Anda untuk verifikasi atau langsung masuk.'
        );
        setMode('login');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const enterDemo = async (plan: 'pro' | 'free') => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/auth/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      });
      if (!res.ok) throw new Error('Failed to enter demo.');
      router.push('/');
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
    >
      <header
        className="h-[56px] px-5 lg:px-10 flex items-center justify-between"
        style={{ borderBottom: '1px solid var(--border-hairline)' }}
      >
        <div className="flex items-center gap-2.5">
          <NehraMark className="w-6 h-6" />
          <span className="font-display text-[20px] font-medium">{t.brand}</span>
        </div>
        <div className="flex items-center gap-2">
          <LocaleToggle />
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[960px] grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Editorial left column */}
          <div className="lg:col-span-6 space-y-6 pt-2">
            <h1 className="font-display text-[34px] sm:text-[42px] font-medium leading-[1.12] tracking-tight">
              {t.auth.heroTitle}
            </h1>
            <p className="text-[15px] leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
              {t.auth.heroDesc}
            </p>

            <div className="pt-4 space-y-3" style={{ borderTop: '1px solid var(--border-hairline)' }}>
              <div className="text-[12px] font-medium" style={{ color: 'var(--ink-muted)' }}>
                {t.auth.stepsTitle}
              </div>
              <ol className="space-y-3 text-[14px]" style={{ color: 'var(--ink-primary)' }}>
                <li className="flex items-start gap-3">
                  <span className="font-mono-data text-[12px] mt-0.5" style={{ color: 'var(--accent-jade)' }}>01</span>
                  <span>{t.auth.step1}</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono-data text-[12px] mt-0.5" style={{ color: 'var(--accent-jade)' }}>02</span>
                  <span>{t.auth.step2}</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono-data text-[12px] mt-0.5" style={{ color: 'var(--accent-jade)' }}>03</span>
                  <span>{t.auth.step3}</span>
                </li>
              </ol>
            </div>
          </div>

          {/* Auth card */}
          <div
            className="lg:col-span-6 rounded-[12px] p-6 sm:p-7 space-y-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1 p-1 rounded-[8px]" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg('');
                  }}
                  className="px-3.5 py-1.5 rounded-[6px] text-[13px] font-medium"
                  style={{
                    backgroundColor: mode === 'login' ? 'var(--bg-surface)' : 'transparent',
                    color: mode === 'login' ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                  }}
                >
                  {t.auth.loginTab}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrorMsg('');
                  }}
                  className="px-3.5 py-1.5 rounded-[6px] text-[13px] font-medium"
                  style={{
                    backgroundColor: mode === 'register' ? 'var(--bg-surface)' : 'transparent',
                    color: mode === 'register' ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                  }}
                >
                  {t.auth.registerTab}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                className="p-3 rounded-[8px] text-[12.5px]"
                style={{ backgroundColor: 'var(--status-danger-soft)', color: 'var(--status-danger)' }}
              >
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div
                className="p-3 rounded-[8px] text-[12.5px]"
                style={{ backgroundColor: 'var(--accent-jade-soft)', color: 'var(--accent-jade-ink)' }}
              >
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <>
                  <TextField
                    id="auth-name"
                    label={t.auth.fullName}
                    placeholder="Nama Anda"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                  <MajorSelect
                    id="auth-campus"
                    label={t.auth.campus}
                    placeholder={t.auth.selectMajorPlaceholder}
                    value={campus}
                    onChange={setCampus}
                    required
                  />
                </>
              )}
              <TextField
                id="auth-email"
                label={t.auth.email}
                type="email"
                placeholder="email@kampus.ac.id"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <PasswordField
                id="auth-password"
                label={t.auth.password}
                placeholder="Minimal 6 karakter"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              {mode === 'register' && (
                <PasswordField
                  id="auth-confirm-password"
                  label={t.auth.confirmPassword}
                  placeholder={t.auth.confirmPasswordPlaceholder}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              )}

              <Button type="submit" variant="primary" className="w-full" disabled={loading}>
                {mode === 'login' ? t.auth.submitLogin : t.auth.submitRegister}
              </Button>
            </form>

            {!hasSupabase && (
              <div className="pt-4 space-y-2.5" style={{ borderTop: '1px solid var(--border-hairline)' }}>
                <div className="text-[12px] text-center" style={{ color: 'var(--ink-muted)' }}>
                  {t.auth.demoDivider}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Button type="button" variant="secondary" onClick={() => enterDemo('pro')} disabled={loading}>
                    {t.auth.demoPro}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => enterDemo('free')} disabled={loading}>
                    {t.auth.demoFree}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
