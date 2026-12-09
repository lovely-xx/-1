import { Sm2Rating, StudySubtopic } from '../types';
import { addDays, todayStr } from './date';

export interface Sm2Result {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewDate: string;
}

const RATING_QUALITY: Record<Sm2Rating, number> = {
  again: 1,
  hard: 3,
  good: 4,
  easy: 5,
};

export function calculateSm2(
  current: Pick<StudySubtopic, 'easeFactor' | 'intervalDays' | 'repetitions'>,
  rating: Sm2Rating,
  baseDate: string = todayStr()
): Sm2Result {
  const q = RATING_QUALITY[rating];
  let { easeFactor, intervalDays, repetitions } = current;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.round(intervalDays * easeFactor);
    }
    if (rating === 'hard' && repetitions > 1) {
      intervalDays = Math.max(1, Math.round(intervalDays * 0.8));
    }
    if (rating === 'easy') {
      intervalDays = Math.max(2, Math.round(intervalDays * 1.3));
    }
    repetitions += 1;
  }

  const efDelta = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
  easeFactor = Number(Math.max(1.3, Math.min(5.0, easeFactor + efDelta)).toFixed(2));

  return {
    easeFactor,
    intervalDays,
    repetitions,
    nextReviewDate: addDays(baseDate, intervalDays),
  };
}
