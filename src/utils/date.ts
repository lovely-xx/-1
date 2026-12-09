export function toDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayStr(): string {
  return toDateStr(new Date());
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toDateStr(dt);
}

export function addMonths(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetMonthIndex = m - 1 + months;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const maxDayInTarget = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(d, maxDayInTarget);
  return toDateStr(new Date(targetYear, normalizedMonth, clampedDay));
}

export function nextRecurringDate(
  dueDate: string,
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly',
  refToday = todayStr()
): string {
  if (recurrence === 'none') return dueDate;
  const base = dueDate && dueDate > refToday ? dueDate : refToday;
  if (recurrence === 'daily') return addDays(base, 1);
  if (recurrence === 'weekly') return addDays(base, 7);
  return addMonths(base, 1);
}

export function diffDays(fromStr: string, toStr: string): number {
  const [fy, fm, fd] = fromStr.split('-').map(Number);
  const [ty, tm, td] = toStr.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86400000);
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatEstimate(minutes: number): string {
  if (!minutes || minutes <= 0) return '';
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

export function computeHabitStreak(completedDates: string[], refToday: string): number {
  if (!completedDates.length) return 0;
  const set = new Set(completedDates);
  let cursor = set.has(refToday) ? refToday : addDays(refToday, -1);
  if (!set.has(cursor)) return 0;
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function computeMissedDays(lastCompletedDate: string, refToday: string): number {
  if (!lastCompletedDate) return 0;
  const delta = diffDays(lastCompletedDate, refToday);
  return Math.max(0, delta - 1);
}

export function computePrayerMissedDays(
  lastCompletedDate: string,
  refToday: string,
  periodDates: Set<string>
): number {
  if (!lastCompletedDate) return 0;
  const delta = diffDays(lastCompletedDate, refToday);
  if (delta <= 1) return 0;
  let missed = 0;
  for (let i = 1; i < delta; i += 1) {
    const d = addDays(lastCompletedDate, i);
    if (!periodDates.has(d)) {
      missed += 1;
    }
  }
  return missed;
}

export function getMonthGrid(year: number, monthIndex: number): Array<{ dateStr: string; dayNum: number; inMonth: boolean }> {
  const firstDay = new Date(year, monthIndex, 1);
  const startDow = firstDay.getDay(); // 0=Sun
  const startDate = new Date(year, monthIndex, 1 - startDow);
  const cells: Array<{ dateStr: string; dayNum: number; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i += 1) {
    const dt = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    cells.push({
      dateStr: toDateStr(dt),
      dayNum: dt.getDate(),
      inMonth: dt.getMonth() === monthIndex,
    });
  }
  return cells;
}

export function hashDateSeed(dateStr: string): number {
  let h = 0;
  for (let i = 0; i < dateStr.length; i += 1) {
    h = (h * 31 + dateStr.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function getWeekBucketKey(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay(); // 0=Sun
  const weekStart = new Date(y, m - 1, d - dow);
  return `W-${toDateStr(weekStart)}`;
}

export function getMonthBucketKey(dateStr: string): string {
  return `M-${dateStr.slice(0, 7)}`;
}

