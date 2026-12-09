import React, { useMemo, useState } from 'react';
import { BarChart3, Brain, CalendarClock, Play, Sparkles } from 'lucide-react';
import { DailyStudyLog, StudyChapter, StudyDeadline, StudySubject, StudySubtopic } from '../types';
import { addDays, diffDays, formatEstimate, formatShortDate, todayStr } from '../utils/date';
import { rankSubtopicsForFocus } from '../utils/studyPriority';

interface TimerStatsAndReviewsProps {
  studyLogs: DailyStudyLog[];
  subjects: StudySubject[];
  chapters: StudyChapter[];
  subtopics: StudySubtopic[];
  deadlines: StudyDeadline[];
  activeSubtopicId?: string;
  onFocusReviewSubtopic: (subtopic: StudySubtopic) => void;
}

type StatsPreset = '7d' | '30d' | 'month' | 'all' | 'custom';
type SuggestionFilter = 'all' | 'exam' | 'due';

export const TimerStatsAndReviews: React.FC<TimerStatsAndReviewsProps> = ({
  studyLogs,
  subjects,
  chapters,
  subtopics,
  deadlines,
  activeSubtopicId,
  onFocusReviewSubtopic,
}) => {
  const today = todayStr();
  const [preset, setPreset] = useState<StatsPreset>('7d');
  const [customStart, setCustomStart] = useState(() => addDays(today, -13));
  const [customEnd, setCustomEnd] = useState(today);
  const [suggestionFilter, setSuggestionFilter] = useState<SuggestionFilter>('all');

  const subjectMap = useMemo(() => {
    const map = new Map<string, StudySubject>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  const chapterMap = useMemo(() => {
    const map = new Map<string, StudyChapter>();
    chapters.forEach((c) => map.set(c.id, c));
    return map;
  }, [chapters]);

  // Compute inclusive date bounds from selected preset / custom picker
  const { startDate, endDate, rangeLabel } = useMemo(() => {
    if (preset === '7d') {
      return { startDate: addDays(today, -6), endDate: today, rangeLabel: 'Last 7 days' };
    }
    if (preset === '30d') {
      return { startDate: addDays(today, -29), endDate: today, rangeLabel: 'Last 30 days' };
    }
    if (preset === 'month') {
      return { startDate: `${today.slice(0, 7)}-01`, endDate: today, rangeLabel: 'This month' };
    }
    if (preset === 'custom') {
      const s = customStart <= customEnd ? customStart : customEnd;
      const e = customStart <= customEnd ? customEnd : customStart;
      return {
        startDate: s,
        endDate: e,
        rangeLabel: `${formatShortDate(s)} – ${formatShortDate(e)}`,
      };
    }
    return { startDate: '0000-01-01', endDate: '9999-12-31', rangeLabel: 'All recorded time' };
  }, [preset, today, customStart, customEnd]);

  // Aggregate focus time per subject across the selected range
  const stats = useMemo(() => {
    const filtered = studyLogs.filter((l) => l.date >= startDate && l.date <= endDate);
    let totalMinutes = 0;
    let totalSessions = 0;
    let pomodoroMinutes = 0;
    let stopwatchMinutes = 0;
    let activeDays = 0;

    const bySubject = new Map<
      string,
      { key: string; label: string; minutes: number; sessions: number; pomodoroMins: number; stopwatchMins: number }
    >();

    const addBucket = (
      subjectId: string,
      mins: number,
      mode: 'pomodoro' | 'stopwatch',
      sessionInc: number
    ) => {
      const sub = subjectId ? subjectMap.get(subjectId) : undefined;
      const key = sub ? sub.id : '__general__';
      const label = sub
        ? sub.code
          ? `${sub.code} · ${sub.title}`
          : sub.title
        : 'General / Unlinked';
      const cur = bySubject.get(key) || {
        key,
        label,
        minutes: 0,
        sessions: 0,
        pomodoroMins: 0,
        stopwatchMins: 0,
      };
      cur.minutes += mins;
      cur.sessions += sessionInc;
      if (mode === 'pomodoro') cur.pomodoroMins += mins;
      else cur.stopwatchMins += mins;
      bySubject.set(key, cur);
    };

    filtered.forEach((log) => {
      const sessions = log.focusSessions || [];
      if ((log.focusMinutes || 0) > 0 || sessions.length > 0) {
        activeDays += 1;
      }

      if (sessions.length > 0) {
        sessions.forEach((ses) => {
          const mins = ses.minutes || 0;
          totalMinutes += mins;
          totalSessions += 1;
          if (ses.mode === 'pomodoro') pomodoroMinutes += mins;
          else stopwatchMinutes += mins;

          if (ses.subjectId) {
            addBucket(ses.subjectId, mins, ses.mode, 1);
          } else if (log.subjectIds && log.subjectIds.length === 1) {
            // Backward-compatible attribution for legacy single-subject days
            addBucket(log.subjectIds[0], mins, ses.mode, 1);
          } else if (log.subjectIds && log.subjectIds.length > 1) {
            const share = Math.round(mins / log.subjectIds.length);
            log.subjectIds.forEach((sid, idx) => {
              addBucket(sid, idx === 0 ? mins - share * (log.subjectIds.length - 1) : share, ses.mode, idx === 0 ? 1 : 0);
            });
          } else {
            addBucket('', mins, ses.mode, 1);
          }
        });
      } else if ((log.focusMinutes || 0) > 0) {
        totalMinutes += log.focusMinutes;
        totalSessions += 1;
        stopwatchMinutes += log.focusMinutes;
        if (log.subjectIds && log.subjectIds.length > 0) {
          addBucket(log.subjectIds[0], log.focusMinutes, 'stopwatch', 1);
        } else {
          addBucket('', log.focusMinutes, 'stopwatch', 1);
        }
      }
    });

    const subjectRows = Array.from(bySubject.values()).sort((a, b) => b.minutes - a.minutes);
    return {
      totalMinutes,
      totalSessions,
      pomodoroMinutes,
      stopwatchMinutes,
      activeDays,
      subjectRows,
    };
  }, [studyLogs, startDate, endDate, subjectMap]);

  const upcomingDeadlines = useMemo(
    () =>
      deadlines
        .filter((d) => d.dueDate >= today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [deadlines, today]
  );

  const nearestDeadline = upcomingDeadlines[0] || null;
  const nearestDays = nearestDeadline ? diffDays(today, nearestDeadline.dueDate) : null;

  // Suggest 4-tier priority + exam-aware review topics right inside the Timer tab
  const rankedSuggestions = useMemo(
    () =>
      rankSubtopicsForFocus({
        subtopics,
        chapters,
        deadlines,
        refToday: today,
      }),
    [subtopics, chapters, deadlines, today]
  );

  const displayedSuggestions = useMemo(() => {
    const filtered =
      suggestionFilter === 'exam'
        ? rankedSuggestions.filter((item) => item.nearestDeadline !== null)
        : suggestionFilter === 'due'
        ? rankedSuggestions.filter((item) => item.isDue)
        : rankedSuggestions;
    return filtered.slice(0, 7);
  }, [rankedSuggestions, suggestionFilter]);

  const dueCount = useMemo(
    () => subtopics.filter((s) => s.nextReviewDate <= today).length,
    [subtopics, today]
  );

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* Suggested Topics for Review */}
      <section
        className="lg:col-span-5 rounded-2xl border p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Brain className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              Suggested Topics for Review
            </h3>
            <p className="text-xs mt-0.5 font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
              {dueCount} due today · 4-tier exam &amp; SM-2 queue
            </p>
          </div>
          <Sparkles className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
        </div>

        {/* Upcoming exam / assignment horizon bar */}
        {nearestDeadline && nearestDays !== null && nearestDays <= 21 && (
          <div
            className="rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-strong)' }}
          >
            <span className="inline-flex items-center gap-1.5 truncate font-medium">
              <CalendarClock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
              <span className="truncate">
                {nearestDeadline.kind === 'exam' ? 'Exam' : 'Assignment'}:{' '}
                {subjectMap.get(nearestDeadline.subjectId)?.code
                  ? `${subjectMap.get(nearestDeadline.subjectId)?.code} · `
                  : ''}
                {nearestDeadline.title}
              </span>
            </span>
            <span className="font-mono-tabular font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
              {nearestDays === 0 ? 'Today' : `${nearestDays}d left`}
            </span>
          </div>
        )}

        {/* Filter toggle */}
        <div
          className="inline-flex items-center gap-1 p-1 rounded-lg border"
          style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
        >
          {(
            [
              ['all', 'All Priority'],
              ...(upcomingDeadlines.length > 0 ? [['exam', 'Exam Prep'] as [SuggestionFilter, string]] : []),
              ['due', 'SM-2 Due'],
            ] as Array<[SuggestionFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSuggestionFilter(key)}
              className="px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap"
              style={
                suggestionFilter === key
                  ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                  : { color: 'var(--ink-secondary)' }
              }
            >
              {label}
            </button>
          ))}
        </div>

        {displayedSuggestions.length === 0 ? (
          <div
            className="rounded-xl border p-6 text-center space-y-1.5"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          >
            <p className="text-xs font-medium">
              {suggestionFilter === 'exam'
                ? 'No subtopics linked to upcoming deadlines'
                : suggestionFilter === 'due'
                ? 'No SM-2 reviews due today'
                : 'All caught up on priority reviews'}
            </p>
            <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              Add chapters, priorities, or upcoming exam dates in Study Curricula to prioritize your focus queue.
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ '--tw-divide-color': 'var(--border-hairline)' } as React.CSSProperties}>
            {displayedSuggestions.map((item) => {
              const st = item.subtopic;
              const subject = subjectMap.get(st.subjectId);
              const chapter = item.chapter || chapterMap.get(st.chapterId);
              const isActive = activeSubtopicId === st.id;

              return (
                <div
                  key={st.id}
                  className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div
                      className="text-xs font-semibold truncate"
                      style={{ color: isActive ? 'var(--accent)' : 'var(--ink-primary)' }}
                    >
                      {st.title}
                    </div>
                    <div
                      className="text-[11px] font-mono-tabular flex flex-wrap items-center gap-1.5 mt-0.5"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      <span className="truncate font-sans">
                        {subject ? (subject.code ? `${subject.code}` : subject.title) : 'Subject'}
                        {chapter ? ` · Ch. ${chapter.chapterNumber || chapter.title}` : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span style={{ color: item.tier === 1 ? 'var(--accent)' : 'var(--ink-secondary)' }}>
                        {item.tierShort}
                      </span>
                      {item.nearestDeadline && item.daysUntilDeadline !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span style={{ color: item.daysUntilDeadline <= 7 ? 'var(--accent)' : 'var(--ink-secondary)' }}>
                            {item.nearestDeadline.kind === 'exam' ? 'Exam' : 'Due'}{' '}
                            {item.daysUntilDeadline === 0 ? 'today' : `in ${item.daysUntilDeadline}d`}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span style={{ color: item.isDue ? 'var(--accent)' : 'var(--ink-secondary)' }}>
                        {item.isDue
                          ? st.nextReviewDate < today
                            ? `Overdue (${formatShortDate(st.nextReviewDate)})`
                            : 'Due today'
                          : `Next ${formatShortDate(st.nextReviewDate)}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>EF {st.easeFactor.toFixed(2)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onFocusReviewSubtopic(st)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                    style={
                      isActive
                        ? {
                            backgroundColor: 'var(--accent)',
                            color: 'var(--ink-on-accent)',
                            borderColor: 'var(--accent)',
                          }
                        : {
                            backgroundColor: 'var(--bg-canvas)',
                            color: 'var(--ink-primary)',
                            borderColor: 'var(--border-hairline)',
                          }
                    }
                  >
                    <Play className="w-3 h-3" />
                    {isActive ? 'Focused' : 'Focus'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Subject Study Time Stats */}
      <section
        className="lg:col-span-7 rounded-2xl border p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <BarChart3 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              Study Focus Statistics
            </h3>
            <p className="text-xs font-mono-tabular mt-0.5" style={{ color: 'var(--ink-muted)' }}>
              {rangeLabel}
            </p>
          </div>

          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg border"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          >
            {(
              [
                ['7d', '7D'],
                ['30d', '30D'],
                ['month', 'Month'],
                ['all', 'All'],
                ['custom', 'Custom'],
              ] as Array<[StatsPreset, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className="px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap"
                style={
                  preset === key
                    ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                    : { color: 'var(--ink-secondary)' }
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Date Range Selector */}
        {preset === 'custom' && (
          <div
            className="flex flex-wrap items-center gap-3 p-3 rounded-xl border text-xs"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          >
            <label className="flex items-center gap-2">
              <span style={{ color: 'var(--ink-muted)' }}>From</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2 py-1 rounded border font-mono-tabular text-xs outline-none"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
              />
            </label>
            <label className="flex items-center gap-2">
              <span style={{ color: 'var(--ink-muted)' }}>To</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2 py-1 rounded border font-mono-tabular text-xs outline-none"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
              />
            </label>
          </div>
        )}

        {/* Headline KPI Strip */}
        <div
          className="grid grid-cols-3 gap-4 py-3 border-y"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div>
            <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              Total Focus
            </div>
            <div className="text-lg font-semibold font-mono-tabular mt-0.5" style={{ color: 'var(--accent)' }}>
              {stats.totalMinutes > 0 ? formatEstimate(stats.totalMinutes) : '0m'}
            </div>
          </div>
          <div>
            <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              Sessions
            </div>
            <div className="text-lg font-semibold font-mono-tabular mt-0.5">
              {stats.totalSessions}
            </div>
          </div>
          <div>
            <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              Active Days
            </div>
            <div className="text-lg font-semibold font-mono-tabular mt-0.5">
              {stats.activeDays}
            </div>
          </div>
        </div>

        {/* Per-Subject Duration Bars */}
        {stats.subjectRows.length === 0 ? (
          <div
            className="rounded-xl border p-6 text-center space-y-1.5"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          >
            <p className="text-xs font-medium">No focus time logged in this range</p>
            <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              Link a subject above and finish or log a focus session to build your subject breakdown.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {stats.subjectRows.map((row) => {
              const pct = stats.totalMinutes > 0 ? Math.round((row.minutes / stats.totalMinutes) * 100) : 0;
              return (
                <div key={row.key} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium truncate">{row.label}</span>
                    <span className="font-mono-tabular shrink-0" style={{ color: 'var(--ink-secondary)' }}>
                      <strong style={{ color: 'var(--accent)' }}>{formatEstimate(row.minutes)}</strong>
                      {' · '}
                      {pct}%
                      {row.sessions > 0 ? ` · ${row.sessions}x` : ''}
                    </span>
                  </div>
                  <div
                    className="h-2 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--ring-track)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(4, pct)}%`,
                        backgroundColor: row.key === '__general__' ? 'var(--ink-muted)' : 'var(--accent)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
            <div className="text-[11px] font-mono-tabular pt-1 flex items-center justify-between" style={{ color: 'var(--ink-muted)' }}>
              <span>Pomodoro: {formatEstimate(stats.pomodoroMinutes)}</span>
              <span>Stopwatch: {formatEstimate(stats.stopwatchMinutes)}</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
