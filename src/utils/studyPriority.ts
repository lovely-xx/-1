import { StudyChapter, StudyDeadline, StudySubtopic } from '../types';
import { addDays, diffDays, todayStr } from './date';

export type PriorityTier = 1 | 2 | 3 | 4;

export const PRIORITY_TIER_LABELS: Record<PriorityTier, string> = {
  1: 'Difficult · More Important',
  2: 'Difficult · Less Important',
  3: 'Easy · More Important',
  4: 'Easy · Less Important',
};

export const PRIORITY_TIER_SHORT: Record<PriorityTier, string> = {
  1: 'Tier 1 · Hard & Important',
  2: 'Tier 2 · Hard & Lower Priority',
  3: 'Tier 3 · Easy & Important',
  4: 'Tier 4 · Easy & Lower Priority',
};

export function isSubtopicDifficult(subtopic: StudySubtopic): boolean {
  if (subtopic.difficultyOverride === 'difficult') return true;
  if (subtopic.difficultyOverride === 'easy') return false;
  return (
    subtopic.easeFactor < 2.38 ||
    subtopic.lastRating === 'again' ||
    subtopic.lastRating === 'hard'
  );
}

export function getImportanceMetrics(
  subtopic: StudySubtopic,
  chapter?: StudyChapter
): {
  subtopicPriority: number;
  chapterPriority: number;
  importanceScore: number;
  isMoreImportant: boolean;
  hasPriority: boolean;
} {
  const subtopicPriority =
    typeof subtopic.priority === 'number' && subtopic.priority > 0
      ? Math.min(5, Math.max(1, Math.round(subtopic.priority)))
      : 0;
  const chapterPriority =
    chapter && typeof chapter.priority === 'number' && chapter.priority > 0
      ? Math.min(10, Math.max(1, Math.round(chapter.priority)))
      : 0;

  const hasPriority = subtopicPriority > 0 || chapterPriority > 0;
  const normSub = subtopicPriority > 0 ? subtopicPriority / 5 : chapterPriority > 0 ? chapterPriority / 10 : 0.4;
  const normChap = chapterPriority > 0 ? chapterPriority / 10 : normSub;

  const importanceScore =
    subtopicPriority > 0 && chapterPriority > 0
      ? normSub * 0.65 + normChap * 0.35
      : subtopicPriority > 0
      ? normSub
      : chapterPriority > 0
      ? normChap
      : 0.4;

  // Threshold 0.65 splits 1-3 vs 4-5 on subtopics and 1-6 vs 7-10 on chapters
  const isMoreImportant = importanceScore >= 0.65;

  return {
    subtopicPriority,
    chapterPriority,
    importanceScore,
    isMoreImportant,
    hasPriority,
  };
}

export function getPriorityTier(isDifficult: boolean, isMoreImportant: boolean): PriorityTier {
  if (isDifficult && isMoreImportant) return 1;
  if (isDifficult && !isMoreImportant) return 2;
  if (!isDifficult && isMoreImportant) return 3;
  return 4;
}

export function doesDeadlineMatchSubtopic(
  deadline: StudyDeadline,
  subtopic: Pick<StudySubtopic, 'subjectId' | 'chapterId'>
): boolean {
  if (deadline.subjectId !== subtopic.subjectId) return false;
  if (!deadline.chapterIds || deadline.chapterIds.length === 0) return true;
  return deadline.chapterIds.includes(subtopic.chapterId);
}

export interface RankedStudySuggestion {
  subtopic: StudySubtopic;
  chapter?: StudyChapter;
  tier: PriorityTier;
  tierLabel: string;
  tierShort: string;
  isDifficult: boolean;
  isMoreImportant: boolean;
  importanceScore: number;
  isDue: boolean;
  nearestDeadline: StudyDeadline | null;
  daysUntilDeadline: number | null;
}

