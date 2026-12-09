import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Droplets,
  Film,
  Moon,
  Music,
  Quote,
  RefreshCw,
  Star,
  Tv,
} from 'lucide-react';
import { DailyStudyLog, DutyLog, JournalEntry, MediaItem, NavView, StudySubject } from '../types';
import { getNormalizedCheckIns } from '../services/workspaceDb';
import { formatShortDate, getMonthGrid, hashDateSeed, todayStr } from '../utils/date';

interface CalendarViewProps {
  studyLogs: DailyStudyLog[];
  subjects: StudySubject[];
  journalEntries: JournalEntry[];
  dutyLogs: DutyLog[];
  mediaItems: MediaItem[];
  onNavigate: (view: NavView) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  studyLogs,
  subjects,
  journalEntries,
  dutyLogs,
  mediaItems,
  onNavigate,
}) => {
  const today = todayStr();
  const initialDate = new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedDate, setSelectedDate] = useState(today);
  const [manualOffset, setManualOffset] = useState(0);

  const logMap = useMemo(() => {
    const m = new Map<string, DailyStudyLog>();
    studyLogs.forEach((l) => m.set(l.date, l));
    return m;
  }, [studyLogs]);

  const subjectMap = useMemo(() => {
    const m = new Map<string, StudySubject>();
    subjects.forEach((s) => m.set(s.id, s));
    return m;
  }, [subjects]);

  const journalMap = useMemo(() => {
    const m = new Map<string, JournalEntry>();
    journalEntries.forEach((j) => m.set(j.date, j));
    return m;
  }, [journalEntries]);

  const dutyMap = useMemo(() => {
    const m = new Map<string, DutyLog>();
    dutyLogs.forEach((d) => m.set(d.date, d));
    return m;
  }, [dutyLogs]);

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

  // Monthly summary stats
  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const monthLogs = studyLogs.filter((l) => l.date.startsWith(monthPrefix));
  const activeStudyDays = monthLogs.filter((l) => l.subjectIds.length > 0 || l.focusMinutes > 0).length;
  const totalFocusMinsMonth = monthLogs.reduce((acc, l) => acc + (l.focusMinutes || 0), 0);

  const selectedLog = logMap.get(selectedDate);
  const selectedJournal = journalMap.get(selectedDate);
  const selectedDuty = dutyMap.get(selectedDate);

  // Daily refreshing Book / Movie Takeaway card (deterministic per YYYY-MM-DD)
  const wisdomPool = useMemo(
    () => mediaItems.filter((m) => m.lessonsLearned.trim().length > 0 || m.review.trim().length > 0),
    [mediaItems]
  );
  const dailyWisdom = useMemo(() => {
    if (wisdomPool.length === 0) return null;
    const baseIdx = hashDateSeed(today);
    return wisdomPool[(baseIdx + manualOffset) % wisdomPool.length];
  }, [wisdomPool, today, manualOffset]);

  return (
    <div className="max-w-6xl mx-auto p-5 md:p-8 grid lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Monthly Calendar + Selected Day Breakdown */}
      <div className="lg:col-span-8 space-y-5">
        <div
          className="rounded-2xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">{monthLabel}</h2>
              <p className="text-xs font-mono-tabular mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                {activeStudyDays} active days · {totalFocusMinsMonth}m focus logged
              </p>
            </div>

            {/* Full-Year + Month Navigation */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewYear((y) => y - 1)}
                className="p-2 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--border-hairline)' }}
                title="Previous year"
                aria-label="Previous year"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-2 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--border-hairline)' }}
                title="Previous month"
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
                className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-2 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--border-hairline)' }}
                title="Next month"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewYear((y) => y + 1)}
                className="p-2 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--border-hairline)' }}
                title="Next year"
                aria-label="Next year"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>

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
              const log = logMap.get(cell.dateStr);
              const journal = journalMap.get(cell.dateStr);
              const duty = dutyMap.get(cell.dateStr);
              const subjCount = log?.subjectIds?.length || 0;
              const focusMins = log?.focusMinutes || 0;
              const isPeriod = Boolean(duty?.isPeriodDay);
              const isSelected = selectedDate === cell.dateStr;
              const isToday = cell.dateStr === today;

              let cellBg = 'var(--bg-canvas)';
              let cellBorder = 'var(--border-hairline)';
              let cellColor = 'var(--ink-primary)';

              if (isPeriod) {
                cellBg = 'var(--pink-bg)';
                cellBorder = 'var(--pink-border)';
                cellColor = 'var(--pink-text)';
              } else if (subjCount >= 3) {
                cellBg = 'var(--bg-tint)';
              } else if (subjCount > 0 || focusMins > 0) {
                cellBg = 'var(--bg-subtle)';
              }

              if (isSelected) {
                cellBg = 'var(--accent)';
                cellBorder = 'var(--accent)';
                cellColor = 'var(--ink-on-accent)';
              } else if (isToday && !isPeriod) {
                cellBorder = 'var(--accent)';
              }

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr)}
                  className={`min-h-[76px] p-2 rounded-xl border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                    cell.inMonth ? '' : 'opacity-35'
                  }`}
                  style={{
                    backgroundColor: cellBg,
                    color: cellColor,
                    borderColor: cellBorder,
                  }}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="text-xs font-mono-tabular font-medium">{cell.dayNum}</span>
                    {journal?.moodEmoji ? (
                      <span className="text-sm leading-none" title={journal.moodLabel}>
                        {journal.moodEmoji}
                      </span>
                    ) : isPeriod ? (
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: isSelected ? 'var(--ink-on-accent)' : 'var(--pink-text)' }}
                        title="Period day"
                      />
                    ) : null}
                  </div>

                  <div className="space-y-0.5 font-mono-tabular text-[10px]">
                    {subjCount > 0 && (
                      <div className="font-semibold leading-tight">
                        {subjCount} subj
                      </div>
                    )}
                    {focusMins > 0 && (
                      <div className="opacity-80 leading-tight">{focusMins}m</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Details */}
        <div
          className="rounded-2xl border p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              Activity on {formatShortDate(selectedDate)}
            </h3>
            <span className="text-xs font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
              {selectedDate}
            </span>
          </div>

          {!selectedLog && !selectedJournal && !selectedDuty ? (
            <p className="text-xs py-2" style={{ color: 'var(--ink-muted)' }}>
              No study reviews, focus sessions, duties, or mood entries recorded on this day.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {/* Duties summary (Period / Quran / Fasting) */}
              {selectedDuty && (selectedDuty.isPeriodDay || selectedDuty.quranRead || selectedDuty.fasted) && (
                <div className="flex flex-wrap gap-2">
                  {selectedDuty.isPeriodDay && (
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium"
                      style={{
                        backgroundColor: 'var(--pink-bg)',
                        borderColor: 'var(--pink-border)',
                        color: 'var(--pink-text)',
                      }}
                    >
                      <Droplets className="w-3.5 h-3.5" />
                      Period / Excused Day
                    </span>
                  )}
                  {selectedDuty.quranRead && (
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium"
                      style={{ backgroundColor: 'var(--bg-tint)', borderColor: 'var(--border-strong)', color: 'var(--accent)' }}
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Qur&rsquo;an Read{selectedDuty.quranMinutes > 0 ? ` · ${selectedDuty.quranMinutes}m` : ''}
                    </span>
                  )}
                  {selectedDuty.fasted && (
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium"
                      style={{ backgroundColor: 'var(--bg-tint)', borderColor: 'var(--border-strong)', color: 'var(--accent)' }}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      Fasted{selectedDuty.fastNote ? ` (${selectedDuty.fastNote})` : ''}
                    </span>
                  )}
                </div>
              )}

              {selectedLog && selectedLog.subjectIds.length > 0 && (
                <div>
                  <div className="font-medium mb-1" style={{ color: 'var(--ink-secondary)' }}>
                    Subjects Studied ({selectedLog.subjectIds.length} · {selectedLog.reviewCount} reviews)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedLog.subjectIds.map((id) => {
                      const s = subjectMap.get(id);
                      return (
                        <span
                          key={id}
                          className="px-2.5 py-1 rounded-md border font-medium"
                          style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-hairline)' }}
                        >
                          {s ? (s.code ? `${s.code} · ${s.title}` : s.title) : 'Removed subject'}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedLog && selectedLog.focusSessions && selectedLog.focusSessions.length > 0 && (
                <div>
                  <div className="font-medium mb-1" style={{ color: 'var(--ink-secondary)' }}>
                    Focus Timer Sessions ({selectedLog.focusMinutes}m total)
                  </div>
                  <div className="space-y-1">
                    {selectedLog.focusSessions.map((ses) => (
                      <div
                        key={ses.id}
                        className="flex items-center justify-between px-3 py-1.5 rounded-lg border"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      >
                        <span>
                          {ses.label} · <span className="capitalize">{ses.mode}</span>
                        </span>
                        <span className="font-mono-tabular" style={{ color: 'var(--ink-secondary)' }}>
                          {ses.minutes}m · {ses.loggedAt}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedJournal && (() => {
                const dayCheckIns = getNormalizedCheckIns(selectedJournal);
                if (dayCheckIns.length === 0 && !selectedJournal.dailyGoal) return null;
                return (
                  <div
                    className="p-3 rounded-lg border space-y-2"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  >
                    {selectedJournal.dailyGoal && (
                      <div className="text-[11px]" style={{ color: 'var(--accent)' }}>
                        Intention: {selectedJournal.dailyGoal}
                      </div>
                    )}
                    {dayCheckIns.map((chk) => (
                      <div key={chk.id} className="space-y-0.5">
                        <div className="font-medium flex items-center gap-1.5">
                          <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                            {chk.timeLabel}
                          </span>
                          {chk.moodEmoji && <span className="text-sm">{chk.moodEmoji}</span>}
                          <span>{chk.moodLabel}</span>
                        </div>
                        {chk.gratitude && (
                          <p style={{ color: 'var(--ink-secondary)' }}>
                            Gratitude: {chk.gratitude}
                          </p>
                        )}
                        {chk.spotifyUrl && (
                          <a
                            href={chk.spotifyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] underline"
                            style={{ color: 'var(--accent)' }}
                          >
                            <Music className="w-3 h-3" />
                            Spotify Mood Song
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Daily Refreshing Book & Movie Lesson Quote */}
      <aside className="lg:col-span-4 space-y-4">
        <div
          className="rounded-2xl border p-6 space-y-5"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
              <Quote className="w-4 h-4" />
              Daily Memory Refresh
            </div>
            {wisdomPool.length > 1 && (
              <button
                type="button"
                onClick={() => setManualOffset((n) => n + 1)}
                title="Preview another reflection"
                className="p-1.5 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-muted)' }}
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!dailyWisdom ? (
            <div className="space-y-3 py-4">
              <p className="font-serif-editorial text-sm leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                Each day, this space surfaces a lesson you recorded from a book or movie to refresh your memory.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('life-media')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
              >
                Add a Book, Movie or Series
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="font-serif-editorial text-sm leading-relaxed whitespace-pre-line">
                {dailyWisdom.lessonsLearned || dailyWisdom.review}
              </div>

              <div className="pt-3 border-t space-y-1.5" style={{ borderColor: 'var(--border-hairline)' }}>
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {dailyWisdom.type === 'book' ? (
                    <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                  ) : dailyWisdom.type === 'movie' ? (
                    <Film className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                  ) : (
                    <Tv className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                  )}
                  <span className="truncate">{dailyWisdom.title}</span>
                </div>
                {dailyWisdom.rating > 0 && (
                  <div className="flex items-center gap-1 text-xs font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                    <Star className="w-3 h-3 fill-current" style={{ color: 'var(--accent)' }} />
                    <span>{dailyWisdom.rating}/5</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onNavigate('life-media')}
                className="inline-flex items-center gap-1.5 text-xs font-medium underline cursor-pointer"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Open in Media Library
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
