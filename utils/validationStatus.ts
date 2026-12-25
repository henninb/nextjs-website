export type ValidationStatus = "current" | "stale" | "overdue";

export type ValidationInfo = {
  status: ValidationStatus;
  /** Whole calendar days since validation; null when never validated. */
  daysAgo: number | null;
  /** Local-date label, or null when never validated. */
  label: string | null;
};

/** Days old (inclusive) that still count as "current", with no warning. */
export const CURRENT_MAX_DAYS = 3;

/** Days old (inclusive) that still count as "stale" rather than "overdue". */
export const STALE_MAX_DAYS = 7;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// validationDate arrives as an ISO string, a Date, or epoch seconds/millis.
function toDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const ms = typeof value === "number" && value < 1e10 ? value * 1000 : value;
  const date = new Date(ms as string | number | Date);
  // New accounts are created with the Unix epoch as a "never validated" marker.
  return Number.isNaN(date.getTime()) || date.getTime() < MS_PER_DAY
    ? null
    : date;
}

function startOfLocalDay(date: Date): number {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
}

/**
 * Classifies how out of date an account validation is, by local calendar day:
 * up to 3 days old is current, 4-7 is stale, older or never is overdue.
 */
export function getValidationInfo(
  validationDate: unknown,
  now: Date = new Date(),
): ValidationInfo {
  const date = toDate(validationDate);
  if (!date) return { status: "overdue", daysAgo: null, label: null };

  const daysAgo = Math.max(
    0,
    Math.round((startOfLocalDay(now) - startOfLocalDay(date)) / MS_PER_DAY),
  );
  const status: ValidationStatus =
    daysAgo <= CURRENT_MAX_DAYS
      ? "current"
      : daysAgo <= STALE_MAX_DAYS
        ? "stale"
        : "overdue";

  return { status, daysAgo, label: date.toLocaleDateString("en-US") };
}

export function describeValidationAge(info: ValidationInfo): string {
  if (info.daysAgo === null) return "Never validated";
  if (info.daysAgo === 0) return "Validated today";
  return `Validated ${info.daysAgo} day${info.daysAgo === 1 ? "" : "s"} ago`;
}
