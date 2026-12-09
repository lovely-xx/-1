import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Droplets,
  LocateFixed,
  Mail,
  MessageSquare,
  Minus,
  Moon,
  MoonStar,
  Plus,
  Settings,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { PRAYER_HADITHS } from '../data/hadiths';
import {
  DutyGoal,
  DutyGoalPeriod,
  DutyLog,
  HabitItem,
  LapseLog,
  PrayerKey,
  PrayerSchedule,
  UserProfile,
} from '../types';
import {
  computeHabitStreak,
  computeMissedDays,
  computePrayerMissedDays,
  diffDays,
  formatShortDate,
  getMonthBucketKey,
  getWeekBucketKey,
  hashDateSeed,
  todayStr,
} from '../utils/date';
import {
  createDutyGoal,
  createEmptyDutyPrayers,
  DEFAULT_PRAYER_SCHEDULE,
  deleteDutyGoal,
  markLapsePartnerNotified,
  saveDutyLog,
  submitLapseCheckIn,
  togglePrayerFardWithDuty,
  updateDutyGoalProgress,
  updatePartnerSettings,
  updatePrayerSchedule,
  updateRamadanMode,
} from '../services/workspaceDb';

interface DutiesViewProps {
  uid: string;
  profile: UserProfile;
  habits: HabitItem[];
  dutyLogs: DutyLog[];
  dutyGoals: DutyGoal[];
  lapseLogs: LapseLog[];
}

const PRAYER_META: Array<{ key: PrayerKey; label: string }> = [
  { key: 'fajr', label: 'Fajr' },
  { key: 'dhuhr', label: 'Dhuhr' },
  { key: 'asr', label: 'Asr' },
  { key: 'maghrib', label: 'Maghrib' },
  { key: 'isha', label: 'Isha' },
];

const PERIOD_LABELS: Record<DutyGoalPeriod, string> = {
  today: 'Today',
  week: 'This Week',
  month: 'This Month',
};

const GOAL_PRESETS: Array<{ title: string; targetCount: number; unit: string; period: DutyGoalPeriod }> = [
  { title: 'Quran Reading', targetCount: 10, unit: 'pages', period: 'today' },
  { title: 'Sunnah Prayers', targetCount: 12, unit: 'rakats', period: 'today' },
  { title: 'Weekly Quran Khatam', targetCount: 7, unit: 'juz', period: 'week' },
  { title: 'Monthly Sunnah Fast', targetCount: 8, unit: 'days', period: 'month' },
];

function parseTimeMinutes(hhmm: string): number {
  const parts = hhmm.split(':').map(Number);
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return 0;
  return parts[0] * 60 + parts[1];
}

