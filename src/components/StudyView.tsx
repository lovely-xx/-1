import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Brain,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  DailyStudyLog,
  DifficultyOverride,
  StudyChapter,
  StudyDeadline,
  StudySubject,
  StudySubtopic,
} from '../types';
import { formatShortDate, todayStr } from '../utils/date';
import {
  createChapter,
  createSubject,
  createSubtopic,
  deleteChapterCascade,
  deleteSubjectCascade,
  deleteSubtopic,
  updateChapterPriority,
  updateSubtopicDifficulty,
  updateSubtopicNotes,
  updateSubtopicPriority,
} from '../services/workspaceDb';
import {
  getImportanceMetrics,
  getPriorityTier,
  isSubtopicDifficult,
  PRIORITY_TIER_LABELS,
} from '../utils/studyPriority';
import { StudyCalendarPanel } from './StudyCalendarPanel';
import { SubtopicReviewModal } from './SubtopicReviewModal';

interface StudyViewProps {
  uid: string;
  subjects: StudySubject[];
  chapters: StudyChapter[];
  subtopics: StudySubtopic[];
  deadlines: StudyDeadline[];
  todayLog?: DailyStudyLog;
  onStartTimerReview: (subtopic: StudySubtopic) => void;
}

export const StudyView: React.FC<StudyViewProps> = ({
  uid,
  subjects,
  chapters,
  subtopics,
  deadlines,
  todayLog,
  onStartTimerReview,
}) => {
  const today = todayStr();
  const [studyTab, setStudyTab] = useState<'curricula' | 'calendar'>('curricula');
  const [showPriorityControls, setShowPriorityControls] = useState(false);

  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});
  const [expandedChapters, setExpandedChapters] = useState<Record<string, boolean>>({});

  // Creation forms
  const [newSubjectTitle, setNewSubjectTitle] = useState('');
  const [newSubjectCode, setNewSubjectCode] = useState('');
  const [addingChapterFor, setAddingChapterFor] = useState<string | null>(null);
  const [newChapterNumber, setNewChapterNumber] = useState('');
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [newChapterPriority, setNewChapterPriority] = useState(0);
  const [addingSubtopicFor, setAddingSubtopicFor] = useState<{ subjectId: string; chapterId: string } | null>(null);
  const [newSubtopicTitle, setNewSubtopicTitle] = useState('');
  const [newSubtopicNotes, setNewSubtopicNotes] = useState('');
  const [newSubtopicPriority, setNewSubtopicPriority] = useState(0);

  // Inspector & Review Queue
  const [selectedSubtopicId, setSelectedSubtopicId] = useState<string | null>(null);
  const [reviewQueueIds, setReviewQueueIds] = useState<string[] | null>(null);

  const dueSubtopics = useMemo(
    () => subtopics.filter((s) => s.nextReviewDate <= today),
    [subtopics, today]
  );

  const upcomingDeadlinesCount = useMemo(
    () => deadlines.filter((d) => d.dueDate >= today).length,
    [deadlines, today]
  );

  const selectedSubtopic = subtopics.find((s) => s.id === selectedSubtopicId) || null;
  const activeReviewSubtopic =
    reviewQueueIds && reviewQueueIds.length > 0
      ? subtopics.find((s) => s.id === reviewQueueIds[0]) || null
      : null;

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

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectTitle.trim()) return;
    const id = await createSubject(uid, newSubjectTitle, newSubjectCode);
    setExpandedSubjects((prev) => ({ ...prev, [id]: true }));
    setNewSubjectTitle('');
    setNewSubjectCode('');
  };

  const handleAddChapter = async (subjectId: string) => {
    if (!newChapterTitle.trim() && !newChapterNumber.trim()) return;
    const count = chapters.filter((c) => c.subjectId === subjectId).length;
    const id = await createChapter(
      uid,
      subjectId,
      newChapterNumber.trim() || String(count + 1),
      newChapterTitle.trim() || `Chapter ${newChapterNumber.trim() || count + 1}`,
      count,
      newChapterPriority
    );
    setExpandedChapters((prev) => ({ ...prev, [id]: true }));
    setNewChapterNumber('');
    setNewChapterTitle('');
    setNewChapterPriority(0);
    setAddingChapterFor(null);
  };

  const handleAddSubtopic = async () => {
    if (!addingSubtopicFor || !newSubtopicTitle.trim()) return;
    await createSubtopic(
      uid,
      addingSubtopicFor.subjectId,
      addingSubtopicFor.chapterId,
      newSubtopicTitle,
      newSubtopicNotes,
      newSubtopicPriority
    );
    setNewSubtopicTitle('');
    setNewSubtopicNotes('');
    setNewSubtopicPriority(0);
    setAddingSubtopicFor(null);
  };

  const startReview = (ids: string[]) => {
    if (ids.length === 0) return;
    setReviewQueueIds(ids);
  };

  const advanceQueue = () => {
    if (!reviewQueueIds) return;
    const remaining = reviewQueueIds.slice(1);
    setReviewQueueIds(remaining.length > 0 ? remaining : null);
  };

  return (
    <div className="flex h-full min-h-[calc(100vh-4rem)]">
      <div className="flex-1 p-5 md:p-8 max-w-6xl mx-auto w-full space-y-6">
        {/* Top Tab Switch (Curricula | Exam & Revision Calendar) + Optional Priority Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex items-center p-1 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <button
              type="button"
              onClick={() => setStudyTab('curricula')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
              style={
                studyTab === 'curricula'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                  : { color: 'var(--ink-secondary)' }
              }
            >
              <BookOpen className="w-3.5 h-3.5" />
              Curricula
            </button>
            <button
              type="button"
              onClick={() => {
                setStudyTab('calendar');
                setSelectedSubtopicId(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
              style={
                studyTab === 'calendar'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                  : { color: 'var(--ink-secondary)' }
              }
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Exam &amp; Revision Calendar{upcomingDeadlinesCount > 0 ? ` (${upcomingDeadlinesCount})` : ''}
            </button>
          </div>

          {studyTab === 'curricula' && (
            <button
              type="button"
              onClick={() => setShowPriorityControls((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
              style={{
                backgroundColor: showPriorityControls ? 'var(--bg-tint)' : 'var(--bg-surface)',
                borderColor: showPriorityControls ? 'var(--border-strong)' : 'var(--border-hairline)',
                color: showPriorityControls ? 'var(--accent)' : 'var(--ink-secondary)',
              }}
              title="Toggle optional chapter (1-10) and subtopic (1-5) priority pickers"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              {showPriorityControls ? 'Hide Priority Pickers' : 'Set Priorities'}
            </button>
          )}
        </div>

        {studyTab === 'calendar' ? (
          <StudyCalendarPanel
            uid={uid}
            subjects={subjects}
            chapters={chapters}
            subtopics={subtopics}
            deadlines={deadlines}
            onStartReviewQueue={startReview}
            onStartTimerReview={onStartTimerReview}
          />
        ) : (
          <>
        {/* Top Review Banner + Quick Add Subject */}
        <div className="grid md:grid-cols-2 gap-4">
          <div
            className="rounded-xl border p-4 flex items-center justify-between gap-3"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
                Spaced Repetition (SM-2)
              </div>
              <div className="text-lg font-semibold font-mono-tabular mt-0.5">
                {dueSubtopics.length} due today
              </div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                {subtopics.length} total subtopics across {subjects.length} subjects
              </div>
            </div>
            <button
              type="button"
              disabled={dueSubtopics.length === 0}
              onClick={() => startReview(dueSubtopics.map((s) => s.id))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
            >
              <Brain className="w-4 h-4" />
              Review Due
            </button>
          </div>

          <form
            onSubmit={handleAddSubject}
            className="rounded-xl border p-4 flex flex-col justify-between gap-2.5"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div className="text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
              Add Curriculum Subject
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newSubjectCode}
                onChange={(e) => setNewSubjectCode(e.target.value)}
                placeholder="Code"
                className="w-20 px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
              <input
                type="text"
                value={newSubjectTitle}
                onChange={(e) => setNewSubjectTitle(e.target.value)}
                placeholder="Subject title (e.g. Organic Chemistry)"
                className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
              <button
                type="submit"
                disabled={!newSubjectTitle.trim()}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
              >
                Add
              </button>
            </div>
          </form>
        </div>

        {/* Subjects -> Chapters -> Subtopics Tree */}
        {subjects.length === 0 ? (
          <div
            className="rounded-xl border p-10 text-center space-y-2"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <BookOpen className="w-6 h-6 mx-auto" style={{ color: 'var(--accent)' }} />
            <p className="text-sm font-medium">No study subjects yet</p>
            <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              Add your first subject above, then organize chapters (by number &amp; name) and subtopics for adaptive SM-2 review.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {subjects.map((subject) => {
              const isExpanded = expandedSubjects[subject.id] ?? true;
              const subjectChapters = chapters
                .filter((c) => c.subjectId === subject.id)
                .sort((a, b) => a.sortOrder - b.sortOrder);
              const subjectSubtopics = subtopics.filter((s) => s.subjectId === subject.id);
              const subjectDueCount = subjectSubtopics.filter((s) => s.nextReviewDate <= today).length;

              return (
                <div
                  key={subject.id}
                  className="rounded-xl border overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                >
                  {/* Subject Header */}
                  <div
                    className="px-4 py-3 flex items-center justify-between gap-3 border-b"
                    style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-hairline)' }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSubjects((prev) => ({ ...prev, [subject.id]: !isExpanded }))
                      }
                      className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 shrink-0" />
                      )}
                      <span className="text-sm font-semibold truncate">
                        {subject.code ? `${subject.code} · ${subject.title}` : subject.title}
                      </span>
                      <span
                        className="text-xs font-mono-tabular shrink-0"
                        style={{ color: subjectDueCount > 0 ? 'var(--accent)' : 'var(--ink-muted)' }}
                      >
                        · {subjectDueCount} due
                      </span>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {subjectSubtopics.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            startReview(
                              (subjectDueCount > 0
                                ? subjectSubtopics.filter((s) => s.nextReviewDate <= today)
                                : subjectSubtopics
                              ).map((s) => s.id)
                            )
                          }
                          className="px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-hairline)',
                          }}
                        >
                          Practice
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setAddingChapterFor(subject.id);
                          setNewChapterNumber(String(subjectChapters.length + 1));
                          setNewChapterTitle('');
                          setNewChapterPriority(0);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap"
                        style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Chapter
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteSubjectCascade(uid, subject.id)}
                        aria-label="Delete subject"
                        className="p-1.5 rounded-md cursor-pointer opacity-60 hover:opacity-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Add Chapter: Dedicated Number + Name Columns (+ Optional Priority) */}
                  {addingChapterFor === subject.id && (
                    <div
                      className="px-4 py-3 border-b space-y-1.5"
                      style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--bg-canvas)' }}
                    >
                      <div className="grid grid-cols-[90px_1fr_auto] gap-2 text-[10px] uppercase tracking-wider font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                        <span>Ch. #</span>
                        <span>Chapter Name</span>
                        <span className="sr-only">Actions</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={newChapterNumber}
                          onChange={(e) => setNewChapterNumber(e.target.value)}
                          placeholder="e.g. 01"
                          className="w-20 px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                        />
                        <input
                          type="text"
                          autoFocus
                          value={newChapterTitle}
                          onChange={(e) => setNewChapterTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleAddChapter(subject.id);
                            }
                          }}
                          placeholder="Chapter name..."
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                        />
                        {showPriorityControls && (
                          <select
                            value={newChapterPriority}
                            onChange={(e) => setNewChapterPriority(Number(e.target.value))}
                            aria-label="Chapter priority 1 to 10"
                            className="px-2 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none cursor-pointer"
                            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                          >
                            <option value={0}>Priority: Off</option>
                            {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>
                                Priority {n}/10
                              </option>
                            ))}
                          </select>
                        )}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleAddChapter(subject.id)}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                            style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setAddingChapterFor(null)}
                            className="p-1.5 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Chapters */}
                  {isExpanded && (
                    <div className="divide-y" style={{ '--tw-divide-color': 'var(--border-hairline)' } as React.CSSProperties}>
                      {subjectChapters.length === 0 ? (
                        <div className="px-4 py-4 text-xs" style={{ color: 'var(--ink-muted)' }}>
                          No chapters yet. Click &ldquo;+ Chapter&rdquo; to add a chapter number and name.
                        </div>
                      ) : (
                        subjectChapters.map((chapter) => {
                          const chExpanded = expandedChapters[chapter.id] ?? true;
                          const chSubtopics = subtopics.filter((s) => s.chapterId === chapter.id);

                          return (
                            <div key={chapter.id} className="px-4 py-3 space-y-2.5">
                              {/* Dedicated Chapter Number Row + Name Space */}
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedChapters((prev) => ({ ...prev, [chapter.id]: !chExpanded }))
                                  }
                                  className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                                >
                                  {chExpanded ? (
                                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span
                                    className="px-2 py-0.5 rounded-md border text-[11px] font-mono-tabular font-semibold shrink-0 min-w-[54px] text-center"
                                    style={{
                                      backgroundColor: 'var(--bg-tint)',
                                      borderColor: 'var(--border-strong)',
                                      color: 'var(--accent)',
                                    }}
                                  >
                                    Ch. {chapter.chapterNumber || '—'}
                                  </span>
                                  <span className="text-xs font-semibold truncate">{chapter.title}</span>
                                  <span className="text-xs font-mono-tabular shrink-0" style={{ color: 'var(--ink-muted)' }}>
                                    ({chSubtopics.length})
                                    {!showPriorityControls && (chapter.priority || 0) > 0
                                      ? ` · P${chapter.priority}/10`
                                      : ''}
                                  </span>
                                </button>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {showPriorityControls && (
                                    <select
                                      value={chapter.priority || 0}
                                      onChange={(e) =>
                                        void updateChapterPriority(uid, chapter.id, Number(e.target.value))
                                      }
                                      aria-label={`Priority for chapter ${chapter.title}`}
                                      className="px-1.5 py-1 rounded text-[11px] border font-mono-tabular outline-none cursor-pointer"
                                      style={{
                                        backgroundColor: 'var(--bg-canvas)',
                                        borderColor: (chapter.priority || 0) > 0 ? 'var(--border-strong)' : 'var(--border-hairline)',
                                        color: (chapter.priority || 0) > 0 ? 'var(--accent)' : 'var(--ink-muted)',
                                      }}
                                    >
                                      <option value={0}>Prio: —</option>
                                      {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                                        <option key={n} value={n}>
                                          P{n}/10
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAddingSubtopicFor({ subjectId: subject.id, chapterId: chapter.id });
                                      setNewSubtopicPriority(0);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs border cursor-pointer"
                                    style={{ borderColor: 'var(--border-hairline)' }}
                                  >
                                    <Plus className="w-3 h-3" />
                                    Subtopic
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void deleteChapterCascade(uid, chapter.id)}
                                    className="p-1 cursor-pointer opacity-50 hover:opacity-100"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Add Subtopic inline */}
                              {addingSubtopicFor?.chapterId === chapter.id && (
                                <div
                                  className="ml-5 p-3 rounded-lg border space-y-2"
                                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    value={newSubtopicTitle}
                                    onChange={(e) => setNewSubtopicTitle(e.target.value)}
                                    placeholder="Subtopic name..."
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                                  />
                                  <textarea
                                    rows={2}
                                    value={newSubtopicNotes}
                                    onChange={(e) => setNewSubtopicNotes(e.target.value)}
                                    placeholder="Recall notes / key formulas (optional)..."
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none resize-none"
                                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                                  />
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    {showPriorityControls ? (
                                      <select
                                        value={newSubtopicPriority}
                                        onChange={(e) => setNewSubtopicPriority(Number(e.target.value))}
                                        aria-label="Subtopic priority 1 to 5"
                                        className="px-2 py-1 text-xs rounded-lg border font-mono-tabular outline-none cursor-pointer"
                                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                                      >
                                        <option value={0}>Priority: Off</option>
                                        {[5, 4, 3, 2, 1].map((n) => (
                                          <option key={n} value={n}>
                                            Priority {n}/5
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <span />
                                    )}
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setAddingSubtopicFor(null)}
                                        className="px-2.5 py-1 text-xs cursor-pointer"
                                        style={{ color: 'var(--ink-muted)' }}
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleAddSubtopic()}
                                        className="px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                                        style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                                      >
                                        Add Subtopic
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Subtopics List */}
                              {chExpanded && chSubtopics.length > 0 && (
                                <div className="ml-5 space-y-1">
                                  {chSubtopics.map((st) => {
                                    const isDue = st.nextReviewDate <= today;
                                    const stPrio = st.priority || 0;
                                    const difficult = isSubtopicDifficult(st);
                                    return (
                                      <div
                                        key={st.id}
                                        onClick={() => setSelectedSubtopicId(st.id)}
                                        className="px-3 py-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition-colors"
                                        style={{
                                          backgroundColor:
                                            selectedSubtopicId === st.id ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                                          borderColor:
                                            selectedSubtopicId === st.id ? 'var(--accent)' : 'var(--border-hairline)',
                                        }}
                                      >
                                        <div className="min-w-0 flex-1">
                                          <div className="text-xs font-medium truncate">{st.title}</div>
                                          <div
                                            className="text-[11px] font-mono-tabular flex flex-wrap items-center gap-2 mt-0.5"
                                            style={{ color: 'var(--ink-muted)' }}
                                          >
                                            <span style={{ color: isDue ? 'var(--accent)' : 'var(--ink-muted)' }}>
                                              {isDue ? 'Due now' : `Next ${formatShortDate(st.nextReviewDate)}`}
                                            </span>
                                            <span aria-hidden="true">·</span>
                                            <span>EF {st.easeFactor.toFixed(2)}</span>
                                            <span aria-hidden="true">·</span>
                                            <span>{st.intervalDays}d interval</span>
                                            {stPrio > 0 && (
                                              <>
                                                <span aria-hidden="true">·</span>
                                                <span style={{ color: 'var(--accent)' }}>P{stPrio}/5</span>
                                              </>
                                            )}
                                            {(showPriorityControls || stPrio > 0) && difficult && (
                                              <>
                                                <span aria-hidden="true">·</span>
                                                <span style={{ color: 'var(--pink-text)' }}>Difficult</span>
                                              </>
                                            )}
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          {showPriorityControls && (
                                            <select
                                              value={stPrio}
                                              onClick={(e) => e.stopPropagation()}
                                              onChange={(e) => {
                                                e.stopPropagation();
                                                void updateSubtopicPriority(uid, st.id, Number(e.target.value));
                                              }}
                                              aria-label={`Priority for subtopic ${st.title}`}
                                              className="px-1.5 py-1 rounded text-[11px] border font-mono-tabular outline-none cursor-pointer"
                                              style={{
                                                backgroundColor: 'var(--bg-surface)',
                                                borderColor: stPrio > 0 ? 'var(--border-strong)' : 'var(--border-hairline)',
                                                color: stPrio > 0 ? 'var(--accent)' : 'var(--ink-muted)',
                                              }}
                                            >
                                              <option value={0}>—</option>
                                              {[5, 4, 3, 2, 1].map((n) => (
                                                <option key={n} value={n}>
                                                  {n}/5
                                                </option>
                                              ))}
                                            </select>
                                          )}
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              startReview([st.id]);
                                            }}
                                            className="px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer shrink-0"
                                            style={{
                                              backgroundColor: isDue ? 'var(--accent)' : 'var(--bg-surface)',
                                              color: isDue ? 'var(--ink-on-accent)' : 'var(--ink-primary)',
                                              borderColor: isDue ? 'var(--accent)' : 'var(--border-hairline)',
                                            }}
                                          >
                                            Review
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
          </>
        )}
      </div>

      {/* Subtopic Inspector */}
      {selectedSubtopic && studyTab === 'curricula' && (() => {
        const ch = chapterMap.get(selectedSubtopic.chapterId);
        const difficult = isSubtopicDifficult(selectedSubtopic);
        const metrics = getImportanceMetrics(selectedSubtopic, ch);
        const tier = getPriorityTier(difficult, metrics.isMoreImportant);
        const autoDifficult =
          selectedSubtopic.easeFactor < 2.38 ||
          selectedSubtopic.lastRating === 'again' ||
          selectedSubtopic.lastRating === 'hard';

        return (
        <aside
          className="w-full md:w-88 border-l p-5 space-y-4 shrink-0 overflow-y-auto fixed md:static inset-0 z-30"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
              Subtopic Notes &amp; Priority
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const id = selectedSubtopic.id;
                  setSelectedSubtopicId(null);
                  await deleteSubtopic(uid, id);
                }}
                className="p-1.5 cursor-pointer opacity-60 hover:opacity-100"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedSubtopicId(null)}
                className="p-1.5 cursor-pointer opacity-60 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <input
            type="text"
            value={selectedSubtopic.title}
            onChange={(e) =>
              void updateSubtopicNotes(uid, selectedSubtopic.id, e.target.value, selectedSubtopic.notes)
            }
            className="w-full text-sm font-semibold bg-transparent border-b pb-2 outline-none"
            style={{ borderColor: 'var(--border-hairline)' }}
          />

          <div
            className="p-3 rounded-lg border text-xs font-mono-tabular space-y-1"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          >
            <div>Repetitions: {selectedSubtopic.repetitions}</div>
            <div>Ease Factor: {selectedSubtopic.easeFactor.toFixed(2)}</div>
            <div>Interval: {selectedSubtopic.intervalDays} days</div>
            <div>Next Review: {selectedSubtopic.nextReviewDate}</div>
            <div className="pt-1 font-sans" style={{ color: 'var(--accent)' }}>
              Queue Tier {tier}: {PRIORITY_TIER_LABELS[tier]}
            </div>
          </div>

          {/* Optional Importance & Difficulty Controls */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                Priority (1–5)
              </label>
              <select
                value={selectedSubtopic.priority || 0}
                onChange={(e) =>
                  void updateSubtopicPriority(uid, selectedSubtopic.id, Number(e.target.value))
                }
                className="w-full px-2 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none cursor-pointer"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <option value={0}>Unset</option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} / 5{n >= 4 ? ' (High)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                Difficulty
              </label>
              <select
                value={selectedSubtopic.difficultyOverride || 'auto'}
                onChange={(e) =>
                  void updateSubtopicDifficulty(
                    uid,
                    selectedSubtopic.id,
                    e.target.value as DifficultyOverride
                  )
                }
                className="w-full px-2 py-1.5 text-xs rounded-lg border outline-none cursor-pointer"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <option value="auto">Auto ({autoDifficult ? 'Difficult' : 'Easy'})</option>
                <option value="difficult">Difficult</option>
                <option value="easy">Easy</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
              Recall Prompt &amp; Notes
            </label>
            <textarea
              rows={8}
              value={selectedSubtopic.notes}
              onChange={(e) =>
                void updateSubtopicNotes(uid, selectedSubtopic.id, selectedSubtopic.title, e.target.value)
              }
              placeholder="Write key definitions, questions, or mental hooks..."
              className="w-full p-2.5 text-xs rounded-lg border outline-none resize-none leading-relaxed"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            />
          </div>
        </aside>
        );
      })()}

      {/* Redesigned Study Review Modal */}
      {activeReviewSubtopic && (
        <SubtopicReviewModal
          key={activeReviewSubtopic.id}
          uid={uid}
          subtopic={activeReviewSubtopic}
          subject={subjectMap.get(activeReviewSubtopic.subjectId)}
          chapter={chapterMap.get(activeReviewSubtopic.chapterId)}
          todayLog={todayLog}
          queueCount={reviewQueueIds?.length || 1}
          onClose={() => setReviewQueueIds(null)}
          onAdvanceQueue={advanceQueue}
          onStartTimerReview={(st) => {
            setReviewQueueIds(null);
            onStartTimerReview(st);
          }}
        />
      )}
    </div>
  );
};
