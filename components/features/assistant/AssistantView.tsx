'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/icons/NehraIcons';
import { Badge, Button, TextField } from '@/components/ui/Primitives';
import { SimpleMarkdown } from '@/components/ui/SimpleMarkdown';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import { formatTokenCount, PLAN_DEFINITIONS } from '@/lib/config/plans';
import { YES_CONFIRM_RE } from '@/lib/domain/privacy';
import { createEmptyChatSession } from '@/lib/domain/seed';
import { findNextFreeSlot, getNextSessionId } from '@/lib/domain/scheduler';
import { minutesToTime, timeToMinutes } from '@/lib/domain/time';
import { useI18n } from '@/lib/i18n/context';
import type { ChatMessage, ProposedAction } from '@/lib/types/domain';

let msgSeq = 0;
function nextId(prefix: string): string {
  msgSeq += 1;
  return `${prefix}_${msgSeq}_${Date.now()}`;
}

export function AssistantView() {
  const { locale, t } = useI18n();
  const { user, activeSemester, updateActiveSemester, updateUser, showToast } = useWorkspace();

  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [sending, setSending] = useState(false);
  const [memoryDraft, setMemoryDraft] = useState('');
  const messagesBoxRef = useRef<HTMLDivElement>(null);

  const sessions = activeSemester.chatSessions;
  const activeChat =
    sessions.find((c) => c.id === activeSemester.activeChatId) || sessions[0];

  useEffect(() => {
    const el = messagesBoxRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [activeChat?.id, activeChat?.messages.length]);

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => s.title.toLowerCase().includes(q));
  }, [search, sessions]);

  const applyPendingActions = (actions: ProposedAction[]): string[] => {
    const summaries: string[] = [];
    updateActiveSemester((sem) => {
      const nextPlan = [...sem.data.studyPlan];
      const nextDeadlines = [...sem.data.deadlines];
      const working = { ...sem.data, studyPlan: nextPlan };

      actions.forEach((a) => {
        const code = String(a.course_code || '').toUpperCase();
        if (a.type === 'deadline' && a.due_date) {
          nextDeadlines.push({
            id: `DL_AI_${Date.now()}_${summaries.length}`,
            course_code: code,
            sks: 2,
            type: a.kind || 'Tugas',
            title: a.title || 'Tugas baru',
            due_date: a.due_date,
            priority: a.priority || 'high',
            completed: false,
          });
          summaries.push(`Tenggat ${code}: ${a.title} (${a.due_date})`);
        } else {
          const dur = Math.min(120, Math.max(45, Number(a.duration_min) || 60));
          const slot =
            a.date && a.start_time
              ? {
                  date: a.date,
                  start_time: a.start_time,
                  end_time: minutesToTime((timeToMinutes(a.start_time) ?? 540) + dur),
                }
              : findNextFreeSlot(working, dur, sem.today, sem.learnedRules);
          if (!slot) return;
          const sid = getNextSessionId(nextPlan);
          nextPlan.push({
            _uid: `ai_${Date.now()}_${sid}`,
            session_id: sid,
            course_code: code,
            topic: a.topic || `Belajar mandiri ${code}`,
            date: slot.date,
            start_time: slot.start_time,
            end_time: slot.end_time,
            planned_min: dur,
            actual_min: 0,
            remaining_min: dur,
            status: 'pending',
            change: 'added',
            location: a.location || sem.activeLocation,
          });
          summaries.push(`${sid} ${code} (${slot.date} ${slot.start_time})`);
        }
      });

      return {
        ...sem,
        data: { ...sem.data, studyPlan: nextPlan, deadlines: nextDeadlines },
        chatSessions: activeChat?.id
          ? sem.chatSessions.map((c) =>
              c.id === activeChat.id ? { ...c, pending: [] } : c
            )
          : sem.chatSessions,
      };
    });
    return summaries;
  };

  const handleSend = async (e?: React.FormEvent, preset?: string) => {
    e?.preventDefault();
    const messageText = (preset ?? input).trim();
    if (!messageText || sending) return;
    setInput('');

    let targetChat = activeChat;
    if (!targetChat) {
      targetChat = createEmptyChatSession(messageText.slice(0, 32));
      const created = targetChat;
      updateActiveSemester((sem) => ({
        ...sem,
        chatSessions: [created, ...sem.chatSessions],
        activeChatId: created.id,
      }));
    }

    const userMsg: ChatMessage = {
      id: nextId('m_u'),
      role: 'user',
      text: messageText,
      createdAt: new Date().toISOString(),
    };

    // Instant "iya"/"yes" confirmation of pending actions
    if (targetChat.pending.length > 0 && YES_CONFIRM_RE.test(messageText)) {
      const done = applyPendingActions(targetChat.pending);
      const replyMsg: ChatMessage = {
        id: nextId('m_a'),
        role: 'assistant',
        text: done.length
          ? `${locale === 'en' ? 'Added to your schedule:' : 'Berhasil ditambahkan ke jadwal:'}\n${done.map((d) => `- ${d}`).join('\n')}`
          : locale === 'en'
            ? 'Could not find a free slot.'
            : 'Slot kosong tidak ditemukan.',
        createdAt: new Date().toISOString(),
        executedSummary: done,
      };
      updateActiveSemester((sem) => ({
        ...sem,
        chatSessions: sem.chatSessions.map((c) =>
          c.id === targetChat!.id
            ? {
                ...c,
                title: c.messages.length === 0 ? messageText.slice(0, 32) : c.title,
                messages: [...c.messages, userMsg, replyMsg],
                pending: [],
                updatedAt: new Date().toISOString(),
              }
            : c
        ),
      }));
      return;
    }

    updateActiveSemester((sem) => ({
      ...sem,
      chatSessions: sem.chatSessions.map((c) =>
        c.id === targetChat!.id
          ? {
              ...c,
              title: c.messages.length === 0 ? messageText.slice(0, 32) : c.title,
              messages: [...c.messages, userMsg],
              updatedAt: new Date().toISOString(),
            }
          : c
      ),
    }));

    setSending(true);
    try {
      const pastSummary = activeSemester.recallAcrossChats
        ? sessions
            .filter((s) => s.id !== targetChat!.id)
            .slice(0, 3)
            .map((s) => s.messages.slice(-2).map((m) => m.text).join(' '))
            .join('\n')
        : '';

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: messageText,
          priorMessages: targetChat.messages.slice(-12),
          data: activeSemester.data,
          today: activeSemester.today,
          aliasId: user.aliasId,
          locale,
          planId: user.plan,
          memories: activeSemester.memories,
          learnedRules: activeSemester.learnedRules,
          pastSummary,
          semesterId: activeSemester.id,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t.common.errorGeneric);

      const aiMsg: ChatMessage = {
        id: nextId('m_a'),
        role: 'assistant',
        text: json.reply,
        createdAt: new Date().toISOString(),
        mode: json.mode,
        modelUsed: json.modelUsed,
        proposedActions: json.proposedActions || [],
        feedbackEval: json.feedbackEval || null,
        tokenUsage: json.tokenUsage,
      };

      updateActiveSemester((sem) => {
        const nextMemories =
          json.memoryNote && !sem.memories.some((m) => m.text === json.memoryNote)
            ? [
                ...sem.memories,
                {
                  id: `mem_${Date.now()}`,
                  text: json.memoryNote,
                  sourceChatId: targetChat.id,
                  createdAt: new Date().toISOString(),
                },
              ]
            : sem.memories;

        const nextRules =
          sem.enableFeedbackLearning && json.feedbackEval?.accepted && json.feedbackEval?.learnedRule
            ? [
                ...sem.learnedRules,
                {
                  id: `rule_${Date.now()}`,
                  text: json.feedbackEval.learnedRule,
                  category: json.feedbackEval.category,
                  enabled: true,
                  sourceFeedback: messageText.slice(0, 120),
                  createdAt: new Date().toISOString(),
                },
              ]
            : sem.learnedRules;

        return {
          ...sem,
          memories: nextMemories,
          learnedRules: nextRules,
          chatSessions: sem.chatSessions.map((c) =>
            c.id === targetChat!.id
              ? {
                  ...c,
                  messages: [...c.messages, aiMsg],
                  pending: json.proposedActions || [],
                  updatedAt: new Date().toISOString(),
                }
              : c
          ),
        };
      });

      if (!json.offTopic) {
        const addIn = Math.max(0, Number(json.tokenUsage?.inputTokens || 0));
        const addOut = Math.max(0, Number(json.tokenUsage?.outputTokens || 0));
        const addTotal = Math.max(0, Number(json.tokenUsage?.totalTokens || addIn + addOut));
        updateUser((u) => ({
          ...u,
          usage: {
            ...u.usage,
            aiTokens: u.usage.aiTokens + addTotal,
            inputTokens: u.usage.inputTokens + addIn,
            outputTokens: u.usage.outputTokens + addOut,
            aiChats: u.usage.aiChats + 1,
          },
        }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.common.errorGeneric, 'danger');
    } finally {
      setSending(false);
    }
  };

  const handleReact = (msgId: string, reaction: 'up' | 'down') => {
    if (!activeChat) return;
    updateActiveSemester((sem) => ({
      ...sem,
      chatSessions: sem.chatSessions.map((c) =>
        c.id === activeChat.id
          ? {
              ...c,
              messages: c.messages.map((m) => (m.id === msgId ? { ...m, reaction } : m)),
            }
          : c
      ),
    }));
  };

  const handleNewChat = () => {
    const fresh = createEmptyChatSession(t.assistant.newChat);
    updateActiveSemester((sem) => ({
      ...sem,
      chatSessions: [fresh, ...sem.chatSessions],
      activeChatId: fresh.id,
    }));
  };

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memoryDraft.trim()) return;
    updateActiveSemester((sem) => ({
      ...sem,
      memories: [
        ...sem.memories,
        {
          id: `mem_${Date.now()}`,
          text: memoryDraft.trim(),
          sourceChatId: null,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setMemoryDraft('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[30px] font-medium tracking-tight">{t.assistant.title}</h1>
        <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
          {t.assistant.subtitle}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Chat History + Memory */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-[12px] p-4 space-y-3" style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold">Riwayat</span>
              <Button size="sm" variant="primary" onClick={handleNewChat}>
                <Icon name="plus" className="w-3.5 h-3.5" />
                <span>{t.assistant.newChat}</span>
              </Button>
            </div>
            <TextField
              placeholder={t.assistant.searchChats}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="space-y-1 max-h-[220px] overflow-y-auto">
              {filteredSessions.map((cs) => {
                const active = cs.id === activeChat?.id;
                return (
                  <button
                    key={cs.id}
                    type="button"
                    onClick={() => updateActiveSemester((sem) => ({ ...sem, activeChatId: cs.id }))}
                    className="w-full text-left px-3 py-2 rounded-[8px] text-[13px] truncate"
                    style={{
                      backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                      color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                      fontWeight: active ? 600 : 400,
                      border: active ? '1px solid var(--border-hairline)' : '1px solid transparent',
                    }}
                  >
                    {cs.title}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-[12px] p-4 space-y-3" style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}>
            <div className="space-y-2 text-[12.5px]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={activeSemester.recallAcrossChats}
                  onChange={(e) =>
                    updateActiveSemester((sem) => ({ ...sem, recallAcrossChats: e.target.checked }))
                  }
                />
                <span>{t.assistant.recallToggle}</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={activeSemester.enableFeedbackLearning}
                  onChange={(e) =>
                    updateActiveSemester((sem) => ({ ...sem, enableFeedbackLearning: e.target.checked }))
                  }
                />
                <span>{t.assistant.learningToggle}</span>
              </label>
            </div>

            <div className="pt-2 space-y-2" style={{ borderTop: '1px solid var(--border-hairline)' }}>
              <div className="text-[12px] font-semibold">{t.assistant.memories} ({activeSemester.memories.length})</div>
              <form onSubmit={handleAddMemory} className="flex gap-2">
                <TextField
                  placeholder={t.assistant.addMemoryPlaceholder}
                  value={memoryDraft}
                  onChange={(e) => setMemoryDraft(e.target.value)}
                />
                <Button type="submit" size="sm" variant="secondary">{t.assistant.addMemoryBtn}</Button>
              </form>
              <ul className="space-y-1.5 text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                {activeSemester.memories.map((m) => (
                  <li key={m.id} className="flex items-start justify-between gap-2">
                    <span>{m.text}</span>
                    <button
                      type="button"
                      aria-label={t.common.delete}
                      onClick={() =>
                        updateActiveSemester((sem) => ({
                          ...sem,
                          memories: sem.memories.filter((x) => x.id !== m.id),
                        }))
                      }
                      style={{ color: 'var(--status-danger)' }}
                    >
                      <Icon name="close" className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {activeSemester.learnedRules.length > 0 && (
              <div className="pt-2 space-y-2" style={{ borderTop: '1px solid var(--border-hairline)' }}>
                <div className="text-[12px] font-semibold">{t.assistant.rules}</div>
                <ul className="space-y-1.5 text-[12px]">
                  {activeSemester.learnedRules.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={r.enabled}
                          onChange={(e) =>
                            updateActiveSemester((sem) => ({
                              ...sem,
                              learnedRules: sem.learnedRules.map((x) =>
                                x.id === r.id ? { ...x, enabled: e.target.checked } : x
                              ),
                            }))
                          }
                        />
                        <span className="truncate">{r.text}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </aside>

        {/* Right: Active Conversation */}
        <section
          className="lg:col-span-8 rounded-[12px] flex flex-col h-[540px] lg:h-[clamp(440px,calc(100dvh-210px),680px)] overflow-hidden"
          style={{ border: '1px solid var(--border-hairline)', backgroundColor: 'var(--bg-surface)' }}
        >
          {/* Session & Monthly Token Bar */}
          {(() => {
            const sessionTokens = (activeChat?.messages || []).reduce(
              (acc, m) => ({
                in: acc.in + (m.tokenUsage?.inputTokens || 0),
                out: acc.out + (m.tokenUsage?.outputTokens || 0),
                total: acc.total + (m.tokenUsage?.totalTokens || 0),
              }),
              { in: 0, out: 0, total: 0 }
            );
            const limit = PLAN_DEFINITIONS[user.plan].limits.aiTokens;
            const used = user.usage.aiTokens;
            const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
            return (
              <div
                className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] shrink-0"
                style={{ backgroundColor: 'var(--bg-canvas)', borderBottom: '1px solid var(--border-hairline)' }}
              >
                <div className="font-mono-data tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
                  {t.assistant.sessionTokensLabel}:{' '}
                  <strong style={{ color: 'var(--ink-primary)' }}>{formatTokenCount(sessionTokens.total)}</strong>
                  {sessionTokens.total > 0 && (
                    <span style={{ color: 'var(--ink-muted)' }}>
                      {' '}(In {formatTokenCount(sessionTokens.in)} | Out {formatTokenCount(sessionTokens.out)})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-data tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
                    {t.assistant.monthlyTokensLabel}: {formatTokenCount(used)} / {formatTokenCount(limit)}
                  </span>
                  <div className="w-16 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor:
                          pct >= 95
                            ? 'var(--status-danger)'
                            : pct >= 80
                              ? 'var(--signal-amber)'
                              : 'var(--accent-jade)',
                      }}
                    />
                  </div>
                  {pct >= 80 && (
                    <Link
                      href="/billing"
                      className="font-medium underline"
                      style={{ color: 'var(--accent-jade-ink)' }}
                    >
                      {t.assistant.upgradeLink}
                    </Link>
                  )}
                </div>
              </div>
            );
          })()}

          <div ref={messagesBoxRef} className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
            {(!activeChat || activeChat.messages.length === 0) ? (
              <div className="py-12 text-center space-y-4">
                <p className="text-[13.5px]" style={{ color: 'var(--ink-secondary)' }}>
                  {t.assistant.emptyChat}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {[
                    locale === 'en' ? 'Which exam should I prioritize?' : 'Mata kuliah apa yang paling prioritas?',
                    locale === 'en' ? 'Schedule a 60-min PPIC study session' : 'Buatkan sesi belajar PPIC 60 menit',
                    locale === 'en' ? 'What do you remember about my preferences?' : 'Apa preferensi belajar saya yang kamu ingat?',
                  ].map((q) => (
                    <Button key={q} size="sm" variant="secondary" onClick={() => void handleSend(undefined, q)}>
                      {q}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              activeChat.messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className="max-w-[85%] rounded-[10px] px-4 py-3 space-y-2"
                    style={{
                      backgroundColor: m.role === 'user' ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <SimpleMarkdown text={m.text} />
                    {m.role === 'assistant' && (
                      <div className="flex items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-2">
                          {m.feedbackEval?.accepted && <Badge tone="jade">Rule saved</Badge>}
                          {m.tokenUsage && m.tokenUsage.totalTokens > 0 && (
                            <span
                              className="font-mono-data tabular-nums text-[11px]"
                              style={{ color: 'var(--ink-muted)' }}
                              title={`Input: ${m.tokenUsage.inputTokens} | Output: ${m.tokenUsage.outputTokens}`}
                            >
                              {m.tokenUsage.totalTokens.toLocaleString(locale === 'en' ? 'en-US' : 'id-ID')} tok
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Helpful"
                            onClick={() => handleReact(m.id, 'up')}
                            className="p-1 rounded"
                            style={{ color: m.reaction === 'up' ? 'var(--accent-jade)' : 'var(--ink-muted)' }}
                          >
                            <Icon name="thumbUp" className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Needs improvement"
                            onClick={() => handleReact(m.id, 'down')}
                            className="p-1 rounded"
                            style={{ color: m.reaction === 'down' ? 'var(--status-danger)' : 'var(--ink-muted)' }}
                          >
                            <Icon name="thumbDown" className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Pending Proposed Actions Banner */}
          {activeChat && activeChat.pending.length > 0 && (
            <div
              className="mx-4 mb-3 p-3 rounded-[8px] flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0"
              style={{ backgroundColor: 'var(--accent-jade-soft)', color: 'var(--accent-jade-ink)' }}
            >
              <span className="text-[12.5px] font-medium">
                {activeChat.pending.length} usulan siap diterapkan ke jadwal.
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    updateActiveSemester((sem) => ({
                      ...sem,
                      chatSessions: sem.chatSessions.map((c) =>
                        c.id === activeChat.id ? { ...c, pending: [] } : c
                      ),
                    }))
                  }
                >
                  {t.assistant.dismiss}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const done = applyPendingActions(activeChat.pending);
                    showToast(done.join(', '), 'jade');
                  }}
                >
                  {t.assistant.applyActions}
                </Button>
              </div>
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={handleSend}
            className="p-3.5 flex items-center gap-2 shrink-0"
            style={{ borderTop: '1px solid var(--border-hairline)' }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.assistant.placeholder}
              className="flex-1 h-10 px-3 rounded-[8px] text-[13.5px]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--ink-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            />
            <Button type="submit" variant="primary" disabled={sending || !input.trim()}>
              <Icon name="send" className="w-4 h-4" />
              <span>{sending ? t.assistant.sending : t.assistant.send}</span>
            </Button>
          </form>
        </section>
      </div>
    </div>
  );
}
