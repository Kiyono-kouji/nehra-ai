'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createEmptySemesterData, createSemesterProfile } from '@/lib/domain/seed';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getMondayOfIso } from '@/lib/domain/time';
import { runDeterministicValidation } from '@/lib/domain/validator';
import type {
  PaymentOrder,
  PlanId,
  QualityReport,
  SemesterProfile,
  ServiceStatus,
  UserProfile,
} from '@/lib/types/domain';

const STORAGE_KEY = 'nehra_workspace_v1';

interface WorkspaceStore {
  user: UserProfile;
  semesters: SemesterProfile[];
  activeSemesterId: string;
  orders: PaymentOrder[];
}

interface WorkspaceContextValue {
  loading: boolean;
  error: string | null;
  mode: 'supabase' | 'demo';
  authenticated: boolean;
  user: UserProfile;
  semesters: SemesterProfile[];
  activeSemester: SemesterProfile;
  orders: PaymentOrder[];
  services: ServiceStatus;
  qualityReport: QualityReport;
  toast: { id: number; message: string; tone: 'neutral' | 'jade' | 'danger' | 'amber' } | null;
  showToast: (message: string, tone?: 'neutral' | 'jade' | 'danger' | 'amber') => void;
  setActiveSemesterId: (id: string) => void;
  createSemester: (name: string, startDate: string, seedMode?: 'empty' | 'sample') => void;
  updateActiveSemester: (updater: (sem: SemesterProfile) => SemesterProfile) => void;
  updateUser: (updater: (u: UserProfile) => UserProfile) => void;
  addOrder: (order: PaymentOrder) => void;
  reloadWorkspace: () => Promise<void>;
  signOutModalOpen: boolean;
  openSignOutModal: () => void;
  closeSignOutModal: () => void;
  onboardingOpen: boolean;
  openOnboardingTour: () => void;
  completeOnboardingTour: () => void;
}

const DEFAULT_SERVICES: ServiceStatus = {
  supabase: false,
  gemini: false,
  groq: false,
  openrouter: false,
  aiActive: false,
  midtrans: false,
  midtransProduction: false,
  midtransClientKey: '',
};

const EMPTY_USER: UserProfile = {
  id: '',
  fullName: '',
  email: '',
  campus: '',
  aliasId: 'STUDENT',
  plan: 'free',
  planExpiresAt: null,
  usage: { aiTokens: 0, inputTokens: 0, outputTokens: 0, aiChats: 0, imageScans: 0, materialQueries: 0, verifierRuns: 0 },
  preferredLocale: 'id',
  preferredTheme: 'light',
  authMode: 'supabase',
  role: 'student',
};

