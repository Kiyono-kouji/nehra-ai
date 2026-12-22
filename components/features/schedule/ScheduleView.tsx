'use client';

import React, { useMemo, useState } from 'react';
import { Icon } from '@/components/icons/NehraIcons';
import { Badge, Button, Modal, SelectField, StateBlock, TextField } from '@/components/ui/Primitives';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import {
  buildGoogleCalendarClassUrl,
  buildIcsFilename,
  buildSemesterIcs,
  GOOGLE_CALENDAR_IMPORT_URL,
} from '@/lib/domain/calendar-export';
import {
  dayLabel,
  formatTimeRange,
  getWeekDates,
  rangesOverlap,
  timeToMinutes,
} from '@/lib/domain/time';
import { useI18n } from '@/lib/i18n/context';
import type { ClassScheduleItem, CourseItem, DayOfWeek } from '@/lib/types/domain';

export function ScheduleView() {
  const { locale, t } = useI18n();
  const { user, activeSemester, updateActiveSemester, updateUser, showToast } = useWorkspace();

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [addOpen, setAddOpen] = useState(false);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [entryMode, setEntryMode] = useState<'course' | 'manual'>('manual');
  const [selectedCourseCode, setSelectedCourseCode] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importLoading, setImportLoading] = useState(false);

  const [gcalOpen, setGcalOpen] = useState(false);
  const [icsIncludeClasses, setIcsIncludeClasses] = useState(true);
  const [icsIncludeSessions, setIcsIncludeSessions] = useState(false);
  const [icsIncludeDeadlines, setIcsIncludeDeadlines] = useState(false);

  const allWeekDays = getWeekDates(activeSemester.weekStart, true);
  const dayOptions = allWeekDays.slice(0, 6);
  const schedule = activeSemester.data.schedule;

  const hasSunday = schedule.some((c) => c.day === 'Minggu');
  const hasSaturday = schedule.some((c) => c.day === 'Sabtu');
  const gridDays = hasSunday ? allWeekDays : hasSaturday ? allWeekDays.slice(0, 6) : allWeekDays.slice(0, 5);

  const semesterCourses = useMemo(() => {
    const map = new Map<string, CourseItem>();
    for (const c of activeSemester.data.courses) {
      const key = c.course_code.trim().toUpperCase();
      if (key && !map.has(key)) {
        map.set(key, { ...c, course_code: key });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.course_code.localeCompare(b.course_code));
  }, [activeSemester.data.courses]);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [sks, setSks] = useState('2');
  const [dayDate, setDayDate] = useState(`${dayOptions[0].day}|${dayOptions[0].date}`);
  const [room, setRoom] = useState('Ruang P5.03');
  const [start, setStart] = useState('13:00');
  const [end, setEnd] = useState('15:00');
  const [formErr, setFormErr] = useState('');

  const applyCourseSelection = (courseCode: string) => {
    setSelectedCourseCode(courseCode);
    const found = semesterCourses.find((c) => c.course_code === courseCode);
    if (!found) return;
    setCode(found.course_code);
    setName(found.course_name);
    setSks(String(Math.max(1, Math.min(6, Number(found.sks) || 2))));
  };

  const openAddModal = () => {
    setEditingClassId(null);
    setFormErr('');
    setDayDate(`${dayOptions[0].day}|${dayOptions[0].date}`);
    setRoom('Ruang P5.03');
    setStart('13:00');
    setEnd('15:00');
    if (semesterCourses.length > 0) {
      setEntryMode('course');
      const first = semesterCourses[0];
      setSelectedCourseCode(first.course_code);
      setCode(first.course_code);
      setName(first.course_name);
      setSks(String(Math.max(1, Math.min(6, Number(first.sks) || 2))));
    } else {
      setEntryMode('manual');
      setSelectedCourseCode('');
      setCode('');
      setName('');
      setSks('2');
    }
    setAddOpen(true);
  };

  const openEditModal = (cls: ClassScheduleItem) => {
    setEditingClassId(cls.id);
    setFormErr('');
    const upperCode = cls.course_code.trim().toUpperCase();
    const matchedCourse = semesterCourses.find((c) => c.course_code === upperCode);
    setEntryMode(matchedCourse ? 'course' : 'manual');
    setSelectedCourseCode(matchedCourse ? matchedCourse.course_code : '');
    setCode(upperCode);
    setName(cls.course_name);
    setSks(String(Math.max(1, Math.min(6, Number(cls.sks) || 2))));
    const matchedDay = dayOptions.find((d) => d.day === cls.day) || allWeekDays.find((d) => d.day === cls.day);
    setDayDate(matchedDay ? `${matchedDay.day}|${matchedDay.date}` : `${cls.day}|${cls.date}`);
    setRoom(cls.room || 'TBD');
    setStart(cls.start_time);
    setEnd(cls.end_time);
    setAddOpen(true);
  };

  const handleAddOrEditClass = (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr('');
    const sMin = timeToMinutes(start);
    const eMin = timeToMinutes(end);
    if (sMin === null || eMin === null || eMin <= sMin) {
      setFormErr(locale === 'en' ? 'End time must be after start time.' : 'Jam selesai harus setelah jam mulai.');
      return;
    }
    const [dayRaw, dateIso] = dayDate.split('|');
    const clash = schedule.find(
      (c) =>
        c.id !== editingClassId &&
        c.date === dateIso &&
        rangesOverlap(sMin, eMin, timeToMinutes(c.start_time), timeToMinutes(c.end_time))
    );
    if (clash) {
      setFormErr(
        locale === 'en'
          ? `Overlaps with ${clash.course_code} (${clash.start_time}-${clash.end_time}).`
          : `Bertabrakan dengan kelas ${clash.course_code} (${clash.start_time}-${clash.end_time}).`
      );
      return;
    }

    const cleanCode = code.trim().toUpperCase();
    const cleanName = name.trim();
    const numSks = Math.max(1, Math.min(6, Number(sks) || 2));

    updateActiveSemester((sem) => {
      const hasCourse = sem.data.courses.some(
        (c) => c.course_code.trim().toUpperCase() === cleanCode
      );
      const nextCourses = hasCourse
        ? sem.data.courses
        : [...sem.data.courses, { course_code: cleanCode, course_name: cleanName, sks: numSks }];

      const classPayload: ClassScheduleItem = {
        id: editingClassId || `CLS_${Date.now()}`,
        course_code: cleanCode,
        course_name: cleanName,
        sks: numSks,
        day: dayRaw as DayOfWeek,
        date: dateIso,
        start_time: start,
        end_time: end,
        duration_min: eMin - sMin,
        room: room.trim() || 'TBD',
      };

      const nextSchedule = editingClassId
        ? sem.data.schedule.map((item) => (item.id === editingClassId ? classPayload : item))
        : [...sem.data.schedule, classPayload];

      return {
        ...sem,
        data: {
          ...sem.data,
          courses: nextCourses,
          schedule: nextSchedule,
        },
      };
    });

    showToast(`${cleanCode} ${editingClassId ? t.schedule.editClass : t.schedule.addClass}`, 'jade');
    setAddOpen(false);
    setEditingClassId(null);
    setCode('');
    setName('');
  };

  const handleDownloadIcs = () => {
    const hasData =
      (icsIncludeClasses && schedule.length > 0) ||
      (icsIncludeSessions && activeSemester.data.studyPlan.length > 0) ||
      (icsIncludeDeadlines && activeSemester.data.deadlines.length > 0);
    if (!hasData) {
      showToast(t.schedule.gcalEmptyNotice, 'amber');
      return;
    }
    const content = buildSemesterIcs(activeSemester, {
      includeClasses: icsIncludeClasses,
      includeStudySessions: icsIncludeSessions,
      includeDeadlines: icsIncludeDeadlines,
    });
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildIcsFilename(activeSemester.name);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(t.schedule.gcalDownloadedToast, 'jade');
  };

  const handleDeleteClass = (id: string) => {
    updateActiveSemester((sem) => {
      const removed = sem.data.schedule.find((c) => c.id === id);
      const nextSchedule = sem.data.schedule.filter((c) => c.id !== id);
      let nextCourses = sem.data.courses;
      if (removed) {
        const code = removed.course_code.trim().toUpperCase();
        const stillScheduled = nextSchedule.some(
          (c) => c.course_code.trim().toUpperCase() === code
        );
        if (!stillScheduled) {
          nextCourses = sem.data.courses.filter(
            (c) =>
              c.course_code.trim().toUpperCase() !== code ||
              (Array.isArray(c.rps_topics) && c.rps_topics.length > 0)
          );
        }
      }
      return {
        ...sem,
        data: {
          ...sem.data,
          courses: nextCourses,
          schedule: nextSchedule,
        },
      };
    });
  };

  const handleImportImage = async () => {
    if (!importFile) return;
    setImportLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', importFile);
      fd.append('weekStart', activeSemester.weekStart);
      fd.append('aliasId', user.aliasId);
      const res = await fetch('/api/ingestion/schedule', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t.common.errorGeneric);

      updateActiveSemester((sem) => {
        const courseMap = new Map(
          sem.data.courses.map((c) => [c.course_code.trim().toUpperCase(), c])
        );
        (json.courses || []).forEach((c: { course_code: string; course_name: string; sks: number }) => {
          const key = c.course_code.trim().toUpperCase();
          if (key && !courseMap.has(key)) {
            courseMap.set(key, { ...c, course_code: key });
          }
        });
        return {
          ...sem,
          data: {
            ...sem.data,
            courses: Array.from(courseMap.values()),
            schedule: [...sem.data.schedule, ...(json.classes || [])],
          },
        };
      });
      showToast(json.summary, 'jade');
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
          imageScans: u.usage.imageScans + 1,
        },
      }));
      setImportOpen(false);
      setImportFile(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.common.errorGeneric, 'danger');
    } finally {
      setImportLoading(false);
    }
  };

  const startHour = 7;
  const endHour = 21;
  const hourPx = 46;
  const totalHeight = (endHour - startHour) * hourPx;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] font-medium tracking-tight">{t.schedule.title}</h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
            {t.schedule.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex p-0.5 rounded-[8px]" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className="px-3 py-1.5 rounded-[6px] text-[12px] font-medium"
              style={{
                backgroundColor: viewMode === 'grid' ? 'var(--bg-surface)' : 'transparent',
                color: viewMode === 'grid' ? 'var(--ink-primary)' : 'var(--ink-secondary)',
              }}
            >
              {t.schedule.gridView}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className="px-3 py-1.5 rounded-[6px] text-[12px] font-medium"
              style={{
                backgroundColor: viewMode === 'list' ? 'var(--bg-surface)' : 'transparent',
                color: viewMode === 'list' ? 'var(--ink-primary)' : 'var(--ink-secondary)',
              }}
            >
              {t.schedule.listView}
            </button>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setGcalOpen(true)}>
            <Icon name="calendar" className="w-3.5 h-3.5" />
            <span>{t.schedule.googleCalendarBtn}</span>
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setImportOpen(true)}>
            <Icon name="upload" className="w-3.5 h-3.5" />
            <span>{t.schedule.importImage}</span>
          </Button>
          <Button size="sm" variant="primary" onClick={openAddModal}>
            <Icon name="plus" className="w-3.5 h-3.5" />
            <span>{t.schedule.addClass}</span>
          </Button>
        </div>
      </div>

      {schedule.length === 0 ? (
        <StateBlock
          title={t.schedule.emptyTitle}
          description={t.schedule.emptyDesc}
          action={
            <Button variant="primary" onClick={openAddModal}>
              {t.schedule.addClass}
            </Button>
          }
        />
      ) : viewMode === 'grid' ? (
        <div
          className="rounded-[12px] overflow-x-auto"
          style={{ border: '1px solid var(--border-hairline)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div
            className="min-w-[780px] grid"
            style={{ gridTemplateColumns: `64px repeat(${gridDays.length}, 1fr)` }}
          >
            {/* Header */}
            <div className="h-11" style={{ borderBottom: '1px solid var(--border-hairline)' }} />
            {gridDays.map((d) => (
              <div
                key={d.date}
                className="h-11 px-3 flex items-center justify-between text-[12.5px] font-medium"
                style={{
                  borderBottom: '1px solid var(--border-hairline)',
                  borderLeft: '1px solid var(--border-hairline)',
                }}
              >
                <span>{dayLabel(d.day, locale)}</span>
                <span className="font-mono-data text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  {d.date.slice(5)}
                </span>
              </div>
            ))}

            {/* Time Axis */}
            <div className="relative" style={{ height: `${totalHeight}px` }}>
              {Array.from({ length: endHour - startHour }, (_, i) => (
                <div
                  key={i}
                  className="absolute left-0 right-2 text-right font-mono-data text-[11px]"
                  style={{ top: `${i * hourPx}px`, color: 'var(--ink-muted)' }}
                >
                  {String(startHour + i).padStart(2, '0')}:00
                </div>
              ))}
            </div>

            {/* Day Columns */}
            {gridDays.map((d) => {
              const items = schedule.filter((c) => c.date === d.date || c.day === d.day);
              return (
                <div
                  key={d.date}
                  className="relative"
                  style={{
                    height: `${totalHeight}px`,
                    borderLeft: '1px solid var(--border-hairline)',
                  }}
                >
                  {Array.from({ length: endHour - startHour }, (_, i) => (
                    <div
                      key={i}
                      className="absolute inset-x-0"
                      style={{ top: `${i * hourPx}px`, borderTop: '1px solid var(--border-hairline)', opacity: 0.45 }}
                    />
                  ))}
                  {items.map((cls) => {
                    const sMin = timeToMinutes(cls.start_time) ?? startHour * 60;
                    const eMin = timeToMinutes(cls.end_time) ?? sMin + 120;
                    const top = Math.max(0, ((sMin - startHour * 60) / 60) * hourPx);
                    const height = Math.max(44, ((eMin - sMin) / 60) * hourPx - 4);
                    return (
                      <div
                        key={cls.id}
                        className="absolute inset-x-1.5 rounded-[8px] p-2 overflow-hidden flex flex-col justify-between"
                        style={{
                          top: `${top + 2}px`,
                          height: `${height}px`,
                          backgroundColor: 'var(--accent-jade-soft)',
                          border: '1px solid var(--border-hairline)',
                          color: 'var(--ink-primary)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono-data text-[11px] font-semibold truncate" style={{ color: 'var(--accent-jade-ink)' }}>
                              {cls.course_code}
                            </span>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                aria-label={t.schedule.editClass}
                                title={t.schedule.editClass}
                                onClick={() => openEditModal(cls)}
                                className="p-0.5 rounded opacity-65 hover:opacity-100"
                              >
                                <Icon name="edit" className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                aria-label={t.schedule.delete}
                                title={t.schedule.delete}
                                onClick={() => handleDeleteClass(cls.id)}
                                className="p-0.5 rounded opacity-65 hover:opacity-100"
                              >
                                <Icon name="close" className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                          <div className="text-[11.5px] font-medium truncate leading-snug">{cls.course_name}</div>
                        </div>
                        <div className="font-mono-data text-[10.5px] truncate" style={{ color: 'var(--ink-secondary)' }}>
                          {cls.start_time}-{cls.end_time} | {cls.room}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          className="rounded-[12px] overflow-x-auto"
          style={{ border: '1px solid var(--border-hairline)' }}
        >
          <table className="w-full text-[13px] text-left">
            <thead style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-muted)' }}>
              <tr style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                <th className="p-3 font-medium">{t.schedule.colCode}</th>
                <th className="p-3 font-medium">{t.schedule.colCourse}</th>
                <th className="p-3 font-medium">{t.schedule.colDay}</th>
                <th className="p-3 font-medium">{t.schedule.colTime}</th>
                <th className="p-3 font-medium">{t.schedule.colRoom}</th>
                <th className="p-3 font-medium text-right">{t.schedule.colAction}</th>
              </tr>
            </thead>
            <tbody>
              {schedule.map((cls) => (
                <tr key={cls.id} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                  <td className="p-3"><Badge tone="jade">{cls.course_code}</Badge></td>
                  <td className="p-3 font-medium">{cls.course_name}</td>
                  <td className="p-3">{dayLabel(cls.day, locale)}</td>
                  <td className="p-3 font-mono-data">{formatTimeRange(cls.start_time, cls.end_time)}</td>
                  <td className="p-3" style={{ color: 'var(--ink-secondary)' }}>{cls.room}</td>
                  <td className="p-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <a
                        href={buildGoogleCalendarClassUrl(cls, activeSemester)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={t.schedule.addToGcalSingle}
                        aria-label={`${t.schedule.addToGcalSingle} ${cls.course_code}`}
                        className="inline-flex items-center justify-center h-[34px] w-[34px] rounded-[8px] transition-colors hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--ink-primary)',
                          border: '1px solid var(--border-hairline)',
                        }}
                      >
                        <Icon name="calendar" className="w-3.5 h-3.5" />
                      </a>
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={t.schedule.editClass}
                        title={t.schedule.editClass}
                        onClick={() => openEditModal(cls)}
                      >
                        <Icon name="edit" className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => handleDeleteClass(cls.id)}>
                        {t.schedule.delete}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Class Modal */}
      <Modal
        open={addOpen}
        title={editingClassId ? t.schedule.editClass : t.schedule.addClass}
        onClose={() => {
          setAddOpen(false);
          setEditingClassId(null);
        }}
      >
        <form onSubmit={handleAddOrEditClass} className="space-y-3.5">
          {/* Source Toggle: Quick-fill from Course List vs Manual Entry */}
          <div className="grid grid-cols-2 p-0.5 rounded-[8px] gap-0.5" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <button
              type="button"
              onClick={() => {
                setEntryMode('course');
                if (semesterCourses.length > 0) {
                  const target = selectedCourseCode || semesterCourses[0].course_code;
                  applyCourseSelection(target);
                }
              }}
              className="px-3 py-1.5 rounded-[6px] text-[12px] font-medium transition-colors"
              style={{
                backgroundColor: entryMode === 'course' ? 'var(--bg-surface)' : 'transparent',
                color: entryMode === 'course' ? 'var(--ink-primary)' : 'var(--ink-secondary)',
              }}
            >
              {t.schedule.sourceCourseTab}
            </button>
            <button
              type="button"
              onClick={() => {
                setEntryMode('manual');
                setSelectedCourseCode('');
                if (!editingClassId) {
                  setCode('');
                  setName('');
                  setSks('2');
                }
              }}
              className="px-3 py-1.5 rounded-[6px] text-[12px] font-medium transition-colors"
              style={{
                backgroundColor: entryMode === 'manual' ? 'var(--bg-surface)' : 'transparent',
                color: entryMode === 'manual' ? 'var(--ink-primary)' : 'var(--ink-secondary)',
              }}
            >
              {t.schedule.sourceManualTab}
            </button>
          </div>

          {entryMode === 'course' &&
            (semesterCourses.length > 0 ? (
              <SelectField
                id="sc-course-pick"
                label={t.schedule.pickCourseLabel}
                value={selectedCourseCode || semesterCourses[0].course_code}
                onChange={(e) => applyCourseSelection(e.target.value)}
              >
                {semesterCourses.map((c) => (
                  <option key={c.course_code} value={c.course_code}>
                    {c.course_code}: {c.course_name} ({c.sks} SKS)
                  </option>
                ))}
              </SelectField>
            ) : (
              <div
                className="p-2.5 rounded-[8px] text-[12px]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--ink-secondary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                {t.schedule.noCoursesHint}
              </div>
            ))}

          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="sc-code"
              label={t.schedule.labelCode}
              placeholder="STAT"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
            <SelectField
              id="sc-sks"
              label={t.schedule.labelSks}
              value={sks}
              onChange={(e) => setSks(e.target.value)}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={String(n)}>
                  {n} SKS
                </option>
              ))}
            </SelectField>
          </div>
          <TextField
            id="sc-name"
            label={t.schedule.labelName}
            placeholder="Statistika Industri"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              id="sc-day"
              label={t.schedule.labelDay}
              value={dayDate}
              onChange={(e) => setDayDate(e.target.value)}
            >
              {dayOptions.map((d) => (
                <option key={d.date} value={`${d.day}|${d.date}`}>
                  {dayLabel(d.day, locale)} ({d.date})
                </option>
              ))}
            </SelectField>
            <TextField
              id="sc-room"
              label={t.schedule.labelRoom}
              value={room}
              onChange={(e) => setRoom(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="sc-start"
              label={t.schedule.labelStart}
              type="time"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              required
            />
            <TextField
              id="sc-end"
              label={t.schedule.labelEnd}
              type="time"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              required
            />
          </div>
          {formErr && (
            <div className="p-2.5 rounded-[8px] text-[12px]" style={{ backgroundColor: 'var(--status-danger-soft)', color: 'var(--status-danger)' }}>
              {formErr}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setAddOpen(false);
                setEditingClassId(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary">{t.common.save}</Button>
          </div>
        </form>
      </Modal>

      {/* Google Calendar Sync Modal */}
      <Modal
        open={gcalOpen}
        title={t.schedule.gcalModalTitle}
        subtitle={t.schedule.gcalModalSubtitle}
        maxWidth="max-w-xl"
        onClose={() => setGcalOpen(false)}
      >
        <div className="space-y-5">
          {/* Section 1: Bulk Sync (.ics) */}
          <div
            className="rounded-[10px] p-4 space-y-3"
            style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
          >
            <div>
              <h3 className="text-[14px] font-semibold">{t.schedule.gcalBulkTitle}</h3>
              <p className="text-[12.5px] mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                {t.schedule.gcalBulkDesc} ({activeSemester.startDate} - {activeSemester.endDate})
              </p>
            </div>

            <div className="space-y-2 text-[13px]">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={icsIncludeClasses}
                    onChange={(e) => setIcsIncludeClasses(e.target.checked)}
                    className="w-4 h-4 accent-[var(--accent-jade)]"
                  />
                  <span>{t.schedule.gcalIncludeClasses}</span>
                </span>
                <span className="font-mono-data text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                  {schedule.length}
                </span>
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={icsIncludeSessions}
                    onChange={(e) => setIcsIncludeSessions(e.target.checked)}
                    className="w-4 h-4 accent-[var(--accent-jade)]"
                  />
                  <span>{t.schedule.gcalIncludeSessions}</span>
                </span>
                <span className="font-mono-data text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                  {activeSemester.data.studyPlan.length}
                </span>
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={icsIncludeDeadlines}
                    onChange={(e) => setIcsIncludeDeadlines(e.target.checked)}
                    className="w-4 h-4 accent-[var(--accent-jade)]"
                  />
                  <span>{t.schedule.gcalIncludeDeadlines}</span>
                </span>
                <span className="font-mono-data text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                  {activeSemester.data.deadlines.length}
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={handleDownloadIcs}
                disabled={
                  (!icsIncludeClasses || schedule.length === 0) &&
                  (!icsIncludeSessions || activeSemester.data.studyPlan.length === 0) &&
                  (!icsIncludeDeadlines || activeSemester.data.deadlines.length === 0)
                }
              >
                <Icon name="download" className="w-3.5 h-3.5" />
                <span>{t.schedule.gcalDownloadIcs}</span>
              </Button>
              <a
                href={GOOGLE_CALENDAR_IMPORT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 font-medium transition-colors rounded-[8px] whitespace-nowrap px-3 py-1.5 text-[12px] min-h-[34px] hover:opacity-90"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <span>{t.schedule.gcalOpenImport}</span>
                <Icon name="externalLink" className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="pt-2 space-y-1 text-[12px]" style={{ borderTop: '1px solid var(--border-hairline)', color: 'var(--ink-secondary)' }}>
              <div className="font-medium" style={{ color: 'var(--ink-primary)' }}>{t.schedule.gcalStepsTitle}</div>
              <div>1. {t.schedule.gcalStep1}</div>
              <div>2. {t.schedule.gcalStep2}</div>
              <div>3. {t.schedule.gcalStep3}</div>
            </div>
          </div>

          {/* Section 2: Quick Add Single Class */}
          {schedule.length > 0 && (
            <div className="space-y-2.5">
              <div>
                <h3 className="text-[14px] font-semibold">{t.schedule.gcalSingleTitle}</h3>
                <p className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                  {t.schedule.gcalSingleDesc}
                </p>
              </div>
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                {schedule.map((cls) => (
                  <div
                    key={cls.id}
                    className="rounded-[8px] px-3 py-2.5 flex items-center justify-between gap-3"
                    style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-data text-[11px] font-semibold" style={{ color: 'var(--accent-jade-ink)' }}>
                          {cls.course_code}
                        </span>
                        <span className="text-[13px] font-medium truncate">{cls.course_name}</span>
                      </div>
                      <div className="font-mono-data text-[11.5px]" style={{ color: 'var(--ink-muted)' }}>
                        {dayLabel(cls.day, locale)} {formatTimeRange(cls.start_time, cls.end_time)} | {cls.room}
                      </div>
                    </div>
                    <a
                      href={buildGoogleCalendarClassUrl(cls, activeSemester)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[7px] text-[12px] font-medium transition-colors hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--accent-jade-soft)',
                        color: 'var(--accent-jade-ink)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      <span>{t.schedule.addToGcalSingle}</span>
                      <Icon name="externalLink" className="w-3 h-3" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Import KRS Image Modal */}
      <Modal open={importOpen} title={t.schedule.importImage} onClose={() => setImportOpen(false)}>
        <div className="space-y-4">
          <label
            className="flex flex-col items-center justify-center p-6 rounded-[8px] text-center"
            style={{ backgroundColor: 'var(--bg-canvas)', border: '1px dashed var(--border-strong)' }}
          >
            <Icon name="upload" className="w-6 h-6 mb-2" />
            <span className="text-[13px] font-medium">
              {importFile ? importFile.name : 'PNG / JPG / WEBP KRS Screenshot'}
            </span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => setImportFile(e.target.files?.[0] || null)} />
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(false)}>{t.common.cancel}</Button>
            <Button variant="primary" onClick={handleImportImage} disabled={!importFile || importLoading}>
              {importLoading ? t.semester.processing : t.semester.extractSched}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
