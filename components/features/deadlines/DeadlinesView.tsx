'use client';

import React, { useState } from 'react';
import { Icon } from '@/components/icons/NehraIcons';
import { Badge, Button, Modal, SelectField, StateBlock, TextField } from '@/components/ui/Primitives';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import { daysBetweenIso, formatDisplayDate } from '@/lib/domain/time';
import { useI18n } from '@/lib/i18n/context';
import type { DeadlineKind, PriorityLevel } from '@/lib/types/domain';

export function DeadlinesView() {
  const { locale, t } = useI18n();
  const { activeSemester, updateActiveSemester, showToast } = useWorkspace();

  const [addOpen, setAddOpen] = useState(false);
  const [courseCode, setCourseCode] = useState(activeSemester.data.courses[0]?.course_code || 'PPIC');
  const [kind, setKind] = useState<DeadlineKind>('Tugas');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('2026-12-03');
  const [priority, setPriority] = useState<PriorityLevel>('medium');

  const deadlines = [...activeSemester.data.deadlines].sort((a, b) => a.due_date.localeCompare(b.due_date));

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const courseSks =
      activeSemester.data.courses.find((c) => c.course_code === courseCode)?.sks || 2;
    updateActiveSemester((sem) => ({
      ...sem,
      data: {
        ...sem.data,
        deadlines: [
          ...sem.data.deadlines,
          {
            id: `DL_${Date.now()}`,
            course_code: courseCode.toUpperCase(),
            sks: courseSks,
            type: kind,
            title: title.trim(),
            due_date: dueDate,
            priority,
            completed: false,
          },
        ],
      },
    }));
    setAddOpen(false);
    setTitle('');
    showToast(t.deadlines.addDeadline, 'jade');
  };

  const toggleComplete = (id: string) => {
    updateActiveSemester((sem) => ({
      ...sem,
      data: {
        ...sem.data,
        deadlines: sem.data.deadlines.map((d) => (d.id === id ? { ...d, completed: !d.completed } : d)),
      },
    }));
  };

  const handleDelete = (id: string) => {
    updateActiveSemester((sem) => ({
      ...sem,
      data: {
        ...sem.data,
        deadlines: sem.data.deadlines.filter((d) => d.id !== id),
      },
    }));
  };

  const prioTone = (p: PriorityLevel): 'danger' | 'amber' | 'neutral' =>
    p === 'high' ? 'danger' : p === 'medium' ? 'amber' : 'neutral';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] font-medium tracking-tight">{t.deadlines.title}</h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
            {t.deadlines.subtitle}
          </p>
        </div>
        <Button variant="primary" onClick={() => setAddOpen(true)}>
          <Icon name="plus" className="w-4 h-4" />
          <span>{t.deadlines.addDeadline}</span>
        </Button>
      </div>

      {deadlines.length === 0 ? (
        <StateBlock
          title={t.deadlines.emptyTitle}
          description={t.deadlines.emptyDesc}
          action={<Button variant="primary" onClick={() => setAddOpen(true)}>{t.deadlines.addDeadline}</Button>}
        />
      ) : (
        <div className="divide-y rounded-[12px]" style={{ border: '1px solid var(--border-hairline)', backgroundColor: 'var(--bg-surface)' }}>
          {deadlines.map((dl) => {
            const left = daysBetweenIso(activeSemester.today, dl.due_date);
            const countdown =
              left > 0 ? `${left} ${t.deadlines.daysLeft}` : left === 0 ? t.deadlines.today : t.deadlines.overdue;
            return (
              <div
                key={dl.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                style={{ borderColor: 'var(--border-hairline)', opacity: dl.completed ? 0.6 : 1 }}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    aria-label={dl.title}
                    checked={Boolean(dl.completed)}
                    onChange={() => toggleComplete(dl.id)}
                    className="mt-1 h-4 w-4"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge tone="jade">{dl.course_code}</Badge>
                      <Badge tone={prioTone(dl.priority)}>{dl.priority}</Badge>
                      <span className="font-mono-data text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                        {dl.type} | {dl.sks} SKS
                      </span>
                    </div>
                    <div className={`text-[14px] font-medium ${dl.completed ? 'line-through' : ''}`}>
                      {dl.title}
                    </div>
                    <div className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                      {formatDisplayDate(dl.due_date, locale)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className="font-mono-data text-[12px] font-medium"
                    style={{ color: left < 0 ? 'var(--status-danger)' : left <= 3 ? 'var(--signal-amber)' : 'var(--ink-secondary)' }}
                  >
                    {countdown}
                  </span>
                  <button
                    type="button"
                    aria-label={t.common.delete}
                    onClick={() => handleDelete(dl.id)}
                    className="p-2 rounded-[6px]"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    <Icon name="trash" className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={addOpen} title={t.deadlines.addDeadline} onClose={() => setAddOpen(false)}>
        <form onSubmit={handleAdd} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <TextField id="dl-c" label="Kode MK" value={courseCode} onChange={(e) => setCourseCode(e.target.value)} required />
            <SelectField id="dl-t" label="Kategori" value={kind} onChange={(e) => setKind(e.target.value as DeadlineKind)}>
              <option value="Tugas">Tugas</option>
              <option value="Ujian">Ujian</option>
              <option value="Kalender">Kalender</option>
            </SelectField>
          </div>
          <TextField id="dl-title" label="Judul" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <TextField id="dl-date" label="Jatuh Tempo" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
            <SelectField id="dl-p" label="Prioritas" value={priority} onChange={(e) => setPriority(e.target.value as PriorityLevel)}>
              <option value="high">Tinggi</option>
              <option value="medium">Sedang</option>
              <option value="low">Rendah</option>
            </SelectField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary">{t.common.save}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
