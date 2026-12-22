'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Icon } from '@/components/icons/NehraIcons';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import { useI18n } from '@/lib/i18n/context';

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const { loading, user } = useWorkspace();

  const isAdmin = user.role === 'admin';

  useEffect(() => {
    if (!loading && !isAdmin) {
      router.replace('/');
    }
  }, [isAdmin, loading, router]);

  if (loading || !isAdmin) {
    return (
      <div
        className="rounded-[12px] p-8 text-center text-[13px]"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          color: 'var(--ink-secondary)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        {loading ? t.common.loading : t.admin.redirecting}
      </div>
    );
  }

  const tabs = [
    { href: '/admin', label: t.admin.tabInsights, exact: true },
    { href: '/admin/models', label: t.admin.tabModels, exact: false },
    { href: '/admin/economics', label: t.admin.tabEconomics, exact: false },
  ];

  return (
    <div className="space-y-6">
      <div
        className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 overflow-x-auto"
        style={{ borderBottom: '1px solid var(--border-hairline)' }}
      >
        <div className="flex items-center gap-5 min-w-0" role="tablist" aria-label={t.admin.navLabel}>
          {tabs.map((tab) => {
            const active = tab.exact
              ? pathname === tab.href
              : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                role="tab"
                aria-selected={active}
                className="pb-2.5 text-[13.5px] whitespace-nowrap transition-colors relative shrink-0"
                style={{
                  color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                  fontWeight: active ? 600 : 400,
                  borderBottom: active ? '2px solid var(--accent-jade)' : '2px solid transparent',
                  marginBottom: '-1px',
                }}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
        <div
          className="pb-2.5 flex items-center gap-1.5 text-[12px] shrink-0"
          style={{ color: 'var(--ink-muted)' }}
        >
          <Icon name="lock" className="w-3.5 h-3.5" />
          <span>{t.admin.restrictedScope}</span>
        </div>
      </div>

      {children}
    </div>
  );
}