function format12Hour(hhmm: string): string {
  const parts = hhmm.split(':').map(Number);
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return hhmm;
  const h24 = parts[0];
  const m = parts[1];
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function formatDurationUntil(minutesDiff: number): string {
  const total = Math.max(0, Math.round(minutesDiff));
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export const DutiesView: React.FC<DutiesViewProps> = ({
  uid,
  profile,
  habits,
  dutyLogs,
  dutyGoals,
  lapseLogs,
}) => {
  const today = todayStr();
  const [selectedDate, setSelectedDate] = useState(today);
  const [hadithOffset, setHadithOffset] = useState(0);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Prayer Schedule Modal / Fetcher
  const schedule: PrayerSchedule = profile.prayerSchedule || DEFAULT_PRAYER_SCHEDULE;
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [draftSchedule, setDraftSchedule] = useState<PrayerSchedule>(schedule);
  const [cityQuery, setCityQuery] = useState('');
  const [countryQuery, setCountryQuery] = useState('');
  const [fetchingTimes, setFetchingTimes] = useState(false);
  const [scheduleNotice, setScheduleNotice] = useState('');

  // Daily/Weekly/Monthly Habit Goal Creator
  const [goalTitle, setGoalTitle] = useState('');
  const [goalPeriod, setGoalPeriod] = useState<DutyGoalPeriod>('today');
  const [goalTarget, setGoalTarget] = useState(10);
  const [goalUnit, setGoalUnit] = useState('pages');

  // Settings panel
  const [showSettings, setShowSettings] = useState(false);
  const [sDisplayName, setSDisplayName] = useState(profile.displayName);
  const [sPartnerName, setSPartnerName] = useState(profile.partnerName);
  const [sPartnerContact, setSPartnerContact] = useState(profile.partnerContact);

  // >5-day lapse modal
  const [activeLapseHabit, setActiveLapseHabit] = useState<{ habit: HabitItem; missedDays: number } | null>(null);
  const [hasPlan, setHasPlan] = useState(true);
  const [excuseText, setExcuseText] = useState('');
  const [recoveryPlanText, setRecoveryPlanText] = useState('');
  const [createShareLink, setCreateShareLink] = useState(true);
  const [completedLapseResult, setCompletedLapseResult] = useState<{
    lapseId: string;
    reportId: string;
    habitName: string;
    missedDays: number;
    excuse: string;
    recoveryPlan: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const dutyMap = useMemo(() => {
    const m = new Map<string, DutyLog>();
    dutyLogs.forEach((d) => m.set(d.date, d));
    return m;
  }, [dutyLogs]);

  const periodDates = useMemo(() => {
    const s = new Set<string>();
    dutyLogs.forEach((d) => {
      if (d.isPeriodDay) s.add(d.date);
    });
    return s;
  }, [dutyLogs]);

  const currentDuty: DutyLog = dutyMap.get(selectedDate) || {
    id: selectedDate,
    ownerId: uid,
    date: selectedDate,
    prayers: createEmptyDutyPrayers(),
    isPeriodDay: false,
    quranRead: false,
    quranMinutes: 15,
    fasted: false,
    fastNote: 'Ramadan',
  };

  const prayerHabitsMap = useMemo(() => {
    const m = new Map<PrayerKey, HabitItem>();
    habits
      .filter((h) => h.category === 'prayer')
      .forEach((h) => {
        m.set(h.key as PrayerKey, h);
      });
    return m;
  }, [habits]);

  // Live prayer timeline calculation
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const prayerMinutes = useMemo(
    () => ({
      fajr: parseTimeMinutes(schedule.fajr),
      fajrEnd: parseTimeMinutes(schedule.fajrEnd),
      dhuhr: parseTimeMinutes(schedule.dhuhr),
      asr: parseTimeMinutes(schedule.asr),
      maghrib: parseTimeMinutes(schedule.maghrib),
      isha: parseTimeMinutes(schedule.isha),
      ishaEnd: parseTimeMinutes(schedule.ishaEnd),
    }),
    [schedule]
  );

  const timelineState = useMemo(() => {
    const ordered: Array<{ key: PrayerKey; label: string; startMins: number; timeStr: string }> = [
      { key: 'fajr', label: 'Fajr', startMins: prayerMinutes.fajr, timeStr: schedule.fajr },
      { key: 'dhuhr', label: 'Dhuhr', startMins: prayerMinutes.dhuhr, timeStr: schedule.dhuhr },
      { key: 'asr', label: 'Asr', startMins: prayerMinutes.asr, timeStr: schedule.asr },
      { key: 'maghrib', label: 'Maghrib', startMins: prayerMinutes.maghrib, timeStr: schedule.maghrib },
      { key: 'isha', label: 'Isha', startMins: prayerMinutes.isha, timeStr: schedule.isha },
    ];

    let nextIndex = ordered.findIndex((p) => nowMinutes < p.startMins);
    let nextPrayer = nextIndex >= 0 ? ordered[nextIndex] : ordered[0];
    let minsUntilNext =
      nextIndex >= 0
        ? nextPrayer.startMins - nowMinutes
        : 1440 - nowMinutes + ordered[0].startMins;

    // Vertical timeline progress (0% at Fajr row -> 25% Dhuhr -> 50% Asr -> 75% Maghrib -> 100% Isha)
    let progressPct = 0;
    if (nowMinutes < ordered[0].startMins) {
      progressPct = 4;
    } else if (nowMinutes >= ordered[4].startMins) {
      progressPct = 100;
    } else {
      for (let i = 0; i < 4; i += 1) {
        const a = ordered[i].startMins;
        const b = ordered[i + 1].startMins;
        if (nowMinutes >= a && nowMinutes < b) {
          const frac = (nowMinutes - a) / Math.max(1, b - a);
          progressPct = (i + frac) * 25;
          break;
        }
      }
    }

    return {
      nextKey: nextPrayer.key,
      nextLabel: nextPrayer.label,
      nextTimeStr: nextPrayer.timeStr,
      minsUntilNext,
      progressPct: Math.max(0, Math.min(100, progressPct)),
    };
  }, [nowMinutes, prayerMinutes, schedule]);

  // Quran 5-day reminder check
  const mostRecentQuranDate = useMemo(() => {
    const loggedDates = dutyLogs
      .filter((d) => d.quranRead)
      .map((d) => d.date)
      .sort();
    const fromLogs = loggedDates.length ? loggedDates[loggedDates.length - 1] : '';
    const fromProfile = profile.lastQuranDate || '';
    return fromLogs > fromProfile ? fromLogs : fromProfile;
  }, [dutyLogs, profile.lastQuranDate]);

  const daysSinceQuran = mostRecentQuranDate ? diffDays(mostRecentQuranDate, today) : 999;
  const showQuranReminder =
    !currentDuty.quranRead && daysSinceQuran >= 5 && (mostRecentQuranDate !== '' || dutyLogs.length > 0);

  // Ramadan fast stats
  const totalFastsLogged = useMemo(() => dutyLogs.filter((d) => d.fasted).length, [dutyLogs]);

  // Lapse Detection across all prayers (exempting period days!) & secondary habits
  const lapsedHabits = useMemo(() => {
    return habits
      .map((h) => ({
        habit: h,
        missedDays:
          h.category === 'prayer'
            ? computePrayerMissedDays(h.lastCompletedDate, today, periodDates)
            : computeMissedDays(h.lastCompletedDate, today),
      }))
      .filter((item) => item.missedDays > 5);
  }, [habits, today, periodDates]);

  const activeHadith = useMemo(() => {
    const idx = (hashDateSeed(today) + hadithOffset) % PRAYER_HADITHS.length;
    return PRAYER_HADITHS[idx];
  }, [today, hadithOffset]);

  const togglePeriodDay = async () => {
    await saveDutyLog(uid, selectedDate, {
      prayers: currentDuty.prayers,
      isPeriodDay: !currentDuty.isPeriodDay,
      quranRead: currentDuty.quranRead,
      quranMinutes: currentDuty.quranMinutes,
      fasted: currentDuty.fasted,
      fastNote: currentDuty.fastNote,
    });
  };

  const toggleExtraPrayer = async (prayerKey: PrayerKey, field: 'sunnah' | 'nafl') => {
    const nextPrayers = { ...currentDuty.prayers };
    const prev = nextPrayers[prayerKey] || { fard: false, sunnah: false, nafl: false };
    nextPrayers[prayerKey] = { ...prev, [field]: !prev[field] };
    await saveDutyLog(uid, selectedDate, {
      prayers: nextPrayers,
      isPeriodDay: currentDuty.isPeriodDay,
      quranRead: currentDuty.quranRead,
      quranMinutes: currentDuty.quranMinutes,
      fasted: currentDuty.fasted,
      fastNote: currentDuty.fastNote,
    });
  };

  const toggleQuran = async (nextRead: boolean, nextMinutes = currentDuty.quranMinutes || 15) => {
    await saveDutyLog(
      uid,
      selectedDate,
      {
        prayers: currentDuty.prayers,
        isPeriodDay: currentDuty.isPeriodDay,
        quranRead: nextRead,
        quranMinutes: nextMinutes,
        fasted: currentDuty.fasted,
        fastNote: currentDuty.fastNote,
      },
      nextRead && selectedDate > (profile.lastQuranDate || '') ? selectedDate : undefined
    );
  };

  const toggleFast = async (nextFasted: boolean, nextNote = currentDuty.fastNote || 'Ramadan') => {
    await saveDutyLog(uid, selectedDate, {
      prayers: currentDuty.prayers,
      isPeriodDay: currentDuty.isPeriodDay,
      quranRead: currentDuty.quranRead,
      quranMinutes: currentDuty.quranMinutes,
      fasted: nextFasted,
      fastNote: nextNote,
    });
  };

  const fetchByGeolocation = () => {
    if (!navigator.geolocation) {
      setScheduleNotice('Geolocation is unavailable in this browser. Enter your city or edit times below.');
      return;
    }
    setFetchingTimes(true);
    setScheduleNotice('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await fetch(
            `https://api.aladhan.com/v1/timings?latitude=${pos.coords.latitude}&longitude=${pos.coords.longitude}`
          );
          const json = await res.json();
          const t = json?.data?.timings;
          if (t) {
            const clean = (s: string) => String(s).slice(0, 5);
            setDraftSchedule({
              fajr: clean(t.Fajr),
              fajrEnd: clean(t.Sunrise),
              dhuhr: clean(t.Dhuhr),
              asr: clean(t.Asr),
              maghrib: clean(t.Maghrib),
              isha: clean(t.Isha),
              ishaEnd: clean(t.Fajr),
              cityLabel: json?.data?.meta?.timezone || 'Current Location',
            });
            setScheduleNotice('Fetched live prayer times for your location. Click Save to apply.');
          }
        } catch {
          setScheduleNotice('Could not reach prayer time service. You can edit times manually.');
        } finally {
          setFetchingTimes(false);
        }
      },
      () => {
        setFetchingTimes(false);
        setScheduleNotice('Location permission denied. Enter your city or edit times manually.');
      }
    );
  };

  const fetchByCity = async () => {
    if (!cityQuery.trim()) return;
    setFetchingTimes(true);
    setScheduleNotice('');
    try {
      const url = `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(
        cityQuery.trim()
      )}&country=${encodeURIComponent(countryQuery.trim() || 'US')}`;
      const res = await fetch(url);
      const json = await res.json();
      const t = json?.data?.timings;
      if (t) {
        const clean = (s: string) => String(s).slice(0, 5);
        setDraftSchedule({
          fajr: clean(t.Fajr),
          fajrEnd: clean(t.Sunrise),
          dhuhr: clean(t.Dhuhr),
          asr: clean(t.Asr),
          maghrib: clean(t.Maghrib),
          isha: clean(t.Isha),
          ishaEnd: clean(t.Fajr),
          cityLabel: `${cityQuery.trim()}${countryQuery.trim() ? `, ${countryQuery.trim()}` : ''}`,
        });
        setScheduleNotice('Loaded city schedule. Click Save to apply.');
      } else {
        setScheduleNotice('City not found. Please check spelling or edit manually.');
      }
    } catch {
      setScheduleNotice('Could not reach prayer time service.');
    } finally {
      setFetchingTimes(false);
    }
  };

  const handleAddDutyGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    await createDutyGoal(uid, {
      title: goalTitle,
      period: goalPeriod,
      targetCount: goalTarget,
      unit: goalUnit,
    });
    setGoalTitle('');
  };

  const getBucketForGoal = (period: DutyGoalPeriod): string => {
    if (period === 'today') return selectedDate;
    if (period === 'week') return getWeekBucketKey(selectedDate);
    return getMonthBucketKey(selectedDate);
  };

  const handleLapseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLapseHabit || !excuseText.trim() || !recoveryPlanText.trim()) return;
    const res = await submitLapseCheckIn(uid, {
      habitId: activeLapseHabit.habit.id,
      habitName: activeLapseHabit.habit.name,
      missedDays: activeLapseHabit.missedDays,
      hasPlan,
      excuse: excuseText,
      recoveryPlan: recoveryPlanText,
      createShareLink,
      senderLabel: profile.displayName || 'Accountability Member',
    });
    setCompletedLapseResult({
      lapseId: res.lapseId,
      reportId: res.reportId,
      habitName: activeLapseHabit.habit.name,
      missedDays: activeLapseHabit.missedDays,
      excuse: excuseText.trim(),
      recoveryPlan: recoveryPlanText.trim(),
    });
    setActiveLapseHabit(null);
    setExcuseText('');
    setRecoveryPlanText('');
  };

  const shareUrl = completedLapseResult?.reportId
    ? `${window.location.origin}/#/report/${completedLapseResult.reportId}`
    : '';

  const partnerMessageBody = completedLapseResult
    ? `Assalamu alaikum${profile.partnerName ? ` ${profile.partnerName}` : ''},\n\nI'm sharing an accountability check-in because I missed "${completedLapseResult.habitName}" for ${completedLapseResult.missedDays} days.\n\nReason: ${completedLapseResult.excuse}\n\nPlan to get back on track: ${completedLapseResult.recoveryPlan}${
        shareUrl ? `\n\nView check-in summary: ${shareUrl}` : ''
      }`
    : '';

  const mailtoHref =
    completedLapseResult &&
    `mailto:${encodeURIComponent(profile.partnerContact.includes('@') ? profile.partnerContact : '')}?subject=${encodeURIComponent(
      `Accountability Check-in: ${completedLapseResult.habitName}`
    )}&body=${encodeURIComponent(partnerMessageBody)}`;

  const whatsappDigits = profile.partnerContact.replace(/[^\d]/g, '');
  const whatsappHref =
    completedLapseResult &&
    `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(partnerMessageBody)}`;

  return (
    <div className="max-w-5xl mx-auto p-5 md:p-8 space-y-6">
      {/* Top Bar: Date + Accountability Partner Settings */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value || today)}
            className="px-3 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          />
          {selectedDate !== today && (
            <button
              type="button"
              onClick={() => setSelectedDate(today)}
              className="text-xs underline cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              Today
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowSettings((s) => !s)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <Settings className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
          Accountability Partner
        </button>
      </div>

      {showSettings && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await updatePartnerSettings(
              uid,
              sDisplayName,
              sPartnerName,
              sPartnerContact,
              profile.prayerStreakGoal || 30
            );
            setShowSettings(false);
          }}
          className="rounded-xl border p-5 grid sm:grid-cols-3 gap-3 items-end"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div>
            <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
              Your Name
            </label>
            <input
              type="text"
              value={sDisplayName}
              onChange={(e) => setSDisplayName(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border outline-none"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
              Partner Name
            </label>
            <input
              type="text"
              value={sPartnerName}
              onChange={(e) => setSPartnerName(e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-1.5 text-xs rounded-lg border outline-none"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            />
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                Partner Email or WhatsApp
              </label>
              <input
                type="text"
                value={sPartnerContact}
                onChange={(e) => setSPartnerContact(e.target.value)}
                placeholder="email or +1555..."
                className="w-full px-3 py-1.5 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
            >
              Save
            </button>
          </div>
        </form>
      )}

      {/* 1. FIVE DAILY PRAYERS + SCHEDULE TIMES + RIGHT VERTICAL UPCOMING PROGRESS BAR */}
      <section
        className="rounded-2xl border p-5 md:p-6 space-y-5"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <MoonStar className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            <div>
              <h2 className="text-base font-semibold">Five Daily Prayers</h2>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                Next: <strong style={{ color: 'var(--accent)' }}>{timelineState.nextLabel}</strong> at{' '}
                {format12Hour(timelineState.nextTimeStr)} (in {formatDurationUntil(timelineState.minsUntilNext)})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDraftSchedule(schedule);
                setScheduleNotice('');
                setShowScheduleModal((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--ink-secondary)',
              }}
            >
              <Clock className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              {schedule.cityLabel || 'Prayer Times'}
            </button>

            <button
              type="button"
              onClick={() => void togglePeriodDay()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors"
              style={
                currentDuty.isPeriodDay
                  ? {
                      backgroundColor: 'var(--pink-bg)',
                      borderColor: 'var(--pink-border)',
                      color: 'var(--pink-text)',
                    }
                  : {
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--ink-secondary)',
                    }
              }
            >
              <Droplets className="w-3.5 h-3.5" />
              {currentDuty.isPeriodDay ? 'Period Day (Pink in Calendar)' : 'Mark Period / Excused Day'}
            </button>
          </div>
        </div>

        {/* Prayer Times Configuration Panel */}
        {showScheduleModal && (
          <div
            className="rounded-xl border p-4 space-y-4"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-strong)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                Configure Prayer Start &amp; Ending Times
              </span>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="p-1 cursor-pointer opacity-70 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={fetchingTimes}
                onClick={fetchByGeolocation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--bg-tint)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--accent)',
                }}
              >
                <LocateFixed className="w-3.5 h-3.5" />
                {fetchingTimes ? 'Fetching...' : 'Use My Location'}
              </button>

              <input
                type="text"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder="City (e.g. Dhaka, London)"
                className="px-2.5 py-1.5 text-xs rounded-lg border outline-none w-40"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
              />
              <input
                type="text"
                value={countryQuery}
                onChange={(e) => setCountryQuery(e.target.value)}
                placeholder="Country (optional)"
                className="px-2.5 py-1.5 text-xs rounded-lg border outline-none w-32"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
              />
              <button
                type="button"
                disabled={fetchingTimes || !cityQuery.trim()}
                onClick={() => void fetchByCity()}
                className="px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-40"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                Fetch City
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              {(
                [
                  ['fajr', 'Fajr Start'],
                  ['fajrEnd', 'Fajr End'],
                  ['dhuhr', 'Dhuhr'],
                  ['asr', 'Asr'],
                  ['maghrib', 'Maghrib'],
                  ['isha', 'Isha Start'],
                  ['ishaEnd', 'Isha End'],
                ] as Array<[keyof PrayerSchedule, string]>
              ).map(([field, title]) => (
                <div key={field}>
                  <label className="block text-[10px] mb-1" style={{ color: 'var(--ink-muted)' }}>
                    {title}
                  </label>
                  <input
                    type="time"
                    value={(draftSchedule[field] as string) || '00:00'}
                    onChange={(e) =>
                      setDraftSchedule((prev) => ({
                        ...prev,
                        [field]: e.target.value,
                        cityLabel: prev.cityLabel || 'Custom Schedule',
                      }))
                    }
                    className="w-full px-2 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                  />
                </div>
              ))}
            </div>

            {scheduleNotice && (
              <div className="text-xs" style={{ color: 'var(--accent)' }}>
                {scheduleNotice}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="px-3 py-1.5 text-xs cursor-pointer"
                style={{ color: 'var(--ink-muted)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await updatePrayerSchedule(uid, draftSchedule);
                  setShowScheduleModal(false);
                }}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
              >
                Save Times
              </button>
            </div>
          </div>
        )}

        {currentDuty.isPeriodDay && (
          <div
            className="p-3 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--pink-bg)',
              borderColor: 'var(--pink-border)',
              color: 'var(--pink-text)',
            }}
          >
            Excused day recorded — prayers missed today are marked pink on your calendar and will not trigger lapse
            penalties.
          </div>
        )}

        {/* 5 Prayer Cards + Aligned Times + Right Vertical Upcoming Prayer Progress Bar */}
        <div className="flex items-stretch gap-3 sm:gap-4">
          {/* Prayer Cards & Aligned Times */}
          <div className="flex-1 grid grid-rows-5 gap-2.5">
            {PRAYER_META.map(({ key, label }) => {
              const habit = prayerHabitsMap.get(key);
              const prayerDetail = currentDuty.prayers?.[key] || { fard: false, sunnah: false, nafl: false };
              const fardDone = habit ? habit.completedDates.includes(selectedDate) : prayerDetail.fard;
              const streak = habit ? computeHabitStreak(habit.completedDates, today) : 0;

              const startTime = schedule[key];
              const startMins = parseTimeMinutes(startTime);
              const hasStarted =
                selectedDate < today
                  ? true
                  : selectedDate > today
                  ? false
                  : nowMinutes >= startMins;

              const isNext = selectedDate === today && timelineState.nextKey === key;

              // Exact color tiers per user specification:
              // - Before start time (not completed): greyed out
              // - After start time (not completed): white
              // - Completed (Fard): light accent
              // - Completed + Sunnah OR Nafl: comparatively darker accent
              // - Completed + BOTH Sunnah & Nafl: bright accent
              let labelColor = 'var(--ink-primary)';
              let boxBorder = 'var(--border-hairline)';
              let checkBg = 'transparent';
              let checkBorder = 'var(--border-strong)';
              let rowOpacity = 1;

              if (fardDone && prayerDetail.sunnah && prayerDetail.nafl) {
                labelColor = 'var(--accent-bright)';
                boxBorder = 'var(--accent-bright)';
                checkBg = 'var(--accent-bright)';
                checkBorder = 'var(--accent-bright)';
              } else if (fardDone && (prayerDetail.sunnah || prayerDetail.nafl)) {
                labelColor = 'var(--accent-deep)';
                boxBorder = 'var(--accent-deep)';
                checkBg = 'var(--accent-deep)';
                checkBorder = 'var(--accent-deep)';
              } else if (fardDone) {
                labelColor = 'var(--accent-light)';
                boxBorder = 'var(--border-strong)';
                checkBg = 'var(--accent-light)';
                checkBorder = 'var(--accent-light)';
              } else if (prayerDetail.sunnah && prayerDetail.nafl) {
                labelColor = 'var(--accent-bright)';
                boxBorder = 'var(--border-hairline)';
              } else if (prayerDetail.sunnah || prayerDetail.nafl) {
                labelColor = 'var(--accent-deep)';
                boxBorder = 'var(--border-hairline)';
              } else if (!hasStarted) {
                labelColor = 'var(--ink-muted)';
                rowOpacity = 0.52;
              } else {
                labelColor = 'var(--ink-primary)';
              }

              return (
                <div key={key} className="flex items-center gap-3 min-h-[60px]">
                  {/* Prayer Box */}
                  <div
                    className="flex-1 h-full px-3.5 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: boxBorder,
                      opacity: rowOpacity,
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (habit) {
                            void togglePrayerFardWithDuty(uid, habit, key, selectedDate, currentDuty);
                          }
                        }}
                        className="flex items-center gap-2.5 cursor-pointer"
                      >
                        <span
                          className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors"
                          style={{
                            borderColor: checkBorder,
                            backgroundColor: checkBg,
                            color: 'var(--ink-on-accent)',
                          }}
                        >
                          {fardDone && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <span className="text-sm font-semibold transition-colors" style={{ color: labelColor }}>
                          {label}
                        </span>
                      </button>

                      {/* Optional Sunnah & Nafl Toggles */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void toggleExtraPrayer(key, 'sunnah')}
                          className="px-2.5 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors"
                          style={
                            prayerDetail.sunnah
                              ? {
                                  backgroundColor: 'var(--bg-tint)',
                                  borderColor: 'var(--accent-deep)',
                                  color: prayerDetail.nafl ? 'var(--accent-bright)' : 'var(--accent-deep)',
                                }
                              : {
                                  borderColor: 'var(--border-hairline)',
                                  color: 'var(--ink-muted)',
                                }
                          }
                        >
                          Sunnah
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleExtraPrayer(key, 'nafl')}
                          className="px-2.5 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors"
                          style={
                            prayerDetail.nafl
                              ? {
                                  backgroundColor: 'var(--bg-tint)',
                                  borderColor: 'var(--accent-deep)',
                                  color: prayerDetail.sunnah ? 'var(--accent-bright)' : 'var(--accent-deep)',
                                }
                              : {
                                  borderColor: 'var(--border-hairline)',
                                  color: 'var(--ink-muted)',
                                }
                          }
                        >
                          Nafl
                        </button>
                      </div>
                    </div>

                    {/* Streak on the right without /30 */}
                    <span
                      className="text-xs font-mono-tabular shrink-0"
                      style={{ color: fardDone ? labelColor : 'var(--ink-secondary)' }}
                    >
                      {streak}d streak
                    </span>
                  </div>

                  {/* Start & End Time Column (Fajr & Isha show ending times) */}
                  <div className="w-20 sm:w-24 shrink-0 flex flex-col justify-center text-right font-mono-tabular leading-tight">
                    <span
                      className="text-xs font-semibold"
                      style={{ color: isNext ? 'var(--accent)' : hasStarted ? 'var(--ink-primary)' : 'var(--ink-muted)' }}
                    >
                      {format12Hour(startTime)}
                    </span>
                    {key === 'fajr' && (
                      <span className="text-[11px] mt-1" style={{ color: 'var(--ink-muted)' }}>
                        {format12Hour(schedule.fajrEnd)}
                      </span>
                    )}
                    {key === 'isha' && (
                      <span className="text-[11px] mt-1" style={{ color: 'var(--ink-muted)' }}>
                        {format12Hour(schedule.ishaEnd)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right-Side Vertical Next Upcoming Prayer Progress Bar */}
          <div
            className="w-5 shrink-0 flex flex-col items-center py-4 select-none"
            title={`Next upcoming prayer: ${timelineState.nextLabel} (${format12Hour(
              timelineState.nextTimeStr
            )})`}
          >
            <div
              className="relative w-2 flex-1 rounded-full overflow-visible"
              style={{ backgroundColor: 'var(--ring-track)' }}
            >
              {/* Filled accent bar down to current time */}
              <div
                className="w-full rounded-full transition-all duration-500"
                style={{
                  height: `${timelineState.progressPct}%`,
                  backgroundColor: 'var(--accent)',
                }}
              />
              {/* Diamond marker showing live position toward next prayer */}
              <div
                className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rotate-45 rounded-[2px] border"
                style={{
                  top: `${timelineState.progressPct}%`,
                  backgroundColor: 'var(--accent)',
                  borderColor: 'var(--bg-surface)',
                }}
              />
            </div>
          </div>
        </div>

        {/* Hadith Quote Inside Prayer Log Area */}
        <div
          className="p-4 rounded-xl border space-y-2"
          style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: 'var(--accent)' }}>
              <BookMarked className="w-3.5 h-3.5" />
              Hadith Reflection · {activeHadith.topic}
            </div>
            <button
              type="button"
              onClick={() => setHadithOffset((n) => n + 1)}
              className="inline-flex items-center gap-0.5 text-[11px] font-medium cursor-pointer"
              style={{ color: 'var(--ink-secondary)' }}
            >
              Next
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
          <p className="font-serif-editorial text-xs md:text-sm leading-relaxed italic">
            &ldquo;{activeHadith.text}&rdquo;
          </p>
          <div className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
            {activeHadith.source}
          </div>
        </div>
      </section>

      {/* 2. DAILY / WEEKLY / MONTHLY HABIT GOAL TRACKER */}
      <section
        className="rounded-2xl border p-5 md:p-6 space-y-4"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <div>
              <h3 className="text-sm font-semibold">Habit Goal Tracker</h3>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                Set target counts for Today, This Week, or This Month (Quran pages, Sunnah rakats, adhkar...)
              </p>
            </div>
          </div>
        </div>

        {/* Quick Presets */}
        <div className="flex flex-wrap gap-1.5">
          {GOAL_PRESETS.map((preset) => (
            <button
              key={preset.title}
              type="button"
              onClick={() => {
                setGoalTitle(preset.title);
                setGoalTarget(preset.targetCount);
                setGoalUnit(preset.unit);
                setGoalPeriod(preset.period);
              }}
              className="px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--ink-secondary)',
              }}
            >
              + {preset.title} ({preset.targetCount} {preset.unit} / {preset.period})
            </button>
          ))}
        </div>

        {/* Add Habit Goal Form */}
        <form onSubmit={handleAddDutyGoal} className="grid sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={goalTitle}
            onChange={(e) => setGoalTitle(e.target.value)}
            placeholder="Habit goal (e.g. Quran reading, Sunnah prayers...)"
            className="sm:col-span-5 px-3 py-2 text-xs rounded-lg border outline-none"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          />
          <select
            value={goalPeriod}
            onChange={(e) => setGoalPeriod(e.target.value as DutyGoalPeriod)}
            className="sm:col-span-2 px-2.5 py-2 text-xs rounded-lg border outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          >
            <option value="today">Today</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
          </select>
          <input
            type="number"
            min={1}
            max={10000}
            value={goalTarget}
            onChange={(e) => setGoalTarget(Math.max(1, Number(e.target.value) || 1))}
            placeholder="Target"
            className="sm:col-span-2 px-2.5 py-2 text-xs rounded-lg border font-mono-tabular outline-none"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          />
          <input
            type="text"
            value={goalUnit}
            onChange={(e) => setGoalUnit(e.target.value)}
            placeholder="Unit (pages)"
            className="sm:col-span-2 px-2.5 py-2 text-xs rounded-lg border outline-none"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          />
          <button
            type="submit"
            disabled={!goalTitle.trim()}
            className="sm:col-span-1 inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
            title="Add habit goal"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>

        {/* Active Habit Goals List */}
        {dutyGoals.length === 0 ? (
          <div
            className="rounded-xl border p-6 text-center text-xs"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)', color: 'var(--ink-muted)' }}
          >
            No custom duty targets yet. Tap a preset above or define your own target for today, a week, or a month.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {dutyGoals.map((goal) => {
              const bucketKey = getBucketForGoal(goal.period);
              const current = goal.progressByBucket?.[bucketKey] || 0;
              const pct = Math.min(100, Math.round((current / Math.max(1, goal.targetCount)) * 100));
              const reached = current >= goal.targetCount;

              return (
                <div
                  key={goal.id}
                  className="p-4 rounded-xl border space-y-3"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: reached ? 'var(--accent)' : 'var(--border-hairline)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold truncate">{goal.title}</span>
                        <span
                          className="px-2 py-0.5 rounded text-[10px] font-medium shrink-0"
                          style={{ backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }}
                        >
                          {PERIOD_LABELS[goal.period]}
                        </span>
                      </div>
                      <div className="text-xs font-mono-tabular mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                        {current} / {goal.targetCount} {goal.unit}{' '}
                        <span style={{ color: 'var(--accent)' }}>({pct}%)</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void deleteDutyGoal(uid, goal.id)}
                      className="p-1 opacity-50 hover:opacity-100 cursor-pointer shrink-0"
                      aria-label="Delete habit goal"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Progress Bar */}
                  <div
                    className="h-2 w-full rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--ring-track)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-200"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: reached ? 'var(--accent-bright)' : 'var(--accent)',
                      }}
                    />
                  </div>

                  {/* Quick Count Controls */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void updateDutyGoalProgress(uid, goal, bucketKey, Math.max(0, current - 1))}
                        className="p-1.5 rounded-lg border cursor-pointer"
                        style={{ borderColor: 'var(--border-hairline)' }}
                        aria-label="Decrease count"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void updateDutyGoalProgress(uid, goal, bucketKey, current + 1)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                      >
                        <Plus className="w-3 h-3" />
                        1
                      </button>
                      {goal.targetCount >= 5 && (
                        <button
                          type="button"
                          onClick={() => void updateDutyGoalProgress(uid, goal, bucketKey, current + 5)}
                          className="px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer"
                          style={{ borderColor: 'var(--border-hairline)', color: 'var(--accent)' }}
                        >
                          +5
                        </button>
                      )}
                    </div>

                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={current}
                      onChange={(e) =>
                        void updateDutyGoalProgress(uid, goal, bucketKey, Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-16 px-2 py-1 text-xs rounded-lg border font-mono-tabular text-right outline-none"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                      aria-label="Current progress count"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. QURAN READING & RAMADAN FASTING */}
      <section className="grid md:grid-cols-2 gap-5">
        {/* Quran Reading Tracker + 5-Day Reminder */}
        <div
          className="rounded-2xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h3 className="text-sm font-semibold">Quran Reading</h3>
            </div>
            {mostRecentQuranDate && (
              <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                Last: {formatShortDate(mostRecentQuranDate)}
              </span>
            )}
          </div>

          {showQuranReminder && (
            <div
              className="p-3 rounded-xl border text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-tint)',
                borderColor: 'var(--border-strong)',
                color: 'var(--accent)',
              }}
            >
              Gentle reminder: You haven&apos;t logged Quran reading in {daysSinceQuran} days. Even 5–10 minutes today
              brings barakah to your day.
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => void toggleQuran(!currentDuty.quranRead, currentDuty.quranMinutes || 15)}
              className="flex items-center gap-2.5 cursor-pointer"
            >
              <span
                className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                style={{
                  borderColor: currentDuty.quranRead ? 'var(--accent)' : 'var(--border-strong)',
                  backgroundColor: currentDuty.quranRead ? 'var(--accent)' : 'transparent',
                  color: 'var(--ink-on-accent)',
                }}
              >
                {currentDuty.quranRead && <Check className="w-3.5 h-3.5" />}
              </span>
              <span className="text-sm font-medium">Read Quran on {formatShortDate(selectedDate)}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <label className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
              Estimated time (minutes):
            </label>
            <input
              type="number"
              min={1}
              max={1440}
              value={currentDuty.quranMinutes || 15}
              onChange={(e) => {
                const mins = Math.max(1, Number(e.target.value) || 15);
                void toggleQuran(currentDuty.quranRead, mins);
              }}
              className="w-20 px-2.5 py-1 text-xs rounded-lg border font-mono-tabular outline-none"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            />
          </div>
        </div>

        {/* Ramadan Fasting Tracker */}
        <div
          className="rounded-2xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Moon className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h3 className="text-sm font-semibold">Ramadan &amp; Fasting</h3>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer" style={{ color: 'var(--ink-secondary)' }}>
              <input
                type="checkbox"
                checked={Boolean(profile.ramadanMode)}
                onChange={(e) => void updateRamadanMode(uid, e.target.checked)}
              />
              <span>Ramadan Mode</span>
            </label>
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => void toggleFast(!currentDuty.fasted)}
              className="flex items-center gap-2.5 cursor-pointer"
            >
              <span
                className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                style={{
                  borderColor: currentDuty.fasted ? 'var(--accent)' : 'var(--border-strong)',
                  backgroundColor: currentDuty.fasted ? 'var(--accent)' : 'transparent',
                  color: 'var(--ink-on-accent)',
                }}
              >
                {currentDuty.fasted && <Check className="w-3.5 h-3.5" />}
              </span>
              <span className="text-sm font-medium">Fasted on {formatShortDate(selectedDate)}</span>
            </button>

            <span className="text-xs font-mono-tabular" style={{ color: 'var(--accent)' }}>
              {totalFastsLogged} total fasts
            </span>
          </div>

          <div className="flex items-center gap-2">
            {['Ramadan', 'Qada (Makeup)', 'Sunnah'].map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => void toggleFast(currentDuty.fasted, label)}
                className="px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer"
                style={
                  currentDuty.fastNote === label
                    ? {
                        backgroundColor: 'var(--bg-tint)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--accent)',
                      }
                    : {
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--ink-muted)',
                      }
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4. ACCOUNTABILITY CHECK-IN (>5 DAYS LAPSE & PARTNER NOTIFICATION) */}
      <section
        className="rounded-2xl border p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h3 className="text-sm font-semibold">Personal Accountability (&gt;5-Day Lapse Guard)</h3>
          </div>
          <span className="text-xs font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
            {lapsedHabits.length === 0 ? 'All active streaks on track' : `${lapsedHabits.length} need check-in`}
          </span>
        </div>

        {lapsedHabits.length === 0 ? (
          <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
            Whenever a prayer (excluding period days) or habit is missed for more than 5 days, an accountability check-in
            appears here with recovery planning and optional partner sharing.
          </p>
        ) : (
          <div className="space-y-2">
            {lapsedHabits.map(({ habit, missedDays }) => (
              <div
                key={habit.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border"
                style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-strong)' }}
              >
                <div className="text-xs">
                  <span className="font-semibold">{habit.name}</span>
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    {' '}
                    · Missed for <strong className="font-mono-tabular" style={{ color: 'var(--accent)' }}>{missedDays} days</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCompletedLapseResult(null);
                    setActiveLapseHabit({ habit, missedDays });
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                >
                  Log Excuse &amp; Plan
                </button>
              </div>
            ))}
          </div>
        )}

        {completedLapseResult && (
          <div
            className="rounded-xl border p-4 space-y-3"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-strong)' }}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                Recovery Plan Logged for {completedLapseResult.habitName}
              </span>
              <button type="button" onClick={() => setCompletedLapseResult(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {shareUrl && (
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(shareUrl);
                    setCopiedLink(true);
                    await markLapsePartnerNotified(uid, completedLapseResult.lapseId, completedLapseResult.reportId);
                    window.setTimeout(() => setCopiedLink(false), 2500);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedLink ? 'Report Link Copied' : 'Copy Shareable Report Link'}
                </button>
              )}
              {mailtoHref && (
                <a
                  href={mailtoHref}
                  onClick={() =>
                    void markLapsePartnerNotified(uid, completedLapseResult.lapseId, completedLapseResult.reportId)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-medium"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-primary)' }}
                >
                  <Mail className="w-3.5 h-3.5" />
                  Draft Email
                </a>
              )}
              {whatsappHref && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    void markLapsePartnerNotified(uid, completedLapseResult.lapseId, completedLapseResult.reportId)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-medium"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-primary)' }}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Draft WhatsApp
                </a>
              )}
            </div>
          </div>
        )}

        {lapseLogs.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
            {lapseLogs.slice(0, 3).map((log) => (
              <div
                key={log.id}
                className="px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <span className="truncate">
                  <strong>{log.habitName}</strong> ({log.missedDays}d) · {log.recoveryPlan}
                </span>
                <span className="text-[11px] shrink-0" style={{ color: 'var(--ink-muted)' }}>
                  {log.partnerNotified ? 'Shared' : 'Saved'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Lapse Recovery Modal */}
      {activeLapseHabit && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleLapseSubmit}
            className="max-w-md w-full rounded-2xl border p-6 space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {activeLapseHabit.habit.name} · {activeLapseHabit.missedDays} Days Missed
              </h3>
              <button type="button" onClick={() => setActiveLapseHabit(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <div className="text-xs font-medium mb-1.5">Do you have a plan to get back on track?</div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setHasPlan(true)}
                  className="flex-1 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: hasPlan ? 'var(--accent)' : 'var(--bg-canvas)',
                    color: hasPlan ? 'var(--ink-on-accent)' : 'var(--ink-primary)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  Yes, I have a plan
                </button>
                <button
                  type="button"
                  onClick={() => setHasPlan(false)}
                  className="flex-1 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: !hasPlan ? 'var(--accent)' : 'var(--bg-canvas)',
                    color: !hasPlan ? 'var(--ink-on-accent)' : 'var(--ink-primary)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  Building one now
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Valid excuse / what got in the way?</label>
              <textarea
                rows={2}
                required
                value={excuseText}
                onChange={(e) => setExcuseText(e.target.value)}
                placeholder="Be honest with yourself..."
                className="w-full p-2.5 text-xs rounded-lg border outline-none resize-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Plan to get back on track</label>
              <textarea
                rows={3}
                required
                value={recoveryPlanText}
                onChange={(e) => setRecoveryPlanText(e.target.value)}
                placeholder="Smallest actionable step today..."
                className="w-full p-2.5 text-xs rounded-lg border outline-none resize-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={createShareLink}
                onChange={(e) => setCreateShareLink(e.target.checked)}
              />
              <span>Generate shareable accountability partner report link</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveLapseHabit(null)}
                className="px-4 py-2 text-xs cursor-pointer"
                style={{ color: 'var(--ink-muted)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
              >
                Save Check-In
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