export function rankSubtopicsForFocus(params: {
  subtopics: StudySubtopic[];
  chapters: StudyChapter[];
  deadlines: StudyDeadline[];
  refToday?: string;
  scopeDeadline?: StudyDeadline;
}): RankedStudySuggestion[] {
  const today = params.refToday || todayStr();
  const chapterMap = new Map<string, StudyChapter>();
  params.chapters.forEach((c) => chapterMap.set(c.id, c));

  const activeDeadlines = params.deadlines
    .filter((d) => d.dueDate >= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const soonSm2Cutoff = addDays(today, 5);

  const candidates = params.scopeDeadline
    ? params.subtopics.filter((st) => doesDeadlineMatchSubtopic(params.scopeDeadline!, st))
    : params.subtopics;

  const enriched: RankedStudySuggestion[] = candidates.map((st) => {
    const ch = chapterMap.get(st.chapterId);
    const difficult = isSubtopicDifficult(st);
    const metrics = getImportanceMetrics(st, ch);
    const tier = getPriorityTier(difficult, metrics.isMoreImportant);

    const matchingDeadlines = activeDeadlines.filter((d) => doesDeadlineMatchSubtopic(d, st));
    // Prefer upcoming exams over assignments if within 14 days, else nearest overall deadline
    const nearestExam = matchingDeadlines.find((d) => d.kind === 'exam');
    const nearestAny = matchingDeadlines[0] || null;
    const chosenDeadline =
      nearestExam && diffDays(today, nearestExam.dueDate) <= 21 ? nearestExam : nearestAny;
    const daysUntil = chosenDeadline ? diffDays(today, chosenDeadline.dueDate) : null;

    return {
      subtopic: st,
      chapter: ch,
      tier,
      tierLabel: PRIORITY_TIER_LABELS[tier],
      tierShort: PRIORITY_TIER_SHORT[tier],
      isDifficult: difficult,
      isMoreImportant: metrics.isMoreImportant,
      importanceScore: metrics.importanceScore,
      isDue: st.nextReviewDate <= today,
      nearestDeadline: chosenDeadline,
      daysUntilDeadline: daysUntil,
    };
  });

  if (params.scopeDeadline) {
    return enriched.sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.isDue !== b.isDue) return a.isDue ? -1 : 1;
      if (Math.abs(b.importanceScore - a.importanceScore) > 0.01) {
        return b.importanceScore - a.importanceScore;
      }
      return a.subtopic.easeFactor - b.subtopic.easeFactor;
    });
  }

  // Filter to relevant candidates (due now, upcoming within 5 days, or tied to an exam/assignment within 30 days)
  const relevant = enriched.filter((item) => {
    if (item.isDue) return true;
    if (item.subtopic.nextReviewDate <= soonSm2Cutoff) return true;
    if (item.daysUntilDeadline !== null && item.daysUntilDeadline <= 30) return true;
    return false;
  });

  const urgencyBucket = (item: RankedStudySuggestion): number => {
    if (item.daysUntilDeadline !== null && item.daysUntilDeadline <= 7) return 0; // Imminent exam/due week
    if (item.daysUntilDeadline !== null && item.daysUntilDeadline <= 21) return 1; // Approaching exam window
    if (item.isDue) return 2; // SM-2 due today/overdue
    return 3; // Soon SM-2 or further deadline
  };

  return relevant.sort((a, b) => {
    const buckA = urgencyBucket(a);
    const buckB = urgencyBucket(b);
    if (buckA !== buckB) return buckA - buckB;

    // Within an active urgency bucket, sort strictly by the 4-tier matrix:
    // 1. Difficult + More Important -> 2. Difficult + Less Important -> 3. Easy + More Important -> 4. Easy + Less Important
    if (a.tier !== b.tier) return a.tier - b.tier;

    // Closer exam/due date wins next
    const dA = a.daysUntilDeadline ?? 9999;
    const dB = b.daysUntilDeadline ?? 9999;
    if (dA !== dB) return dA - dB;

    if (a.isDue !== b.isDue) return a.isDue ? -1 : 1;
    if (Math.abs(b.importanceScore - a.importanceScore) > 0.01) {
      return b.importanceScore - a.importanceScore;
    }
    if (a.subtopic.nextReviewDate !== b.subtopic.nextReviewDate) {
      return a.subtopic.nextReviewDate.localeCompare(b.subtopic.nextReviewDate);
    }
    return a.subtopic.easeFactor - b.subtopic.easeFactor;
  });
}
