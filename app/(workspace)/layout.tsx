import React, { Suspense } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { WorkspaceProvider } from '@/components/shell/WorkspaceProvider';

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div
          className="min-h-screen flex items-center justify-center text-[13px]"
          style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-secondary)' }}
        >
          Memuat ruang studi...
        </div>
      }
    >
      <WorkspaceProvider>
        <AppShell>{children}</AppShell>
      </WorkspaceProvider>
    </Suspense>
  );
}
