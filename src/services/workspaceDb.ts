import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AccountabilityReport,
  DailyStudyLog,
  DifficultyOverride,
  DutyGoal,
  DutyGoalPeriod,
  DutyLog,
  FandomHub,
  FandomKind,
  FandomReleaseItem,
  FandomSource,
  FocusSessionEntry,
  FuturePlan,
  HabitCategory,
  HabitItem,
  IrlPresetKind,
  JournalEntry,
  LapseLog,
  MediaItem,
  MoodCheckIn,
  PrayerKey,
  PrayerSchedule,
  Sm2Rating,
  StudyChapter,
  StudyDeadline,
  StudyDeadlineKind,
  StudySubject,
  StudySubtopic,
  SubtopicReviewRecord,
  Subtask,
  TaskDomain,
  TaskFolder,
  TaskItem,
  TaskRecurrence,
  ThemePreference,
  TimerAmbientType,
  TimerClockStyle,
  TimerCompanionStyle,
  TimerVisualMode,
  UserProfile,
} from '../types';
import { addDays, computeHabitStreak, nextRecurringDate, todayStr } from '../utils/date';
import { calculateSm2 } from '../utils/sm2';

export function makeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export const DEFAULT_CUSTOM_EMOTIONS = ['Peaceful', 'Grateful', 'Steady', 'Tired', 'Hopeful'];

export const DEFAULT_PRAYER_SCHEDULE: PrayerSchedule = {
  fajr: '04:56',
  fajrEnd: '06:15',
  dhuhr: '11:41',
  asr: '15:32',
  maghrib: '17:08',
  isha: '18:27',
  ishaEnd: '04:56',
  cityLabel: 'Default Schedule',
};

export function createEmptyDutyPrayers(): DutyLog['prayers'] {
  return {
    fajr: { fard: false, sunnah: false, nafl: false },
    dhuhr: { fard: false, sunnah: false, nafl: false },
    asr: { fard: false, sunnah: false, nafl: false },
    maghrib: { fard: false, sunnah: false, nafl: false },
    isha: { fard: false, sunnah: false, nafl: false },
  };
}

