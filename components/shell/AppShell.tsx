'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Icon, NehraMark, type IconName } from '@/components/icons/NehraIcons';
import { Badge, Button, LocaleToggle, Modal, SelectField, TextField, ThemeToggle } from '@/components/ui/Primitives';
import { useI18n } from '@/lib/i18n/context';
import { getPlanName, useWorkspace } from './WorkspaceProvider';
import { OnboardingTour } from './OnboardingTour';

interface NavEntry {
  href: string;
  labelKey: keyof ReturnType<typeof useI18n>['t']['nav'];
  icon: IconName;
  badgeCount?: number;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, t } = useI18n();
  const {
    loading,
    authenticated,
    user,
    semesters,
    activeSemester,
    mode,
    services,
    qualityReport,
    setActiveSemesterId,
    createSemester,
    updateUser,
    signOutModalOpen,
    openSignOutModal,
    closeSignOutModal,
    onboardingOpen,
    openOnboardingTour,
  } = useWorkspace();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [newSemOpen, setNewSemOpen] = useState(false);
  const [newSemName, setNewSemName] = useState('');
  const [newSemDate, setNewSemDate] = useState('2027-02-01');
  const [signingOut, setSigningOut] = useState(false);
  const mobileBtnRef = useRef<HTMLButtonElement>(null);
  const mainScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        mobileBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const groups: { title: string; items: NavEntry[] }[] = [
    {
      title: t.nav.groups.study,
      items: [
        { href: '/', labelKey: 'dashboard', icon: 'home' },
        { href: '/semester', labelKey: 'semester', icon: 'folder' },
        { href: '/schedule', labelKey: 'schedule', icon: 'calendar' },
        { href: '/study-plan', labelKey: 'studyPlan', icon: 'list' },
        { href: '/assistant', labelKey: 'assistant', icon: 'message' },
      ],
    },
    {
      title: t.nav.groups.academics,
      items: [
        { href: '/materials', labelKey: 'materials', icon: 'book' },
        { href: '/deadlines', labelKey: 'deadlines', icon: 'clock' },
      ],
    },
    {
      title: t.nav.groups.accountLab,
      items: [
        { href: '/billing', labelKey: 'billing', icon: 'card' },
        {
          href: '/lab/quality',
          labelKey: 'labQuality',
          icon: 'shield',
          badgeCount: qualityReport.totalIssues > 0 ? qualityReport.totalIssues : undefined,
        },
      ],
    },
    ...(user.role === 'admin'
      ? [
          {
            title: t.nav.groups.admin,
            items: [
              { href: '/admin', labelKey: 'adminInsights' as const, icon: 'activity' as IconName },
              { href: '/admin/models', labelKey: 'labModels' as const, icon: 'scale' as IconName },
              { href: '/admin/economics', labelKey: 'labEconomics' as const, icon: 'chart' as IconName },
            ],
          },
        ]
      : []),
  ];

  const handleConfirmSignOut = async () => {
    setSigningOut(true);
    try {
      window.localStorage.removeItem('nehra_workspace_v1');
    } catch {
      // Ignore storage failures.
    }
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      closeSignOutModal();
      setSigningOut(false);
      router.replace('/login');
      router.refresh();
    }
  };

  const handleCreateSemester = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSemName.trim()) return;
    createSemester(newSemName.trim(), newSemDate, 'empty');
    setNewSemName('');
    setNewSemOpen(false);
  };

  const syncPreference = (payload: { preferredLocale?: 'id' | 'en'; preferredTheme?: 'light' | 'dark' }) => {
    updateUser((u) => ({
      ...u,
      preferredLocale: payload.preferredLocale ?? u.preferredLocale,
      preferredTheme: payload.preferredTheme ?? u.preferredTheme,
    }));
    void fetch('/api/workspace', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  };

  const isNavActive = (href: string) => {
    if (href === '/' || href === '/admin') return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const initials = (user.fullName || user.email || 'NA').trim().slice(0, 2).toUpperCase();
  const profileActive = isNavActive('/profile');

  const renderNavBody = (isMobile = false) => (
    <div className="flex flex-col h-full min-h-0">
      {/* Brand mark */}
      <div
        className={`h-[52px] flex items-center shrink-0 ${collapsed && !isMobile ? 'justify-center px-2' : 'justify-between px-4'}`}
        style={{ borderBottom: '1px solid var(--border-hairline)' }}
      >
        <Link
          href="/"
          className="flex items-center gap-2.5 min-w-0"
          onClick={() => isMobile && setMobileOpen(false)}
        >
          <NehraMark className="w-6 h-6 shrink-0" />
          {(!collapsed || isMobile) && (
            <span className="font-display text-[19px] font-medium tracking-tight truncate" style={{ color: 'var(--ink-primary)' }}>
              {t.brand}
            </span>
          )}
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              mobileBtnRef.current?.focus();
            }}
            aria-label={t.common.close}
            className="p-2 rounded-[8px]"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <Icon name="close" className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? t.topbar.expandMenu : t.topbar.collapseMenu}
            title={collapsed ? t.topbar.expandMenu : t.topbar.collapseMenu}
            className="p-1.5 rounded-[6px] hidden lg:inline-flex"
            style={{ color: 'var(--ink-muted)' }}
          >
            <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-3.5" aria-label="Main navigation">
        {groups.map((grp) => (
          <div key={grp.title} className="space-y-0.5">
            {(!collapsed || isMobile) && (
              <div className="px-2.5 pb-1 text-[12px] font-medium" style={{ color: 'var(--ink-muted)' }}>
                {grp.title}
              </div>
            )}
            {grp.items.map((item) => {
              const active = isNavActive(item.href);
              const label = t.nav[item.labelKey] as string;
              const tourId =
                !isMobile && item.href === '/semester'
                  ? 'nav-semester'
                  : !isMobile && item.href === '/study-plan'
                    ? 'nav-study-plan'
                    : !isMobile && item.href === '/assistant'
                      ? 'nav-assistant'
                      : undefined;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-tour={tourId}
                  title={collapsed && !isMobile ? label : undefined}
                  aria-label={label}
                  onClick={() => isMobile && setMobileOpen(false)}
                  className={`flex items-center rounded-[8px] transition-colors min-h-[40px] lg:min-h-[32px] ${
                    collapsed && !isMobile ? 'justify-center px-2' : 'justify-between px-2.5 gap-2.5'
                  }`}
                  style={{
                    backgroundColor: active ? 'var(--bg-subtle)' : 'transparent',
                    color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="shrink-0"
                      style={{ color: active ? 'var(--accent-jade)' : 'var(--ink-muted)' }}
                    >
                      <Icon name={item.icon} className="w-[17px] h-[17px]" />
                    </span>
                    {(!collapsed || isMobile) && (
                      <span className="text-[13.5px] truncate">{label}</span>
                    )}
                  </span>
                  {(!collapsed || isMobile) && item.badgeCount && (
                    <Badge tone="amber">{item.badgeCount}</Badge>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom account & privacy summary */}
      <div
        className="p-3 shrink-0"
        style={{ borderTop: '1px solid var(--border-hairline)' }}
      >
        {(!collapsed || isMobile) ? (
          <Link
            href="/profile"
            data-tour={!isMobile ? 'nav-profile' : undefined}
            onClick={() => isMobile && setMobileOpen(false)}
            aria-label={t.profile.openProfile}
            aria-current={profileActive ? 'page' : undefined}
            className="flex items-center gap-2.5 px-2 py-2 rounded-[8px] transition-colors hover:opacity-90"
            style={{
              backgroundColor: profileActive ? 'var(--bg-subtle)' : 'transparent',
              border: `1px solid ${profileActive ? 'var(--border-hairline)' : 'transparent'}`,
            }}
          >
            <span
              className="w-8 h-8 rounded-[8px] text-[11px] font-mono-data font-semibold inline-flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--accent-jade-soft)',
                color: 'var(--accent-jade-ink)',
              }}
            >
              {initials}
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-[13px] font-medium truncate" style={{ color: 'var(--ink-primary)' }}>
                {user.fullName || t.nav.profile}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-mono-data text-[11px] truncate" style={{ color: 'var(--ink-muted)' }}>
                  {user.aliasId}
                </span>
                <Badge tone={services.aiActive ? 'jade' : 'amber'}>
                  {services.aiActive ? t.topbar.liveBadge : t.topbar.demoBadge}
                </Badge>
              </div>
            </div>
            <span className="shrink-0" style={{ color: 'var(--ink-muted)' }}>
              <Icon name="chevronRight" className="w-3.5 h-3.5" />
            </span>
          </Link>
        ) : (
          <div className="flex justify-center">
            <Link
              href="/profile"
              data-tour={!isMobile ? 'nav-profile' : undefined}
              title={`${user.fullName || t.nav.profile} (${t.nav.profile})`}
              aria-label={t.profile.openProfile}
              aria-current={profileActive ? 'page' : undefined}
              className="w-8 h-8 rounded-[8px] text-[11px] font-mono-data font-semibold inline-flex items-center justify-center transition-colors hover:opacity-90"
              style={{
                backgroundColor: 'var(--accent-jade-soft)',
                color: 'var(--accent-jade-ink)',
                border: `1px solid ${profileActive ? 'var(--accent-jade)' : 'transparent'}`,
              }}
            >
              {initials}
            </Link>
          </div>
        )}
      </div>
    </div>
  );

  const isGated = loading || !authenticated;

  return (
    <>
      {isGated && (
        <div
          className="min-h-screen flex items-center justify-center text-[13px]"
          style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-secondary)' }}
        >
          {t.common.loading}
        </div>
      )}
      <div
        className={isGated ? 'hidden' : 'min-h-screen lg:h-dvh lg:overflow-hidden flex'}
        aria-hidden={isGated}
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 lg:h-full lg:overflow-hidden transition-[width] duration-150 ${
          collapsed ? 'w-[64px]' : 'w-[244px]'
        }`}
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <div className="h-full min-h-0 flex flex-col">{renderNavBody(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          style={{ backgroundColor: 'var(--overlay-scrim)' }}
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="w-[268px] max-w-[85vw] h-full"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderRight: '1px solid var(--border-hairline)',
              boxShadow: 'var(--shadow-float)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {renderNavBody(true)}
          </aside>
        </div>
      )}

      {/* Main Column with Inset Sheet */}
      <div className="flex-1 min-w-0 flex flex-col lg:h-full lg:p-2 lg:pl-0">
        <div
          className="flex-1 min-h-0 flex flex-col min-w-0 lg:rounded-[12px] lg:overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          {/* Topbar */}
          <header
            className="h-[52px] px-4 lg:px-6 flex items-center justify-between gap-3 shrink-0 sticky top-0 lg:static z-30"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderBottom: '1px solid var(--border-hairline)',
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                ref={mobileBtnRef}
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label={t.topbar.openMenu}
                className="lg:hidden h-10 w-10 inline-flex items-center justify-center rounded-[8px]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--ink-primary)',
                }}
              >
                <Icon name="menu" className="w-5 h-5" />
              </button>

              <div data-tour="semester-switcher">
                <SelectField
                  aria-label="Active semester"
                  size="sm"
                  value={activeSemester.id}
                  onChange={(e) => setActiveSemesterId(e.target.value)}
                  className="max-w-[180px] sm:max-w-[230px]"
                  popoverClassName="min-w-[210px]"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </SelectField>
              </div>

              <button
                type="button"
                onClick={() => setNewSemOpen(true)}
                className="hidden sm:inline-flex items-center gap-1 h-9 px-2.5 rounded-[8px] text-[12px] font-medium"
                style={{
                  color: 'var(--ink-secondary)',
                  backgroundColor: 'transparent',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <Icon name="plus" className="w-3.5 h-3.5" />
                <span>{t.topbar.newSemester}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/billing"
                className="hidden md:inline-flex items-center h-9 px-3 rounded-[8px] text-[12px] font-medium"
                style={{
                  backgroundColor: user.plan === 'free' ? 'var(--bg-subtle)' : 'var(--accent-jade-soft)',
                  color: user.plan === 'free' ? 'var(--ink-secondary)' : 'var(--accent-jade-ink)',
                }}
              >
                {getPlanName(user.plan, locale)}
              </Link>

              <button
                type="button"
                onClick={openOnboardingTour}
                title={t.topbar.replayGuide}
                aria-label={t.topbar.replayGuide}
                className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] transition-colors"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--ink-secondary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <Icon name="help" className="w-4 h-4" />
              </button>

              <LocaleToggle onChange={(loc) => syncPreference({ preferredLocale: loc })} />
              <ThemeToggle onChange={(th) => syncPreference({ preferredTheme: th })} />

              <button
                type="button"
                onClick={openSignOutModal}
                title={t.topbar.signOut}
                aria-label={t.topbar.signOut}
                className="btn-danger-hover h-9 px-2.5 inline-flex items-center gap-1.5 rounded-[8px] text-[12px] font-medium"
              >
                <Icon name="logout" className="w-4 h-4" />
                <span className="hidden xl:inline">{mode === 'demo' ? t.topbar.signOut : t.topbar.signOut}</span>
              </button>
            </div>
          </header>

          {/* Content Container */}
          <div ref={mainScrollRef} className="flex-1 min-h-0 lg:overflow-y-auto">
            <main className="w-full max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
              {children}
            </main>
          </div>
        </div>
      </div>

      {/* Confirm Sign Out Modal */}
      <Modal
        open={signOutModalOpen}
        title={t.topbar.signOutConfirmTitle}
        onClose={() => !signingOut && closeSignOutModal()}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
            {t.topbar.signOutConfirmDesc}
          </p>

          {(user.fullName || user.email) && (
            <div
              className="rounded-[8px] px-3.5 py-2.5 flex items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div className="min-w-0">
                <div className="text-[13px] font-medium truncate" style={{ color: 'var(--ink-primary)' }}>
                  {user.fullName || user.email}
                </div>
                {user.email && (
                  <div className="text-[11.5px] truncate" style={{ color: 'var(--ink-muted)' }}>
                    {user.email}
                  </div>
                )}
              </div>
              <span className="font-mono-data text-[11px] shrink-0" style={{ color: 'var(--ink-muted)' }}>
                {user.aliasId}
              </span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              disabled={signingOut}
              onClick={closeSignOutModal}
            >
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={signingOut}
              onClick={handleConfirmSignOut}
              style={{
                backgroundColor: 'var(--status-danger)',
                color: 'var(--ink-on-accent)',
                border: '1px solid transparent',
              }}
            >
              <Icon name="logout" className="w-4 h-4" />
              <span>{signingOut ? t.topbar.signingOut : t.topbar.signOutConfirmAction}</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Create New Semester Modal */}
      <Modal
        open={newSemOpen}
        title={t.topbar.createSemester}
        subtitle={locale === 'en' ? 'Start a fresh semester profile for your next term.' : 'Buat ruang semester baru untuk periode kuliah berikutnya.'}
        onClose={() => setNewSemOpen(false)}
      >
        <form onSubmit={handleCreateSemester} className="space-y-4">
          <TextField
            id="new-sem-name"
            label={t.topbar.newSemester}
            placeholder={t.topbar.semesterPlaceholder}
            value={newSemName}
            onChange={(e) => setNewSemName(e.target.value)}
            required
          />
          <TextField
            id="new-sem-date"
            label={locale === 'en' ? 'Start Date' : 'Tanggal Mulai'}
            type="date"
            value={newSemDate}
            onChange={(e) => setNewSemDate(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setNewSemOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary">
              {t.topbar.createSemester}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
    {!isGated && onboardingOpen && <OnboardingTour />}
    </>
  );
}
