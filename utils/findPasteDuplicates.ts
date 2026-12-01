/** A pasted row reduced to what duplicate matching needs. */
export interface PasteCandidate {
  id: string;
  /** 'YYYY-MM-DD', or "" when the date could not be parsed. */
  date: string;
  amount: number | null;
}

/** An existing transaction reduced to what duplicate matching needs. */
export interface ExistingTransaction {
  guid: string;
  /** Date object or an API date string ('YYYY-MM-DD' or full ISO). */
  transactionDate: Date | string;
  amount: number;
  description: string;
}

export interface DuplicateMatch {
  guid: string;
  /** 'YYYY-MM-DD' of the existing transaction. */
  date: string;
  description: string;
  /** Existing date minus pasted date, in days (negative = existing is earlier). */
  daysApart: number;
  /**
   * How many existing transactions have this amount inside the window. More
   * than 1 means a recurring amount (e.g. daily $1.00 payments), where the
   * match may be a different payment, so the UI tells the user to check it.
   */
  sameAmountNearby: number;
}

/** How far apart (in days) a pasted row and an existing transaction may be and still match. */
export const DUPLICATE_DAY_WINDOW = 3;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Reduce a date (Date or API string) to 'YYYY-MM-DD'; "" if unusable. */
export function toDayString(value: Date | string | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string") {
    const m = value.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : "";
  }
  if (isNaN(value.getTime())) return "";
  const y = value.getFullYear();
  const mo = String(value.getMonth() + 1).padStart(2, "0");
  const d = String(value.getDate()).padStart(2, "0");
  return `${y}-${mo}-${d}`;
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / MS_PER_DAY;
}

const toCents = (n: number) => Math.round(n * 100);

/** Lowercase words of 3+ letters, for a rough "same payee" check. */
function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z]{3,}/g) ?? []);
}

function sharesWord(a: string, b: string): boolean {
  const wa = words(a);
  for (const w of words(b)) if (wa.has(w)) return true;
  return false;
}

/**
 * Flag pasted rows that look like transactions already in the account: same
 * amount to the cent, and dates no more than DUPLICATE_DAY_WINDOW days apart.
 *
 * Pairing is done across all rows at once, not row by row: every candidate
 * (pasted row, existing transaction) pair is ranked by date distance, then by
 * whether the descriptions share a word, then by paste order, and pairs are
 * taken best-first. Each pasted row and each existing transaction is used at
 * most once. So with recurring amounts, every row pairs with its same-day
 * counterpart when there is one, rather than an earlier row grabbing it.
 *
 * Returns a map of pasted-row id → the existing transaction it matched.
 */
export function findPasteDuplicates(
  rows: (PasteCandidate & { description?: string })[],
  existing: ExistingTransaction[],
  dayWindow: number = DUPLICATE_DAY_WINDOW,
): Map<string, DuplicateMatch> {
  const pool = existing
    .map((t) => ({ t, day: toDayString(t.transactionDate) }))
    .filter((e) => e.day && Number.isFinite(e.t.amount));

  type Pair = {
    rowIdx: number;
    poolIdx: number;
    distance: number;
    signedDays: number;
    noSharedWord: number;
  };
  const pairs: Pair[] = [];
  const nearbyCount = new Map<number, number>();

  rows.forEach((row, rowIdx) => {
    if (!row.date || row.amount === null || !Number.isFinite(row.amount)) {
      return;
    }
    const rowDay = dayNumber(row.date);
    const rowCents = toCents(row.amount);
    let nearby = 0;
    pool.forEach((e, poolIdx) => {
      if (toCents(e.t.amount) !== rowCents) return;
      const signedDays = dayNumber(e.day) - rowDay;
      const distance = Math.abs(signedDays);
      if (distance > dayWindow) return;
      nearby++;
      pairs.push({
        rowIdx,
        poolIdx,
        distance,
        signedDays,
        noSharedWord: sharesWord(row.description ?? "", e.t.description)
          ? 0
          : 1,
      });
    });
    nearbyCount.set(rowIdx, nearby);
  });

  pairs.sort(
    (a, b) =>
      a.distance - b.distance ||
      a.noSharedWord - b.noSharedWord ||
      a.rowIdx - b.rowIdx ||
      a.poolIdx - b.poolIdx,
  );

  const usedRows = new Set<number>();
  const usedPool = new Set<number>();
  const matches = new Map<string, DuplicateMatch>();
  for (const p of pairs) {
    if (usedRows.has(p.rowIdx) || usedPool.has(p.poolIdx)) continue;
    usedRows.add(p.rowIdx);
    usedPool.add(p.poolIdx);
    const e = pool[p.poolIdx];
    matches.set(rows[p.rowIdx].id, {
      guid: e.t.guid,
      date: e.day,
      description: e.t.description,
      daysApart: p.signedDays,
      sameAmountNearby: nearbyCount.get(p.rowIdx) ?? 1,
    });
  }
  return matches;
}

/** Human-readable explanation of a match, e.g. `"payment" on 2026-11-30 (1 day earlier)`. */
export function describeDuplicate(match: DuplicateMatch): string {
  const n = Math.abs(match.daysApart);
  const when =
    n === 0
      ? "same day"
      : `${n} day${n !== 1 ? "s" : ""} ${match.daysApart < 0 ? "earlier" : "later"}`;
  const base = `"${match.description}" on ${match.date} (${when})`;
  return match.sameAmountNearby > 1
    ? `${base} — ${match.sameAmountNearby} existing transactions have this amount within ${DUPLICATE_DAY_WINDOW} days, so check it's the same one`
    : base;
}

/** The date range to fetch existing transactions for, padded by the match window. */
export function duplicateSearchRange(
  dates: string[],
  dayWindow: number = DUPLICATE_DAY_WINDOW,
): { startDate: string; endDate: string } | null {
  const valid = dates.filter(Boolean).sort();
  if (valid.length === 0) return null;
  const shift = (day: string, by: number) =>
    new Date((dayNumber(day) + by) * MS_PER_DAY).toISOString().slice(0, 10);
  return {
    startDate: shift(valid[0], -dayWindow),
    endDate: shift(valid[valid.length - 1], dayWindow),
  };
}
