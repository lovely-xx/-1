import React, { useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  Clock,
  FastForward,
  History,
  Play,
  X,
} from 'lucide-react';
import {
  DailyStudyLog,
  Sm2Rating,
  StudyChapter,
  StudySubject,
  StudySubtopic,
} from '../types';
import { formatShortDate, todayStr } from '../utils/date';
import { calculateSm2 } from '../utils/sm2';
import {
  createTask,
  reviewSubtopicWithSm2,
  skipSubtopicToTomorrow,
} from '../services/workspaceDb';

interface SubtopicReviewModalProps {
  uid: string;
  subtopic: StudySubtopic;
  subject?: StudySubject;
  chapter?: StudyChapter;
  todayLog?: DailyStudyLog;
  queueCount?: number;
  timerMinutesSpent?: number;
  initialShowRatings?: boolean;
  onClose: () => void;
  onAdvanceQueue: () => void;
  onStartTimerReview: (subtopic: StudySubtopic) => void;
}

const RATING_LABELS: Record<Sm2Rating, string> = {
  again: 'Again',
  hard: 'Hard',
  good: 'Good',
  easy: 'Easy',
};

export const SubtopicReviewModal: React.FC<SubtopicReviewModalProps> = ({
  uid,
  subtopic,
  subject,
  chapter,
  todayLog,
  queueCount = 1,
  timerMinutesSpent = 0,
  initialShowRatings = false,
  onClose,
  onAdvanceQueue,
  onStartTimerReview,
}) => {
  const today = todayStr();
  const [showRatings, setShowRatings] = useState(initialShowRatings);
  const [scheduleMenuOpen, setScheduleMenuOpen] = useState(false);
  const [actionNotice, setActionNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const history = subtopic.reviewHistory || [];

  const handleRate = async (rating: Sm2Rating) => {
    if (busy) return;
    setBusy(true);
    try {
      await reviewSubtopicWithSm2(uid, subtopic, rating, todayLog, timerMinutesSpent);
      onAdvanceQueue();
    } finally {
      setBusy(false);
    }
  };

  const handleSkipToday = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await skipSubtopicToTomorrow(uid, subtopic.id);
      onAdvanceQueue();
    } finally {
      setBusy(false);
    }
  };

  const handleAddToTodayTasks = async () => {
    if (busy) return;
    setScheduleMenuOpen(false);
    setBusy(true);
    try {
      const contextLine = [
        subject ? (subject.code ? `${subject.code} · ${subject.title}` : subject.title) : '',
        chapter
          ? `${chapter.chapterNumber ? `Ch. ${chapter.chapterNumber} · ` : ''}${chapter.title}`
          : '',
      ]
        .filter(Boolean)
        .join(' · ');

      const noteBody = [contextLine, subtopic.notes].filter(Boolean).join('\n\n');

      await createTask(uid, {
        title: `Review: ${subtopic.title}`,
        dueDate: today,
        estimatedMinutes: 30,
        folderId: '',
        notes: noteBody,
        taskDomain: 'study',
        linkedSubjectId: subtopic.subjectId,
        linkedChapterId: subtopic.chapterId,
        linkedSubtopicId: subtopic.id,
      });

      setActionNotice("Added to Today's Tasks (30m).");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        className="max-w-xl w-full rounded-2xl border p-6 space-y-5 max-h-[90vh] overflow-y-auto"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
      >
        {/* Header Breadcrumb */}
        <div className="flex items-center justify-between gap-3 text-xs" style={{ color: 'var(--ink-secondary)' }}>
          <span className="truncate">
            {subject ? (subject.code ? `${subject.code} · ${subject.title}` : subject.title) : 'Study'}
            {chapter && (
              <>
                {' · '}
                {chapter.chapterNumber ? `Ch. ${chapter.chapterNumber} · ` : ''}
                {chapter.title}
              </>
            )}
            {queueCount > 1 && (
              <span className="ml-2 font-mono-tabular" style={{ color: 'var(--accent)' }}>
                ({queueCount} in queue)
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md cursor-pointer opacity-70 hover:opacity-100"
            aria-label="Close review modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Completed Timer Banner */}
        {timerMinutesSpent > 0 && (
          <div
            className="rounded-xl border px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-tint)',
              borderColor: 'var(--border-strong)',
              color: 'var(--accent)',
            }}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Timer completed · {timerMinutesSpent}m synced to your calendar. Rate your recall below to log this review.
            </span>
          </div>
        )}

        {/* Topic Title & Notes Right Below Title */}
        <div className="space-y-3">
          <h3 className="font-serif-editorial text-xl md:text-2xl font-semibold leading-snug">
            {subtopic.title}
          </h3>

          <div
            className="p-4 rounded-xl border text-sm leading-relaxed whitespace-pre-wrap"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: subtopic.notes ? 'var(--ink-primary)' : 'var(--ink-muted)',
            }}
          >
            {subtopic.notes || 'No notes recorded for this topic yet.'}
          </div>
        </div>

        {/* Previous Reviews Record */}
        <div
          className="rounded-xl border p-3.5 space-y-2.5"
          style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--accent)' }}>
              <History className="w-3.5 h-3.5" />
              Previous Reviews
            </span>
            <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              {subtopic.repetitions} reps · EF {subtopic.easeFactor.toFixed(2)} · Next{' '}
              {formatShortDate(subtopic.nextReviewDate)}
            </span>
          </div>

          {history.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              {subtopic.lastReviewedAt
                ? `Last reviewed ${formatShortDate(subtopic.lastReviewedAt.slice(0, 10))}${
                    subtopic.lastRating ? ` · Rated ${RATING_LABELS[subtopic.lastRating]}` : ''
                  } · ${subtopic.intervalDays}d interval`
                : 'No review records logged yet.'}
            </div>
          ) : (
            <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
              {history.map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono-tabular"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span>{formatShortDate(rec.date)}</span>
                    <span style={{ color: 'var(--ink-muted)' }}>{rec.reviewedAt}</span>
                    {rec.minutesSpent && rec.minutesSpent > 0 ? (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded"
                        style={{ backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }}
                      >
                        <Clock className="w-2.5 h-2.5" />
                        {rec.minutesSpent}m
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="px-1.5 py-0.5 rounded capitalize font-semibold"
                      style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--accent)' }}
                    >
                      {rec.rating}
                    </span>
                    <span style={{ color: 'var(--ink-muted)' }}>→ {rec.intervalDays}d</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Inline Action Confirmation */}
        {actionNotice && (
          <div
            className="flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-lg border"
            style={{
              backgroundColor: 'var(--bg-tint)',
              borderColor: 'var(--border-strong)',
              color: 'var(--accent)',
            }}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{actionNotice}</span>
          </div>
        )}

        {/* Primary Action Row */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => onStartTimerReview(subtopic)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
          >
            <Play className="w-3.5 h-3.5" />
            Review now
          </button>

          {/* Dropdown menu with "Review today" */}
          <div className="relative">
            <button
              type="button"
              disabled={busy}
              onClick={() => setScheduleMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--ink-primary)',
              }}
            >
              <span>Schedule</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {scheduleMenuOpen && (
              <div
                className="absolute left-0 bottom-full mb-1.5 w-60 rounded-xl border p-1.5 shadow-xl z-20"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
              >
                <button
                  type="button"
                  onClick={() => void handleAddToTodayTasks()}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-xs cursor-pointer transition-colors hover:opacity-90"
                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--ink-primary)' }}
                >
                  <span className="inline-flex items-center gap-2 font-medium">
                    <CalendarPlus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    Review today
                  </span>
                  <span className="font-mono-tabular text-[10px]" style={{ color: 'var(--accent)' }}>
                    30m · Today
                  </span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSkipToday()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--ink-secondary)',
            }}
          >
            <FastForward className="w-3.5 h-3.5" />
            Skip today
          </button>

          <button
            type="button"
            onClick={() => setShowRatings((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ml-auto"
            style={{
              backgroundColor: showRatings ? 'var(--bg-tint)' : 'var(--bg-canvas)',
              borderColor: showRatings ? 'var(--accent)' : 'var(--border-hairline)',
              color: showRatings ? 'var(--accent)' : 'var(--ink-primary)',
            }}
          >
            Already Reviewed?
          </button>
        </div>

        {/* SM-2 Rating Buttons (revealed after pressing "Already Reviewed?" or after timer finishes) */}
        {showRatings && (
          <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
            <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              How well did you recall this topic?
            </div>
            <div className="grid grid-cols-4 gap-2">
              {(['again', 'hard', 'good', 'easy'] as Sm2Rating[]).map((rating) => {
                const preview = calculateSm2(subtopic, rating, today);
                return (
                  <button
                    key={rating}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRate(rating)}
                    className="py-2.5 px-2 rounded-lg border text-center cursor-pointer transition-colors disabled:opacity-50"
                    style={{
                      backgroundColor: rating === 'good' ? 'var(--accent)' : 'var(--bg-canvas)',
                      color: rating === 'good' ? 'var(--ink-on-accent)' : 'var(--ink-primary)',
                      borderColor: rating === 'good' ? 'var(--accent)' : 'var(--border-hairline)',
                    }}
                  >
                    <div className="text-xs font-semibold capitalize">{rating}</div>
                    <div className="text-[11px] font-mono-tabular opacity-80 mt-0.5">
                      {preview.intervalDays}d
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
