// Credit card and utility due-date and statement-close calculations, plus the
// "payment due soon" / "statement closing soon" alerts on the accounts page.

import Account from "../model/Account";
import {
  isCreditCardAccount,
  isPayableAccount,
} from "../model/AccountTypeUtils";
import { nthBusinessDayOfMonth } from "./billingDates";

/** Days before the due date (inclusive) that the "due soon" alert shows. */
export const DUE_SOON_DAYS = 7;
/** Days before the statement close (inclusive) that the "closing soon" alert shows. */
export const CLOSING_SOON_DAYS = 3;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Accounts billed on a statement cycle: credit cards, and utilities that have
 * a statement close day configured.
 */
function hasStatementCycle(account: Account): boolean {
  if (isCreditCardAccount(account.accountType)) return true;
  return (
    account.accountType === "utility" &&
    !!(
      account.billingStatementCloseDay ||
      account.billingStatementCloseBusinessDay
    )
  );
}

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Whole calendar days from `from` to `to` (0 when same day). */
export function daysBetween(from: Date, to: Date): number {
  return Math.round(
    (startOfDay(to).getTime() - startOfDay(from).getTime()) / MS_PER_DAY,
  );
}

function applyWeekendShift(d: Date, weekendShift?: string): Date {
  if (!weekendShift) return d;
  const shift = weekendShift.toLowerCase();
  const dow = d.getDay();
  if (dow === 6) {
    if (shift === "back" || shift === "back_sat_only" || shift === "nearest")
      d.setDate(d.getDate() - 1);
    else if (shift === "forward" || shift === "forward_sat_only")
      d.setDate(d.getDate() + 2);
  } else if (dow === 0) {
    if (shift === "back" || shift === "back_sun_only")
      d.setDate(d.getDate() - 2);
    else if (
      shift === "forward" ||
      shift === "forward_sun_only" ||
      shift === "nearest"
    )
      d.setDate(d.getDate() + 1);
  }
  return d;
}

/** Day `dueDay` of the given month, clamped to the month's last day. */
function dayOfMonthClamped(year: number, month: number, dueDay: number): Date {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(dueDay, lastDay));
}

/**
 * Due date for an account billed on the same day every month with no
 * statement cycle (a mortgage or loan): this month's due day when it is today
 * or later, otherwise next month's.
 */
function computeFixedMonthlyDueDate(dueDay: number, now: Date): Date {
  const today = startOfDay(now);
  const thisMonth = dayOfMonthClamped(
    today.getFullYear(),
    today.getMonth(),
    dueDay,
  );
  if (thisMonth >= today) return thisMonth;
  return dayOfMonthClamped(today.getFullYear(), today.getMonth() + 1, dueDay);
}

/**
 * Current payment due date, or null when the account lacks billing settings.
 * Credit cards, and utilities with a statement close day, derive it from the
 * statement cycle. Other payable accounts
 * (mortgages, loans, utilities) with no statement close day but a
 * billingDueDaySameMonth are due on that day every month. A due date of today
 * is still current; the next cycle's date is used only once it has passed.
 */
export function computeCurrentDueDate(
  account: Account,
  now: Date = new Date(),
): Date | null {
  if (!hasStatementCycle(account)) {
    if (
      isPayableAccount(account.accountType) &&
      account.billingDueDaySameMonth &&
      !account.billingStatementCloseDay &&
      !account.billingStatementCloseBusinessDay
    ) {
      return computeFixedMonthlyDueDate(account.billingDueDaySameMonth, now);
    }
    return null;
  }

  const {
    billingStatementCloseDay,
    billingStatementCloseBusinessDay,
    billingDueDaySameMonth,
    billingDueDayNextMonth,
    billingGracePeriodDays,
    billingCycleWeekendShift,
  } = account;

  if (!billingStatementCloseDay && !billingStatementCloseBusinessDay)
    return null;
  if (
    !billingDueDaySameMonth &&
    !billingDueDayNextMonth &&
    !billingGracePeriodDays
  )
    return null;

  const today = startOfDay(now);
  const year = today.getFullYear();
  const month = today.getMonth();
  const day = today.getDate();

  let closeYear = year;
  let closeMonth = month;
  const thisMonthCloseDay = billingStatementCloseBusinessDay
    ? nthBusinessDayOfMonth(
        year,
        month,
        billingStatementCloseBusinessDay,
      ).getDate()
    : billingStatementCloseDay!;
  if (day < thisMonthCloseDay) {
    closeMonth = month - 1;
    if (closeMonth < 0) {
      closeMonth = 11;
      closeYear = year - 1;
    }
  }

  function buildDueDate(cYear: number, cMonth: number): Date {
    if (billingGracePeriodDays) {
      const closeDate = billingStatementCloseBusinessDay
        ? nthBusinessDayOfMonth(cYear, cMonth, billingStatementCloseBusinessDay)
        : applyWeekendShift(
            new Date(cYear, cMonth, billingStatementCloseDay!),
            billingCycleWeekendShift,
          );
      closeDate.setDate(closeDate.getDate() + billingGracePeriodDays);
      return closeDate;
    } else if (billingDueDaySameMonth) {
      return new Date(cYear, cMonth, billingDueDaySameMonth);
    } else {
      let dMonth = cMonth + 1;
      let dYear = cYear;
      if (dMonth > 11) {
        dMonth = 0;
        dYear = cYear + 1;
      }
      return new Date(dYear, dMonth, billingDueDayNextMonth!);
    }
  }

  let dueDate = buildDueDate(closeYear, closeMonth);
  if (dueDate < today) {
    let nextCloseMonth = closeMonth + 1;
    let nextCloseYear = closeYear;
    if (nextCloseMonth > 11) {
      nextCloseMonth = 0;
      nextCloseYear = closeYear + 1;
    }
    dueDate = buildDueDate(nextCloseYear, nextCloseMonth);
  }

  return dueDate;
}

