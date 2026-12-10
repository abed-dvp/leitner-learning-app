import { format, parseISO, addDays, differenceInCalendarDays, isValid } from "date-fns";

export function toPersianDigits(n: number | string | null | undefined): string {
  if (n === null || n === undefined) return "۰";
  const farsiDigits = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
  return String(n).replace(/\d/g, (x) => farsiDigits[parseInt(x, 10)]);
}

/**
 * Returns today's date formatted as YYYY-MM-DD in local time
 */
export function getLocalToday(): string {
  const now = new Date();
  return format(now, "yyyy-MM-dd");
}

/**
 * Adds an integer number of calendar days to a YYYY-MM-DD date string
 */
export function addReviewDays(dateStr: string, days: number): string {
  const parsed = parseISO(dateStr);
  if (!isValid(parsed)) {
    throw new Error(`Invalid date string: ${dateStr}`);
  }
  const result = addDays(parsed, days);
  return format(result, "yyyy-MM-dd");
}

/**
 * Checks if a card is due. Due when nextReviewDate <= today
 */
export function isDue(nextReviewDate: string | null | undefined, today: string = getLocalToday()): boolean {
  if (!nextReviewDate) return false;
  try {
    const target = String(nextReviewDate).slice(0, 10);
    const currentToday = (today || getLocalToday()).slice(0, 10);
    return target <= currentToday;
  } catch {
    return false;
  }
}

/**
 * Difference in calendar days between nextReviewDate and today.
 * > 0: in future
 * = 0: today
 * < 0: overdue
 */
export function daysUntilReview(nextReviewDate: string | null | undefined, today: string = getLocalToday()): number {
  if (!nextReviewDate) return 0;
  try {
    const parsedTarget = parseISO(nextReviewDate);
    const parsedToday = parseISO(today);
    if (!isValid(parsedTarget) || !isValid(parsedToday)) return 0;
    return differenceInCalendarDays(parsedTarget, parsedToday);
  } catch {
    return 0;
  }
}

/**
 * Produces a human-friendly Persian relative date string
 */
export function formatReviewDateFa(nextReviewDate: string | null | undefined, today: string = getLocalToday()): string {
  if (!nextReviewDate) return "";
  const diff = daysUntilReview(nextReviewDate, today);

  if (diff < 0) {
    const overdue = Math.abs(diff);
    return `${toPersianDigits(overdue)} روز عقب‌افتاده`;
  }
  if (diff === 0) {
    return "امروز";
  }
  if (diff === 1) {
    return "فردا";
  }
  return `${toPersianDigits(diff)} روز دیگر`;
}