function createEmptyStore(): WorkspaceStore {
  const sem: SemesterProfile = {
    id: 'loading',
    name: 'Memuat...',
    startDate: '2026-09-01',
    endDate: '2026-12-20',
    weekStart: '2026-11-23',
    today: '2026-11-24',
    data: createEmptySemesterData('STUDENT'),
    chatSessions: [],
    activeChatId: '',
    memories: [],
    recallAcrossChats: true,
    learnedRules: [],
    enableFeedbackLearning: true,
    activeLocation: 'Kampus',
    llmVerdicts: {},
  };
  return {
    user: EMPTY_USER,
    semesters: [sem],
    activeSemesterId: sem.id,
    orders: [],
  };
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'supabase' | 'demo'>('supabase');
  const [authenticated, setAuthenticated] = useState(false);
  const [services, setServices] = useState<ServiceStatus>(DEFAULT_SERVICES);
  const [store, setStore] = useState<WorkspaceStore>(() => createEmptyStore());
  const [toast, setToast] = useState<WorkspaceContextValue['toast']>(null);
  const [signOutModalOpen, setSignOutModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const onboardingCheckedRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const prevSnapshotRef = useRef<Record<string, string>>({});

  const snapshotSemesterSections = useCallback((sem: SemesterProfile): Record<string, string> => ({
    courses: JSON.stringify(sem.data.courses),
    schedule: JSON.stringify(sem.data.schedule),
    studyPlan: JSON.stringify(sem.data.studyPlan),
    deadlines: JSON.stringify(sem.data.deadlines),
    materials: JSON.stringify(sem.data.materials),
    locations: JSON.stringify({ loc: sem.data.locations, active: sem.activeLocation }),
    chatSessions: JSON.stringify(sem.chatSessions),
    memories: JSON.stringify(sem.memories),
    learnedRules: JSON.stringify(sem.learnedRules),
    documents: JSON.stringify(sem.data.documents),
  }), []);

  const showToast = useCallback(
    (message: string, tone: 'neutral' | 'jade' | 'danger' | 'amber' = 'neutral') => {
      const id = Date.now();
      setToast({ id, message, tone });
      window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 3600);
    },
    []
  );

  const persistLocal = useCallback((next: WorkspaceStore) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota exceeded.
    }
  }, []);

  const clearLocal = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }, []);

  const scheduleSupabaseSemesterSync = useCallback(
    (semester: SemesterProfile) => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(() => {
        const nextSnap = snapshotSemesterSections(semester);
        const prevSnap = prevSnapshotRef.current;
        const changedKeys = Object.keys(nextSnap).filter(
          (k) => prevSnap[k] !== nextSnap[k]
        );
        prevSnapshotRef.current = nextSnap;
        void fetch('/api/workspace', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ semester, changedKeys }),
        }).catch(() => {
          showToast('Gagal menyinkronkan perubahan ke Supabase.', 'danger');
        });
      }, 750);
    },
    [showToast, snapshotSemesterSections]
  );

  const applyWorkspaceResponse = useCallback(
    (data: {
      mode?: 'supabase' | 'demo';
      services?: ServiceStatus;
      user: UserProfile;
      semesters: SemesterProfile[];
      activeSemesterId?: string;
      orders?: PaymentOrder[];
    }) => {
      const resolvedMode = data.mode || 'supabase';
      setServices(data.services || DEFAULT_SERVICES);
      setMode(resolvedMode);
      setAuthenticated(true);

      if (resolvedMode === 'demo') {
        try {
          const raw = window.localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const localParsed = JSON.parse(raw) as WorkspaceStore;
            if (localParsed?.semesters?.length) {
              setStore(localParsed);
              return;
            }
          }
        } catch {
          // Fall through to server demo seed.
        }
      }

      const loaded: WorkspaceStore = {
        user: data.user,
        semesters: data.semesters,
        activeSemesterId: data.activeSemesterId || data.semesters[0]?.id || '',
        orders: data.orders || [],
      };
      setStore(loaded);
      const activeSem =
        loaded.semesters.find((s) => s.id === loaded.activeSemesterId) || loaded.semesters[0];
      if (activeSem) {
        prevSnapshotRef.current = snapshotSemesterSections(activeSem);
      }
      if (resolvedMode === 'demo') {
        persistLocal(loaded);
      }

      if (!onboardingCheckedRef.current) {
        onboardingCheckedRef.current = true;
        let seenLocal = false;
        try {
          seenLocal =
            window.localStorage.getItem(`nehra_onboarding_v1_${data.user.id || 'demo'}`) === '1';
        } catch {
          seenLocal = false;
        }
        if (!data.user.onboardingCompleted && !seenLocal) {
          setOnboardingOpen(true);
        }
      }
    },
    [persistLocal, snapshotSemesterSections]
  );

  const completeOnboardingTour = useCallback(() => {
    setOnboardingOpen(false);
    const key = `nehra_onboarding_v1_${store.user.id || 'demo'}`;
    try {
      window.localStorage.setItem(key, '1');
    } catch {
      // Ignore storage errors.
    }
    setStore((prev) => ({
      ...prev,
      user: { ...prev.user, onboardingCompleted: true },
    }));
    if (mode === 'supabase') {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        void supabase.auth.updateUser({ data: { onboarding_completed: true } });
      }
    }
  }, [mode, store.user.id]);

  const reloadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/workspace', { cache: 'no-store' });
      if (res.status === 401) {
        clearLocal();
        setAuthenticated(false);
        setLoading(false);
        router.replace('/login');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      applyWorkspaceResponse(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace.');
    } finally {
      setLoading(false);
    }
  }, [applyWorkspaceResponse, clearLocal, router]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const loadInitial = async () => {
      try {
        const res = await fetch('/api/workspace', { cache: 'no-store', signal: controller.signal });
        if (!active) return;
        if (res.status === 401) {
          clearLocal();
          setAuthenticated(false);
          setLoading(false);
          router.replace('/login');
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!active) return;
        applyWorkspaceResponse(data);
      } catch (err) {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) return;
        setError(err instanceof Error ? err.message : 'Failed to load workspace.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadInitial();
    return () => {
      active = false;
      controller.abort();
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, [applyWorkspaceResponse, clearLocal, router]);

  const activeSemester =
    store.semesters.find((s) => s.id === store.activeSemesterId) || store.semesters[0];

  const qualityReport = runDeterministicValidation(
    activeSemester.data,
    activeSemester.llmVerdicts
  );

  const setActiveSemesterId = useCallback(
    (id: string) => {
      setStore((prev) => {
        const next = { ...prev, activeSemesterId: id };
        const activeSem = prev.semesters.find((s) => s.id === id);
        if (activeSem) {
          prevSnapshotRef.current = snapshotSemesterSections(activeSem);
        }
        if (mode === 'demo') persistLocal(next);
        return next;
      });
      if (mode === 'supabase') {
        void fetch('/api/workspace', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ activeSemesterId: id }),
        });
      }
    },
    [mode, persistLocal, snapshotSemesterSections]
  );

  const createSemester = useCallback(
    (name: string, startDate: string, seedMode: 'empty' | 'sample' = 'empty') => {
      if (mode === 'supabase') {
        void (async () => {
          const res = await fetch('/api/workspace', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name.trim() || 'Semester Baru', startDate }),
          });
          const json = await res.json();
          if (!res.ok || !json.semester) {
            showToast(json.error || 'Gagal membuat semester.', 'danger');
            return;
          }
          const created = json.semester as SemesterProfile;
          prevSnapshotRef.current = snapshotSemesterSections(created);
          setStore((prev) => ({
            ...prev,
            semesters: [...prev.semesters, created],
            activeSemesterId: created.id,
          }));
          showToast(`Semester "${created.name}" dibuat.`, 'jade');
        })();
        return;
      }

      const weekStart = getMondayOfIso(startDate);
      const created = createSemesterProfile(
        name.trim() || 'Semester Baru',
        startDate,
        weekStart,
        seedMode,
        store.user.aliasId
      );
      setStore((prev) => {
        const next = {
          ...prev,
          semesters: [...prev.semesters, created],
          activeSemesterId: created.id,
        };
        persistLocal(next);
        return next;
      });
      showToast(`Semester "${created.name}" dibuat.`, 'jade');
    },
    [mode, persistLocal, showToast, snapshotSemesterSections, store.user.aliasId]
  );

  const updateActiveSemester = useCallback(
    (updater: (sem: SemesterProfile) => SemesterProfile) => {
      setStore((prev) => {
        let updatedTarget: SemesterProfile | null = null;
        const semesters = prev.semesters.map((s) => {
          if (s.id === prev.activeSemesterId) {
            updatedTarget = updater(s);
            return updatedTarget;
          }
          return s;
        });
        const next = { ...prev, semesters };
        if (mode === 'demo') {
          persistLocal(next);
        } else if (updatedTarget) {
          scheduleSupabaseSemesterSync(updatedTarget);
        }
        return next;
      });
    },
    [mode, persistLocal, scheduleSupabaseSemesterSync]
  );

  const updateUser = useCallback(
    (updater: (u: UserProfile) => UserProfile) => {
      setStore((prev) => {
        const next = { ...prev, user: updater(prev.user) };
        if (mode === 'demo') persistLocal(next);
        return next;
      });
    },
    [mode, persistLocal]
  );

  const addOrder = useCallback(
    (order: PaymentOrder) => {
      setStore((prev) => {
        const next = {
          ...prev,
          orders: [order, ...prev.orders.filter((o) => o.order_id !== order.order_id)],
        };
        if (mode === 'demo') persistLocal(next);
        return next;
      });
    },
    [mode, persistLocal]
  );

  return (
    <WorkspaceContext.Provider
      value={{
        loading,
        error,
        mode,
        authenticated,
        user: store.user,
        semesters: store.semesters,
        activeSemester,
        orders: store.orders,
        services,
        qualityReport,
        toast,
        showToast,
        setActiveSemesterId,
        createSemester,
        updateActiveSemester,
        updateUser,
        addOrder,
        reloadWorkspace,
        signOutModalOpen,
        openSignOutModal: () => setSignOutModalOpen(true),
        closeSignOutModal: () => setSignOutModalOpen(false),
        onboardingOpen,
        openOnboardingTour: () => setOnboardingOpen(true),
        completeOnboardingTour,
      }}
    >
      {children}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-[10px] text-[13px] font-medium max-w-sm"
          style={{
            backgroundColor:
              toast.tone === 'jade'
                ? 'var(--accent-jade)'
                : toast.tone === 'danger'
                  ? 'var(--status-danger)'
                  : toast.tone === 'amber'
                    ? 'var(--signal-amber)'
                    : 'var(--ink-primary)',
            color: 'var(--ink-on-accent)',
            boxShadow: 'var(--shadow-float)',
          }}
        >
          {toast.message}
        </div>
      )}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}

export function getPlanName(planId: PlanId, locale: 'id' | 'en'): string {
  if (planId === 'pro') return locale === 'en' ? 'Student Pro' : 'Pro Mahasiswa';
  if (planId === 'semester') return locale === 'en' ? 'Full Semester' : 'Paket Semester';
  return locale === 'en' ? 'Starter' : 'Starter Kampus';
}
