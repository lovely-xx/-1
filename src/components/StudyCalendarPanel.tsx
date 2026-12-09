import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  StudyChapter,
  StudyDeadline,
  StudyDeadlineKind,
  StudySubject,
  StudySubtopic,
} from '../types';
import { diffDays, formatShortDate, getMonthGrid, todayStr } from '../utils/date';
import {
  createStudyDeadline,
  deleteStudyDeadline,
  updateStudyDeadline,
} from '../services/workspaceDb';
import {
  doesDeadlineMatchSubtopic,
  rankSubtopicsForFocus,
} from '../utils/studyPriority';

interface StudyCalendarPanelProps {
  uid: string;
  subjects: StudySubject[];
  chapters: StudyChapter[];
  subtopics: StudySubtopic[];
  deadlines: StudyDeadline[];
  onStartReviewQueue: (subtopicIds: string[]) => void;
  onStartTimerReview: (subtopic: StudySubtopic) => void;
}

export const StudyCalendarPanel: React.FC<StudyCalendarPanelProps> = ({
  uid,
  subjects,
  chapters,
  subtopics,
  deadlines,
  onStartReviewQueue,
  onStartTimerReview,
}) => {
  const today = todayStr();
  const initialDate = new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedDate, setSelectedDate] = useState(today);

  // Toggleable SM-2 Revision Schedule Overlay & Per-Subject Filter
  const [showSm2Plans, setShowSm2Plans] = useState(false);
  const [hiddenSm2SubjectIds, setHiddenSm2SubjectIds] = useState<string[]>([]);

  // Add / Edit Exam or Assignment Form
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [kind, setKind] = useState<StudyDeadlineKind>('exam');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(today);
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || '');
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const subjectMap = useMemo(() => {
    const m = new Map<string, StudySubject>();
    subjects.forEach((s) => m.set(s.id, s));
    return m;
  }, [subjects]);

  const chapterMap = useMemo(() => {
    const m = new Map<string, StudyChapter>();
    chapters.forEach((c) => m.set(c.id, c));
    return m;
  }, [chapters]);

  const formChapters = useMemo(
    () =>
      chapters
        .filter((c) => c.subjectId === subjectId)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [chapters, subjectId]
  );

  const visibleSm2Subjects = useMemo(() => {
    const hidden = new Set(hiddenSm2SubjectIds);
    return new Set(subjects.map((s) => s.id).filter((id) => !hidden.has(id)));
  }, [subjects, hiddenSm2SubjectIds]);

  const toggleSm2Subject = (sid: string) => {
    setHiddenSm2SubjectIds((prev) =>
      prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]
    );
  };

  const monthCells = useMemo(() => getMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  // Map deadlines by YYYY-MM-DD
  const deadlinesByDate = useMemo(() => {
    const map = new Map<string, StudyDeadline[]>();
    deadlines.forEach((dl) => {
      const list = map.get(dl.dueDate) || [];
      list.push(dl);
      map.set(dl.dueDate, list);
    });
    return map;
  }, [deadlines]);

  // Map SM-2 scheduled subtopics by nextReviewDate (filtered by visible subjects)
  const sm2ByDate = useMemo(() => {
    const map = new Map<string, StudySubtopic[]>();
    if (!showSm2Plans) return map;
    subtopics.forEach((st) => {
      if (!visibleSm2Subjects.has(st.subjectId)) return;
      const list = map.get(st.nextReviewDate) || [];
      list.push(st);
      map.set(st.nextReviewDate, list);
    });
    return map;
  }, [subtopics, showSm2Plans, visibleSm2Subjects]);

  const upcomingDeadlines = useMemo(
    () =>
      deadlines
        .filter((d) => d.dueDate >= today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [deadlines, today]
  );

  const selectedDayDeadlines = useMemo(
    () => deadlinesByDate.get(selectedDate) || [],
    [deadlinesByDate, selectedDate]
  );

  const selectedDaySm2Ranked = useMemo(() => {
    const dayItems = sm2ByDate.get(selectedDate) || [];
    if (dayItems.length === 0) return [];
    return rankSubtopicsForFocus({
      subtopics: dayItems,
      chapters,
      deadlines,
      refToday: today,
    });
  }, [sm2ByDate, selectedDate, chapters, deadlines, today]);

  const openCreateForm = (prefillDate?: string) => {
    setEditingId(null);
    setKind('exam');
    setTitle('');
    setDueDate(prefillDate && prefillDate >= today ? prefillDate : today);
    setSubjectId(subjects[0]?.id || '');
    setSelectedChapterIds([]);
    setNotes('');
    setShowForm(true);
  };

  const openEditForm = (dl: StudyDeadline) => {
    setEditingId(dl.id);
    setKind(dl.kind);
    setTitle(dl.title);
    setDueDate(dl.dueDate);
    setSubjectId(dl.subjectId);
    setSelectedChapterIds(dl.chapterIds || []);
    setNotes(dl.notes || '');
    setShowForm(true);
  };

  const toggleChapterSelection = (chapId: string) => {
    setSelectedChapterIds((prev) =>
      prev.includes(chapId) ? prev.filter((id) => id !== chapId) : [...prev, chapId]
    );
  };

  const handleSaveDeadline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueDate || !subjectId || saving) return;
    setSaving(true);
    try {
      if (editingId) {
        await updateStudyDeadline(uid, editingId, {
          kind,
          title,
          dueDate,
          subjectId,
          chapterIds: selectedChapterIds,
          notes,
        });
      } else {
        await createStudyDeadline(uid, {
          kind,
          title,
          dueDate,
          subjectId,
          chapterIds: selectedChapterIds,
          notes,
        });
      }
      setShowForm(false);
      setEditingId(null);
      setSelectedDate(dueDate);
    } finally {
      setSaving(false);
    }
  };

  const launchExamQueue = (dl: StudyDeadline) => {
    const ranked = rankSubtopicsForFocus({
      subtopics,
      chapters,
      deadlines,
      refToday: today,
      scopeDeadline: dl,
    });
    if (ranked.length > 0) {
      onStartReviewQueue(ranked.map((r) => r.subtopic.id));
    }
  };

  const launchExamTopTimer = (dl: StudyDeadline) => {
    const ranked = rankSubtopicsForFocus({
      subtopics,
      chapters,
      deadlines,
      refToday: today,
      scopeDeadline: dl,
    });
    if (ranked.length > 0) {
      onStartTimerReview(ranked[0].subtopic);
    }
  };

  const formatChapterScope = (dl: StudyDeadline): string => {
    if (!dl.chapterIds || dl.chapterIds.length === 0) return 'All chapters';
    const names = dl.chapterIds
      .map((cid) => chapterMap.get(cid))
      .filter((c): c is StudyChapter => Boolean(c))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => `Ch. ${c.chapterNumber || c.title}`);
    return names.length > 0 ? names.join(', ') : 'All chapters';
  };

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const monthExamsCount = deadlines.filter(
    (d) => d.dueDate.startsWith(monthPrefix) && d.kind === 'exam'
  ).length;
  const monthAssignmentsCount = deadlines.filter(
    (d) => d.dueDate.startsWith(monthPrefix) && d.kind === 'assignment'
  ).length;

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* Left 8 Columns: Calendar + Clutter-Free SM-2 Subject Toggles */}
      <div className="lg:col-span-8 space-y-4">
        <div
          className="rounded-xl border p-4 md:p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          {/* Calendar Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">{monthLabel}</h2>
              <p className="text-xs font-mono-tabular mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                {monthExamsCount} exams · {monthAssignmentsCount} assignments this month
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSm2Plans((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: showSm2Plans ? 'var(--bg-tint)' : 'var(--bg-canvas)',
                  borderColor: showSm2Plans ? 'var(--border-strong)' : 'var(--border-hairline)',
                  color: showSm2Plans ? 'var(--accent)' : 'var(--ink-secondary)',
                }}
              >
                {showSm2Plans ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                {showSm2Plans ? 'SM-2 Plans On' : 'Show SM-2 Plans'}
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)' }}
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    setViewYear(d.getFullYear());
                    setViewMonth(d.getMonth());
                    setSelectedDate(today);
                  }}
                  className="px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)' }}
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Per-Subject SM-2 Overlay Filter Strip (only visible when SM-2 toggle is ON) */}
          {showSm2Plans && subjects.length > 0 && (
            <div
              className="p-2.5 rounded-lg border flex flex-wrap items-center gap-2 text-xs"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            >
              <span className="text-[11px] font-medium" style={{ color: 'var(--ink-muted)' }}>
                SM-2 Subjects:
              </span>
              <button
                type="button"
                onClick={() =>
                  setHiddenSm2SubjectIds((prev) =>
                    prev.length === 0 ? subjects.map((s) => s.id) : []
                  )
                }
                className="px-2 py-0.5 rounded border text-[11px] font-medium cursor-pointer"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--ink-secondary)',
                }}
              >
                {hiddenSm2SubjectIds.length === 0 ? 'Hide All' : 'Show All'}
              </button>
              {subjects.map((sub) => {
                const active = visibleSm2Subjects.has(sub.id);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => toggleSm2Subject(sub.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--bg-tint)',
                            borderColor: 'var(--border-strong)',
                            color: 'var(--accent)',
                          }
                        : {
                            backgroundColor: 'transparent',
                            borderColor: 'var(--border-hairline)',
                            color: 'var(--ink-muted)',
                          }
                    }
                  >
                    {sub.code || sub.title}
                  </button>
                );
              })}
            </div>
          )}

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium" style={{ color: 'var(--ink-muted)' }}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          {/* Day Cells */}
          <div className="grid grid-cols-7 gap-1.5">
            {monthCells.map((cell) => {
              const dayDeadlines = deadlinesByDate.get(cell.dateStr) || [];
              const daySm2 = sm2ByDate.get(cell.dateStr) || [];
              const hasExam = dayDeadlines.some((d) => d.kind === 'exam');
              const hasAssignment = dayDeadlines.some((d) => d.kind === 'assignment');
              const isSelected = selectedDate === cell.dateStr;
              const isToday = cell.dateStr === today;

              let cellBg = 'var(--bg-canvas)';
              let cellBorder = 'var(--border-hairline)';
              let cellColor = 'var(--ink-primary)';

              if (hasExam) {
                cellBg = 'var(--pink-bg)';
                cellBorder = 'var(--pink-border)';
              } else if (hasAssignment || daySm2.length > 0) {
                cellBg = 'var(--bg-subtle)';
              }

              if (isSelected) {
                cellBg = 'var(--accent)';
                cellBorder = 'var(--accent)';
                cellColor = 'var(--ink-on-accent)';
              } else if (isToday) {
                cellBorder = 'var(--accent)';
              }

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr)}
                  className={`min-h-[82px] p-2 rounded-xl border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                    cell.inMonth ? '' : 'opacity-35'
                  }`}
                  style={{
                    backgroundColor: cellBg,
                    color: cellColor,
                    borderColor: cellBorder,
                  }}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="text-xs font-mono-tabular font-semibold">{cell.dayNum}</span>
                    {dayDeadlines.length > 0 && (
                      <span
                        className="text-[10px] font-mono-tabular"
                        style={{
                          color: isSelected
                            ? 'var(--ink-on-accent)'
                            : hasExam
                            ? 'var(--pink-text)'
                            : 'var(--accent)',
                        }}
                      >
                        {hasExam ? 'Exam' : 'Due'}
                      </span>
                    )}
                  </div>

                  <div className="space-y-0.5 text-[10px] leading-tight overflow-hidden">
                    {dayDeadlines.slice(0, 2).map((dl) => {
                      const sub = subjectMap.get(dl.subjectId);
                      return (
                        <div key={dl.id} className="truncate font-medium">
                          {sub?.code ? `${sub.code}: ` : ''}
                          {dl.title}
                        </div>
                      );
                    })}
                    {dayDeadlines.length > 2 && (
                      <div className="opacity-75 font-mono-tabular">
                        +{dayDeadlines.length - 2} more
                      </div>
                    )}
                    {showSm2Plans && daySm2.length > 0 && (
                      <div
                        className="font-mono-tabular truncate"
                        style={{
                          color: isSelected ? 'var(--ink-on-accent)' : 'var(--accent)',
                        }}
                      >
                        {daySm2.length} SM-2
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date Detail Panel */}
        <div
          className="rounded-xl border p-4 md:p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                Schedule for {formatShortDate(selectedDate)}
              </h3>
              <p className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                {selectedDate}
              </p>
            </div>
            {subjects.length > 0 && (
              <button
                type="button"
                onClick={() => openCreateForm(selectedDate)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--accent)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                Add Exam / Assignment Here
              </button>
            )}
          </div>

          {selectedDayDeadlines.length === 0 && selectedDaySm2Ranked.length === 0 ? (
            <p className="text-xs py-1" style={{ color: 'var(--ink-muted)' }}>
              {showSm2Plans
                ? 'No exams, assignment due dates, or SM-2 revisions on this day.'
                : 'No exams or assignments on this day. Toggle "Show SM-2 Plans" above to view spaced-repetition schedules.'}
            </p>
          ) : (
            <div className="space-y-4">
              {selectedDayDeadlines.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
                    Exams &amp; Assignment Due Dates
                  </div>
                  {selectedDayDeadlines.map((dl) => {
                    const sub = subjectMap.get(dl.subjectId);
                    const matchingCount = subtopics.filter((st) => doesDeadlineMatchSubtopic(dl, st)).length;
                    return (
                      <div
                        key={dl.id}
                        className="p-3 rounded-lg border flex flex-wrap items-center justify-between gap-3"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: dl.kind === 'exam' ? 'var(--pink-border)' : 'var(--border-hairline)',
                        }}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2 text-xs font-semibold">
                            {dl.kind === 'exam' ? (
                              <GraduationCap className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--pink-text)' }} />
                            ) : (
                              <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                            )}
                            <span className="truncate">{dl.title}</span>
                          </div>
                          <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                            {dl.kind === 'exam' ? 'Exam' : 'Assignment'} ·{' '}
                            {sub ? (sub.code ? `${sub.code} · ${sub.title}` : sub.title) : 'Subject'} ·{' '}
                            {formatChapterScope(dl)}
                          </div>
                          {dl.notes && (
                            <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                              {dl.notes}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {matchingCount > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => launchExamQueue(dl)}
                                className="px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer"
                                style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                              >
                                Review ({matchingCount})
                              </button>
                              <button
                                type="button"
                                onClick={() => launchExamTopTimer(dl)}
                                title="Focus top-priority topic in Timer"
                                className="p-1.5 rounded border cursor-pointer"
                                style={{ borderColor: 'var(--border-hairline)', color: 'var(--accent)' }}
                              >
                                <Play className="w-3 h-3" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditForm(dl)}
                            aria-label="Edit deadline"
                            className="p-1.5 cursor-pointer opacity-65 hover:opacity-100"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteStudyDeadline(uid, dl.id)}
                            aria-label="Delete deadline"
                            className="p-1.5 cursor-pointer opacity-65 hover:opacity-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedDaySm2Ranked.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
                      SM-2 Revision Plan ({selectedDaySm2Ranked.length}) · Ranked by Priority Matrix
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onStartReviewQueue(selectedDaySm2Ranked.map((r) => r.subtopic.id))
                      }
                      className="text-[11px] font-semibold underline cursor-pointer"
                      style={{ color: 'var(--accent)' }}
                    >
                      Practice All
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {selectedDaySm2Ranked.map((item) => {
                      const sub = subjectMap.get(item.subtopic.subjectId);
                      return (
                        <div
                          key={item.subtopic.id}
                          className="px-3 py-2 rounded-lg border flex items-center justify-between gap-2"
                          style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium truncate">{item.subtopic.title}</div>
                            <div className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--ink-muted)' }}>
                              <span className="font-sans">
                                {sub ? sub.code || sub.title : 'Subject'}
                                {item.chapter ? ` · Ch. ${item.chapter.chapterNumber || item.chapter.title}` : ''}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span style={{ color: item.tier <= 2 ? 'var(--accent)' : 'var(--ink-secondary)' }}>
                                {item.tierLabel}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onStartTimerReview(item.subtopic)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium cursor-pointer shrink-0"
                            style={{ borderColor: 'var(--border-hairline)', color: 'var(--accent)' }}
                          >
                            <Play className="w-3 h-3" />
                            Timer
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right 4 Columns: Add Exam/Assignment Form + Upcoming Deadlines */}
      <aside className="lg:col-span-4 space-y-4">
        <div
          className="rounded-xl border p-4 space-y-3"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
              <CalendarDays className="w-4 h-4" />
              Exams &amp; Assignments
            </h3>
            {subjects.length > 0 && (
              <button
                type="button"
                onClick={() => (showForm ? setShowForm(false) : openCreateForm())}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
              >
                {showForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                {showForm ? 'Close' : 'Add Date'}
              </button>
            )}
          </div>

          {subjects.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              Add at least one study subject in the Curricula tab before scheduling exam or assignment dates.
            </p>
          ) : showForm ? (
            <form onSubmit={handleSaveDeadline} className="space-y-3 pt-1 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
              <div
                className="grid grid-cols-2 gap-1 p-1 rounded-lg border"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                {(['exam', 'assignment'] as StudyDeadlineKind[]).map((k) => {
                  const active = kind === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKind(k)}
                      className="py-1 rounded text-xs font-semibold cursor-pointer"
                      style={
                        active
                          ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                          : { color: 'var(--ink-secondary)' }
                      }
                    >
                      {k === 'exam' ? 'Exam' : 'Assignment'}
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={kind === 'exam' ? 'e.g. Midterm Exam, Final Paper...' : 'e.g. Lab Report 2, Essay Draft...'}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  />
                </div>
                <div>
                  <label className="block text-[11px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                    Subject
                  </label>
                  <select
                    value={subjectId}
                    onChange={(e) => {
                      setSubjectId(e.target.value);
                      setSelectedChapterIds([]);
                    }}
                    className="w-full px-2 py-1.5 text-xs rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code ? `${s.code} · ${s.title}` : s.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Specific Chapters Picker (Subject + Chapters only, no subtopics) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  <span>Chapters covered</span>
                  <button
                    type="button"
                    onClick={() => setSelectedChapterIds([])}
                    className="underline cursor-pointer"
                    style={{ color: selectedChapterIds.length === 0 ? 'var(--accent)' : 'var(--ink-muted)' }}
                  >
                    All chapters
                  </button>
                </div>
                {formChapters.length === 0 ? (
                  <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    No chapters added for this subject yet (applies to whole subject).
                  </p>
                ) : (
                  <div
                    className="max-h-36 overflow-y-auto rounded-lg border p-2 space-y-1"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  >
                    {formChapters.map((ch) => {
                      const checked = selectedChapterIds.includes(ch.id);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => toggleChapterSelection(ch.id)}
                          className="w-full flex items-center gap-2 px-1.5 py-1 rounded text-left text-xs cursor-pointer"
                        >
                          <span
                            className="w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0"
                            style={{
                              borderColor: checked ? 'var(--accent)' : 'var(--border-strong)',
                              backgroundColor: checked ? 'var(--accent)' : 'transparent',
                              color: 'var(--ink-on-accent)',
                            }}
                          >
                            {checked && <Check className="w-2.5 h-2.5" />}
                          </span>
                          <span className="truncate">
                            Ch. {ch.chapterNumber || '—'} · {ch.title}
                          </span>
                        </button>
                      );
                    })}
                    {selectedChapterIds.length === 0 && (
                      <div className="text-[10px] pt-1" style={{ color: 'var(--ink-muted)' }}>
                        Leave unchecked to cover all chapters in this subject.
                      </div>
                    )}
                  </div>
                )}
              </div>

              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Syllabus, room, weight, or submission notes (optional)..."
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none resize-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-2.5 py-1.5 text-xs cursor-pointer"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!title.trim() || !dueDate || !subjectId || saving}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                >
                  {editingId ? 'Save Changes' : 'Save Date'}
                </button>
              </div>
            </form>
          ) : null}

          {/* Upcoming Chronological List */}
          {upcomingDeadlines.length === 0 ? (
            <div className="py-4 text-center space-y-1">
              <BookOpen className="w-5 h-5 mx-auto opacity-60" style={{ color: 'var(--accent)' }} />
              <p className="text-xs font-medium">No upcoming exams or assignments</p>
              <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                Add future exam dates to prioritize difficult and important topics in your Timer suggestions.
              </p>
            </div>
          ) : (
            <div className="divide-y" style={{ '--tw-divide-color': 'var(--border-hairline)' } as React.CSSProperties}>
              {upcomingDeadlines.map((dl) => {
                const sub = subjectMap.get(dl.subjectId);
                const daysLeft = diffDays(today, dl.dueDate);
                const countdown =
                  daysLeft === 0 ? 'Today' : daysLeft === 1 ? 'Tomorrow' : `In ${daysLeft}d`;
                const matchingCount = subtopics.filter((st) => doesDeadlineMatchSubtopic(dl, st)).length;

                return (
                  <div key={dl.id} className="py-3 first:pt-1 last:pb-1 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(dl.dueDate);
                          const [y, m] = dl.dueDate.split('-').map(Number);
                          setViewYear(y);
                          setViewMonth(m - 1);
                        }}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="text-xs font-semibold truncate">{dl.title}</div>
                        <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                          {dl.kind === 'exam' ? 'Exam' : 'Assignment'} ·{' '}
                          {sub ? sub.code || sub.title : 'Subject'} · {formatChapterScope(dl)}
                        </div>
                      </button>
                      <span
                        className="text-[11px] font-mono-tabular font-semibold shrink-0 flex items-center gap-1"
                        style={{ color: daysLeft <= 7 ? 'var(--pink-text)' : 'var(--accent)' }}
                      >
                        <Clock className="w-3 h-3" />
                        {countdown}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                        {formatShortDate(dl.dueDate)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {matchingCount > 0 && (
                          <button
                            type="button"
                            onClick={() => launchExamQueue(dl)}
                            className="underline font-medium cursor-pointer"
                            style={{ color: 'var(--accent)' }}
                          >
                            4-Tier Prep ({matchingCount})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditForm(dl)}
                          aria-label="Edit deadline"
                          className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteStudyDeadline(uid, dl.id)}
                          aria-label="Delete deadline"
                          className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
