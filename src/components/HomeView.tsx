import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  Columns3,
  Compass,
  Film,
  HeartHandshake,
  Pencil,
  Smile,
  Timer,
  X,
} from 'lucide-react';
import {
  DutyLog,
  FuturePlan,
  JournalEntry,
  MediaItem,
  NavView,
  PrayerKey,
  PrayerSchedule,
  StudySubtopic,
  TaskItem,
  UserProfile,
} from '../types';
import {
  DEFAULT_PRAYER_SCHEDULE,
  saveDailyJournalGoal,
  updateDisplayName,
} from '../services/workspaceDb';
import { formatEstimate, todayStr } from '../utils/date';

interface HomeViewProps {
  uid: string;
  profile: UserProfile;
  accountFirstName: string;
  accountFullName: string;
  todayJournal?: JournalEntry;
  tasks: TaskItem[];
  subtopics: StudySubtopic[];
  plans: FuturePlan[];
  mediaItems: MediaItem[];
  todayDuty?: DutyLog;
  subjectsStudiedToday: number;
  focusMinutesToday: number;
  onNavigate: (view: NavView) => void;
}

type DayPeriod = 'morning' | 'afternoon' | 'evening' | 'night';

interface PeriodCopy {
  period: DayPeriod;
  firstGreeting: string;
  prompt: string;
}

const VISIT_STORAGE_KEY = 'mizan_greeting_last_period';
let sessionResolvedPeriodKey = '';
let sessionIsReturnVisit = false;

function getPeriodCopy(hour: number): PeriodCopy {
  if (hour >= 5 && hour < 12) {
    return {
      period: 'morning',
      firstGreeting: 'Good morning',
      prompt: "What's your plan for the day?",
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      period: 'afternoon',
      firstGreeting: 'Good afternoon',
      prompt: 'How is your day unfolding?',
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      period: 'evening',
      firstGreeting: 'Good evening',
      prompt: 'What have you been up to?',
    };
  }
  return {
    period: 'night',
    firstGreeting: 'Good night',
    prompt: 'Ready to unwind and reflect?',
  };
}

function resolvePeriodReturnVisit(periodKey: string): boolean {
  if (sessionResolvedPeriodKey === periodKey) {
    return sessionIsReturnVisit;
  }
  let isReturn = false;
  try {
    const previousKey = window.localStorage.getItem(VISIT_STORAGE_KEY);
    isReturn = previousKey === periodKey;
    window.localStorage.setItem(VISIT_STORAGE_KEY, periodKey);
  } catch {
    isReturn = false;
  }
  sessionResolvedPeriodKey = periodKey;
  sessionIsReturnVisit = isReturn;
  return isReturn;
}

function parseTimeMinutes(hhmm: string): number {
  const parts = hhmm.split(':').map(Number);
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return 0;
  return parts[0] * 60 + parts[1];
}

function formatSalatCountdown(minsDiff: number): string {
  const total = Math.max(0, Math.round(minsDiff));
  if (total === 0) return 'now';
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  if (hrs === 0) {
    return `in ${mins} ${mins === 1 ? 'min' : 'mins'}`;
  }
  const hrLabel = hrs === 1 ? 'hr' : 'hrs';
  if (mins === 0) {
    return `in ${hrs} ${hrLabel}`;
  }
  const minLabel = mins === 1 ? 'min' : 'mins';
  return `in ${hrs} ${hrLabel} ${mins} ${minLabel}`;
}

