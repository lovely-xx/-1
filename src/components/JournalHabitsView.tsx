import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Edit3,
  Filter,
  Music,
  PenLine,
  Plus,
  RefreshCw,
  Sun,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  DailyStudyLog,
  DutyLog,
  HabitItem,
  JournalEntry,
  MoodCheckIn,
  UserProfile,
} from '../types';
import {
  computeHabitStreak,
  formatShortDate,
  getMonthGrid,
  hashDateSeed,
  todayStr,
} from '../utils/date';
import {
  createSecondaryHabit,
  DEFAULT_CUSTOM_EMOTIONS,
  deleteJournalCheckIn,
  deleteSecondaryHabit,
  getNormalizedCheckIns,
  saveDailyJournalGoal,
  saveJournalCheckIn,
  toggleHabitDate,
  updateCustomEmotions,
} from '../services/workspaceDb';

interface JournalHabitsViewProps {
  uid: string;
  profile: UserProfile;
  habits: HabitItem[];
  journalEntries: JournalEntry[];
  dutyLogs: DutyLog[];
  studyLogs: DailyStudyLog[];
}

const PRESET_EMOJIS = ['🌙', '✨', '🌿', '🌧️', '🥹', '😴', '🤒', '🤍', '☀️', '🌸', '😤', '🖤'];

const DAILY_PROMPTS = [
  'What quiet blessing eased your heart today?',
  'How can you make time for something nourishing today?',
  'Who or what brought calm to your mind recently?',
  'What small act of patience are you grateful for today?',
  'Which moment today reminded you to slow down and breathe?',
  'What is one thing in your life right now that you once prayed for?',
  'What helped you feel grounded and steady today?',
];

function parseSpotifyEmbedUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (!u.hostname.endsWith('spotify.com')) return null;
    const match = u.pathname.match(/\/(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/);
    if (!match) return null;
    return `https://open.spotify.com/embed/${match[1]}/${match[2]}?utm_source=generator&theme=0`;
  } catch {
    return null;
  }
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function formatFocusDuration(minutes: number): string {
  if (!minutes || minutes <= 0) return '0m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export const JournalHabitsView: React.FC<JournalHabitsViewProps> = ({
  uid,
  profile,
  habits,
  journalEntries,
  dutyLogs,
  studyLogs,
}) => {
  const today = todayStr();
  const [selectedDate, setSelectedDate] = useState(today);
  const [viewMode, setViewMode] = useState<'day' | 'month'>('day');
  const [calYear, setCalYear] = useState(() => Number(today.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(today.slice(5, 7)) - 1);

  // Analytics & filtering state
  const [analyticsScope, setAnalyticsScope] = useState<'today' | 'month'>('month');
  const [emotionFilter, setEmotionFilter] = useState<string>('all');
  const [showFilterMenu, setShowFilterMenu] = useState(false);

  // Prompt state
  const [promptOffset, setPromptOffset] = useState(0);

  // Daily goal editor state
  const [goalDraft, setGoalDraft] = useState('');
  const [goalSavedToast, setGoalSavedToast] = useState(false);

  // New secondary habit state
  const [newHabitName, setNewHabitName] = useState('');
  const [newHabitGoal, setNewHabitGoal] = useState(21);

  // Check-in Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCheckInId, setEditingCheckInId] = useState<string | null>(null);
  const [modalTab, setModalTab] = useState<'write' | 'music'>('write');
  const [selectedEmotion, setSelectedEmotion] = useState('Peaceful');
  const [newEmotionInput, setNewEmotionInput] = useState('');
  const [selectedEmoji, setSelectedEmoji] = useState('🌙');
  const [gratitudeDraft, setGratitudeDraft] = useState('');
  const [spotifyDraft, setSpotifyDraft] = useState('');
  const [savingCheckIn, setSavingCheckIn] = useState(false);

  const savedEmotions = useMemo(
    () =>
      profile.customEmotions && profile.customEmotions.length > 0
        ? profile.customEmotions
        : DEFAULT_CUSTOM_EMOTIONS,
    [profile.customEmotions]
  );

  const journalMap = useMemo(() => {
    const m = new Map<string, JournalEntry>();
    journalEntries.forEach((j) => m.set(j.date, j));
    return m;
  }, [journalEntries]);

  const selectedEntry = journalMap.get(selectedDate);
  const selectedCheckIns = useMemo(
    () => getNormalizedCheckIns(selectedEntry),
    [selectedEntry]
  );

  // Sync goal draft when selected date / entry changes
  useEffect(() => {
    setGoalDraft(selectedEntry?.dailyGoal || '');
  }, [selectedDate, selectedEntry?.dailyGoal]);

  const secondaryHabits = useMemo(
    () => habits.filter((h) => h.category === 'secondary'),
    [habits]
  );

  const periodSet = useMemo(() => {
    const s = new Set<string>();
    dutyLogs.forEach((d) => {
      if (d.isPeriodDay) s.add(d.date);
    });
    return s;
  }, [dutyLogs]);

  // All check-ins for the current visible month
  const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  const monthCheckIns = useMemo(() => {
    const list: Array<{ date: string; checkIn: MoodCheckIn }> = [];
    journalEntries.forEach((entry) => {
      if (entry.date.startsWith(monthPrefix)) {
        getNormalizedCheckIns(entry).forEach((chk) => {
          list.push({ date: entry.date, checkIn: chk });
        });
      }
    });
    return list;
  }, [journalEntries, monthPrefix]);

  // Filtered check-ins for selected date
  const visibleCheckIns = useMemo(() => {
    if (emotionFilter === 'all') return selectedCheckIns;
    return selectedCheckIns.filter(
      (c) => c.moodLabel.toLowerCase() === emotionFilter.toLowerCase()
    );
  }, [selectedCheckIns, emotionFilter]);

  // Real frequency analytics for Mood Distribution Bar & Emotions Radar (strictly number-free inputs)
  const analyticsCheckIns = useMemo(() => {
    if (analyticsScope === 'today') return selectedCheckIns;
    return monthCheckIns.map((x) => x.checkIn);
  }, [analyticsScope, selectedCheckIns, monthCheckIns]);

  const emotionBreakdown = useMemo(() => {
    const counts = new Map<string, { label: string; emoji: string; count: number }>();
    analyticsCheckIns.forEach((chk) => {
      const key = chk.moodLabel.trim().toLowerCase();
      if (!key) return;
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
        if (chk.moodEmoji) prev.emoji = chk.moodEmoji;
      } else {
        counts.set(key, {
          label: chk.moodLabel.trim(),
          emoji: chk.moodEmoji || '🌙',
          count: 1,
        });
      }
    });
    const total = analyticsCheckIns.length;
    const rows = Array.from(counts.values()).sort((a, b) => b.count - a.count);
    return { total, rows };
  }, [analyticsCheckIns]);

  // Build up to 6 axes for the Emotions Radar from logged + saved emotions
  const radarAxes = useMemo(() => {
    const axes: Array<{ label: string; emoji: string; count: number }> = [];
    const seen = new Set<string>();
    const defaultAxisEmojis = ['🌙', '✨', '🌿', '🌧️', '🥹', '🤍'];

    emotionBreakdown.rows.forEach((row) => {
      const k = row.label.toLowerCase();
      if (axes.length < 6 && !seen.has(k)) {
        seen.add(k);
        axes.push({ label: row.label, emoji: row.emoji, count: row.count });
      }
    });

    savedEmotions.forEach((em, idx) => {
      const k = em.toLowerCase();
      if (axes.length < 6 && !seen.has(k)) {
        seen.add(k);
        axes.push({
          label: em,
          emoji: defaultAxisEmojis[idx % defaultAxisEmojis.length],
          count: 0,
        });
      }
    });

    while (axes.length < 6) {
      const idx = axes.length;
      axes.push({
        label: `Mood ${idx + 1}`,
        emoji: defaultAxisEmojis[idx % defaultAxisEmojis.length],
        count: 0,
      });
    }
    return axes;
  }, [emotionBreakdown.rows, savedEmotions]);

  const maxRadarCount = useMemo(
    () => Math.max(1, ...radarAxes.map((a) => a.count)),
    [radarAxes]
  );

  // Selected date formatting for header banner
  const selectedDateObj = useMemo(() => new Date(`${selectedDate}T12:00:00`), [selectedDate]);
  const dayNumPadded = String(selectedDateObj.getDate()).padStart(2, '0');
  const weekdayShort = selectedDateObj
    .toLocaleDateString('en-US', { weekday: 'short' })
    .toUpperCase();
  const monthYearBanner = selectedDateObj.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  const centerDateTitle =
    selectedDate === today
      ? `Today, ${dayNumPadded} ${selectedDateObj.toLocaleDateString('en-US', { month: 'long' })}`
      : selectedDateObj.toLocaleDateString('en-US', {
          weekday: 'short',
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        });

  // Daily prompt rotation
  const activePrompt = useMemo(() => {
    const idx = (hashDateSeed(selectedDate) + promptOffset) % DAILY_PROMPTS.length;
    return DAILY_PROMPTS[idx];
  }, [selectedDate, promptOffset]);

  // Habits & Focus Ring metrics (real data)
  const completedHabitsOnDate = useMemo(
    () => secondaryHabits.filter((h) => h.completedDates.includes(selectedDate)).length,
    [secondaryHabits, selectedDate]
  );
  const habitPct =
    secondaryHabits.length > 0
      ? Math.round((completedHabitsOnDate / secondaryHabits.length) * 100)
      : 0;
  const dayFocusMinutes = useMemo(() => {
    const found = studyLogs.find((l) => l.date === selectedDate);
    return found?.focusMinutes || 0;
  }, [studyLogs, selectedDate]);

  // Calendar grid for Month view
  const moodGrid = useMemo(() => getMonthGrid(calYear, calMonth), [calYear, calMonth]);
  const calMonthLabel = new Date(calYear, calMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const shiftSelectedDay = (deltaDays: number) => {
    const d = new Date(`${selectedDate}T12:00:00`);
    d.setDate(d.getDate() + deltaDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const next = `${y}-${m}-${day}`;
    setSelectedDate(next);
    setCalYear(y);
    setCalMonth(d.getMonth());
  };

  const shiftCalMonth = (delta: number) => {
    const dt = new Date(calYear, calMonth + delta, 1);
    setCalYear(dt.getFullYear());
    setCalMonth(dt.getMonth());
  };

  const openNewCheckInModal = (initialPromptText = '') => {
    setEditingCheckInId(null);
    setModalTab('write');
    setSelectedEmotion(savedEmotions[0] || 'Peaceful');
    setNewEmotionInput('');
    setSelectedEmoji(selectedCheckIns[selectedCheckIns.length - 1]?.moodEmoji || '🌙');
    setGratitudeDraft(initialPromptText ? `${initialPromptText}\n` : '');
    setSpotifyDraft('');
    setModalOpen(true);
  };

  const openEditCheckInModal = (chk: MoodCheckIn) => {
    setEditingCheckInId(chk.id);
    setModalTab(chk.spotifyUrl && !chk.gratitude ? 'music' : 'write');
    setSelectedEmotion(chk.moodLabel || savedEmotions[0] || 'Peaceful');
    setNewEmotionInput('');
    setSelectedEmoji(chk.moodEmoji || '🌙');
    setGratitudeDraft(chk.gratitude || '');
    setSpotifyDraft(chk.spotifyUrl || '');
    setModalOpen(true);
  };

  const handleCreateCustomEmotion = async () => {
    const clean = newEmotionInput.trim();
    if (!clean) return;
    if (!savedEmotions.some((e) => e.toLowerCase() === clean.toLowerCase())) {
      await updateCustomEmotions(uid, [...savedEmotions, clean]);
    }
    setSelectedEmotion(clean);
    setNewEmotionInput('');
  };

  const handleSaveCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCheckIn) return;
    setSavingCheckIn(true);
    try {
      let finalEmotion = selectedEmotion;
      if (newEmotionInput.trim()) {
        finalEmotion = newEmotionInput.trim();
        if (!savedEmotions.some((em) => em.toLowerCase() === finalEmotion.toLowerCase())) {
          await updateCustomEmotions(uid, [...savedEmotions, finalEmotion]);
        }
        setSelectedEmotion(finalEmotion);
        setNewEmotionInput('');
      }
      await saveJournalCheckIn(uid, {
        date: selectedDate,
        existingEntry: selectedEntry,
        checkInId: editingCheckInId || undefined,
        moodLabel: finalEmotion,
        moodEmoji: selectedEmoji,
        gratitude: gratitudeDraft,
        spotifyUrl: spotifyDraft,
      });
      setModalOpen(false);
    } finally {
      setSavingCheckIn(false);
    }
  };

  const handleSaveGoal = async () => {
    const clean = goalDraft.trim().slice(0, 120);
    if (clean === (selectedEntry?.dailyGoal || '').trim()) return;
    await saveDailyJournalGoal(uid, selectedDate, clean, selectedEntry);
    setGoalSavedToast(true);
    window.setTimeout(() => setGoalSavedToast(false), 1800);
  };

  // Ring math for Habit & Focus Score
  const ringSize = 118;
  const ringStrokeWidth = 9;
  const ringRadius = ringSize / 2 - ringStrokeWidth;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - habitPct / 100);

  // Day progress bar (based on current hour if today, or check-in activity)
  const dayStartedLabel =
    selectedCheckIns.length > 0
      ? selectedCheckIns[0].timeLabel
      : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dayElapsedPct =
    selectedDate === today
      ? Math.min(100, Math.max(8, Math.round(((new Date().getHours() * 60 + new Date().getMinutes()) / 1440) * 100)))
      : selectedCheckIns.length > 0
      ? 100
      : 0;

  const paletteSwatches = [
    'var(--accent)',
    'var(--accent-deep)',
    'var(--accent-bright)',
    '#a78bfa',
    '#60a5fa',
    '#f472b6',
  ];

  const previewSpotifyEmbed = parseSpotifyEmbedUrl(spotifyDraft);

  return (
    <div className="max-w-[1360px] mx-auto p-4 md:p-6 space-y-5">
      {/* TOP ATMOSPHERIC NIGHT-FOREST BANNER */}
      <div
        className="relative rounded-2xl border overflow-hidden px-5 py-5 md:px-7 md:py-6"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
      >
        {/* Nocturnal Mountain & Pine Forest SVG Backdrop */}
        <svg
          viewBox="0 0 1200 180"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
        >
          <defs>
            <linearGradient id="mizanNightSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--bg-tint)" stopOpacity="0.8" />
              <stop offset="100%" stopColor="var(--bg-surface)" stopOpacity="0.98" />
            </linearGradient>
          </defs>
          <rect width="1200" height="180" fill="url(#mizanNightSky)" />
          <circle cx="140" cy="34" r="1.4" fill="var(--accent-light)" opacity="0.55" />
          <circle cx="310" cy="24" r="1" fill="var(--accent-light)" opacity="0.4" />
          <circle cx="540" cy="38" r="1.3" fill="var(--accent)" opacity="0.45" />
          <circle cx="770" cy="22" r="1.1" fill="var(--accent-light)" opacity="0.5" />
          <circle cx="980" cy="40" r="1.4" fill="var(--accent)" opacity="0.4" />
          <circle cx="1095" cy="28" r="1" fill="var(--accent-light)" opacity="0.45" />
          <path
            d="M0 132 L110 88 L220 124 L350 74 L490 122 L620 82 L780 128 L930 70 L1080 118 L1200 84 L1200 180 L0 180 Z"
            fill="var(--bg-subtle)"
            opacity="0.7"
          />
          <path
            d="M0 148 L90 118 L170 142 L265 110 L360 145 L470 116 L580 146 L700 112 L820 148 L950 114 L1065 144 L1200 116 L1200 180 L0 180 Z"
            fill="var(--bg-canvas)"
            opacity="0.88"
          />
        </svg>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          {/* Date Display & Step Controls */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3">
              <span className="text-3xl md:text-4xl font-bold font-mono-tabular tracking-tight">
                {dayNumPadded}
              </span>
              <div className="leading-tight">
                <div className="text-[11px] font-mono-tabular font-semibold" style={{ color: 'var(--accent)' }}>
                  {weekdayShort}
                </div>
                <div className="text-xs md:text-sm font-medium" style={{ color: 'var(--ink-secondary)' }}>
                  {monthYearBanner}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftSelectedDay(-1)}
                title="Previous day"
                className="p-1.5 rounded-lg border cursor-pointer"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  const val = e.target.value || today;
                  setSelectedDate(val);
                  setCalYear(Number(val.slice(0, 4)));
                  setCalMonth(Number(val.slice(5, 7)) - 1);
                }}
                aria-label="Select journal date"
                className="px-2.5 py-1 text-xs rounded-lg border font-mono-tabular outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
              <button
                type="button"
                onClick={() => shiftSelectedDay(1)}
                title="Next day"
                className="p-1.5 rounded-lg border cursor-pointer"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              {selectedDate !== today && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(today);
                    setCalYear(Number(today.slice(0, 4)));
                    setCalMonth(Number(today.slice(5, 7)) - 1);
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium underline cursor-pointer whitespace-nowrap shrink-0"
                  style={{ color: 'var(--accent)' }}
                >
                  Today
                </button>
              )}
            </div>
          </div>

          {/* Real Entry Count + Day / Month Toggle */}
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-mono-tabular" style={{ color: 'var(--ink-secondary)' }}>
              {selectedCheckIns.length} {selectedCheckIns.length === 1 ? 'check-in' : 'check-ins'} on day ·{' '}
              {monthCheckIns.length} in month
            </span>

            <div
              className="inline-flex items-center gap-1 p-1 rounded-lg border"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            >
              <button
                type="button"
                onClick={() => setViewMode('day')}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                style={
                  viewMode === 'day'
                    ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                    : { color: 'var(--ink-secondary)' }
                }
              >
                <Sun className="w-3.5 h-3.5" />
                Day
              </button>
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                style={
                  viewMode === 'month'
                    ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                    : { color: 'var(--ink-secondary)' }
                }
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                Month
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* DAY BENTO DASHBOARD */}
      {viewMode === 'day' ? (
        <div className="grid lg:grid-cols-12 gap-4 items-start">
          {/* LEFT COLUMN: Greeting + Mood Bar + Emotions Radar */}
          <div className="lg:col-span-3 space-y-4">
            {/* Greeting Card */}
            <div
              className="rounded-2xl border p-4 space-y-3"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                    {getTimeGreeting()},
                  </div>
                  <div className="text-base font-semibold truncate">
                    {profile.displayName || 'Friend'}
                  </div>
                  <div className="text-[11px] font-mono-tabular pt-1" style={{ color: 'var(--ink-muted)' }}>
                    Day Started: <span style={{ color: 'var(--ink-primary)' }}>{dayStartedLabel}</span>
                  </div>
                </div>

                {/* Minimal resting cat silhouette SVG */}
                <svg
                  width="58"
                  height="38"
                  viewBox="0 0 64 42"
                  aria-hidden="true"
                  className="shrink-0 opacity-90 mt-2"
                >
                  <path
                    d="M12 34 C12 20, 22 14, 34 15 C42 16, 47 21, 48 26 C53 26, 58 29, 57 33 C56 35, 50 35, 45 34 L16 34 Z"
                    fill="var(--ink-primary)"
                  />
                  <circle cx="43" cy="20" r="7" fill="var(--ink-primary)" />
                  <polygon points="38,15 39,8 43,14" fill="var(--ink-primary)" />
                  <polygon points="44,14 48,8 49,15" fill="var(--ink-primary)" />
                  <path
                    d="M13 33 C6 33, 4 27, 9 25"
                    fill="none"
                    stroke="var(--ink-primary)"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                </svg>
              </div>

              <div
                className="h-2 w-full rounded-full overflow-hidden border"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${dayElapsedPct}%`, backgroundColor: 'var(--accent)' }}
                />
              </div>
            </div>

            {/* Mood Bar Card (real emotion share, zero numeric scale) */}
            <div
              className="rounded-2xl border p-4 space-y-3.5"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Mood</h3>
                  <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    Distribution
                  </div>
                </div>
                <div
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                >
                  <button
                    type="button"
                    onClick={() => setAnalyticsScope('today')}
                    className="px-2 py-0.5 text-[10px] font-medium rounded-md cursor-pointer"
                    style={
                      analyticsScope === 'today'
                        ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                        : { color: 'var(--ink-muted)' }
                    }
                  >
                    Day
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnalyticsScope('month')}
                    className="px-2 py-0.5 text-[10px] font-medium rounded-md cursor-pointer"
                    style={
                      analyticsScope === 'month'
                        ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                        : { color: 'var(--ink-muted)' }
                    }
                  >
                    Month
                  </button>
                </div>
              </div>

              {emotionBreakdown.total === 0 ? (
                <div className="space-y-2 py-2">
                  <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                    Log check-ins to see your emotion breakdown.
                  </p>
                  <div
                    className="h-2.5 w-full rounded-full"
                    style={{ backgroundColor: 'var(--ring-track)' }}
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {emotionBreakdown.rows.slice(0, 6).map((row, idx) => {
                      const pct = Math.round((row.count / emotionBreakdown.total) * 100);
                      const isFiltered = emotionFilter.toLowerCase() === row.label.toLowerCase();
                      return (
                        <button
                          key={row.label}
                          type="button"
                          onClick={() =>
                            setEmotionFilter(isFiltered ? 'all' : row.label)
                          }
                          title={`${row.label} (${row.count}) — click to filter`}
                          className="flex flex-col items-center gap-1 p-1.5 rounded-lg cursor-pointer transition-colors"
                          style={
                            isFiltered
                              ? { backgroundColor: 'var(--bg-tint)' }
                              : undefined
                          }
                        >
                          <span className="text-xl leading-none">{row.emoji}</span>
                          <span
                            className="w-4 h-0.5 rounded-full"
                            style={{ backgroundColor: paletteSwatches[idx % paletteSwatches.length] }}
                          />
                          <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-secondary)' }}>
                            {pct}%
                          </span>
                          <span className="text-[10px] truncate max-w-full" style={{ color: 'var(--ink-muted)' }}>
                            {row.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Proportional Multi-Segment Bar */}
                  <div
                    className="h-2.5 w-full rounded-full overflow-hidden flex"
                    style={{ backgroundColor: 'var(--ring-track)' }}
                  >
                    {emotionBreakdown.rows.map((row, idx) => {
                      const pct = (row.count / emotionBreakdown.total) * 100;
                      return (
                        <div
                          key={row.label}
                          style={{
                            width: `${pct}%`,
                            backgroundColor: paletteSwatches[idx % paletteSwatches.length],
                          }}
                          title={`${row.label}: ${row.count}`}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Emotions Radar Card */}
            <div
              className="rounded-2xl border p-4 space-y-2"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold">Emotions</h3>
                  <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    Radar · {analyticsScope === 'today' ? 'Day' : 'Month'}
                  </div>
                </div>
                <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                  {emotionBreakdown.total} total
                </span>
              </div>

              <div className="flex justify-center py-1">
                <svg width="230" height="210" viewBox="0 0 230 210" aria-label="Emotions radar chart">
                  {/* Concentric Hexagon Webs */}
                  {[0.25, 0.5, 0.75, 1].map((scale) => {
                    const cx = 115;
                    const cy = 105;
                    const r = 64 * scale;
                    const pts = radarAxes
                      .map((_, i) => {
                        const angle = (-Math.PI / 2) + (i * 2 * Math.PI) / 6;
                        return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`;
                      })
                      .join(' ');
                    return (
                      <polygon
                        key={scale}
                        points={pts}
                        fill="none"
                        stroke="var(--border-hairline)"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {/* Spokes */}
                  {radarAxes.map((_, i) => {
                    const cx = 115;
                    const cy = 105;
                    const angle = (-Math.PI / 2) + (i * 2 * Math.PI) / 6;
                    const x2 = cx + 64 * Math.cos(angle);
                    const y2 = cy + 64 * Math.sin(angle);
                    return (
                      <line
                        key={i}
                        x1={cx}
                        y1={cy}
                        x2={x2}
                        y2={y2}
                        stroke="var(--border-hairline)"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {/* Data Polygon */}
                  {emotionBreakdown.total > 0 && (() => {
                    const cx = 115;
                    const cy = 105;
                    const polyPts = radarAxes
                      .map((ax, i) => {
                        const ratio = ax.count === 0 ? 0.08 : 0.22 + 0.78 * (ax.count / maxRadarCount);
                        const r = 64 * ratio;
                        const angle = (-Math.PI / 2) + (i * 2 * Math.PI) / 6;
                        return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`;
                      })
                      .join(' ');
                    return (
                      <polygon
                        points={polyPts}
                        fill="var(--accent)"
                        fillOpacity="0.22"
                        stroke="var(--accent)"
                        strokeWidth="2"
                      />
                    );
                  })()}

                  {/* Data Vertex Dots & Emoji Labels */}
                  {radarAxes.map((ax, i) => {
                    const cx = 115;
                    const cy = 105;
                    const angle = (-Math.PI / 2) + (i * 2 * Math.PI) / 6;
                    const ratio =
                      emotionBreakdown.total === 0
                        ? 0
                        : ax.count === 0
                        ? 0.08
                        : 0.22 + 0.78 * (ax.count / maxRadarCount);
                    const px = cx + 64 * ratio * Math.cos(angle);
                    const py = cy + 64 * ratio * Math.sin(angle);
                    const lx = cx + 84 * Math.cos(angle);
                    const ly = cy + 84 * Math.sin(angle);

                    return (
                      <g key={`${ax.label}-${i}`}>
                        {ax.count > 0 && (
                          <circle cx={px} cy={py} r="3.5" fill="var(--accent-bright)" />
                        )}
                        <text
                          x={lx}
                          y={ly + 4}
                          textAnchor="middle"
                          fontSize="14"
                        >
                          <title>{`${ax.label}: ${ax.count}`}</title>
                          {ax.emoji}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>

          {/* CENTER COLUMN: My Goal + Mood Journal Grid Card + Dedicated Daily Habits Card */}
          <div className="lg:col-span-6 space-y-4">
            {/* My Goal Card */}
            <div
              className="rounded-2xl border p-4 space-y-2.5"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Target className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                  <span>My Goal</span>
                </div>
                <div className="flex items-center gap-2">
                  {profile.pinnedGoalTitle && !goalDraft.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        const clipped = profile.pinnedGoalTitle.slice(0, 120);
                        setGoalDraft(clipped);
                        void saveDailyJournalGoal(uid, selectedDate, clipped, selectedEntry);
                      }}
                      className="text-[11px] underline cursor-pointer whitespace-nowrap shrink-0"
                      style={{ color: 'var(--accent)' }}
                    >
                      Use pinned goal
                    </button>
                  )}
                  {goalSavedToast && (
                    <span className="text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                      Saved
                    </span>
                  )}
                </div>
              </div>

              <input
                type="text"
                maxLength={120}
                value={goalDraft}
                onChange={(e) => setGoalDraft(e.target.value)}
                onBlur={() => void handleSaveGoal()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
                placeholder="What is your main goal or intention for today?"
                className="w-full px-3 py-2 text-sm rounded-xl border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
              <div className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                {goalDraft.length} / 120
              </div>
            </div>

            {/* MOOD JOURNAL GRID-PAPER CENTERPIECE CARD */}
            <div
              className="rounded-2xl border p-5 md:p-6 space-y-6"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px)',
                backgroundSize: '24px 24px',
              }}
            >
              {/* Top Toolbar: Past Entries & Filter */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setViewMode('month')}
                  className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer hover:opacity-85 whitespace-nowrap shrink-0"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Past Entries
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowFilterMenu((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer px-2.5 py-1 rounded-lg border whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: emotionFilter !== 'all' ? 'var(--accent)' : 'var(--border-hairline)',
                      color: emotionFilter !== 'all' ? 'var(--accent)' : 'var(--ink-secondary)',
                    }}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    {emotionFilter === 'all' ? 'Filter' : emotionFilter}
                  </button>

                  {showFilterMenu && (
                    <div
                      className="absolute right-0 mt-1.5 w-44 rounded-xl border p-1.5 z-20 space-y-0.5"
                      style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setEmotionFilter('all');
                          setShowFilterMenu(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs cursor-pointer"
                        style={
                          emotionFilter === 'all'
                            ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                            : { color: 'var(--ink-secondary)' }
                        }
                      >
                        All Emotions
                      </button>
                      {savedEmotions.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => {
                            setEmotionFilter(em);
                            setShowFilterMenu(false);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs cursor-pointer truncate"
                          style={
                            emotionFilter.toLowerCase() === em.toLowerCase()
                              ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                              : { color: 'var(--ink-secondary)' }
                          }
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Botanical Script Centerpiece & + Add Entry CTA */}
              <div className="flex flex-col items-center text-center space-y-4 py-2">
                <div className="flex items-center justify-center gap-2.5">
                  {/* Left Botanical Accent SVG */}
                  <svg width="42" height="36" viewBox="0 0 42 36" aria-hidden="true" className="shrink-0">
                    <path
                      d="M36 30 C24 25, 16 18, 9 7"
                      fill="none"
                      stroke="var(--ink-muted)"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                    <ellipse cx="14" cy="12" rx="5.5" ry="3" transform="rotate(-35 14 12)" fill="var(--accent)" opacity="0.85" />
                    <ellipse cx="22" cy="19" rx="5" ry="2.8" transform="rotate(-15 22 19)" fill="var(--accent-deep)" opacity="0.85" />
                    <circle cx="8" cy="7" r="3" fill="var(--pink-border)" opacity="0.85" />
                  </svg>

                  <h2 className="font-serif-editorial italic text-2xl md:text-3xl tracking-tight text-white">
                    mood journal
                  </h2>

                  {/* Right Botanical Accent SVG */}
                  <svg width="42" height="36" viewBox="0 0 42 36" aria-hidden="true" className="shrink-0">
                    <path
                      d="M6 30 C18 25, 26 18, 33 7"
                      fill="none"
                      stroke="var(--ink-muted)"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                    <ellipse cx="28" cy="12" rx="5.5" ry="3" transform="rotate(35 28 12)" fill="var(--accent-bright)" opacity="0.85" />
                    <ellipse cx="20" cy="19" rx="5" ry="2.8" transform="rotate(15 20 19)" fill="var(--accent)" opacity="0.85" />
                    <circle cx="34" cy="7" r="3" fill="var(--accent-light)" opacity="0.85" />
                  </svg>
                </div>

                <button
                  type="button"
                  onClick={() => openNewCheckInModal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Entry
                </button>
              </div>

              {/* Chronological Check-In Timeline for Selected Day */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold">{centerDateTitle}</div>
                    <div className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                      « · ◈ · »
                    </div>
                  </div>
                  {periodSet.has(selectedDate) && (
                    <span className="text-[11px] font-medium" style={{ color: 'var(--pink-text)' }}>
                      Period / Excused Day
                    </span>
                  )}
                </div>

                {visibleCheckIns.length === 0 ? (
                  <div
                    className="rounded-xl border p-4 text-center space-y-1.5"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  >
                    <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                      {emotionFilter === 'all'
                        ? 'No mood check-ins logged for this day yet.'
                        : `No "${emotionFilter}" check-ins on this day.`}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {visibleCheckIns.map((chk) => {
                      const embedUrl = parseSpotifyEmbedUrl(chk.spotifyUrl);
                      return (
                        <div
                          key={chk.id}
                          className="rounded-xl border p-3.5 space-y-2.5"
                          style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="text-xs font-mono-tabular shrink-0"
                                style={{ color: 'var(--ink-muted)' }}
                              >
                                {chk.timeLabel}
                              </span>
                              <span aria-hidden="true" style={{ color: 'var(--ink-muted)' }}>
                                →
                              </span>
                              <span className="text-base leading-none shrink-0">{chk.moodEmoji}</span>
                              <span className="text-xs font-semibold truncate">{chk.moodLabel}</span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditCheckInModal(chk)}
                                aria-label="Edit check-in"
                                className="p-1.5 rounded-lg opacity-65 hover:opacity-100 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {selectedEntry && (
                                <button
                                  type="button"
                                  onClick={() => void deleteJournalCheckIn(uid, selectedEntry, chk.id)}
                                  aria-label="Delete check-in"
                                  className="p-1.5 rounded-lg opacity-65 hover:opacity-100 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {chk.gratitude && (
                            <p
                              className="font-serif-editorial text-xs leading-relaxed whitespace-pre-line"
                              style={{ color: 'var(--ink-secondary)' }}
                            >
                              {chk.gratitude}
                            </p>
                          )}

                          {chk.spotifyUrl && (
                            <div className="space-y-2 pt-1">
                              {embedUrl ? (
                                <iframe
                                  title={`Spotify track for ${chk.moodLabel}`}
                                  src={embedUrl}
                                  width="100%"
                                  height="80"
                                  allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                                  loading="lazy"
                                  className="rounded-lg border-0"
                                />
                              ) : (
                                <a
                                  href={chk.spotifyUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 text-xs underline"
                                  style={{ color: 'var(--accent)' }}
                                >
                                  <Music className="w-3.5 h-3.5" />
                                  <span>Open Mood Song</span>
                                  <ArrowUpRight className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* DEDICATED DAILY HABITS CARD IN BENTO GRID */}
            <div
              className="rounded-2xl border p-5 space-y-4"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Daily Habits</h2>
                <span className="text-xs font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                  {completedHabitsOnDate}/{secondaryHabits.length} done · {formatShortDate(selectedDate)}
                </span>
              </div>

              <div className="space-y-2">
                {secondaryHabits.map((habit) => {
                  const doneOnDate = habit.completedDates.includes(selectedDate);
                  const liveStreak = computeHabitStreak(habit.completedDates, today);
                  const pct = Math.min(
                    100,
                    Math.round((liveStreak / (habit.targetStreak || 21)) * 100)
                  );
                  return (
                    <div
                      key={habit.id}
                      className="p-3 rounded-xl border space-y-2"
                      style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void toggleHabitDate(uid, habit, selectedDate)}
                          className="flex items-center gap-2.5 cursor-pointer min-w-0 flex-1 text-left"
                        >
                          <span
                            className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                            style={{
                              borderColor: doneOnDate ? 'var(--accent)' : 'var(--border-strong)',
                              backgroundColor: doneOnDate ? 'var(--accent)' : 'transparent',
                              color: 'var(--ink-on-accent)',
                            }}
                          >
                            {doneOnDate && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <span className="text-sm font-medium truncate">{habit.name}</span>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono-tabular" style={{ color: 'var(--accent)' }}>
                            {liveStreak}d streak
                          </span>
                          {!['exercise', 'journaling', 'reading'].includes(habit.key) && (
                            <button
                              type="button"
                              onClick={() => void deleteSecondaryHabit(uid, habit.id)}
                              aria-label={`Delete ${habit.name}`}
                              className="p-1 cursor-pointer opacity-50 hover:opacity-100"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div
                        className="h-1 w-full rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--ring-track)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newHabitName.trim()) return;
                  await createSecondaryHabit(uid, newHabitName, newHabitGoal);
                  setNewHabitName('');
                }}
                className="flex items-center gap-2 pt-2 border-t"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                <input
                  type="text"
                  value={newHabitName}
                  onChange={(e) => setNewHabitName(e.target.value)}
                  placeholder="Add habit..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                />
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={newHabitGoal}
                  onChange={(e) => setNewHabitGoal(Math.max(1, Number(e.target.value) || 21))}
                  title="Target streak days"
                  className="w-16 px-2 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                />
                <button
                  type="submit"
                  disabled={!newHabitName.trim()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </form>
            </div>
          </div>

          {/* RIGHT COLUMN: Today's Prompt + Habit & Focus Ring */}
          <div className="lg:col-span-3 space-y-4">
            {/* Today's Prompt Card */}
            <div
              className="relative rounded-2xl border overflow-hidden p-4 space-y-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                backgroundImage:
                  'radial-gradient(circle at 85% 20%, rgba(216,180,254,0.12), transparent 65%)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Today&apos;s Prompt</h3>
                <button
                  type="button"
                  onClick={() => setPromptOffset((n) => n + 1)}
                  title="Next prompt"
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)', color: 'var(--ink-secondary)' }}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="font-serif-editorial text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                {activePrompt}
              </p>

              <button
                type="button"
                onClick={() => openNewCheckInModal(activePrompt)}
                className="text-xs font-medium underline cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                Write in Journal
              </button>
            </div>

            {/* Habit & Focus Score Ring Card */}
            <div
              className="rounded-2xl border p-5 flex flex-col items-center text-center space-y-4"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <div>
                <h3 className="text-sm font-semibold">Daily Habits Ring</h3>
                <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  Completion
                </div>
              </div>

              <div className="relative inline-flex items-center justify-center">
                <svg width={ringSize} height={ringSize} viewBox={`0 0 ${ringSize} ${ringSize}`} className="-rotate-90">
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={ringRadius}
                    fill="none"
                    stroke="var(--ring-track)"
                    strokeWidth={ringStrokeWidth}
                  />
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={ringRadius}
                    fill="none"
                    stroke={habitPct >= 100 ? 'var(--accent-bright)' : 'var(--accent)'}
                    strokeWidth={ringStrokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringOffset}
                    className="transition-[stroke-dashoffset] duration-300"
                  />
                </svg>
                <div className="absolute flex flex-col items-center">
                  <span className="text-2xl font-bold font-mono-tabular">{habitPct}%</span>
                  <span className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                    {completedHabitsOnDate}/{secondaryHabits.length} habits
                  </span>
                </div>
              </div>

              <div className="space-y-1 text-xs font-mono-tabular" style={{ color: 'var(--ink-secondary)' }}>
                <div>
                  Focus Time: <span style={{ color: 'var(--accent)' }}>{formatFocusDuration(dayFocusMinutes)}</span>
                </div>
                <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  {selectedCheckIns.length} mood {selectedCheckIns.length === 1 ? 'check-in' : 'check-ins'}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* MONTH FULL-YEAR EMOJI + PINK PERIOD CALENDAR VIEW */
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <div
            className="lg:col-span-7 rounded-2xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{calMonthLabel}</h3>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCalYear((y) => y - 1)}
                  title="Previous year"
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftCalMonth(-1)}
                  title="Previous month"
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCalYear(Number(today.slice(0, 4)));
                    setCalMonth(Number(today.slice(5, 7)) - 1);
                    setSelectedDate(today);
                  }}
                  className="px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--accent)' }}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => shiftCalMonth(1)}
                  title="Next month"
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCalYear((y) => y + 1)}
                  title="Next year"
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <ChevronsRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[10px]" style={{ color: 'var(--ink-muted)' }}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {moodGrid.map((cell) => {
                const entry = journalMap.get(cell.dateStr);
                const checkIns = getNormalizedCheckIns(entry);
                const latest = checkIns[checkIns.length - 1];
                const isPeriod = periodSet.has(cell.dateStr);
                const isSelected = cell.dateStr === selectedDate;
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateStr)}
                    className={`min-h-[58px] p-1.5 rounded-xl border flex flex-col items-center justify-between cursor-pointer ${
                      cell.inMonth ? '' : 'opacity-30'
                    }`}
                    style={{
                      backgroundColor: isPeriod
                        ? 'var(--pink-bg)'
                        : isSelected
                        ? 'var(--bg-tint)'
                        : checkIns.length > 0
                        ? 'var(--bg-subtle)'
                        : 'var(--bg-canvas)',
                      borderColor: isSelected
                        ? 'var(--accent)'
                        : isPeriod
                        ? 'var(--pink-border)'
                        : 'var(--border-hairline)',
                      color: isPeriod ? 'var(--pink-text)' : 'var(--ink-primary)',
                    }}
                  >
                    <div className="w-full flex items-center justify-between">
                      <span className="text-[10px] font-mono-tabular">{cell.dayNum}</span>
                      {checkIns.length > 1 && (
                        <span className="text-[9px] font-mono-tabular" style={{ color: 'var(--accent)' }}>
                          ×{checkIns.length}
                        </span>
                      )}
                    </div>
                    {latest?.moodEmoji ? (
                      <span className="text-base leading-none">{latest.moodEmoji}</span>
                    ) : entry?.moodEmoji ? (
                      <span className="text-base leading-none">{entry.moodEmoji}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Month Inspector Panel */}
          <div
            className="lg:col-span-5 rounded-2xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">{formatShortDate(selectedDate)}</h3>
                <div className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                  {selectedCheckIns.length} {selectedCheckIns.length === 1 ? 'check-in' : 'check-ins'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewMode('day')}
                  className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--accent)' }}
                >
                  Open Day View
                </button>
                <button
                  type="button"
                  onClick={() => openNewCheckInModal()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </div>

            {selectedEntry?.dailyGoal && (
              <div
                className="px-3 py-2 rounded-lg border text-xs"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <span style={{ color: 'var(--accent)' }}>Goal: </span>
                <span>{selectedEntry.dailyGoal}</span>
              </div>
            )}

            {selectedCheckIns.length === 0 ? (
              <p className="text-xs py-4" style={{ color: 'var(--ink-muted)' }}>
                No check-ins recorded on {formatShortDate(selectedDate)}.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {selectedCheckIns.map((chk) => (
                  <div
                    key={chk.id}
                    className="p-3 rounded-xl border space-y-1.5"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                          {chk.timeLabel}
                        </span>
                        <span className="text-base">{chk.moodEmoji}</span>
                        <span className="text-xs font-semibold">{chk.moodLabel}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditCheckInModal(chk)}
                        className="p-1 opacity-65 hover:opacity-100 cursor-pointer"
                        aria-label="Edit check-in"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {chk.gratitude && (
                      <p className="font-serif-editorial text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                        {chk.gratitude}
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
            )}
          </div>
        </div>
      )}

      {/* "HOW ARE YOU FEELING NOW?" CHECK-IN MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCheckIn}
            className="max-w-xl w-full rounded-2xl border p-6 space-y-5 max-h-[92vh] overflow-y-auto"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-xl font-bold tracking-tight">How are you feeling now?</h3>
                <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                  Pick or create your emotion for {formatShortDate(selectedDate)}—express yourself freely without numbers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg cursor-pointer opacity-75 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Glowing Emoji Selector Row */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-center gap-2.5 py-2">
                {PRESET_EMOJIS.map((em) => {
                  const active = selectedEmoji === em;
                  return (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setSelectedEmoji(em)}
                      className="relative flex flex-col items-center justify-center w-11 h-12 rounded-xl cursor-pointer transition-transform duration-150 hover:scale-105"
                      style={
                        active
                          ? {
                              transform: 'scale(1.16)',
                              filter: 'drop-shadow(0 0 12px var(--accent))',
                            }
                          : { opacity: 0.7 }
                      }
                    >
                      <span className="text-2xl leading-none">{em}</span>
                      {active && (
                        <span
                          className="mt-1.5 w-6 h-0.5 rounded-full"
                          style={{ backgroundColor: 'var(--accent-bright)' }}
                        />
                      )}
                    </button>
                  );
                })}
                <input
                  type="text"
                  maxLength={8}
                  value={selectedEmoji}
                  onChange={(e) => setSelectedEmoji(e.target.value)}
                  aria-label="Custom emoji"
                  title="Type any emoji"
                  className="w-11 h-11 text-center rounded-xl border text-lg outline-none"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                />
              </div>
            </div>

            {/* Pick or Create Custom Emotion (Strictly Number-Free) */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5 justify-center">
                {savedEmotions.map((emotion) => {
                  const active = selectedEmotion.toLowerCase() === emotion.toLowerCase();
                  return (
                    <button
                      key={emotion}
                      type="button"
                      onClick={() => setSelectedEmotion(emotion)}
                      className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors"
                      style={
                        active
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
                      {emotion}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newEmotionInput}
                  onChange={(e) => setNewEmotionInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleCreateCustomEmotion();
                    }
                  }}
                  placeholder="Type a new emotion (e.g. sad, ill, calm)..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                />
                <button
                  type="button"
                  onClick={() => void handleCreateCustomEmotion()}
                  className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--accent)',
                  }}
                >
                  Save Option
                </button>
              </div>
            </div>

            {/* [ Write | Music ] Switch & Save Entry CTA */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <div
                className="inline-flex items-center gap-1 p-1 rounded-lg border"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <button
                  type="button"
                  onClick={() => setModalTab('write')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                  style={
                    modalTab === 'write'
                      ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                      : { color: 'var(--ink-secondary)' }
                  }
                >
                  <PenLine className="w-3.5 h-3.5" />
                  Write
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab('music')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                  style={
                    modalTab === 'music'
                      ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                      : { color: 'var(--ink-secondary)' }
                  }
                >
                  <Music className="w-3.5 h-3.5" />
                  Music
                </button>
              </div>

              <button
                type="submit"
                disabled={savingCheckIn}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                {savingCheckIn ? 'Saving...' : editingCheckInId ? 'Update Entry' : 'Save Entry'}
              </button>
            </div>

            {/* Tab Content: Write (Gratitude Only) vs Music (Spotify Song Link) */}
            {modalTab === 'write' ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
                  Alhamdulillah / Gratitude Note
                </label>
                <textarea
                  rows={4}
                  value={gratitudeDraft}
                  onChange={(e) => setGratitudeDraft(e.target.value)}
                  placeholder="Write something you are grateful for right now..."
                  className="w-full p-3.5 text-xs rounded-xl border outline-none resize-none leading-relaxed"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                />
              </div>
            ) : (
              <div
                className="rounded-xl border p-4 space-y-3"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <div className="text-center space-y-1">
                  <div className="text-xs font-medium">
                    Add a link to the Spotify song that describes your mood
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    Paste any Spotify track, album, or playlist link
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="url"
                    value={spotifyDraft}
                    onChange={(e) => setSpotifyDraft(e.target.value)}
                    placeholder="https://open.spotify.com/track/..."
                    className="flex-1 px-3 py-2 text-xs rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                  />
                  {spotifyDraft && (
                    <button
                      type="button"
                      onClick={() => setSpotifyDraft('')}
                      className="px-3 py-2 rounded-lg border text-xs cursor-pointer"
                      style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-secondary)' }}
                    >
                      Clear
                    </button>
                  )}
                </div>

                {previewSpotifyEmbed && (
                  <iframe
                    title="Spotify preview"
                    src={previewSpotifyEmbed}
                    width="100%"
                    height="80"
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                    loading="lazy"
                    className="rounded-lg border-0"
                  />
                )}
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
};
