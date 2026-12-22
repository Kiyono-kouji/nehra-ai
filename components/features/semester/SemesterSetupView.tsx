'use client';

import React, { useRef, useState, useSyncExternalStore } from 'react';
import { Icon } from '@/components/icons/NehraIcons';
import { Badge, Button, Modal, SelectField, TextArea, TextField } from '@/components/ui/Primitives';
import { DatePickerField } from '@/components/ui/DatePickerField';
import { useWorkspace } from '@/components/shell/WorkspaceProvider';
import { generateWeeklySessionsFromCourses } from '@/lib/domain/scheduler';
import { SAMPLE_CALENDAR_TEXT, SAMPLE_RPS_TEXT, SAMPLE_SCHEDULE_TEXT } from '@/lib/domain/seed';
import { useI18n } from '@/lib/i18n/context';
import type {
  CalendarExtractionResult,
  CourseItem,
  RpsExtractionResult,
  ScheduleExtractionResult,
} from '@/lib/types/domain';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function SemesterSetupView() {
  const { locale, t } = useI18n();
  const { user, activeSemester, updateActiveSemester, updateUser, showToast } = useWorkspace();

  const applyTokenUsage = (tokenUsage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number }) => {
    const addIn = Math.max(0, Number(tokenUsage?.inputTokens || 0));
    const addOut = Math.max(0, Number(tokenUsage?.outputTokens || 0));
    const addTotal = Math.max(0, Number(tokenUsage?.totalTokens || addIn + addOut));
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
  };

  // RPS / Pedoman Akademik state
  const [rpsText, setRpsText] = useState('');
  const [rpsFile, setRpsFile] = useState<File | null>(null);
  const [rpsLoading, setRpsLoading] = useState(false);
  const [rpsPreview, setRpsPreview] = useState<RpsExtractionResult | null>(null);
  const [viewingTab, setViewingTab] = useState<number | 'electives'>(1);
  const [selectedCourseCodes, setSelectedCourseCodes] = useState<string[]>([]);
  const [showRules, setShowRules] = useState(false);
  const [pedomanConfirmed, setPedomanConfirmed] = useState(false);

  // Calendar state
  const [calText, setCalText] = useState('');
  const [calFile, setCalFile] = useState<File | null>(null);
  const [calLoading, setCalLoading] = useState(false);
  const [calPreview, setCalPreview] = useState<CalendarExtractionResult | null>(null);
  const [selectedCalSemIdx, setSelectedCalSemIdx] = useState(0);
  const [calConfirmed, setCalConfirmed] = useState(false);

  // Class schedule state
  const [schedText, setSchedText] = useState('');
  const [schedImage, setSchedImage] = useState<File | null>(null);
  const [schedLoading, setSchedLoading] = useState(false);
  const [schedPreview, setSchedPreview] = useState<ScheduleExtractionResult | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Manual Course CRUD state
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourseCode, setEditingCourseCode] = useState<string | null>(null);
  const [courseCodeInput, setCourseCodeInput] = useState('');
  const [courseNameInput, setCourseNameInput] = useState('');
  const [courseSksInput, setCourseSksInput] = useState('2');
  const [courseLecturerInput, setCourseLecturerInput] = useState('');
  const [courseExamDateInput, setCourseExamDateInput] = useState('');
  const [courseFormErr, setCourseFormErr] = useState('');
  const [deleteCourseTarget, setDeleteCourseTarget] = useState<CourseItem | null>(null);
  const [deleteLinkedClasses, setDeleteLinkedClasses] = useState(true);

  const supportsSpeech = useSyncExternalStore(
    () => () => {},
    () =>
      Boolean(
        (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
          .SpeechRecognition ||
          (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
      ),
    () => false
  );

  const handleExtractRps = async () => {
    setRpsLoading(true);
    try {
      const fd = new FormData();
      if (rpsFile) fd.append('file', rpsFile);
      fd.append('text', rpsText);
      fd.append('aliasId', user.aliasId);
      fd.append('targetSemester', activeSemester.name);
      const res = await fetch('/api/ingestion/rps', { method: 'POST', body: fd });
      const json = (await res.json()) as RpsExtractionResult & { error?: string };
      if (!res.ok) throw new Error(json.error || t.common.errorGeneric);
      setRpsPreview(json);
      applyTokenUsage(json.tokenUsage);
      setPedomanConfirmed(false);
      setShowRules(false);
      if (json.requiresSemesterConfirmation && json.semesterGroups?.length) {
        setViewingTab(json.semesterGroups[0].semesterNumber);
        setSelectedCourseCodes([]);
      } else {
        setViewingTab(1);
        setSelectedCourseCodes(
          (json.courses || []).map((c) => c.course_code.trim().toUpperCase())
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.common.errorGeneric, 'danger');
    } finally {
      setRpsLoading(false);
    }
  };

  const toggleCourseCode = (code: string) => {
    const key = code.trim().toUpperCase();
    setSelectedCourseCodes((prev) =>
      prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key]
    );
    setPedomanConfirmed(false);
  };

  const selectCodesBatch = (codes: string[]) => {
    const upper = codes.map((c) => c.trim().toUpperCase());
    setSelectedCourseCodes((prev) => Array.from(new Set([...prev, ...upper])));
    setPedomanConfirmed(false);
  };

  const clearCodesBatch = (codes: string[]) => {
    const drop = new Set(codes.map((c) => c.trim().toUpperCase()));
    setSelectedCourseCodes((prev) => prev.filter((c) => !drop.has(c)));
    setPedomanConfirmed(false);
  };

  const getSelectedCoursesForSave = (): Array<CourseItem & { originLabel?: string }> => {
    if (!rpsPreview) return [];
    const codeSet = new Set(selectedCourseCodes.map((c) => c.trim().toUpperCase()));
    const resultMap = new Map<string, CourseItem & { originLabel?: string }>();
    if (rpsPreview.requiresSemesterConfirmation && rpsPreview.semesterGroups?.length) {
      for (const grp of rpsPreview.semesterGroups) {
        for (const c of grp.courses) {
          const key = c.course_code.trim().toUpperCase();
          if (codeSet.has(key) && !resultMap.has(key)) {
            resultMap.set(key, {
              ...c,
              course_code: key,
              originLabel: `Sem ${grp.semesterNumber}`,
            });
          }
        }
      }
      for (const el of rpsPreview.electiveCourses || []) {
        const key = el.course_code.trim().toUpperCase();
        if (codeSet.has(key) && !resultMap.has(key)) {
          resultMap.set(key, {
            ...el,
            course_code: key,
            originLabel: t.semester.electivesTitle,
          });
        }
      }
      return Array.from(resultMap.values());
    }
    return rpsPreview.courses
      .filter((c) => codeSet.has(c.course_code.trim().toUpperCase()))
      .map((c) => ({ ...c, course_code: c.course_code.trim().toUpperCase() }));
  };

  const handleSaveRps = () => {
    if (!rpsPreview) return;
    const chosenCourses = getSelectedCoursesForSave();
    if (!chosenCourses.length) return;
    if (rpsPreview.requiresSemesterConfirmation && !pedomanConfirmed) return;

    const chosenCodes = new Set(chosenCourses.map((c) => c.course_code.trim().toUpperCase()));
    updateActiveSemester((sem) => {
      const courseMap = new Map(
        sem.data.courses.map((c) => [c.course_code.trim().toUpperCase(), c])
      );
      chosenCourses.forEach((c) => {
        const { originLabel: _ignored, ...cleanCourse } = c;
        void _ignored;
        courseMap.set(cleanCourse.course_code.trim().toUpperCase(), cleanCourse);
      });

      const existingDlKeys = new Set(sem.data.deadlines.map((d) => `${d.course_code}|${d.title}|${d.due_date}`));
      const newDls = rpsPreview.deadlines.filter(
        (d) =>
          chosenCodes.has(d.course_code.trim().toUpperCase()) &&
          !existingDlKeys.has(`${d.course_code}|${d.title}|${d.due_date}`)
      );

      const newMats = rpsPreview.materialDrafts.filter(
        (m) => m.course_code === 'UMUM' || chosenCodes.has(m.course_code.trim().toUpperCase())
      );

      const totalChosenSks = chosenCourses.reduce((sum, c) => sum + (Number(c.sks) || 0), 0);
      const docSummary = rpsPreview.requiresSemesterConfirmation
        ? `${rpsPreview.programName || 'Pedoman Akademik'} (${chosenCourses.length} ${t.semester.coursesCountLabel}, ${totalChosenSks} SKS)`
        : rpsPreview.summary;

      return {
        ...sem,
        data: {
          ...sem.data,
          courses: Array.from(courseMap.values()),
          deadlines: [...sem.data.deadlines, ...newDls].sort((a, b) => a.due_date.localeCompare(b.due_date)),
          materials: [...sem.data.materials, ...newMats],
          documents: [
            {
              id: `doc_rps_${Date.now()}`,
              doc_type: 'rps',
              filename: rpsFile?.name || 'RPS_Input.txt',
              mime_type: rpsFile?.type || 'text/plain',
              created_at: new Date().toISOString(),
              summary: docSummary,
            },
            ...sem.data.documents,
          ],
        },
      };
    });
    showToast(
      rpsPreview.requiresSemesterConfirmation
        ? `${activeSemester.name}: ${chosenCourses.length} ${t.semester.coursesCountLabel}`
        : rpsPreview.summary,
      'jade'
    );
    setRpsPreview(null);
    setSelectedCourseCodes([]);
    setPedomanConfirmed(false);
  };

  const handleExtractCal = async () => {
    setCalLoading(true);
    try {
      const fd = new FormData();
      if (calFile) fd.append('file', calFile);
      fd.append('text', calText);
      fd.append('aliasId', user.aliasId);
      fd.append('activeSemesterName', activeSemester.name);
      const res = await fetch('/api/ingestion/calendar', { method: 'POST', body: fd });
      const json = (await res.json()) as CalendarExtractionResult & { error?: string };
      if (!res.ok) throw new Error(json.error || t.common.errorGeneric);
      setCalPreview(json);
      applyTokenUsage(json.tokenUsage);
      setSelectedCalSemIdx(json.suggestedSemesterIndex ?? 0);
      setCalConfirmed(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.common.errorGeneric, 'danger');
    } finally {
      setCalLoading(false);
    }
  };

  const handleSaveCal = () => {
    if (!calPreview) return;
    if (calPreview.requiresSemesterConfirmation && !calConfirmed) return;

    const chosenTerm =
      calPreview.semesters && calPreview.semesters.length > 0
        ? calPreview.semesters[selectedCalSemIdx] || calPreview.semesters[0]
        : null;
    const chosenCalendar = chosenTerm ? chosenTerm.calendar : calPreview.calendar;
    const chosenDeadlines = chosenTerm ? chosenTerm.deadlines : calPreview.deadlines;
    const chosenSummary = chosenTerm ? chosenTerm.summary : calPreview.summary;

    updateActiveSemester((sem) => {
      const existingKeys = new Set(sem.data.deadlines.map((d) => `${d.course_code}|${d.title}|${d.due_date}`));
      const uniqueNewDls = chosenDeadlines.filter(
        (d) => !existingKeys.has(`${d.course_code}|${d.title}|${d.due_date}`)
      );

      return {
        ...sem,
        startDate: chosenCalendar.startDate,
        endDate: chosenCalendar.endDate,
        data: {
          ...sem.data,
          calendar: chosenCalendar,
          deadlines: [...sem.data.deadlines, ...uniqueNewDls].sort((a, b) =>
            a.due_date.localeCompare(b.due_date)
          ),
          documents: [
            {
              id: `doc_cal_${Date.now()}`,
              doc_type: 'academic_calendar',
              filename: calFile?.name || 'Kalender_Akademik.txt',
              mime_type: calFile?.type || 'text/plain',
              created_at: new Date().toISOString(),
              summary: chosenSummary,
            },
            ...sem.data.documents,
          ],
        },
      };
    });
    showToast(chosenSummary, 'jade');
    setCalPreview(null);
    setCalConfirmed(false);
  };

  const handleToggleVoice = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const Ctor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = locale === 'en' ? 'en-US' : 'id-ID';
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (event) => {
      const latest = event.results[event.results.length - 1]?.[0]?.transcript || '';
      if (latest) setSchedText((prev) => `${prev}${prev ? ' ' : ''}${latest}`);
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleExtractSchedule = async () => {
    setSchedLoading(true);
    try {
      const fd = new FormData();
      fd.append('text', schedText);
      fd.append('weekStart', activeSemester.weekStart);
      fd.append('aliasId', user.aliasId);
      if (schedImage) fd.append('file', schedImage);

      const res = await fetch('/api/ingestion/schedule', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t.common.errorGeneric);
      setSchedPreview(json);
      applyTokenUsage(json.tokenUsage);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t.common.errorGeneric, 'danger');
    } finally {
      setSchedLoading(false);
    }
  };

  const handleSaveSchedule = () => {
    if (!schedPreview) return;
    updateActiveSemester((sem) => {
      const courseMap = new Map(
        sem.data.courses.map((c) => [c.course_code.trim().toUpperCase(), c])
      );
      schedPreview.courses.forEach((c) => {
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
          schedule: [...sem.data.schedule, ...schedPreview.classes],
          documents: [
            {
              id: `doc_sched_${Date.now()}`,
              doc_type: schedImage ? 'schedule_image' : 'schedule_text',
              filename: schedImage?.name || 'Jadwal_Kuliah_Teks',
              mime_type: schedImage?.type || 'text/plain',
              created_at: new Date().toISOString(),
              summary: schedPreview.summary,
            },
            ...sem.data.documents,
          ],
        },
      };
    });
    showToast(schedPreview.summary, 'jade');
    setSchedPreview(null);
  };

  const handleGenerateWeeklyPlan = () => {
    if (activeSemester.data.courses.length === 0) {
      showToast(
        locale === 'en'
          ? 'Save your RPS or class schedule first so courses are registered.'
          : 'Simpan RPS atau jadwal kuliah terlebih dahulu.',
        'amber'
      );
      return;
    }
    const created = generateWeeklySessionsFromCourses(
      activeSemester.data,
      activeSemester.weekStart,
      activeSemester.learnedRules
    );
    if (!created.length) {
      showToast(locale === 'en' ? 'No open slots left this week.' : 'Tidak ada slot kosong tersisa.', 'amber');
      return;
    }
    updateActiveSemester((sem) => ({
      ...sem,
      data: {
        ...sem.data,
        studyPlan: [...sem.data.studyPlan, ...created],
      },
    }));
    showToast(
      locale === 'en'
        ? `Added ${created.length} conflict-free study sessions.`
        : `Berhasil menambahkan ${created.length} sesi belajar bebas bentrok.`,
      'jade'
    );
  };

  const openAddCourseModal = () => {
    setEditingCourseCode(null);
    setCourseCodeInput('');
    setCourseNameInput('');
    setCourseSksInput('2');
    setCourseLecturerInput('');
    setCourseExamDateInput('');
    setCourseFormErr('');
    setCourseModalOpen(true);
  };

  const openEditCourseModal = (course: CourseItem) => {
    setEditingCourseCode(course.course_code.trim().toUpperCase());
    setCourseCodeInput(course.course_code.trim().toUpperCase());
    setCourseNameInput(course.course_name);
    setCourseSksInput(String(Math.max(1, Math.min(6, Number(course.sks) || 2))));
    setCourseLecturerInput(course.lecturer || '');
    setCourseExamDateInput(course.exam_date || '');
    setCourseFormErr('');
    setCourseModalOpen(true);
  };

  const handleSaveCourse = (e: React.FormEvent) => {
    e.preventDefault();
    setCourseFormErr('');
    const cleanCode = courseCodeInput.trim().toUpperCase();
    const cleanName = courseNameInput.trim();
    const numSks = Math.max(1, Math.min(6, Number(courseSksInput) || 2));
    const cleanLecturer = courseLecturerInput.trim();
    const cleanExamDate = courseExamDateInput.trim() || null;

    if (!cleanCode || !cleanName) return;

    const duplicate = activeSemester.data.courses.some((c) => {
      const existingCode = c.course_code.trim().toUpperCase();
      return existingCode === cleanCode && existingCode !== editingCourseCode;
    });
    if (duplicate) {
      setCourseFormErr(t.semester.duplicateCourseErr);
      return;
    }

    updateActiveSemester((sem) => {
      if (!editingCourseCode) {
        return {
          ...sem,
          data: {
            ...sem.data,
            courses: [
              ...sem.data.courses,
              {
                course_code: cleanCode,
                course_name: cleanName,
                sks: numSks,
                lecturer: cleanLecturer,
                exam_date: cleanExamDate,
                rps_topics: [],
              },
            ],
          },
        };
      }

      const nextCourses = sem.data.courses.map((item) =>
        item.course_code.trim().toUpperCase() === editingCourseCode
          ? {
              ...item,
              course_code: cleanCode,
              course_name: cleanName,
              sks: numSks,
              lecturer: cleanLecturer,
              exam_date: cleanExamDate,
            }
          : item
      );
      const nextSchedule = sem.data.schedule.map((item) =>
        item.course_code.trim().toUpperCase() === editingCourseCode
          ? { ...item, course_code: cleanCode, course_name: cleanName, sks: numSks }
          : item
      );
      const nextStudyPlan = sem.data.studyPlan.map((item) =>
        item.course_code.trim().toUpperCase() === editingCourseCode
          ? { ...item, course_code: cleanCode }
          : item
      );
      const nextDeadlines = sem.data.deadlines.map((item) =>
        item.course_code.trim().toUpperCase() === editingCourseCode
          ? { ...item, course_code: cleanCode, sks: numSks }
          : item
      );
      const nextMaterials = sem.data.materials.map((item) =>
        item.course_code.trim().toUpperCase() === editingCourseCode
          ? { ...item, course_code: cleanCode }
          : item
      );

      return {
        ...sem,
        data: {
          ...sem.data,
          courses: nextCourses,
          schedule: nextSchedule,
          studyPlan: nextStudyPlan,
          deadlines: nextDeadlines,
          materials: nextMaterials,
        },
      };
    });

    showToast(t.semester.courseSavedToast, 'jade');
    setCourseModalOpen(false);
    setEditingCourseCode(null);
  };

  const handleRequestDeleteCourse = (course: CourseItem) => {
    const code = course.course_code.trim().toUpperCase();
    const linkedClassCount = activeSemester.data.schedule.filter(
      (c) => c.course_code.trim().toUpperCase() === code
    ).length;
    if (linkedClassCount === 0) {
      updateActiveSemester((sem) => ({
        ...sem,
        data: {
          ...sem.data,
          courses: sem.data.courses.filter(
            (item) => item.course_code.trim().toUpperCase() !== code
          ),
        },
      }));
      showToast(t.semester.courseDeletedToast, 'jade');
      return;
    }
    setDeleteLinkedClasses(true);
    setDeleteCourseTarget({ ...course, course_code: code });
  };

  const handleConfirmDeleteCourse = () => {
    if (!deleteCourseTarget) return;
    const code = deleteCourseTarget.course_code.trim().toUpperCase();
    updateActiveSemester((sem) => ({
      ...sem,
      data: {
        ...sem.data,
        courses: sem.data.courses.filter(
          (item) => item.course_code.trim().toUpperCase() !== code
        ),
        schedule: deleteLinkedClasses
          ? sem.data.schedule.filter(
              (item) => item.course_code.trim().toUpperCase() !== code
            )
          : sem.data.schedule,
      },
    }));
    showToast(t.semester.courseDeletedToast, 'jade');
    setDeleteCourseTarget(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] font-medium tracking-tight">{t.semester.title}</h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
            {t.semester.subtitle}
          </p>
        </div>
        <Button variant="primary" onClick={handleGenerateWeeklyPlan}>
          {t.semester.generatePlan}
        </Button>
      </div>

      {/* Semester Ingestion Summary Strip */}
      <div
        className="grid grid-cols-3 rounded-[12px] overflow-hidden"
        style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
      >
        {[
          { label: t.semester.docsSaved, val: activeSemester.data.documents.length },
          { label: t.semester.coursesSaved, val: activeSemester.data.courses.length },
          { label: t.semester.holidaysSaved, val: activeSemester.data.calendar?.holidays?.length || 0 },
        ].map((item, idx) => (
          <div
            key={item.label}
            className="p-4"
            style={{ borderLeft: idx > 0 ? '1px solid var(--border-hairline)' : undefined }}
          >
            <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
              {item.label}
            </div>
            <div className="text-[24px] font-semibold tabular-nums mt-0.5">{item.val}</div>
          </div>
        ))}
      </div>

      {/* Active Semester Course List (full manual CRUD) */}
      {(() => {
        const dedupedCourses = Array.from(
          activeSemester.data.courses.reduce<Map<string, CourseItem>>((acc, c) => {
            const key = c.course_code.trim().toUpperCase();
            if (key && !acc.has(key)) acc.set(key, { ...c, course_code: key });
            return acc;
          }, new Map()).values()
        );
        const totalActiveSks = dedupedCourses.reduce((sum, c) => sum + (Number(c.sks) || 0), 0);

        return (
          <section
            className="rounded-[12px] p-5 space-y-3"
            style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold">
                  {t.semester.activeCoursesTitle} ({activeSemester.name})
                </h2>
                <p className="text-[12.5px]" style={{ color: 'var(--ink-secondary)' }}>
                  {t.semester.activeCoursesDesc}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Badge tone="jade">
                  {dedupedCourses.length} {t.semester.coursesCountLabel} | {totalActiveSks} SKS
                </Badge>
                <Button type="button" size="sm" variant="primary" onClick={openAddCourseModal}>
                  <Icon name="plus" className="w-3.5 h-3.5" />
                  <span>{t.semester.addCourseBtn}</span>
                </Button>
              </div>
            </div>

            {dedupedCourses.length === 0 ? (
              <div
                className="rounded-[8px] p-5 text-center space-y-2.5"
                style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
              >
                <div className="text-[13.5px] font-medium">{t.semester.emptyCoursesTitle}</div>
                <p className="text-[12.5px] max-w-md mx-auto" style={{ color: 'var(--ink-secondary)' }}>
                  {t.semester.emptyCoursesDesc}
                </p>
                <div className="pt-0.5">
                  <Button type="button" size="sm" variant="secondary" onClick={openAddCourseModal}>
                    <Icon name="plus" className="w-3.5 h-3.5" />
                    <span>{t.semester.addCourseBtn}</span>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px] text-left">
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-hairline)', color: 'var(--ink-muted)' }}>
                      <th className="py-2 pr-3">{t.semester.colCode}</th>
                      <th className="py-2 pr-3">{t.semester.colCourse}</th>
                      <th className="py-2 pr-3 w-24">{t.semester.colSks}</th>
                      <th className="py-2 text-right">{t.semester.colAction}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dedupedCourses.map((c) => {
                      const metaParts: string[] = [];
                      if (c.lecturer) metaParts.push(c.lecturer);
                      if (c.exam_date) {
                        metaParts.push(`${locale === 'en' ? 'Exam' : 'Ujian'}: ${c.exam_date}`);
                      }
                      return (
                        <tr key={c.course_code} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                          <td className="py-2 pr-3 font-mono-data">{c.course_code}</td>
                          <td className="py-2 pr-3">
                            <div className="font-medium">{c.course_name}</div>
                            {metaParts.length > 0 && (
                              <div className="text-[11.5px]" style={{ color: 'var(--ink-muted)' }}>
                                {metaParts.join(' | ')}
                              </div>
                            )}
                          </td>
                          <td className="py-2 pr-3">
                            <SelectField
                              aria-label={`${c.course_code} SKS`}
                              size="sm"
                              value={String(Math.max(1, Math.min(6, Number(c.sks) || 2)))}
                              onChange={(e) => {
                                const nextSks = Number(e.target.value);
                                updateActiveSemester((sem) => ({
                                  ...sem,
                                  data: {
                                    ...sem.data,
                                    courses: sem.data.courses.map((item) =>
                                      item.course_code.trim().toUpperCase() === c.course_code
                                        ? { ...item, sks: nextSks }
                                        : item
                                    ),
                                  },
                                }));
                              }}
                              className="w-[82px]"
                              popoverClassName="min-w-[82px]"
                            >
                              {[1, 2, 3, 4, 5, 6].map((n) => (
                                <option key={n} value={String(n)}>
                                  {n} SKS
                                </option>
                              ))}
                            </SelectField>
                          </td>
                          <td className="py-2">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                aria-label={t.semester.editCourseBtn}
                                title={t.semester.editCourseBtn}
                                onClick={() => openEditCourseModal(c)}
                              >
                                <Icon name="edit" className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="danger"
                                aria-label={t.schedule.delete}
                                title={t.schedule.delete}
                                onClick={() => handleRequestDeleteCourse(c)}
                              >
                                <Icon name="trash" className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })()}

      {/* Source 1: RPS */}
      <section className="rounded-[12px] p-5 space-y-4" style={{ border: '1px solid var(--border-hairline)' }}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[21px] font-medium">{t.semester.rpsTitle}</h2>
            <p className="text-[13px] mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
              {t.semester.rpsDesc}
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setRpsText(SAMPLE_RPS_TEXT)}>
            {t.semester.loadSample}
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4">
            <label
              className="flex flex-col items-center justify-center p-5 rounded-[8px] text-center h-full min-h-[120px]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                border: '1px dashed var(--border-strong)',
              }}
            >
              <Icon name="upload" className="w-5 h-5 mb-2" />
              <span className="text-[13px] font-medium">
                {rpsFile ? rpsFile.name : 'PDF, PNG/JPG, TXT, MD'}
              </span>
              <input
                type="file"
                accept=".pdf,.txt,.md,.csv,image/*"
                className="hidden"
                onChange={(e) => setRpsFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>
          <div className="lg:col-span-8">
            <TextArea
              id="rps-text"
              rows={5}
              placeholder={locale === 'en' ? 'Or paste your RPS syllabus text here...' : 'Atau tempel teks RPS di sini...'}
              value={rpsText}
              onChange={(e) => setRpsText(e.target.value)}
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button variant="primary" onClick={handleExtractRps} disabled={rpsLoading || (!rpsFile && !rpsText.trim())}>
            {rpsLoading ? t.semester.processing : t.semester.extractRps}
          </Button>
        </div>

        {rpsPreview && (() => {
          const isPedoman = Boolean(
            rpsPreview.requiresSemesterConfirmation && rpsPreview.semesterGroups?.length
          );
          const selectedSet = new Set(selectedCourseCodes.map((c) => c.trim().toUpperCase()));
          const activeGroup =
            isPedoman && typeof viewingTab === 'number'
              ? rpsPreview.semesterGroups?.find((g) => g.semesterNumber === viewingTab) || null
              : null;
          const selectedCourses = getSelectedCoursesForSave();
          const selectedSksTotal = selectedCourses.reduce((sum, c) => sum + (Number(c.sks) || 0), 0);
          const electiveGroups = new Map<string, CourseItem[]>();
          (rpsPreview.electiveCourses || []).forEach((el) => {
            const key = el.concentration || 'Umum';
            const list = electiveGroups.get(key) || [];
            list.push(el);
            electiveGroups.set(key, list);
          });
          const electiveCodes = (rpsPreview.electiveCourses || []).map((e) => e.course_code.trim().toUpperCase());
          const selectedElectivesCount = electiveCodes.filter((code) => selectedSet.has(code)).length;

          return (
            <div className="p-4 rounded-[8px] space-y-4" style={{ backgroundColor: 'var(--bg-canvas)' }}>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="text-[13px] font-semibold">{t.semester.reviewHeading}</div>
                {rpsPreview.programName && <Badge tone="neutral">{rpsPreview.programName}</Badge>}
              </div>

              {isPedoman && (
                <div
                  className="p-3.5 rounded-[8px] space-y-1"
                  style={{
                    backgroundColor: 'var(--signal-amber-soft)',
                    color: 'var(--signal-amber)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="text-[13px] font-semibold">
                    {t.semester.pedomanBannerTitle} ({activeSemester.name})
                  </div>
                  <p className="text-[12.5px]">{t.semester.pedomanBannerDesc}</p>
                </div>
              )}

              <p className="text-[12.5px]" style={{ color: 'var(--ink-secondary)' }}>
                {rpsPreview.summary}
              </p>

              {rpsPreview.academicRulesSummary && (
                <div
                  className="rounded-[8px] p-3 space-y-2"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setShowRules((v) => !v)}
                    className="w-full flex items-center justify-between text-left text-[12.5px] font-medium"
                    style={{ color: 'var(--ink-primary)' }}
                  >
                    <span>{t.semester.rulesTitle}</span>
                    <Icon name={showRules ? 'chevronLeft' : 'chevronRight'} className="w-4 h-4" />
                  </button>
                  {showRules && (
                    <p className="text-[12px] whitespace-pre-line" style={{ color: 'var(--ink-secondary)' }}>
                      {rpsPreview.academicRulesSummary}
                    </p>
                  )}
                </div>
              )}

              {isPedoman ? (
                <>
                  {/* Cross-semester tab switcher */}
                  <div className="space-y-2">
                    <div className="text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                      {t.semester.selectSemesterLabel}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {rpsPreview.semesterGroups!.map((grp) => {
                        const isViewing = viewingTab === grp.semesterNumber;
                        const countInTab = grp.courses.filter((c) =>
                          selectedSet.has(c.course_code.trim().toUpperCase())
                        ).length;
                        return (
                          <button
                            key={grp.semesterNumber}
                            type="button"
                            onClick={() => setViewingTab(grp.semesterNumber)}
                            aria-pressed={isViewing}
                            className="px-3 py-2 rounded-[8px] text-left transition-colors min-h-[40px]"
                            style={{
                              backgroundColor: isViewing ? 'var(--accent-jade-soft)' : 'var(--bg-surface)',
                              border: `1px solid ${isViewing ? 'var(--accent-jade)' : 'var(--border-hairline)'}`,
                              color: isViewing ? 'var(--accent-jade-ink)' : 'var(--ink-primary)',
                            }}
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-[12.5px] font-semibold">
                                {t.semester.semesterOptionLabel} {grp.semesterNumber}
                              </span>
                              {countInTab > 0 && <Badge tone="jade">{countInTab}</Badge>}
                            </div>
                            <div className="text-[11px] font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                              {grp.courses.length} {t.semester.coursesCountLabel} | {grp.totalSks} {t.semester.colSks}
                            </div>
                          </button>
                        );
                      })}
                      {electiveGroups.size > 0 && (
                        <button
                          type="button"
                          onClick={() => setViewingTab('electives')}
                          aria-pressed={viewingTab === 'electives'}
                          className="px-3 py-2 rounded-[8px] text-left transition-colors min-h-[40px]"
                          style={{
                            backgroundColor: viewingTab === 'electives' ? 'var(--accent-jade-soft)' : 'var(--bg-surface)',
                            border: `1px solid ${viewingTab === 'electives' ? 'var(--accent-jade)' : 'var(--border-hairline)'}`,
                            color: viewingTab === 'electives' ? 'var(--accent-jade-ink)' : 'var(--ink-primary)',
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-[12.5px] font-semibold">{t.semester.electivesTitle}</span>
                            {selectedElectivesCount > 0 && <Badge tone="jade">{selectedElectivesCount}</Badge>}
                          </div>
                          <div className="text-[11px] font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                            {electiveCodes.length} {t.semester.coursesCountLabel}
                          </div>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Currently viewed tab contents */}
                  {viewingTab === 'electives' ? (
                    <div
                      className="rounded-[8px] p-3.5 space-y-3"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-[12.5px] font-semibold">{t.semester.electivesTitle}</span>
                        <Button size="sm" variant="ghost" onClick={() => clearCodesBatch(electiveCodes)}>
                          {t.semester.clearTab}
                        </Button>
                      </div>
                      <div className="space-y-3">
                        {Array.from(electiveGroups.entries()).map(([conc, list]) => (
                          <div key={conc} className="space-y-1.5">
                            <div className="text-[11.5px] font-medium" style={{ color: 'var(--ink-muted)' }}>
                              {t.semester.colConcentration}: {conc}
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                              {list.map((el) => {
                                const code = el.course_code.trim().toUpperCase();
                                const checked = selectedSet.has(code);
                                return (
                                  <label
                                    key={code}
                                    className="flex items-start gap-2 p-2 rounded-[6px] text-[12px]"
                                    style={{
                                      backgroundColor: checked ? 'var(--accent-jade-soft)' : 'var(--bg-canvas)',
                                      border: `1px solid ${checked ? 'var(--accent-jade)' : 'var(--border-hairline)'}`,
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      className="mt-0.5"
                                      checked={checked}
                                      onChange={() => toggleCourseCode(code)}
                                    />
                                    <span className="min-w-0">
                                      <span className="font-mono-data mr-1.5">{code}</span>
                                      <span className="font-medium">{el.course_name}</span>
                                      <span className="ml-1.5 font-mono-data" style={{ color: 'var(--ink-muted)' }}>
                                        ({el.sks} {t.semester.colSks})
                                      </span>
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : activeGroup ? (
                    <div
                      className="rounded-[8px] p-3.5 space-y-2.5"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2 text-[12.5px]">
                        <span className="font-semibold">{activeGroup.label}</span>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => selectCodesBatch(activeGroup.courses.map((c) => c.course_code))}
                          >
                            {t.semester.selectAllTab}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => clearCodesBatch(activeGroup.courses.map((c) => c.course_code))}
                          >
                            {t.semester.clearTab}
                          </Button>
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[12.5px] text-left">
                          <thead>
                            <tr style={{ borderBottom: '1px solid var(--border-hairline)', color: 'var(--ink-muted)' }}>
                              <th className="py-2 pr-2 w-8" />
                              <th className="py-2 pr-3">{t.semester.colCode}</th>
                              <th className="py-2 pr-3">{t.semester.colCourse}</th>
                              <th className="py-2 pr-3">{t.semester.colSks}</th>
                              <th className="py-2 pr-3">{t.semester.colPrereq}</th>
                              <th className="py-2">{t.semester.colFormat}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeGroup.courses.map((c) => {
                              const code = c.course_code.trim().toUpperCase();
                              const checked = selectedSet.has(code);
                              return (
                                <tr key={code} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                                  <td className="py-2 pr-2">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleCourseCode(code)}
                                      aria-label={c.course_name}
                                    />
                                  </td>
                                  <td className="py-2 pr-3 font-mono-data">{code}</td>
                                  <td className="py-2 pr-3 font-medium">{c.course_name}</td>
                                  <td className="py-2 pr-3 font-mono-data">{c.sks}</td>
                                  <td className="py-2 pr-3" style={{ color: 'var(--ink-secondary)' }}>
                                    {c.prerequisite || '-'}
                                  </td>
                                  <td className="py-2" style={{ color: 'var(--ink-secondary)' }}>
                                    {c.delivery_format || '-'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[12.5px] py-3" style={{ color: 'var(--ink-muted)' }}>
                      {t.semester.pickSemesterPrompt}
                    </p>
                  )}

                  {/* Combined cross-semester selected cart */}
                  <div
                    className="rounded-[8px] p-3.5 space-y-2.5"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2 text-[12.5px]">
                      <span className="font-semibold">
                        {t.semester.selectedSummaryLabel} ({activeSemester.name})
                      </span>
                      <Badge tone={selectedCourses.length > 0 ? 'jade' : 'neutral'}>
                        {selectedCourses.length} {t.semester.coursesCountLabel} | {selectedSksTotal} {t.semester.colSks}
                      </Badge>
                    </div>
                    {selectedCourses.length === 0 ? (
                      <p className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                        {t.semester.noSelectedYet}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedCourses.map((c) => (
                          <span
                            key={c.course_code}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[12px]"
                            style={{
                              backgroundColor: 'var(--accent-jade-soft)',
                              color: 'var(--accent-jade-ink)',
                            }}
                          >
                            <span className="font-mono-data font-semibold">{c.course_code}</span>
                            <span className="truncate max-w-[180px]">{c.course_name}</span>
                            <span className="font-mono-data text-[11px] opacity-80">
                              {c.sks} SKS{c.originLabel ? ` | ${c.originLabel}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleCourseCode(c.course_code)}
                              aria-label={`${t.common.delete} ${c.course_code}`}
                              className="ml-0.5 p-0.5 rounded"
                            >
                              <Icon name="close" className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <label
                    className="flex items-start gap-2.5 p-3 rounded-[8px] text-[12.5px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-hairline)',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={pedomanConfirmed}
                      onChange={(e) => setPedomanConfirmed(e.target.checked)}
                    />
                    <span>
                      {t.semester.confirmPedomanLabel} (<strong>{activeSemester.name}</strong>).
                    </span>
                  </label>
                </>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-[12.5px] text-left">
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-hairline)', color: 'var(--ink-muted)' }}>
                        <th className="py-2 pr-2 w-8" />
                        <th className="py-2 pr-3">{t.semester.colCode}</th>
                        <th className="py-2 pr-3">{t.semester.colCourse}</th>
                        <th className="py-2 pr-3">{t.semester.colSks}</th>
                        <th className="py-2">{t.semester.colTopics}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rpsPreview.courses.map((c) => {
                        const code = c.course_code.trim().toUpperCase();
                        const checked = selectedSet.has(code);
                        return (
                          <tr key={code} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                            <td className="py-2 pr-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCourseCode(code)}
                                aria-label={c.course_name}
                              />
                            </td>
                            <td className="py-2 pr-3 font-mono-data">{code}</td>
                            <td className="py-2 pr-3 font-medium">{c.course_name}</td>
                            <td className="py-2 pr-3 font-mono-data">{c.sks}</td>
                            <td className="py-2" style={{ color: 'var(--ink-secondary)' }}>
                              {c.rps_topics?.length || 0} minggu
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setRpsPreview(null)}>
                  {t.common.cancel}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={handleSaveRps}
                  disabled={
                    selectedCourses.length === 0 ||
                    (isPedoman && !pedomanConfirmed)
                  }
                >
                  {isPedoman ? t.semester.confirmPedomanBtn : t.semester.saveRps}
                </Button>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Source 2: Academic Calendar */}
      <section className="rounded-[12px] p-5 space-y-4" style={{ border: '1px solid var(--border-hairline)' }}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[21px] font-medium">{t.semester.calTitle}</h2>
            <p className="text-[13px] mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
              {t.semester.calDesc}
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setCalText(SAMPLE_CALENDAR_TEXT)}>
            {t.semester.loadSample}
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4">
            <label
              className="flex flex-col items-center justify-center p-5 rounded-[8px] text-center h-full min-h-[120px]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                border: '1px dashed var(--border-strong)',
              }}
            >
              <Icon name="upload" className="w-5 h-5 mb-2" />
              <span className="text-[13px] font-medium">
                {calFile ? calFile.name : 'PDF, PNG/JPG, TXT, MD'}
              </span>
              <input
                type="file"
                accept=".pdf,.txt,.md,.csv,image/*"
                className="hidden"
                onChange={(e) => setCalFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>
          <div className="lg:col-span-8">
            <TextArea
              id="cal-text"
              rows={5}
              placeholder={locale === 'en' ? 'Or paste academic calendar dates...' : 'Atau tempel daftar tanggal kalender akademik...'}
              value={calText}
              onChange={(e) => setCalText(e.target.value)}
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button variant="primary" onClick={handleExtractCal} disabled={calLoading || (!calFile && !calText.trim())}>
            {calLoading ? t.semester.processing : t.semester.extractCal}
          </Button>
        </div>

        {calPreview && (() => {
          const isMultiCal = Boolean(
            calPreview.requiresSemesterConfirmation &&
              calPreview.semesters &&
              calPreview.semesters.length > 1
          );
          const activeCalOpt =
            calPreview.semesters && calPreview.semesters.length > 0
              ? calPreview.semesters[selectedCalSemIdx] || calPreview.semesters[0]
              : null;
          const displayCal = activeCalOpt ? activeCalOpt.calendar : calPreview.calendar;
          const displayDls = activeCalOpt ? activeCalOpt.deadlines : calPreview.deadlines;

          return (
            <div className="p-4 rounded-[8px] space-y-4" style={{ backgroundColor: 'var(--bg-canvas)' }}>
              {isMultiCal && (
                <div
                  className="p-3.5 rounded-[8px] space-y-1"
                  style={{
                    backgroundColor: 'var(--signal-amber-soft)',
                    color: 'var(--signal-amber)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="text-[13px] font-semibold">{t.semester.calBannerTitle}</div>
                  <p className="text-[12.5px]">{t.semester.calBannerDesc}</p>
                </div>
              )}

              {isMultiCal && calPreview.semesters && (
                <div className="space-y-2">
                  <div className="text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                    {t.semester.calSelectTermLabel}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {calPreview.semesters.map((opt, idx) => {
                      const selected = selectedCalSemIdx === idx;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSelectedCalSemIdx(idx);
                            setCalConfirmed(false);
                          }}
                          aria-pressed={selected}
                          className="p-3 rounded-[8px] text-left transition-colors"
                          style={{
                            backgroundColor: selected ? 'var(--accent-jade-soft)' : 'var(--bg-surface)',
                            border: `1px solid ${selected ? 'var(--accent-jade)' : 'var(--border-hairline)'}`,
                            color: selected ? 'var(--accent-jade-ink)' : 'var(--ink-primary)',
                          }}
                        >
                          <div className="text-[13px] font-semibold">{opt.termLabel}</div>
                          <div className="text-[11.5px] font-mono-data mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                            {opt.calendar.startDate} s.d. {opt.calendar.endDate}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="text-[13px] font-semibold">{displayCal.semesterName}</div>
                <span className="font-mono-data text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                  {displayCal.startDate} s.d. {displayCal.endDate}
                </span>
              </div>

              {(displayCal.utsRange || displayCal.uasRange) && (
                <div className="text-[12.5px] font-mono-data" style={{ color: 'var(--ink-secondary)' }}>
                  {displayCal.utsRange ? `UTS ${displayCal.utsRange.start} - ${displayCal.utsRange.end}` : ''}
                  {displayCal.utsRange && displayCal.uasRange ? ' | ' : ''}
                  {displayCal.uasRange ? `UAS ${displayCal.uasRange.start} - ${displayCal.uasRange.end}` : ''}
                </div>
              )}

              {displayCal.holidays.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[12px] font-medium" style={{ color: 'var(--ink-muted)' }}>
                    {t.semester.calHolidaysLabel} ({displayCal.holidays.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {displayCal.holidays.map((h) => (
                      <Badge key={`${h.date}-${h.endDate || ''}-${h.label}`} tone="amber">
                        {h.endDate && h.endDate !== h.date ? `${h.date} - ${h.endDate}` : h.date}: {h.label}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {displayDls.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[12px] font-medium" style={{ color: 'var(--ink-muted)' }}>
                    {t.semester.calMilestonesLabel} ({displayDls.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {displayDls.slice(0, 12).map((d) => (
                      <Badge key={d.id} tone="neutral">
                        {d.due_date}: {d.title}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {displayCal.notes && (
                <div
                  className="p-3 rounded-[8px] text-[12px] space-y-1"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <div className="font-semibold" style={{ color: 'var(--ink-primary)' }}>
                    {t.semester.calCampusNotes}
                  </div>
                  <p className="whitespace-pre-line">{displayCal.notes}</p>
                </div>
              )}

              {isMultiCal && (
                <label
                  className="flex items-start gap-2.5 p-3 rounded-[8px] text-[12.5px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                    color: 'var(--ink-primary)',
                  }}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={calConfirmed}
                    onChange={(e) => setCalConfirmed(e.target.checked)}
                  />
                  <span>
                    {t.semester.confirmCalLabel} (<strong>{activeSemester.name}</strong>).
                  </span>
                </label>
              )}

              <div className="flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setCalPreview(null)}>
                  {t.common.cancel}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={handleSaveCal}
                  disabled={isMultiCal && !calConfirmed}
                >
                  {t.semester.saveCal}
                </Button>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Source 3: Class Schedule (Say / Type / KRS Image) */}
      <section className="rounded-[12px] p-5 space-y-4" style={{ border: '1px solid var(--border-hairline)' }}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[21px] font-medium">{t.semester.schedTitle}</h2>
            <p className="text-[13px] mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
              {t.semester.schedDesc}
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setSchedText(SAMPLE_SCHEDULE_TEXT)}>
            {t.semester.loadSample}
          </Button>
        </div>

        <TextArea
          id="sched-text"
          rows={4}
          placeholder={t.semester.schedPlaceholder}
          value={schedText}
          onChange={(e) => setSchedText(e.target.value)}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {supportsSpeech && (
              <Button
                size="sm"
                variant={listening ? 'danger' : 'secondary'}
                onClick={handleToggleVoice}
              >
                <Icon name="mic" className="w-4 h-4" />
                <span>{listening ? t.semester.stopVoice : t.semester.startVoice}</span>
              </Button>
            )}
            <label
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[8px] text-[12px] font-medium min-h-[34px]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--ink-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <Icon name="upload" className="w-3.5 h-3.5" />
              <span>{schedImage ? schedImage.name : t.semester.uploadImage}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setSchedImage(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <Button
            variant="primary"
            onClick={handleExtractSchedule}
            disabled={schedLoading || (!schedText.trim() && !schedImage)}
          >
            {schedLoading ? t.semester.processing : t.semester.extractSched}
          </Button>
        </div>

        {schedPreview && (
          <div className="p-4 rounded-[8px] space-y-3" style={{ backgroundColor: 'var(--bg-canvas)' }}>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="text-[13px] font-semibold">{t.semester.reviewHeading}</div>
            </div>
            {schedPreview.conflicts.length > 0 && (
              <div className="p-3 rounded-[8px] text-[12px]" style={{ backgroundColor: 'var(--status-danger-soft)', color: 'var(--status-danger)' }}>
                {schedPreview.conflicts.join(' | ')}
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px] text-left">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-hairline)', color: 'var(--ink-muted)' }}>
                    <th className="py-2 pr-3">Kode</th>
                    <th className="py-2 pr-3">Hari</th>
                    <th className="py-2 pr-3">Jam</th>
                    <th className="py-2">Ruang</th>
                  </tr>
                </thead>
                <tbody>
                  {schedPreview.classes.map((cls) => (
                    <tr key={cls.id} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                      <td className="py-2 pr-3 font-mono-data font-medium">{cls.course_code}</td>
                      <td className="py-2 pr-3">{cls.day}</td>
                      <td className="py-2 pr-3 font-mono-data">{cls.start_time} - {cls.end_time}</td>
                      <td className="py-2" style={{ color: 'var(--ink-secondary)' }}>{cls.room}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setSchedPreview(null)}>{t.common.cancel}</Button>
              <Button size="sm" variant="primary" onClick={handleSaveSchedule}>{t.semester.saveSched}</Button>
            </div>
          </div>
        )}
      </section>

      {/* Saved Documents History */}
      <section className="rounded-[12px] p-5 space-y-3" style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}>
        <h2 className="text-[15px] font-semibold">{t.semester.docsSaved}</h2>
        {activeSemester.data.documents.length === 0 ? (
          <p className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
            {t.semester.emptyDocs}
          </p>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
            {activeSemester.data.documents.map((doc) => (
              <div key={doc.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium truncate">{doc.filename}</div>
                  <div className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>{doc.summary}</div>
                </div>
                <Badge tone="neutral">{doc.doc_type}</Badge>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add / Edit Course Modal */}
      <Modal
        open={courseModalOpen}
        title={editingCourseCode ? t.semester.editCourseTitle : t.semester.addCourseTitle}
        onClose={() => {
          setCourseModalOpen(false);
          setEditingCourseCode(null);
        }}
      >
        <form onSubmit={handleSaveCourse} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="course-code-input"
              label={t.semester.courseCodeLabel}
              placeholder="STAT"
              value={courseCodeInput}
              onChange={(e) => setCourseCodeInput(e.target.value)}
              required
            />
            <SelectField
              id="course-sks-input"
              label={t.semester.courseSksLabel}
              value={courseSksInput}
              onChange={(e) => setCourseSksInput(e.target.value)}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={String(n)}>
                  {n} SKS
                </option>
              ))}
            </SelectField>
          </div>
          <TextField
            id="course-name-input"
            label={t.semester.courseNameLabel}
            placeholder="Statistika Industri"
            value={courseNameInput}
            onChange={(e) => setCourseNameInput(e.target.value)}
            required
          />
          <TextField
            id="course-lecturer-input"
            label={t.semester.courseLecturerLabel}
            placeholder={t.semester.courseLecturerPlaceholder}
            value={courseLecturerInput}
            onChange={(e) => setCourseLecturerInput(e.target.value)}
          />
          <DatePickerField
            id="course-exam-date-input"
            label={t.semester.courseExamDateLabel}
            placeholder={t.semester.courseExamDatePlaceholder}
            value={courseExamDateInput}
            onChange={setCourseExamDateInput}
            holidays={activeSemester.data.calendar?.holidays || []}
            todayIso={activeSemester.today}
          />
          {courseFormErr && (
            <div
              className="p-2.5 rounded-[8px] text-[12px]"
              style={{ backgroundColor: 'var(--status-danger-soft)', color: 'var(--status-danger)' }}
            >
              {courseFormErr}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setCourseModalOpen(false);
                setEditingCourseCode(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary">
              {t.common.save}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delete Linked Course Modal */}
      <Modal
        open={Boolean(deleteCourseTarget)}
        title={t.semester.deleteCourseTitle}
        subtitle={
          deleteCourseTarget
            ? `${deleteCourseTarget.course_code} - ${deleteCourseTarget.course_name}`
            : ''
        }
        onClose={() => setDeleteCourseTarget(null)}
      >
        {deleteCourseTarget && (
          <div className="space-y-4">
            <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
              {t.semester.deleteCourseConfirmDesc} (
              {
                activeSemester.data.schedule.filter(
                  (c) =>
                    c.course_code.trim().toUpperCase() ===
                    deleteCourseTarget.course_code.trim().toUpperCase()
                ).length
              }{' '}
              {locale === 'en' ? 'classes' : 'kelas'})
            </p>
            <label className="flex items-center gap-2 text-[13px] cursor-pointer">
              <input
                type="checkbox"
                checked={deleteLinkedClasses}
                onChange={(e) => setDeleteLinkedClasses(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent-jade)]"
              />
              <span>{t.semester.deleteLinkedClassesLabel}</span>
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setDeleteCourseTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="button" variant="danger" onClick={handleConfirmDeleteCourse}>
                {t.schedule.delete}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
