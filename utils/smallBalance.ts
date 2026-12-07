/** Description the card issuers use for the write-off credit. */
export const SMALL_BALANCE_CREDIT_DESCRIPTION = "small balance payment";
/** Category used for the write-off credit. */
export const SMALL_BALANCE_CREDIT_CATEGORY = "small_balance_payment";

const toCents = (n: number) => Math.round(n * 100);

/**
 * Payment needed to bring a card's balance down to its small-balance amount.
 * Balance = cleared + outstanding (pending charges included, future rows not).
 * Returns 0 when the balance is already at or below the small-balance amount.
 *
 *   balance 9.72, small 1.00 → 8.72
 */
export function payDownAmount(
  cleared: number,
  outstanding: number,
  smallBalance: number,
): number {
  const cents =
    toCents(cleared) + toCents(outstanding) - toCents(Math.abs(smallBalance));
  return cents > 0 ? cents / 100 : 0;
}

/**
 * True when a card's balance (cleared + outstanding) is at or below its
 * small-balance amount, i.e. no pay-down is needed. Future rows are not counted.
 */
export function isAtOrBelowSmallBalance(
  cleared: number,
  outstanding: number,
  smallBalance: number,
): boolean {
  return payDownAmount(cleared, outstanding, smallBalance) === 0;
}

/** Parse a money input; null unless it is a positive amount with at most 2 decimals. */
export function parsePositiveAmount(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const n = parseFloat(trimmed);
  return n > 0 ? n : null;
}

/**
 * This month's date for a card's usual day, as a 'YYYY-MM-DD' string.
 * A day past the end of a short month falls on its last day (31 → Feb 28).
 * With no day set, returns today.
 */
export function dateForDayOfMonth(
  dayOfMonth: number | null | undefined,
  today: Date = new Date(),
): string {
  const y = today.getFullYear();
  const m = today.getMonth();
  const lastDay = new Date(y, m + 1, 0).getDate();
  const day = dayOfMonth
    ? Math.min(Math.max(dayOfMonth, 1), lastDay)
    : today.getDate();
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Parse the optional day-of-month field: "" → null, 1–31 → number, else undefined (invalid). */
export function parseDayOfMonth(value: string): number | null | undefined {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (!/^\d{1,2}$/.test(trimmed)) return undefined;
  const n = parseInt(trimmed, 10);
  return n >= 1 && n <= 31 ? n : undefined;
}