export async function ensureUserInitialized(user: User): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, userPath);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const profile: UserProfile = {
        ownerId: user.uid,
        displayName: (user.displayName || user.email?.split('@')[0] || 'Friend').slice(0, 100),
        themePreference: 'purple-black',
        pinnedGoalId: '',
        pinnedGoalTitle: '',
        currentFocusTaskId: '',
        currentFocusTaskTitle: '',
        partnerName: '',
        partnerContact: '',
        prayerStreakGoal: 30,
        pomodoroFocusMinutes: 25,
        pomodoroBreakMinutes: 5,
        timerVisualMode: 'pixel',
        customEmotions: DEFAULT_CUSTOM_EMOTIONS,
        lastQuranDate: '',
        ramadanMode: false,
      };
      await setDoc(userRef, {
        ...profile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const batch = writeBatch(db);
      const defaultHabits: Array<{ id: string; key: string; name: string; category: HabitCategory; targetStreak: number }> = [
        { id: 'habit_fajr', key: 'fajr', name: 'Fajr Prayer', category: 'prayer', targetStreak: 30 },
        { id: 'habit_dhuhr', key: 'dhuhr', name: 'Dhuhr Prayer', category: 'prayer', targetStreak: 30 },
        { id: 'habit_asr', key: 'asr', name: 'Asr Prayer', category: 'prayer', targetStreak: 30 },
        { id: 'habit_maghrib', key: 'maghrib', name: 'Maghrib Prayer', category: 'prayer', targetStreak: 30 },
        { id: 'habit_isha', key: 'isha', name: 'Isha Prayer', category: 'prayer', targetStreak: 30 },
        { id: 'habit_exercise', key: 'exercise', name: 'Exercise', category: 'secondary', targetStreak: 21 },
        { id: 'habit_journaling', key: 'journaling', name: 'Journaling', category: 'secondary', targetStreak: 21 },
        { id: 'habit_reading', key: 'reading', name: 'Daily Reading', category: 'secondary', targetStreak: 21 },
      ];
      for (const h of defaultHabits) {
        const hRef = doc(db, `users/${user.uid}/habits/${h.id}`);
        batch.set(hRef, {
          ownerId: user.uid,
          key: h.key,
          name: h.name,
          category: h.category,
          targetStreak: h.targetStreak,
          completedDates: [],
          lastCompletedDate: '',
          streakCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return profile;
    }
    return snap.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export async function updateUserTheme(uid: string, themePreference: ThemePreference): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, path), { themePreference, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updatePinnedGoal(uid: string, pinnedGoalId: string, pinnedGoalTitle: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, path), {
      pinnedGoalId: pinnedGoalId.slice(0, 128),
      pinnedGoalTitle: pinnedGoalTitle.slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCurrentFocusTask(
  uid: string,
  currentFocusTaskId: string,
  currentFocusTaskTitle: string,
  currentFocusSubtopicId = ''
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, path), {
      currentFocusTaskId: currentFocusTaskId.slice(0, 128),
      currentFocusTaskTitle: currentFocusTaskTitle.slice(0, 200),
      currentFocusSubtopicId: currentFocusSubtopicId.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateTimerSettings(
  uid: string,
  pomodoroFocusMinutes: number,
  pomodoroBreakMinutes: number,
  timerVisualMode: TimerVisualMode,
  extras?: {
    timerClockStyle?: TimerClockStyle;
    timerCompanionStyle?: TimerCompanionStyle;
    focusGifUrl?: string;
    focusGifDim?: number;
    timerSoundEnabled?: boolean;
    timerAmbientType?: TimerAmbientType;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      pomodoroFocusMinutes: Math.max(1, Math.min(180, Math.round(pomodoroFocusMinutes))),
      pomodoroBreakMinutes: Math.max(1, Math.min(60, Math.round(pomodoroBreakMinutes))),
      timerVisualMode,
      updatedAt: serverTimestamp(),
    };
    if (extras?.timerClockStyle !== undefined) {
      payload.timerClockStyle = extras.timerClockStyle;
    }
    if (extras?.timerCompanionStyle !== undefined) {
      payload.timerCompanionStyle = extras.timerCompanionStyle;
    }
    if (extras?.focusGifUrl !== undefined) {
      payload.focusGifUrl = sanitizeHttpUrl(extras.focusGifUrl);
    }
    if (extras?.focusGifDim !== undefined) {
      payload.focusGifDim = Math.max(0, Math.min(85, Math.round(extras.focusGifDim)));
    }
    if (extras?.timerSoundEnabled !== undefined) {
      payload.timerSoundEnabled = Boolean(extras.timerSoundEnabled);
    }
    if (extras?.timerAmbientType !== undefined) {
      payload.timerAmbientType = extras.timerAmbientType;
    }
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updatePartnerSettings(
  uid: string,
  displayName: string,
  partnerName: string,
  partnerContact: string,
  prayerStreakGoal: number
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, path), {
      displayName: displayName.slice(0, 100),
      partnerName: partnerName.slice(0, 100),
      partnerContact: partnerContact.slice(0, 150),
      prayerStreakGoal: Math.max(1, Math.min(365, Math.round(prayerStreakGoal))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateDisplayName(uid: string, displayName: string): Promise<void> {
  const path = `users/${uid}`;
  const clean = displayName.trim().slice(0, 100);
  if (!clean) return;
  try {
    await updateDoc(doc(db, path), {
      displayName: clean,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCustomEmotions(uid: string, customEmotions: string[]): Promise<void> {
  const path = `users/${uid}`;
  try {
    const clean = Array.from(new Set(customEmotions.map((e) => e.trim().slice(0, 40)).filter(Boolean))).slice(0, 60);
    await updateDoc(doc(db, path), {
      customEmotions: clean,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateRamadanMode(uid: string, ramadanMode: boolean): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, path), {
      ramadanMode: Boolean(ramadanMode),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updatePrayerSchedule(uid: string, schedule: PrayerSchedule): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, path), {
      prayerSchedule: {
        fajr: schedule.fajr.slice(0, 5),
        fajrEnd: schedule.fajrEnd.slice(0, 5),
        dhuhr: schedule.dhuhr.slice(0, 5),
        asr: schedule.asr.slice(0, 5),
        maghrib: schedule.maghrib.slice(0, 5),
        isha: schedule.isha.slice(0, 5),
        ishaEnd: schedule.ishaEnd.slice(0, 5),
        cityLabel: (schedule.cityLabel || 'Custom Schedule').slice(0, 80),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// IRL Spaces (stored in taskFolders collection) & Tasks
// ---------------------------------------------------------------------------
export const STARTER_IRL_SPACES: Array<{ name: string; iconName: string }> = [
  { name: 'Home & Chores', iconName: 'Home' },
  { name: 'Errands & Shopping', iconName: 'ShoppingBag' },
  { name: 'Health & Self-Care', iconName: 'HeartPulse' },
  { name: 'Calls & Admin', iconName: 'Phone' },
];

export async function createTaskFolder(uid: string, name: string, iconName = 'Home', sortOrder = 0): Promise<string> {
  const id = makeId('fld');
  const path = `users/${uid}/taskFolders/${id}`;
  const cleanName = name.trim().slice(0, 80);
  if (!cleanName) return '';
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      name: cleanName,
      iconName: iconName.slice(0, 40) || 'Home',
      sortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTaskFolder(uid: string, folderId: string, name: string, iconName: string): Promise<void> {
  const path = `users/${uid}/taskFolders/${folderId}`;
  const cleanName = name.trim().slice(0, 80);
  if (!cleanName) return;
  try {
    await updateDoc(doc(db, path), {
      name: cleanName,
      iconName: iconName.slice(0, 40) || 'Home',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function seedStarterIrlSpaces(uid: string, existingSpaces: TaskFolder[]): Promise<void> {
  const existingNames = new Set(existingSpaces.map((s) => s.name.trim().toLowerCase()));
  const missing = STARTER_IRL_SPACES.filter((s) => !existingNames.has(s.name.toLowerCase()));
  if (missing.length === 0) return;

  try {
    const batch = writeBatch(db);
    missing.forEach((space, idx) => {
      const id = makeId('fld');
      const path = `users/${uid}/taskFolders/${id}`;
      batch.set(doc(db, path), {
        ownerId: uid,
        name: space.name,
        iconName: space.iconName,
        sortOrder: existingSpaces.length + idx,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/taskFolders`);
  }
}

export async function deleteTaskFolder(uid: string, folderId: string): Promise<void> {
  const path = `users/${uid}/taskFolders/${folderId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createTask(
  uid: string,
  input: {
    title: string;
    folderId?: string;
    dueDate?: string;
    estimatedMinutes?: number;
    notes?: string;
    linkedSubjectId?: string;
    linkedChapterId?: string;
    linkedSubtopicId?: string;
    taskDomain?: TaskDomain;
    recurrence?: TaskRecurrence;
    irlPreset?: IrlPresetKind;
  }
): Promise<string> {
  const id = makeId('tsk');
  const path = `users/${uid}/tasks/${id}`;
  const inferredDomain: TaskDomain =
    input.taskDomain ||
    (input.linkedSubjectId || input.linkedChapterId || input.linkedSubtopicId ? 'study' : 'irl');
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      title: input.title.trim().slice(0, 240),
      notes: (input.notes || '').slice(0, 4000),
      folderId: (input.folderId || '').slice(0, 128),
      dueDate: (input.dueDate || '').slice(0, 10),
      estimatedMinutes: Math.max(0, Math.min(1440, Math.round(input.estimatedMinutes || 0))),
      completed: false,
      subtasks: [],
      linkedSubjectId: (input.linkedSubjectId || '').slice(0, 128),
      linkedChapterId: (input.linkedChapterId || '').slice(0, 128),
      linkedSubtopicId: (input.linkedSubtopicId || '').slice(0, 128),
      taskDomain: inferredDomain,
      recurrence: input.recurrence || 'none',
      irlPreset: input.irlPreset || '',
      lastCompletedDate: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleTaskCompleted(uid: string, taskId: string, completed: boolean): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, path), { completed, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function completeTaskWithRecurrence(
  uid: string,
  task: TaskItem
): Promise<{ advancedTo: string | null }> {
  const path = `users/${uid}/tasks/${task.id}`;
  const recurrence = task.recurrence || 'none';
  if (!task.completed && recurrence !== 'none') {
    const today = todayStr();
    const nextDue = nextRecurringDate(task.dueDate, recurrence, today);
    try {
      await updateDoc(doc(db, path), {
        completed: false,
        dueDate: nextDue,
        lastCompletedDate: today,
        updatedAt: serverTimestamp(),
      });
      return { advancedTo: nextDue };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }
  await toggleTaskCompleted(uid, task.id, !task.completed);
  return { advancedTo: null };
}

export async function updateTaskSubtasks(uid: string, taskId: string, subtasks: Subtask[]): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    const clean = subtasks.slice(0, 50).map((s) => ({
      id: s.id.slice(0, 64),
      title: s.title.slice(0, 200),
      done: Boolean(s.done),
    }));
    await updateDoc(doc(db, path), { subtasks: clean, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateTaskDetails(
  uid: string,
  taskId: string,
  updates: Pick<
    TaskItem,
    | 'title'
    | 'notes'
    | 'folderId'
    | 'dueDate'
    | 'estimatedMinutes'
    | 'subtasks'
    | 'completed'
    | 'linkedSubjectId'
    | 'linkedChapterId'
    | 'linkedSubtopicId'
    | 'taskDomain'
    | 'recurrence'
    | 'irlPreset'
    | 'lastCompletedDate'
  >
): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  const inferredDomain: TaskDomain =
    updates.taskDomain ||
    (updates.linkedSubjectId || updates.linkedChapterId || updates.linkedSubtopicId ? 'study' : 'irl');
  try {
    await updateDoc(doc(db, path), {
      title: updates.title.trim().slice(0, 240),
      notes: updates.notes.slice(0, 4000),
      folderId: updates.folderId.slice(0, 128),
      dueDate: updates.dueDate.slice(0, 10),
      estimatedMinutes: Math.max(0, Math.min(1440, Math.round(updates.estimatedMinutes || 0))),
      subtasks: updates.subtasks.slice(0, 50).map((s) => ({
        id: s.id.slice(0, 64),
        title: s.title.slice(0, 200),
        done: Boolean(s.done),
      })),
      completed: Boolean(updates.completed),
      linkedSubjectId: (updates.linkedSubjectId || '').slice(0, 128),
      linkedChapterId: (updates.linkedChapterId || '').slice(0, 128),
      linkedSubtopicId: (updates.linkedSubtopicId || '').slice(0, 128),
      taskDomain: inferredDomain,
      recurrence: updates.recurrence || 'none',
      irlPreset: updates.irlPreset || '',
      lastCompletedDate: (updates.lastCompletedDate || '').slice(0, 10),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTask(uid: string, taskId: string): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Study Curriculum (Subjects -> Chapters -> Subtopics) & Daily Logs
// ---------------------------------------------------------------------------
export async function createSubject(uid: string, title: string, code = '', iconName = 'BookOpen'): Promise<string> {
  const id = makeId('sub');
  const path = `users/${uid}/subjects/${id}`;
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      title: title.trim().slice(0, 120),
      code: code.trim().slice(0, 24),
      iconName: iconName.slice(0, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteSubjectCascade(uid: string, subjectId: string): Promise<void> {
  const subPath = `users/${uid}/subjects/${subjectId}`;
  try {
    const batch = writeBatch(db);
    const chSnap = await getDocs(query(collection(db, `users/${uid}/chapters`), where('ownerId', '==', uid), where('subjectId', '==', subjectId)));
    const stSnap = await getDocs(query(collection(db, `users/${uid}/subtopics`), where('ownerId', '==', uid), where('subjectId', '==', subjectId)));
    const dlSnap = await getDocs(query(collection(db, `users/${uid}/studyDeadlines`), where('ownerId', '==', uid), where('subjectId', '==', subjectId)));
    chSnap.forEach((d) => batch.delete(d.ref));
    stSnap.forEach((d) => batch.delete(d.ref));
    dlSnap.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, subPath));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, subPath);
  }
}

export async function createChapter(
  uid: string,
  subjectId: string,
  chapterNumber: string,
  title: string,
  sortOrder = 0,
  priority = 0
): Promise<string> {
  const id = makeId('chp');
  const path = `users/${uid}/chapters/${id}`;
  const cleanPrio = Math.max(0, Math.min(10, Math.round(priority || 0)));
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      subjectId,
      chapterNumber: chapterNumber.trim().slice(0, 16),
      title: title.trim().slice(0, 160),
      sortOrder,
      priority: cleanPrio,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateChapterPriority(uid: string, chapterId: string, priority: number): Promise<void> {
  const path = `users/${uid}/chapters/${chapterId}`;
  const cleanPrio = Math.max(0, Math.min(10, Math.round(priority || 0)));
  try {
    await updateDoc(doc(db, path), {
      priority: cleanPrio,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteChapterCascade(uid: string, chapterId: string): Promise<void> {
  const chPath = `users/${uid}/chapters/${chapterId}`;
  try {
    const batch = writeBatch(db);
    const stSnap = await getDocs(query(collection(db, `users/${uid}/subtopics`), where('ownerId', '==', uid), where('chapterId', '==', chapterId)));
    const dlSnap = await getDocs(query(collection(db, `users/${uid}/studyDeadlines`), where('ownerId', '==', uid)));
    stSnap.forEach((d) => batch.delete(d.ref));
    dlSnap.forEach((d) => {
      const data = d.data() as Partial<StudyDeadline>;
      if (Array.isArray(data.chapterIds) && data.chapterIds.includes(chapterId)) {
        batch.update(d.ref, {
          chapterIds: data.chapterIds.filter((id) => id !== chapterId),
          updatedAt: serverTimestamp(),
        });
      }
    });
    batch.delete(doc(db, chPath));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, chPath);
  }
}

export async function createSubtopic(
  uid: string,
  subjectId: string,
  chapterId: string,
  title: string,
  notes = '',
  priority = 0
): Promise<string> {
  const id = makeId('stp');
  const path = `users/${uid}/subtopics/${id}`;
  const cleanPrio = Math.max(0, Math.min(5, Math.round(priority || 0)));
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      subjectId,
      chapterId,
      title: title.trim().slice(0, 200),
      notes: notes.slice(0, 4000),
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewDate: todayStr(),
      lastReviewedAt: '',
      lastRating: '',
      priority: cleanPrio,
      difficultyOverride: 'auto',
      reviewHistory: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSubtopicNotes(uid: string, subtopicId: string, title: string, notes: string): Promise<void> {
  const path = `users/${uid}/subtopics/${subtopicId}`;
  try {
    await updateDoc(doc(db, path), {
      title: title.trim().slice(0, 200),
      notes: notes.slice(0, 4000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateSubtopicPriority(uid: string, subtopicId: string, priority: number): Promise<void> {
  const path = `users/${uid}/subtopics/${subtopicId}`;
  const cleanPrio = Math.max(0, Math.min(5, Math.round(priority || 0)));
  try {
    await updateDoc(doc(db, path), {
      priority: cleanPrio,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateSubtopicDifficulty(
  uid: string,
  subtopicId: string,
  difficultyOverride: DifficultyOverride
): Promise<void> {
  const path = `users/${uid}/subtopics/${subtopicId}`;
  try {
    await updateDoc(doc(db, path), {
      difficultyOverride,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSubtopic(uid: string, subtopicId: string): Promise<void> {
  const path = `users/${uid}/subtopics/${subtopicId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createStudyDeadline(
  uid: string,
  input: {
    kind: StudyDeadlineKind;
    title: string;
    dueDate: string;
    subjectId: string;
    chapterIds: string[];
    notes?: string;
  }
): Promise<string> {
  const id = makeId('dl');
  const path = `users/${uid}/studyDeadlines/${id}`;
  const cleanChapters = Array.from(new Set(input.chapterIds.map((c) => c.slice(0, 128)).filter(Boolean))).slice(0, 100);
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      kind: input.kind,
      title: input.title.trim().slice(0, 160),
      dueDate: input.dueDate.slice(0, 10),
      subjectId: input.subjectId.slice(0, 128),
      chapterIds: cleanChapters,
      notes: (input.notes || '').slice(0, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateStudyDeadline(
  uid: string,
  deadlineId: string,
  input: {
    kind: StudyDeadlineKind;
    title: string;
    dueDate: string;
    subjectId: string;
    chapterIds: string[];
    notes: string;
  }
): Promise<void> {
  const path = `users/${uid}/studyDeadlines/${deadlineId}`;
  const cleanChapters = Array.from(new Set(input.chapterIds.map((c) => c.slice(0, 128)).filter(Boolean))).slice(0, 100);
  try {
    await updateDoc(doc(db, path), {
      kind: input.kind,
      title: input.title.trim().slice(0, 160),
      dueDate: input.dueDate.slice(0, 10),
      subjectId: input.subjectId.slice(0, 128),
      chapterIds: cleanChapters,
      notes: input.notes.slice(0, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStudyDeadline(uid: string, deadlineId: string): Promise<void> {
  const path = `users/${uid}/studyDeadlines/${deadlineId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function skipSubtopicToTomorrow(uid: string, subtopicId: string): Promise<string> {
  const tomorrow = addDays(todayStr(), 1);
  const path = `users/${uid}/subtopics/${subtopicId}`;
  try {
    await updateDoc(doc(db, path), {
      nextReviewDate: tomorrow,
      updatedAt: serverTimestamp(),
    });
    return tomorrow;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function reviewSubtopicWithSm2(
  uid: string,
  subtopic: StudySubtopic,
  rating: Sm2Rating,
  existingTodayLog?: DailyStudyLog,
  minutesSpent = 0
): Promise<void> {
  const today = todayStr();
  const sm2 = calculateSm2(subtopic, rating, today);
  const stPath = `users/${uid}/subtopics/${subtopic.id}`;
  const logPath = `users/${uid}/studyLogs/${today}`;
  const newRecord: SubtopicReviewRecord = {
    id: makeId('rev'),
    date: today,
    reviewedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    rating,
    intervalDays: sm2.intervalDays,
    minutesSpent: minutesSpent > 0 ? Math.min(720, Math.round(minutesSpent)) : 0,
  };
  const nextHistory = [newRecord, ...(subtopic.reviewHistory || [])].slice(0, 30);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, stPath), {
      easeFactor: sm2.easeFactor,
      intervalDays: sm2.intervalDays,
      repetitions: sm2.repetitions,
      nextReviewDate: sm2.nextReviewDate,
      lastReviewedAt: new Date().toISOString().slice(0, 40),
      lastRating: rating,
      reviewHistory: nextHistory,
      updatedAt: serverTimestamp(),
    });

    const logRef = doc(db, logPath);
    if (existingTodayLog) {
      const nextSubjects = Array.from(new Set([...existingTodayLog.subjectIds, subtopic.subjectId])).slice(0, 50);
      batch.update(logRef, {
        subjectIds: nextSubjects,
        reviewCount: Math.min(10000, (existingTodayLog.reviewCount || 0) + 1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(logRef, {
        ownerId: uid,
        date: today,
        subjectIds: [subtopic.subjectId],
        reviewCount: 1,
        focusMinutes: 0,
        focusSessions: [],
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, stPath);
  }
}

export async function logFocusSessionToCalendar(
  uid: string,
  session: {
    mode: 'pomodoro' | 'stopwatch';
    minutes: number;
    label: string;
    subjectId?: string;
    subtopicId?: string;
  },
  existingTodayLog?: DailyStudyLog
): Promise<void> {
  const today = todayStr();
  const logPath = `users/${uid}/studyLogs/${today}`;
  const cleanMinutes = Math.max(1, Math.min(720, Math.round(session.minutes)));
  const entry: FocusSessionEntry = {
    id: makeId('ses'),
    mode: session.mode,
    minutes: cleanMinutes,
    label: (session.label || (session.mode === 'pomodoro' ? 'Pomodoro Focus' : 'Stopwatch Focus')).slice(0, 120),
    loggedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    ...(session.subjectId ? { subjectId: session.subjectId.slice(0, 128) } : {}),
    ...(session.subtopicId ? { subtopicId: session.subtopicId.slice(0, 128) } : {}),
  };

  try {
    const logRef = doc(db, logPath);
    if (existingTodayLog) {
      const nextSubjects = session.subjectId
        ? Array.from(new Set([...existingTodayLog.subjectIds, session.subjectId])).slice(0, 50)
        : existingTodayLog.subjectIds.slice(0, 50);
      const nextSessions = [...(existingTodayLog.focusSessions || []), entry].slice(-50);
      await updateDoc(logRef, {
        subjectIds: nextSubjects,
        focusMinutes: Math.min(1440, (existingTodayLog.focusMinutes || 0) + cleanMinutes),
        focusSessions: nextSessions,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(logRef, {
        ownerId: uid,
        date: today,
        subjectIds: session.subjectId ? [session.subjectId] : [],
        reviewCount: 0,
        focusMinutes: cleanMinutes,
        focusSessions: [entry],
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, logPath);
  }
}

// ---------------------------------------------------------------------------
// Duties: Prayers (Fard/Sunnah/Nafl), Period Pink Days, Quran & Ramadan Fast
// ---------------------------------------------------------------------------
export async function saveDutyLog(
  uid: string,
  date: string,
  data: Omit<DutyLog, 'id' | 'ownerId' | 'date' | 'updatedAt'>,
  updateLastQuranDate?: string
): Promise<void> {
  const path = `users/${uid}/dutyLogs/${date}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, path), {
      ownerId: uid,
      date,
      prayers: data.prayers,
      isPeriodDay: Boolean(data.isPeriodDay),
      quranRead: Boolean(data.quranRead),
      quranMinutes: Math.max(0, Math.min(1440, Math.round(data.quranMinutes || 0))),
      fasted: Boolean(data.fasted),
      fastNote: (data.fastNote || '').slice(0, 120),
      updatedAt: serverTimestamp(),
    });
    if (updateLastQuranDate !== undefined) {
      batch.update(doc(db, `users/${uid}`), {
        lastQuranDate: updateLastQuranDate.slice(0, 10),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function togglePrayerFardWithDuty(
  uid: string,
  prayerHabit: HabitItem,
  prayerKey: PrayerKey,
  date: string,
  existingDuty: DutyLog | undefined
): Promise<void> {
  const today = todayStr();
  const existingSet = new Set(prayerHabit.completedDates || []);
  const willComplete = !existingSet.has(date);
  if (willComplete) existingSet.add(date);
  else existingSet.delete(date);

  const sortedDates = Array.from(existingSet).sort().slice(-395);
  const lastCompletedDate = sortedDates.length ? sortedDates[sortedDates.length - 1] : '';
  const streakCount = computeHabitStreak(sortedDates, today);

  const prayers = existingDuty?.prayers ? { ...existingDuty.prayers } : createEmptyDutyPrayers();
  prayers[prayerKey] = {
    ...(prayers[prayerKey] || { fard: false, sunnah: false, nafl: false }),
    fard: willComplete,
  };

  const habitPath = `users/${uid}/habits/${prayerHabit.id}`;
  const dutyPath = `users/${uid}/dutyLogs/${date}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, habitPath), {
      completedDates: sortedDates,
      lastCompletedDate,
      streakCount,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, dutyPath), {
      ownerId: uid,
      date,
      prayers,
      isPeriodDay: existingDuty?.isPeriodDay ?? false,
      quranRead: existingDuty?.quranRead ?? false,
      quranMinutes: existingDuty?.quranMinutes ?? 0,
      fasted: existingDuty?.fasted ?? false,
      fastNote: existingDuty?.fastNote ?? '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, habitPath);
  }
}

export async function createDutyGoal(
  uid: string,
  input: { title: string; period: DutyGoalPeriod; targetCount: number; unit: string }
): Promise<string> {
  const id = makeId('dgl');
  const path = `users/${uid}/dutyGoals/${id}`;
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      title: input.title.trim().slice(0, 100),
      period: input.period,
      targetCount: Math.max(1, Math.min(10000, Math.round(input.targetCount))),
      unit: input.unit.trim().slice(0, 24),
      progressByBucket: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateDutyGoalProgress(
  uid: string,
  goal: DutyGoal,
  bucketKey: string,
  nextValue: number
): Promise<void> {
  const path = `users/${uid}/dutyGoals/${goal.id}`;
  const cleanVal = Math.max(0, Math.min(100000, Math.round(nextValue)));
  const merged = { ...(goal.progressByBucket || {}), [bucketKey]: cleanVal };
  const keys = Object.keys(merged).sort().slice(-45);
  const pruned: Record<string, number> = {};
  keys.forEach((k) => {
    pruned[k] = merged[k];
  });
  try {
    await updateDoc(doc(db, path), {
      progressByBucket: pruned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteDutyGoal(uid: string, goalId: string): Promise<void> {
  const path = `users/${uid}/dutyGoals/${goalId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Life Management: Flexible Plans & Books/Movies
// ---------------------------------------------------------------------------
export async function createFuturePlan(
  uid: string,
  plan: Pick<FuturePlan, 'title' | 'horizon' | 'category' | 'targetDate' | 'description'>
): Promise<string> {
  const id = makeId('pln');
  const path = `users/${uid}/futurePlans/${id}`;
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      title: plan.title.trim().slice(0, 160),
      horizon: plan.horizon.trim().slice(0, 40) || '1 Month',
      category: plan.category.trim().slice(0, 60) || 'Personal',
      targetDate: (plan.targetDate || '').slice(0, 10),
      description: (plan.description || '').slice(0, 2000),
      milestones: [],
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateFuturePlan(uid: string, plan: FuturePlan): Promise<void> {
  const path = `users/${uid}/futurePlans/${plan.id}`;
  try {
    await updateDoc(doc(db, path), {
      title: plan.title.trim().slice(0, 160),
      horizon: plan.horizon.trim().slice(0, 40) || '1 Month',
      category: plan.category.trim().slice(0, 60) || 'Personal',
      targetDate: plan.targetDate.slice(0, 10),
      description: plan.description.slice(0, 2000),
      milestones: plan.milestones.slice(0, 40).map((m) => ({
        id: m.id.slice(0, 64),
        text: m.text.slice(0, 200),
        done: Boolean(m.done),
        journeyPlan: (m.journeyPlan || '').slice(0, 1000),
      })),
      status: plan.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteFuturePlan(uid: string, planId: string): Promise<void> {
  const path = `users/${uid}/futurePlans/${planId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function sanitizeHttpUrl(raw?: string): string {
  const s = (raw || '').trim().slice(0, 1000);
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : '';
}

export async function createMediaItem(
  uid: string,
  item: Pick<MediaItem, 'type' | 'title' | 'status' | 'rating' | 'tags' | 'review' | 'lessonsLearned'> &
    Partial<
      Pick<
        MediaItem,
        | 'pageCount'
        | 'currentChapter'
        | 'totalChapters'
        | 'runtimeMinutes'
        | 'watchedMinutes'
        | 'seasonsCount'
        | 'currentSeason'
        | 'episodesCount'
        | 'currentEpisode'
        | 'progressUnit'
        | 'releaseYear'
        | 'coverUrl'
        | 'coverKind'
        | 'isPartOfSeries'
        | 'fandomName'
        | 'seriesOrderLabel'
      >
    >
): Promise<string> {
  const id = makeId('med');
  const path = `users/${uid}/mediaItems/${id}`;
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      type: item.type,
      title: item.title.trim().slice(0, 180),
      creator: '',
      status: item.status,
      rating: Math.max(0, Math.min(5, Math.round(item.rating))),
      tags: item.tags.slice(0, 15).map((t) => t.trim().slice(0, 40)).filter(Boolean),
      review: item.review.slice(0, 4000),
      lessonsLearned: item.lessonsLearned.slice(0, 2000),
      completedDate: item.status === 'completed' ? todayStr() : '',
      pageCount: Math.max(0, Math.min(50000, Math.round(item.pageCount || 0))),
      currentChapter: Math.max(0, Math.min(10000, Math.round(item.currentChapter || 0))),
      totalChapters: Math.max(0, Math.min(10000, Math.round(item.totalChapters || 0))),
      runtimeMinutes: Math.max(0, Math.min(5000, Math.round(item.runtimeMinutes || 0))),
      watchedMinutes: Math.max(0, Math.min(5000, Math.round(item.watchedMinutes || 0))),
      seasonsCount: Math.max(0, Math.min(200, Math.round(item.seasonsCount || 0))),
      currentSeason: Math.max(0, Math.min(200, Math.round(item.currentSeason || 0))),
      episodesCount: Math.max(0, Math.min(20000, Math.round(item.episodesCount || 0))),
      currentEpisode: Math.max(0, Math.min(20000, Math.round(item.currentEpisode || 0))),
      progressUnit: item.progressUnit || '',
      releaseYear: (item.releaseYear || '').slice(0, 16),
      coverUrl: sanitizeHttpUrl(item.coverUrl),
      coverKind: item.coverKind || '',
      isPartOfSeries: Boolean(item.isPartOfSeries),
      fandomName: (item.fandomName || '').trim().slice(0, 160),
      seriesOrderLabel: (item.seriesOrderLabel || '').trim().slice(0, 60),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMediaItem(uid: string, item: MediaItem): Promise<void> {
  const path = `users/${uid}/mediaItems/${item.id}`;
  try {
    await updateDoc(doc(db, path), {
      type: item.type,
      title: item.title.trim().slice(0, 180),
      creator: '',
      status: item.status,
      rating: Math.max(0, Math.min(5, Math.round(item.rating))),
      tags: item.tags.slice(0, 15).map((t) => t.trim().slice(0, 40)).filter(Boolean),
      review: item.review.slice(0, 4000),
      lessonsLearned: item.lessonsLearned.slice(0, 2000),
      completedDate:
        item.status === 'completed' ? item.completedDate || todayStr() : item.completedDate.slice(0, 10),
      pageCount: Math.max(0, Math.min(50000, Math.round(item.pageCount || 0))),
      currentChapter: Math.max(0, Math.min(10000, Math.round(item.currentChapter || 0))),
      totalChapters: Math.max(0, Math.min(10000, Math.round(item.totalChapters || 0))),
      runtimeMinutes: Math.max(0, Math.min(5000, Math.round(item.runtimeMinutes || 0))),
      watchedMinutes: Math.max(0, Math.min(5000, Math.round(item.watchedMinutes || 0))),
      seasonsCount: Math.max(0, Math.min(200, Math.round(item.seasonsCount || 0))),
      currentSeason: Math.max(0, Math.min(200, Math.round(item.currentSeason || 0))),
      episodesCount: Math.max(0, Math.min(20000, Math.round(item.episodesCount || 0))),
      currentEpisode: Math.max(0, Math.min(20000, Math.round(item.currentEpisode || 0))),
      progressUnit: item.progressUnit || '',
      releaseYear: (item.releaseYear || '').slice(0, 16),
      coverUrl: sanitizeHttpUrl(item.coverUrl),
      coverKind: item.coverKind || '',
      isPartOfSeries: Boolean(item.isPartOfSeries),
      fandomName: (item.fandomName || '').trim().slice(0, 160),
      seriesOrderLabel: (item.seriesOrderLabel || '').trim().slice(0, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateMediaProgress(
  uid: string,
  mediaId: string,
  progress: {
    currentChapter?: number;
    currentEpisode?: number;
    currentSeason?: number;
    watchedMinutes?: number;
    progressUnit?: '' | 'chapters' | 'episodes' | 'seasons' | 'minutes';
  }
): Promise<void> {
  const path = `users/${uid}/mediaItems/${mediaId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (progress.currentChapter !== undefined) {
      payload.currentChapter = Math.max(0, Math.min(10000, Math.round(progress.currentChapter)));
    }
    if (progress.currentEpisode !== undefined) {
      payload.currentEpisode = Math.max(0, Math.min(20000, Math.round(progress.currentEpisode)));
    }
    if (progress.currentSeason !== undefined) {
      payload.currentSeason = Math.max(0, Math.min(200, Math.round(progress.currentSeason)));
    }
    if (progress.watchedMinutes !== undefined) {
      payload.watchedMinutes = Math.max(0, Math.min(5000, Math.round(progress.watchedMinutes)));
    }
    if (progress.progressUnit !== undefined) {
      payload.progressUnit = progress.progressUnit;
    }
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function enrichMediaItemFields(
  uid: string,
  mediaId: string,
  fields: {
    pageCount: number;
    totalChapters?: number;
    runtimeMinutes: number;
    seasonsCount: number;
    episodesCount: number;
    releaseYear: string;
    coverUrl: string;
    coverKind: '' | 'cover' | 'poster' | 'logo';
    isPartOfSeries: boolean;
    fandomName: string;
    seriesOrderLabel: string;
  }
): Promise<void> {
  const path = `users/${uid}/mediaItems/${mediaId}`;
  try {
    await updateDoc(doc(db, path), {
      pageCount: Math.max(0, Math.min(50000, Math.round(fields.pageCount || 0))),
      totalChapters: Math.max(0, Math.min(10000, Math.round(fields.totalChapters || 0))),
      runtimeMinutes: Math.max(0, Math.min(5000, Math.round(fields.runtimeMinutes || 0))),
      seasonsCount: Math.max(0, Math.min(200, Math.round(fields.seasonsCount || 0))),
      episodesCount: Math.max(0, Math.min(20000, Math.round(fields.episodesCount || 0))),
      releaseYear: fields.releaseYear.slice(0, 16),
      coverUrl: sanitizeHttpUrl(fields.coverUrl),
      coverKind: fields.coverKind || '',
      isPartOfSeries: Boolean(fields.isPartOfSeries),
      fandomName: fields.fandomName.trim().slice(0, 160),
      seriesOrderLabel: fields.seriesOrderLabel.trim().slice(0, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMediaItem(uid: string, mediaId: string): Promise<void> {
  const path = `users/${uid}/mediaItems/${mediaId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function fandomSlugId(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return `fan_${clean || 'universe'}`;
}

export async function upsertFandomHub(
  uid: string,
  input: {
    name: string;
    kind: FandomKind;
    summary: string;
    pastReleases: FandomReleaseItem[];
    upcomingReleases: FandomReleaseItem[];
    extraContent: FandomReleaseItem[];
    sources: FandomSource[];
    lastResearchedAt: string;
  },
  existingHub?: FandomHub
): Promise<string> {
  const id = existingHub?.id || fandomSlugId(input.name);
  const path = `users/${uid}/fandoms/${id}`;
  const cleanList = (arr: FandomReleaseItem[], max: number) =>
    arr.slice(0, max).map((x) => ({
      title: x.title.trim().slice(0, 160),
      medium: x.medium.trim().slice(0, 40),
      releaseDate: x.releaseDate.trim().slice(0, 40),
      note: x.note.trim().slice(0, 280),
    }));
  const cleanSources = input.sources
    .filter((s) => /^https?:\/\//i.test(s.uri))
    .slice(0, 15)
    .map((s) => ({ title: s.title.trim().slice(0, 120), uri: s.uri.trim().slice(0, 500) }));

  try {
    const snap = await getDoc(doc(db, path));
    if (snap.exists()) {
      await updateDoc(doc(db, path), {
        name: input.name.trim().slice(0, 160),
        kind: input.kind,
        summary: input.summary.trim().slice(0, 3000),
        pastReleases: cleanList(input.pastReleases, 40),
        upcomingReleases: cleanList(input.upcomingReleases, 30),
        extraContent: cleanList(input.extraContent, 30),
        sources: cleanSources,
        lastResearchedAt: input.lastResearchedAt.slice(0, 40),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        ownerId: uid,
        name: input.name.trim().slice(0, 160),
        kind: input.kind,
        summary: input.summary.trim().slice(0, 3000),
        pastReleases: cleanList(input.pastReleases, 40),
        upcomingReleases: cleanList(input.upcomingReleases, 30),
        extraContent: cleanList(input.extraContent, 30),
        sources: cleanSources,
        lastResearchedAt: input.lastResearchedAt.slice(0, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteFandomHub(uid: string, fandomId: string): Promise<void> {
  const path = `users/${uid}/fandoms/${fandomId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Mood Journal (Timestamped Check-Ins, Custom Emotions, Spotify & Gratitude)
// ---------------------------------------------------------------------------
export function getNormalizedCheckIns(entry?: JournalEntry): MoodCheckIn[] {
  if (!entry) return [];
  if (Array.isArray(entry.checkIns)) {
    return entry.checkIns;
  }
  if (!entry.moodLabel && !entry.moodEmoji && !entry.gratitude) {
    return [];
  }
  return [
    {
      id: `legacy_${entry.date}`,
      timeLabel: 'Daily',
      createdIso: `${entry.date}T12:00:00.000Z`,
      moodLabel: entry.moodLabel || 'Steady',
      moodEmoji: entry.moodEmoji || '🌙',
      gratitude: entry.gratitude || '',
      spotifyUrl: entry.spotifyUrl || '',
    },
  ];
}

export async function saveJournalEntry(
  uid: string,
  entry: { date: string; moodLabel: string; moodEmoji: string; gratitude: string }
): Promise<void> {
  const path = `users/${uid}/journalEntries/${entry.date}`;
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      date: entry.date,
      moodScore: 0,
      moodLabel: entry.moodLabel.trim().slice(0, 40) || 'Steady',
      moodEmoji: entry.moodEmoji.slice(0, 16),
      reflection: '',
      gratitude: entry.gratitude.slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveJournalCheckIn(
  uid: string,
  input: {
    date: string;
    existingEntry?: JournalEntry;
    checkInId?: string;
    moodLabel: string;
    moodEmoji: string;
    gratitude: string;
    spotifyUrl?: string;
  }
): Promise<void> {
  const path = `users/${uid}/journalEntries/${input.date}`;
  const cleanMood = input.moodLabel.trim().slice(0, 40) || 'Peaceful';
  const cleanEmoji = (input.moodEmoji || '🌙').slice(0, 16);
  const cleanGratitude = input.gratitude.slice(0, 1000);
  const cleanSpotify = sanitizeHttpUrl(input.spotifyUrl);

  const existingList = getNormalizedCheckIns(input.existingEntry);
  const now = new Date();
  const timeLabel = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const createdIso = now.toISOString();

  let nextList: MoodCheckIn[];
  if (input.checkInId) {
    const exists = existingList.some((c) => c.id === input.checkInId);
    if (exists) {
      nextList = existingList.map((c) =>
        c.id === input.checkInId
          ? {
              ...c,
              moodLabel: cleanMood,
              moodEmoji: cleanEmoji,
              gratitude: cleanGratitude,
              spotifyUrl: cleanSpotify,
            }
          : c
      );
    } else {
      nextList = [
        ...existingList,
        {
          id: input.checkInId,
          timeLabel,
          createdIso,
          moodLabel: cleanMood,
          moodEmoji: cleanEmoji,
          gratitude: cleanGratitude,
          spotifyUrl: cleanSpotify,
        },
      ];
    }
  } else {
    nextList = [
      ...existingList,
      {
        id: makeId('chk'),
        timeLabel,
        createdIso,
        moodLabel: cleanMood,
        moodEmoji: cleanEmoji,
        gratitude: cleanGratitude,
        spotifyUrl: cleanSpotify,
      },
    ];
  }

  const bounded = nextList.slice(-40);
  const latest = bounded[bounded.length - 1];

  try {
    if (input.existingEntry) {
      await updateDoc(doc(db, path), {
        moodScore: 0,
        moodLabel: latest.moodLabel,
        moodEmoji: latest.moodEmoji,
        reflection: '',
        gratitude: latest.gratitude,
        spotifyUrl: latest.spotifyUrl || '',
        checkIns: bounded,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        ownerId: uid,
        date: input.date,
        moodScore: 0,
        moodLabel: latest.moodLabel,
        moodEmoji: latest.moodEmoji,
        reflection: '',
        gratitude: latest.gratitude,
        spotifyUrl: latest.spotifyUrl || '',
        dailyGoal: '',
        checkIns: bounded,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteJournalCheckIn(
  uid: string,
  existingEntry: JournalEntry,
  checkInId: string
): Promise<void> {
  const path = `users/${uid}/journalEntries/${existingEntry.date}`;
  const remaining = getNormalizedCheckIns(existingEntry).filter((c) => c.id !== checkInId);
  try {
    if (remaining.length === 0 && !(existingEntry.dailyGoal || '').trim()) {
      await deleteDoc(doc(db, path));
      return;
    }
    const latest = remaining[remaining.length - 1];
    await updateDoc(doc(db, path), {
      moodScore: 0,
      moodLabel: latest?.moodLabel || 'Steady',
      moodEmoji: latest?.moodEmoji || '',
      reflection: '',
      gratitude: latest?.gratitude || '',
      spotifyUrl: latest?.spotifyUrl || '',
      checkIns: remaining,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveDailyJournalGoal(
  uid: string,
  date: string,
  dailyGoal: string,
  existingEntry?: JournalEntry
): Promise<void> {
  const path = `users/${uid}/journalEntries/${date}`;
  const cleanGoal = dailyGoal.trim().slice(0, 120);
  try {
    if (existingEntry) {
      await updateDoc(doc(db, path), {
        dailyGoal: cleanGoal,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        ownerId: uid,
        date,
        moodScore: 0,
        moodLabel: 'Steady',
        moodEmoji: '',
        reflection: '',
        gratitude: '',
        spotifyUrl: '',
        dailyGoal: cleanGoal,
        checkIns: [],
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createSecondaryHabit(uid: string, name: string, targetStreak = 21): Promise<string> {
  const id = makeId('hab');
  const path = `users/${uid}/habits/${id}`;
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      key: id.slice(0, 60),
      name: name.trim().slice(0, 100),
      category: 'secondary',
      targetStreak: Math.max(1, Math.min(365, Math.round(targetStreak))),
      completedDates: [],
      lastCompletedDate: '',
      streakCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleHabitDate(uid: string, habit: HabitItem, dateStr: string): Promise<void> {
  const path = `users/${uid}/habits/${habit.id}`;
  const today = todayStr();
  const existingSet = new Set(habit.completedDates || []);
  if (existingSet.has(dateStr)) {
    existingSet.delete(dateStr);
  } else {
    existingSet.add(dateStr);
  }
  const sortedDates = Array.from(existingSet).sort().slice(-395);
  const lastCompletedDate = sortedDates.length ? sortedDates[sortedDates.length - 1] : '';
  const streakCount = computeHabitStreak(sortedDates, today);
  try {
    await updateDoc(doc(db, path), {
      completedDates: sortedDates,
      lastCompletedDate,
      streakCount,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSecondaryHabit(uid: string, habitId: string): Promise<void> {
  const path = `users/${uid}/habits/${habitId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function submitLapseCheckIn(
  uid: string,
  input: {
    habitId: string;
    habitName: string;
    missedDays: number;
    hasPlan: boolean;
    excuse: string;
    recoveryPlan: string;
    createShareLink: boolean;
    senderLabel: string;
  }
): Promise<{ lapseId: string; reportId: string }> {
  const lapseId = makeId('lap');
  const lapsePath = `users/${uid}/lapseLogs/${lapseId}`;
  const reportId = input.createShareLink ? makeId('rep') : '';
  const reportPath = reportId ? `accountabilityReports/${reportId}` : '';

  try {
    const batch = writeBatch(db);
    if (reportId && reportPath) {
      batch.set(doc(db, reportPath), {
        ownerId: uid,
        senderLabel: (input.senderLabel || 'Accountability Member').slice(0, 60),
        habitName: input.habitName.slice(0, 100),
        missedDays: Math.max(6, Math.round(input.missedDays)),
        excuse: input.excuse.trim().slice(0, 1500),
        recoveryPlan: input.recoveryPlan.trim().slice(0, 2000),
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, lapsePath), {
      ownerId: uid,
      habitId: input.habitId,
      habitName: input.habitName.slice(0, 100),
      missedDays: Math.max(6, Math.round(input.missedDays)),
      hasPlan: Boolean(input.hasPlan),
      excuse: input.excuse.trim().slice(0, 1500),
      recoveryPlan: input.recoveryPlan.trim().slice(0, 2000),
      partnerNotified: Boolean(reportId),
      reportId,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return { lapseId, reportId };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, lapsePath);
  }
}

export async function markLapsePartnerNotified(uid: string, lapseId: string, reportId = ''): Promise<void> {
  const path = `users/${uid}/lapseLogs/${lapseId}`;
  try {
    await updateDoc(doc(db, path), {
      partnerNotified: true,
      reportId: reportId.slice(0, 128),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchAccountabilityReport(reportId: string): Promise<AccountabilityReport | null> {
  const path = `accountabilityReports/${reportId}`;
  try {
    const snap = await getDoc(doc(db, path));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<AccountabilityReport, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export type { TaskFolder, StudySubject, StudyChapter };