export const HomeView: React.FC<HomeViewProps> = ({
  uid,
  profile,
  accountFirstName,
  accountFullName,
  todayJournal,
  tasks,
  subtopics,
  plans,
  mediaItems,
  todayDuty,
  subjectsStudiedToday,
  focusMinutesToday,
  onNavigate,
}) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const hours = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();

  const secondAngle = seconds * 6;
  const minuteAngle = minutes * 6 + seconds * 0.1;
  const hourAngle = (hours % 12) * 30 + minutes * 0.5;

  const digitalTime = now.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
  const digitalDate = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const today = todayStr();
  const periodCopy = getPeriodCopy(hours);
  const currentPeriodKey = `${today}:${periodCopy.period}`;
  const [isReturnVisit, setIsReturnVisit] = useState<boolean>(() =>
    resolvePeriodReturnVisit(currentPeriodKey)
  );

  useEffect(() => {
    setIsReturnVisit(resolvePeriodReturnVisit(currentPeriodKey));
  }, [currentPeriodKey]);

  // Resolve editable display name (defaults to Google account first name if profile name is unset or untouched full name)
  const resolvedGreetingName = useMemo(() => {
    const stored = (profile.displayName || '').trim();
    if (!stored || stored === 'Friend') {
      return accountFirstName || 'Friend';
    }
    if (accountFullName && stored.toLowerCase() === accountFullName.toLowerCase()) {
      return stored.split(/\s+/)[0] || accountFirstName || 'Friend';
    }
    return stored;
  }, [profile.displayName, accountFirstName, accountFullName]);

  // Inline editable profile name state
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(resolvedGreetingName);
  const [savingName, setSavingName] = useState(false);

  useEffect(() => {
    if (!editingName) {
      setNameDraft(resolvedGreetingName);
    }
  }, [resolvedGreetingName, editingName]);

  const handleSaveName = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = nameDraft.trim();
    if (!clean) {
      setEditingName(false);
      setNameDraft(resolvedGreetingName);
      return;
    }
    setSavingName(true);
    try {
      await updateDisplayName(uid, clean);
      setEditingName(false);
    } finally {
      setSavingName(false);
    }
  };

  // Inline daily plan synced with today's JournalEntry.dailyGoal
  const [planDraft, setPlanDraft] = useState(todayJournal?.dailyGoal || '');
  const [planSavedNotice, setPlanSavedNotice] = useState(false);

  useEffect(() => {
    setPlanDraft(todayJournal?.dailyGoal || '');
  }, [todayJournal?.dailyGoal]);

  const handleSaveDailyPlan = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = planDraft.trim().slice(0, 120);
    if (clean === (todayJournal?.dailyGoal || '').trim()) return;
    await saveDailyJournalGoal(uid, today, clean, todayJournal);
    setPlanSavedNotice(true);
    window.setTimeout(() => setPlanSavedNotice(false), 1800);
  };

  // Next upcoming Salat countdown across all 5 daily prayers
  const schedule: PrayerSchedule = profile.prayerSchedule || DEFAULT_PRAYER_SCHEDULE;
  const nowMinutes = hours * 60 + minutes;
  const nextSalat = useMemo(() => {
    const ordered: Array<{ key: PrayerKey; label: string; startMins: number }> = [
      { key: 'fajr', label: 'Fajr', startMins: parseTimeMinutes(schedule.fajr) },
      { key: 'dhuhr', label: 'Dhuhr', startMins: parseTimeMinutes(schedule.dhuhr) },
      { key: 'asr', label: 'Asr', startMins: parseTimeMinutes(schedule.asr) },
      { key: 'maghrib', label: 'Maghrib', startMins: parseTimeMinutes(schedule.maghrib) },
      { key: 'isha', label: 'Isha', startMins: parseTimeMinutes(schedule.isha) },
    ];
    const nextIdx = ordered.findIndex((p) => nowMinutes <= p.startMins);
    const target = nextIdx >= 0 ? ordered[nextIdx] : ordered[0];
    const minsUntil =
      nextIdx >= 0
        ? target.startMins - nowMinutes
        : 1440 - nowMinutes + ordered[0].startMins;
    return {
      label: target.label,
      countdownText: formatSalatCountdown(minsUntil),
    };
  }, [nowMinutes, schedule]);

  const openTasksToday = tasks.filter((t) => !t.completed && (!t.dueDate || t.dueDate <= today));
  const estTodayMinutes = openTasksToday.reduce((acc, t) => acc + (t.estimatedMinutes || 0), 0);
  const dueSubtopics = subtopics.filter((s) => s.nextReviewDate <= today).length;
  const activePlansCount = plans.filter((p) => p.status !== 'achieved').length;
  const activeMediaCount = mediaItems.filter((m) => m.status === 'in_progress').length;

  const prayersDone = todayDuty
    ? (['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const).filter(
        (k) => todayDuty.prayers?.[k]?.fard
      ).length
    : 0;

  const navTiles: Array<{
    view: NavView;
    title: string;
    meta: string;
    icon: React.ReactNode;
  }> = [
    {
      view: 'tasks-board',
      title: 'Tasks Board',
      meta: `${openTasksToday.length} inbox & today${estTodayMinutes > 0 ? ` · ${formatEstimate(estTodayMinutes)}` : ''}`,
      icon: <Columns3 className="w-4 h-4" />,
    },
    {
      view: 'duties',
      title: 'Duties & Accountability',
      meta: todayDuty?.isPeriodDay ? 'Excused period day · Quran & Fasting' : `${prayersDone}/5 prayers · Quran & Fasting`,
      icon: <HeartHandshake className="w-4 h-4" />,
    },
    {
      view: 'journal',
      title: 'Mood & Habits',
      meta: 'Custom emotions · Daily emoji · Gratitude',
      icon: <Smile className="w-4 h-4" />,
    },
    {
      view: 'timer',
      title: 'Focus Timer',
      meta: focusMinutesToday > 0 ? `${focusMinutesToday}m logged today` : 'Full-screen focus & hourglass',
      icon: <Timer className="w-4 h-4" />,
    },
    {
      view: 'study',
      title: 'Study Curricula',
      meta: `${dueSubtopics} due for SM-2 review`,
      icon: <BookOpen className="w-4 h-4" />,
    },
    {
      view: 'calendar',
      title: 'Calendar & Wisdom',
      meta: `${subjectsStudiedToday} subject${subjectsStudiedToday === 1 ? '' : 's'} studied today`,
      icon: <CalendarDays className="w-4 h-4" />,
    },
    {
      view: 'life-plans',
      title: 'Life Plans',
      meta: `${activePlansCount} active plan${activePlansCount === 1 ? '' : 's'} & journeys`,
      icon: <Compass className="w-4 h-4" />,
    },
    {
      view: 'life-media',
      title: 'Books, Movies & Series',
      meta: `${activeMediaCount} reading or watching · ${mediaItems.length} logged`,
      icon: <Film className="w-4 h-4" />,
    },
  ];

  const headlinePrefix = isReturnVisit ? 'Welcome back' : periodCopy.firstGreeting;

  return (
    <div className="max-w-6xl mx-auto px-5 py-8 md:py-14 space-y-12">
      {/* Seamlessly Blended Clock + Time-Aware Greeting Section Directly on Black Canvas */}
      <section className="py-4 md:py-6 grid md:grid-cols-2 gap-10 items-center">
        {/* Minimalist Analog + Digital Clock */}
        <div className="flex flex-col items-center justify-center">
          <div className="relative w-64 h-64 md:w-72 md:h-72 flex items-center justify-center">
            <svg viewBox="0 0 240 240" className="w-full h-full">
              {Array.from({ length: 12 }).map((_, idx) => {
                const angle = idx * 30;
                const isCardinal = idx % 3 === 0;
                return (
                  <line
                    key={idx}
                    x1="120"
                    y1={isCardinal ? '14' : '16'}
                    x2="120"
                    y2={isCardinal ? '26' : '22'}
                    stroke={isCardinal ? 'var(--accent)' : 'var(--ink-primary)'}
                    strokeWidth={isCardinal ? '2.2' : '1.4'}
                    strokeLinecap="round"
                    opacity={isCardinal ? 0.95 : 0.65}
                    transform={`rotate(${angle} 120 120)`}
                  />
                );
              })}

              <text
                x="120"
                y="148"
                textAnchor="middle"
                fill="var(--ink-primary)"
                fontSize="16"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="500"
              >
                {digitalTime}
              </text>
              <text
                x="120"
                y="168"
                textAnchor="middle"
                fill="var(--accent)"
                fontSize="11"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {digitalDate}
              </text>

              {/* Hour Hand */}
              <line
                x1="120"
                y1="120"
                x2="120"
                y2="68"
                stroke="var(--ink-primary)"
                strokeWidth="3.2"
                strokeLinecap="round"
                transform={`rotate(${hourAngle} 120 120)`}
              />
              {/* Minute Hand */}
              <line
                x1="120"
                y1="120"
                x2="120"
                y2="42"
                stroke="var(--ink-primary)"
                strokeWidth="2.2"
                strokeLinecap="round"
                transform={`rotate(${minuteAngle} 120 120)`}
              />
              {/* Second Hand */}
              <line
                x1="120"
                y1="134"
                x2="120"
                y2="34"
                stroke="var(--accent)"
                strokeWidth="1.2"
                strokeLinecap="round"
                transform={`rotate(${secondAngle} 120 120)`}
              />
              <circle cx="120" cy="120" r="4.5" fill="var(--accent)" />
            </svg>
          </div>
        </div>

        {/* Time-Aware Greeting + Inline Plan + Preserved Reflections + Upcoming Salat */}
        <div className="space-y-5 max-w-md">
          <div className="space-y-2">
            {editingName ? (
              <form onSubmit={handleSaveName} className="flex flex-wrap items-center gap-2">
                <span
                  className="font-serif-editorial text-2xl md:text-3xl font-semibold leading-tight"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  {headlinePrefix},
                </span>
                <input
                  type="text"
                  autoFocus
                  maxLength={100}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  placeholder={accountFirstName}
                  className="w-36 px-2.5 py-1 text-lg md:text-xl font-serif-editorial rounded-lg border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--accent)',
                  }}
                />
                <button
                  type="submit"
                  disabled={savingName}
                  aria-label="Save greeting name"
                  className="p-1.5 rounded-lg cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingName(false);
                    setNameDraft(resolvedGreetingName);
                  }}
                  aria-label="Cancel editing name"
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-muted)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <h1
                className="font-serif-editorial text-3xl md:text-4xl font-semibold leading-tight tracking-tight"
                style={{ textWrap: 'balance', color: 'var(--ink-primary)' }}
              >
                {headlinePrefix},{' '}
                <em className="italic" style={{ color: 'var(--accent)' }}>
                  {resolvedGreetingName}
                </em>
                .
                <button
                  type="button"
                  onClick={() => setEditingName(true)}
                  title="Edit your greeting name"
                  aria-label="Edit your greeting name"
                  className="inline-flex items-center justify-center ml-2 align-middle p-1 rounded-md opacity-45 hover:opacity-100 transition-opacity cursor-pointer"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </h1>
            )}

            <p
              className="font-serif-editorial text-lg md:text-xl leading-snug"
              style={{ color: 'var(--ink-primary)' }}
            >
              {periodCopy.prompt}
            </p>
          </div>

          {/* Inline Daily Plan Input Right Below Greeting */}
          <form onSubmit={handleSaveDailyPlan} className="space-y-1.5">
            <div
              className="flex items-center gap-2 px-3 py-2 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <input
                type="text"
                maxLength={120}
                value={planDraft}
                onChange={(e) => setPlanDraft(e.target.value)}
                onBlur={() => void handleSaveDailyPlan()}
                placeholder="Write your plan or focus for today..."
                aria-label="Your plan for today"
                className="flex-1 bg-transparent text-xs md:text-sm outline-none"
                style={{ color: 'var(--ink-primary)' }}
              />
              {planDraft.trim() !== (todayJournal?.dailyGoal || '').trim() && (
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                >
                  Save
                </button>
              )}
              {planSavedNotice && (
                <span className="text-[11px] font-medium shrink-0" style={{ color: 'var(--accent)' }}>
                  Saved
                </span>
              )}
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
              <span>Synced with today&apos;s mood journal</span>
              <span>{planDraft.length}/120</span>
            </div>
          </form>

          {/* Preserved Two Reflection Paragraphs */}
          <div
            className="font-serif-editorial text-base md:text-lg leading-relaxed space-y-4 pt-1"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <p>
              Check in with yourself. The harmony between the internal and external constitutes your{' '}
              <em className="italic" style={{ color: 'var(--accent)' }}>
                peace
              </em>
              .
            </p>
            <p>
              Remember, even when all hope seems lost, Allah is with those who are patient.
            </p>
          </div>

          {/* Next Upcoming Salat Countdown Line */}
          <div>
            <button
              type="button"
              onClick={() => onNavigate('duties')}
              className="font-serif-editorial text-base md:text-lg leading-relaxed text-left cursor-pointer hover:opacity-90 transition-opacity"
              style={{ color: 'var(--ink-secondary)' }}
              title="Open prayer times & duties"
            >
              <em className="italic" style={{ color: 'var(--accent)' }}>
                {nextSalat.label}
              </em>{' '}
              {nextSalat.countdownText}
            </button>
          </div>
        </div>
      </section>

      <div className="h-px w-full" style={{ backgroundColor: 'var(--border-hairline)' }} />

      {/* Clean Icon Navigation Directory */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold tracking-wide" style={{ color: 'var(--accent)' }}>
            Navigate Workspace
          </h2>
          <span className="text-xs font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
            Synced across devices
          </span>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {navTiles.map((tile) => (
            <button
              key={tile.view}
              type="button"
              onClick={() => onNavigate(tile.view)}
              className="group text-left p-4 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className="p-2 rounded-lg shrink-0 mt-0.5"
                  style={{ backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }}
                >
                  {tile.icon}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{tile.title}</div>
                  <div className="text-xs mt-1 font-mono-tabular truncate" style={{ color: 'var(--ink-secondary)' }}>
                    {tile.meta}
                  </div>
                </div>
              </div>
              <ArrowUpRight
                className="w-4 h-4 shrink-0 opacity-45 group-hover:opacity-100 transition-opacity mt-1"
                style={{ color: 'var(--accent)' }}
              />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
