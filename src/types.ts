export type ThemePreference = 'purple-black' | 'blue-black';
export type TimerVisualMode = 'flip' | 'pixel';
export type TimerClockStyle = 'flip' | 'digital';
export type TimerCompanionStyle = 'hourglass' | 'desk' | 'orb' | 'minimal';
export type TimerAmbientType = 'off' | 'rain' | 'brown' | 'pink';
export type NavView =
  | 'home'
  | 'tasks-board'
  | 'tasks-completed'
  | 'tasks-folder'
  | 'duties'
  | 'journal'
  | 'timer'
  | 'study'
  | 'calendar'
  | 'life-plans'
  | 'life-media';

export type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface PrayerSchedule {
  fajr: string;      // "04:56"
  fajrEnd: string;   // "06:15"
  dhuhr: string;     // "11:41"
  asr: string;       // "15:32"
  maghrib: string;   // "17:08"
  isha: string;      // "18:27"
  ishaEnd: string;   // "04:56"
  cityLabel?: string;
}

export type DutyGoalPeriod = 'today' | 'week' | 'month';

export interface DutyGoal {
  id: string;
  ownerId: string;
  title: string;
  period: DutyGoalPeriod;
  targetCount: number;
  unit: string;
  progressByBucket: Record<string, number>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrayerDayDetail {
  fard: boolean;
  sunnah: boolean;
  nafl: boolean;
}

export interface DutyLog {
  id: string; // YYYY-MM-DD
  ownerId: string;
  date: string;
  prayers: Record<PrayerKey, PrayerDayDetail>;
  isPeriodDay: boolean;
  quranRead: boolean;
  quranMinutes: number;
  fasted: boolean;
  fastNote: string;
  updatedAt?: unknown;
}

export interface UserProfile {
  ownerId: string;
  displayName: string;
  themePreference: ThemePreference;
  pinnedGoalId: string;
  pinnedGoalTitle: string;
  currentFocusTaskId: string;
  currentFocusTaskTitle: string;
  partnerName: string;
  partnerContact: string;
  prayerStreakGoal: number;
  pomodoroFocusMinutes: number;
  pomodoroBreakMinutes: number;
  timerVisualMode: TimerVisualMode;
  timerClockStyle?: TimerClockStyle;
  timerCompanionStyle?: TimerCompanionStyle;
  focusGifUrl?: string;
  focusGifDim?: number;
  timerSoundEnabled?: boolean;
  timerAmbientType?: TimerAmbientType;
  currentFocusSubtopicId?: string;
  customEmotions?: string[];
  lastQuranDate?: string;
  ramadanMode?: boolean;
  prayerSchedule?: PrayerSchedule;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskFolder {
  id: string;
  ownerId: string;
  name: string;
  iconName: string;
  sortOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export type TaskDomain = 'irl' | 'study';
export type TaskRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';
export type IrlPresetKind = '' | 'errand' | 'chore' | 'call' | 'health';

export interface TaskItem {
  id: string;
  ownerId: string;
  title: string;
  notes: string;
  folderId: string;
  dueDate: string; // YYYY-MM-DD or ''
  estimatedMinutes: number;
  completed: boolean;
  subtasks: Subtask[];
  linkedSubjectId?: string;
  linkedChapterId?: string;
  linkedSubtopicId?: string;
  taskDomain?: TaskDomain;
  recurrence?: TaskRecurrence;
  irlPreset?: IrlPresetKind;
  lastCompletedDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudySubject {
  id: string;
  ownerId: string;
  title: string;
  code: string;
  iconName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudyChapter {
  id: string;
  ownerId: string;
  subjectId: string;
  chapterNumber?: string;
  title: string;
  sortOrder: number;
  priority?: number; // 0 = unset, 1..10
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type Sm2Rating = 'again' | 'hard' | 'good' | 'easy';
export type DifficultyOverride = 'auto' | 'difficult' | 'easy';

export interface SubtopicReviewRecord {
  id: string;
  date: string;
  reviewedAt: string;
  rating: Sm2Rating;
  intervalDays: number;
  minutesSpent?: number;
}

export interface StudySubtopic {
  id: string;
  ownerId: string;
  subjectId: string;
  chapterId: string;
  title: string;
  notes: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewDate: string; // YYYY-MM-DD
  lastReviewedAt: string;
  lastRating: '' | Sm2Rating;
  priority?: number; // 0 = unset, 1..5
  difficultyOverride?: DifficultyOverride;
  reviewHistory?: SubtopicReviewRecord[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StudyDeadlineKind = 'exam' | 'assignment';

export interface StudyDeadline {
  id: string;
  ownerId: string;
  kind: StudyDeadlineKind;
  title: string;
  dueDate: string; // YYYY-MM-DD
  subjectId: string;
  chapterIds: string[]; // empty = all chapters in subject
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FocusSessionEntry {
  id: string;
  mode: 'pomodoro' | 'stopwatch';
  minutes: number;
  label: string;
  loggedAt: string;
  subjectId?: string;
  subtopicId?: string;
}

export interface DailyStudyLog {
  id: string; // YYYY-MM-DD
  ownerId: string;
  date: string;
  subjectIds: string[];
  reviewCount: number;
  focusMinutes: number;
  focusSessions: FocusSessionEntry[];
  updatedAt?: unknown;
}

export interface MilestoneItem {
  id: string;
  text: string;
  done: boolean;
  journeyPlan?: string;
}

export interface FuturePlan {
  id: string;
  ownerId: string;
  title: string;
  horizon: string; // Flexible duration label e.g. '1 Week', '1 Month', or custom
  category: string;
  targetDate: string;
  description: string;
  milestones: MilestoneItem[];
  status: 'active' | 'achieved';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MediaType = 'book' | 'movie' | 'series';
export type MediaStatus = 'queue' | 'in_progress' | 'completed';
export type CoverKind = '' | 'cover' | 'poster' | 'logo';
export type FandomKind = 'trilogy' | 'series' | 'fandom';
export type MediaProgressUnit = '' | 'chapters' | 'episodes' | 'seasons' | 'minutes';

export interface MediaItem {
  id: string;
  ownerId: string;
  type: MediaType;
  title: string;
  creator: string;
  status: MediaStatus;
  rating: number; // 0 = blank, 1..5
  tags: string[];
  review: string;
  lessonsLearned: string;
  completedDate: string;
  pageCount?: number;
  currentChapter?: number;
  totalChapters?: number;
  runtimeMinutes?: number;
  watchedMinutes?: number;
  seasonsCount?: number;
  currentSeason?: number;
  episodesCount?: number;
  currentEpisode?: number;
  progressUnit?: MediaProgressUnit;
  releaseYear?: string;
  coverUrl?: string;
  coverKind?: CoverKind;
  isPartOfSeries?: boolean;
  fandomName?: string;
  seriesOrderLabel?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FandomReleaseItem {
  title: string;
  medium: string;
  releaseDate: string;
  note: string;
}

export interface FandomSource {
  title: string;
  uri: string;
}

export interface FandomHub {
  id: string;
  ownerId: string;
  name: string;
  kind: FandomKind;
  summary: string;
  pastReleases: FandomReleaseItem[];
  upcomingReleases: FandomReleaseItem[];
  extraContent: FandomReleaseItem[];
  sources: FandomSource[];
  lastResearchedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MoodCheckIn {
  id: string;
  timeLabel: string;
  createdIso: string;
  moodLabel: string;
  moodEmoji: string;
  gratitude: string;
  spotifyUrl?: string;
}

export interface JournalEntry {
  id: string; // YYYY-MM-DD
  ownerId: string;
  date: string;
  moodScore: number;
  moodLabel: string;
  moodEmoji?: string;
  reflection: string;
  gratitude: string;
  spotifyUrl?: string;
  dailyGoal?: string;
  checkIns?: MoodCheckIn[];
  updatedAt?: unknown;
}

export type HabitCategory = 'prayer' | 'secondary';

export interface HabitItem {
  id: string;
  ownerId: string;
  key: string;
  name: string;
  category: HabitCategory;
  targetStreak: number;
  completedDates: string[];
  lastCompletedDate: string;
  streakCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LapseLog {
  id: string;
  ownerId: string;
  habitId: string;
  habitName: string;
  missedDays: number;
  hasPlan: boolean;
  excuse: string;
  recoveryPlan: string;
  partnerNotified: boolean;
  reportId: string;
  createdAt?: unknown;
}

export interface AccountabilityReport {
  id: string;
  ownerId: string;
  senderLabel: string;
  habitName: string;
  missedDays: number;
  excuse: string;
  recoveryPlan: string;
  createdAt?: unknown;
}

export interface ActiveTimerState {
  mode: 'pomodoro' | 'stopwatch';
  phase: 'focus' | 'break';
  running: boolean;
  elapsedSeconds: number;
  targetSeconds: number;
  linkedLabel: string;
  linkedSubjectId: string;
  linkedSubtopicId?: string;
}