function statementCloseDateInMonth(
  account: Account,
  year: number,
  month: number,
): Date {
  if (account.billingStatementCloseBusinessDay) {
    return nthBusinessDayOfMonth(
      year,
      month,
      account.billingStatementCloseBusinessDay,
    );
  }
  // A close day past the end of a short month falls on its last day.
  const lastDay = new Date(year, month + 1, 0).getDate();
  const day = Math.min(account.billingStatementCloseDay!, lastDay);
  return applyWeekendShift(
    new Date(year, month, day),
    account.billingCycleWeekendShift,
  );
}

/**
 * The next statement close date on or after today, or null when the account
 * is not a credit card or utility, or has no close day configured.
 */
export function computeNextStatementCloseDate(
  account: Account,
  now: Date = new Date(),
): Date | null {
  if (!hasStatementCycle(account)) return null;
  if (
    !account.billingStatementCloseDay &&
    !account.billingStatementCloseBusinessDay
  )
    return null;

  const today = startOfDay(now);
  const thisMonth = statementCloseDateInMonth(
    account,
    today.getFullYear(),
    today.getMonth(),
  );
  if (thisMonth >= today) return thisMonth;
  return statementCloseDateInMonth(
    account,
    today.getFullYear(),
    today.getMonth() + 1,
  );
}

/**
 * Days from today until the current due date (0 when due today), or null when
 * the account has no due date.
 */
export function daysUntilDue(
  account: Account,
  now: Date = new Date(),
): number | null {
  const dueDate = computeCurrentDueDate(account, now);
  return dueDate ? daysBetween(now, dueDate) : null;
}

/**
 * Sort comparator for days-until-due values: soonest first when ascending,
 * latest first when descending, and accounts without a due date (null) last
 * in either direction.
 */
export function compareDaysUntilDue(
  sortDirection: "asc" | "desc" | null | undefined,
): (a: number | null, b: number | null) => number {
  return (a, b) => {
    if (a == null && b == null) return 0;
    if (a == null) return 1;
    if (b == null) return -1;
    return sortDirection === "desc" ? b - a : a - b;
  };
}

export interface BillingAlert {
  date: Date;
  /** Days from today; 0 means today. */
  daysAway: number;
}

export interface BillingAlerts {
  dueSoon: BillingAlert | null;
  closingSoon: BillingAlert | null;
}

/**
 * Billing alerts: "due soon" within DUE_SOON_DAYS of the due date (only when
 * a cleared balance is owed), and, for credit cards and utilities with a
 * statement cycle, "closing soon" within
 * CLOSING_SOON_DAYS of the statement close.
 */
export function getBillingAlerts(
  account: Account,
  now: Date = new Date(),
): BillingAlerts {
  let dueSoon: BillingAlert | null = null;
  if ((account.cleared ?? 0) > 0) {
    const dueDate = computeCurrentDueDate(account, now);
    if (dueDate) {
      const daysAway = daysBetween(now, dueDate);
      if (daysAway >= 0 && daysAway <= DUE_SOON_DAYS) {
        dueSoon = { date: dueDate, daysAway };
      }
    }
  }

  let closingSoon: BillingAlert | null = null;
  const closeDate = computeNextStatementCloseDate(account, now);
  if (closeDate) {
    const daysAway = daysBetween(now, closeDate);
    if (daysAway >= 0 && daysAway <= CLOSING_SOON_DAYS) {
      closingSoon = { date: closeDate, daysAway };
    }
  }

  return { dueSoon, closingSoon };
}
