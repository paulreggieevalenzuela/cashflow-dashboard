/**
 * Calendar months as "YYYY-MM", for the month pickers (Overview and the
 * Transactions totals). Pure string arithmetic: no time zones involved.
 */

export type YearMonthText = string;

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isYearMonth(value: unknown): value is YearMonthText {
  return typeof value === "string" && MONTH_PATTERN.test(value);
}

/** The month of a "YYYY-MM-DD" date. */
export function monthOf(date: string): YearMonthText {
  return date.slice(0, 7);
}

/** A month moved by `delta` months ("2026-01", -1 → "2025-12"). */
export function addMonths(month: YearMonthText, delta: number): YearMonthText {
  const [year, m] = month.split("-").map(Number);
  const index = year * 12 + (m - 1) + delta;
  const y = Math.floor(index / 12);
  const mm = (index % 12) + 1;
  return `${y}-${String(mm).padStart(2, "0")}`;
}

/** First and last day of a month, "YYYY-MM-DD". */
export function monthRange(month: YearMonthText): { from: string; to: string } {
  const [year, m] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, "0")}`,
  };
}

/** The month a from/to range covers exactly, or null when it isn't one whole month. */
export function wholeMonthOf(
  from: string | undefined,
  to: string | undefined,
): YearMonthText | null {
  if (!from || !to) return null;
  const month = monthOf(from);
  if (!isYearMonth(month)) return null;
  const range = monthRange(month);
  return range.from === from && range.to === to ? month : null;
}

/** "November 2026". */
export function monthLabel(month: YearMonthText): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString("en-PH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
