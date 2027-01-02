import { todayDate } from "../components/Common";
import { isAssetAccount, isLiabilityAccount } from "../model/AccountTypeUtils";
import { TransactionType } from "../model/TransactionType";
import { inferTransactionType } from "./inferTransactionType";

/** Represents one transaction row extracted from raw pasted bank statement text. */
export interface ParsedTransactionRow {
  /** Stable client-side identifier for React keys and editable state. */
  id: string;
  /** Parsed date, or null if the date field could not be read. */
  date: Date | null;
  /** Merchant / description text from the header line. "ONLINE TRANSFER" / "ATM WITHDRAWAL" descriptions are trimmed to those two words; Wells Fargo ACH IDs are moved to notes. */
  description: string;
  /** Remainder of an "ONLINE TRANSFER" / "ATM WITHDRAWAL" / ACH-style description, or empty string. */
  notes: string;
  /** First name of the cardholder extracted from the statement text, or empty string. */
  cardholder: string;
  /** Dollar amount (negative for refunds/credits), or null if unparseable. */
  amount: number | null;
  /** Non-empty means the row needs manual review before inserting. */
  parseErrors: string[];
  /**
   * Transaction type inferred from text the parser discarded while shortening
   * the description (e.g. "Deposit ACH ... PAYROLL" → "ACME CORPORATION").
   * When set, it takes precedence over inference from `description`.
   */
  typeHint?: TransactionType;
  /**
   * Category inferred from text the parser discarded while shortening the
   * description (e.g. an ACH "TYPE: PAYROLL" deposit → "paycheck"). When set,
   * it is used instead of AI categorization.
   */
  categoryHint?: string;
}

// ─── Supported formats ────────────────────────────────────────────────────────
//
// Format A — labeled row header (credit card detail view):
//   Transaction Details for Row N    MM/DD/YY    DESCRIPTION
//   #...9999
//   $60.21
//
// Format F — labeled row header with inline amount (debit account detail view):
//   Transaction Details for Row N    MM/DD/YY    DESCRIPTION    $26.78
//   (amount is on the same header line, separated by 2+ spaces — no follow-on lines)
//   Wells Fargo's newer view uses "Expand Row1" in place of "Transaction Details for Row N":
//   Expand Row1    11/13/26    ONLINE TRANSFER FROM ... FOR 11/13    $1.00
//   Detected as Format A by header regex; handler checks for inline amount.
//
// Format B — plain double-date header (checking/debit statement):
//   MM/DD/YY    MM/DD/YY    DESCRIPTION
//   #2444500FP8PT1TKK2
//   $50.00    $16,896.48    ← first = charge, second = running balance (ignored)
//
// Format G — single-date single-line debit:
//   MM/DD/YY    DESCRIPTION    $AMOUNT    [optional trailing text]
//   Everything is on one line; amount is the first $XX.XX preceded by 2+ spaces.
//
// Format C — mobile/app card view (month-name date, description on its own line):
//   Apr 16
//   Pending              ← optional status line
//   ALDI
//
//   JD                   ← cardholder initials — exactly 2 uppercase letters
//   $1.89
//
//   Show Transaction     ← block footer
//
// Format D — tabular single-line export (MM-DD-YYYY date, all fields on one data line):
//   03-10-2026
//
//   TARGET 1234 PINE HOLLOW MN    Sale    **0000    $23.69
//   03-09-2026
//
//   TARGET.COM 800-591- CREDIT    Return        -$2.25
//   ↑ description                 ↑ type  ↑card  ↑ amount (first $ field)
//
// Format H — Target pending transaction (date embedded in parens, all fields on one line):
//   Pending (04-27-2026)     TGT.COM 912003433044748    Sale        $54.97
//   ↑ status  ↑ date           ↑ description             ↑ type     ↑ amount
//
// Format I — Weekday+date section header with ACH deposit detail lines:
//   Tuesday, Apr 28 -
//   Deposit ACH PAYCO TYPE: PAYROLL ID: 9000000013 CO: ACME CORPORATION Entry Class Code: PPD ACH Trace Number: 021000000000084
//   , Amount:$1,009.16
//   , Balance:$1,098.99      ← running balance — ignored
//   arrow_drop_down          ← UI toggle artifact — ignored
//   BCU variant: a bare "Sunday, Nov 29" day-group heading (no dash, no
//   description of its own) precedes the per-transaction headers, and a lone
//   icon letter ("d") sits between each header and its description. Both are skipped.
//   Headings may also carry a year ("Thursday, Dec 31, 2026 -").
//   Descriptions are shortened, with the rest moved to notes:
//     ACH:      "CO: <name>" becomes the description; the rest of the line goes to notes.
//     Dividend: "Deposit Dividend Split Rate Annual Percentage Yield ..." →
//               "Deposit Dividend" + notes "Split Rate Annual Percentage Yield ...".
//     Transfer: "Deposit Home Banking Transfer From Share 75 REF # 123" →
//               "Deposit Home Banking Transfer" + notes "From Share 75 REF # 123".
//
// Format J — Amex-style: date + reward/status on same header line, full cardholder name below:
//   320261330792487268        ← transaction ID — ignored (not a format header)
//   May 11    3% Cash Back    ← date + reward type on the same line
//   JOE'S MARKET #8 LAKEVIEW MN
//   Jane A Doe        ← cardholder full name — skipped (not 2-letter initials)
//   $46.37
//
// Format E — Citi-style card view (MMM DD, YYYY date, cardholder on own line):
//   Two block orderings are supported (auto-detected by peeking at the line
//   just before the amount — a 2-3 word all-letter line there is the cardholder,
//   which means new order):
//
//   Old order:
//   Apr 12, 2026
//   JANE DOE                   ← cardholder name — skip
//   WAREHOUSE CLUB #1234 SPRINGFIELD XX
//   Eligible for Citi® Flex Pay  ← optional promo text — skip
//   $122.84                    ← transaction amount
//   $1,110.74                  ← running balance — ignore (only first $ taken)
//
//   New order (Citi website — description appears before the cardholder line):
//   Apr 12, 2026
//   undefined                  ← Citi rendering artifact (optional) — skip
//   WAREHOUSE CLUB #1234 SPRINGFIELD XX
//   Citi® Flex Pay Eligible    ← optional promo text, any "Flex Pay" wording — skip
//   JANE DOE                   ← cardholder name — skip
//   $122.84                    ← transaction amount
//   $2,240.14                  ← running balance — ignore (only first $ taken)
//
// Format K — Discover Card website copy-paste:
//   Tue                        ← abbreviated day-of-week (Mon/Tue/.../Sun)
//   May 19                     ← Month Day
//   Invalid Date May 19        ← Discover artifact — skip
//   CORNER BISTRO SPRINGFIELD IL  ← description
//   $66.08                     ← transaction amount
//   Restaurants                ← category shown on site — ignored (AI will categorize)
//   $204.82                    ← running balance — ignored
//
// Format L — Chase or US Bank website copy-paste (standalone MM/DD/YYYY date).
//   Both sites share the same bare "MM/DD/YYYY" header, so the sub-shape is
//   auto-detected by counting the non-blank lines that appear before the
//   first $ amount line:
//
//   Chase (3 non-blank lines before the amount):
//   05/28/2026                 ← standalone date (4-digit year, no trailing text)
//   Amazon Marketplace, Amazon.com  ← subtitle/page-title line — skip
//                              ← blank
//   Amazon Marketplace         ← description (primary merchant name)
//   Amazon.com                 ← secondary domain line — skip (no leading $)
//   $24.92                     ← transaction amount
//
//   US Bank (exactly 1 non-blank line before the amount):
//   08/28/2026
//                              ← blank (optional — sometimes absent)
//   Lyft                       ← description
//   ExtendPay eligible         ← optional promo text — skip
//   $59.97                     ← transaction amount
//   Posted                     ← optional trailing status line — ignored
//
//   Note: when the date appears as "May 28, 2026" (MMM DD, YYYY) the same
//   Chase block structure is handled transparently by Format E.
//
// Format M — Bank of America credit card activity table:
//   Pending row:
//   Expand transaction for Transaction date: Pending DESCRIPTION Pending    Expand transactionDESCRIPTION    Type TYPE
//   $AMOUNT    $BALANCE
//   ↑ no real posting date exists yet — defaults to today, flagged for review
//   Posted row (the date takes the place of both "Pending" words):
//   Expand transaction for Transaction date: 12/04/2026 DESCRIPTION 12/04/2026    Expand transaction for Transaction date: 12/04/2026DESCRIPTION    Type Purchases
//   -$397.00    $66.89
//   ↑ balance is the second $ value on the amount line — ignored
//   ↑ "Type Payment" rows get type transfer and category bill_pay
//   Some copies omit the leading label, so rows start at the date or "Pending":
//   12/04/2026    Expand transaction for Transaction date: 12/04/2026DESCRIPTION    Type Purchases
//   Pending    Expand transactionDESCRIPTION    Type TYPE
//   Column-header lines above the rows ("Posting Date in chronological order…") are ignored.
//
// Format N — Amex website "Activity" table view (bare "MMM D" header, same as
// Format C, but distinguished by a "Supplementary card member" / "Card member"
// label line before the cardholder's full name):
//   Select TIRES PLUS, Aug 27, 52.93 USD   ← hidden row label — ignored (not a header)
//   Aug 27
//   Pending                    ← optional reward/status line: "Pending", "Credit",
//                                 "3% Cash Back", or absent entirely — discarded
//   TIRES PLUS                 ← description (always the last line before the anchor)
//   Supplementary card member  ← anchor line — distinguishes this from Format C
//   Mark T Sample          ← cardholder full name — first name captured
//   $52.93                     ← transaction amount
//
// Format O — Capital One checking website (month and day on separate lines):
//   Dec                        ← bare month abbreviation
//   01                         ← day of month
//                              ← blank
//   PAYPAL to JANE DOE         ← description — "<NAME> to/from <PERSON>" splits to
//                                 "PAYPAL" + notes "to JANE DOE"
//   Transfer                   ← type column: Transfer → transfer, Interest → income
//   -$48.00                    ← signed amount ("+$" = deposit, "-$" = withdrawal)
//   $58.78                     ← running balance — ignored
//
// Format P — Capital One card-site transactions table: Menards BIG Card, and
// Discover cards since moving to Capital One (column headers
// "Date / Description / Category / Card / Amount / Details" are ignored):
//   Pending                    ← date column — no posting date exists yet, so
//                                 the date defaults to today, flagged for review
//                              ← blank
//   Menards                    ← description
//   Merchandise                ← category column — ignored (AI will categorize)
//   Brian H. ...0002           ← cardholder + masked card — anchor line; first name captured
//   $0.32                      ← transaction amount
//   Posted rows ("Posted Transactions Since Your Last Statement") put the
//   month and day on separate lines in the date column, and may carry a
//   rewards line between the category and the card line:
//   Nov                        ← month
//   09                         ← day of month
//                              ← blank
//   CURBSIDE WASTE             ← description
//   Utilities                  ← category — ignored
//   5% cash back               ← optional rewards line — ignored
//   Jane D. ...0002            ← cardholder + masked card
//   $1.00                      ← transaction amount (unsigned, unlike Format O)
//   A "Pending" or "Mon"/"DD" line is only a header when the card line and
//   amount follow, so Format C / N status lines and Format O headers are unaffected.
//
// Format Q — WEX HSA "Account Activity" table (columns: Processed Date /
// Description / Method / Contribution (Deposit) / Distribution (Withdrawal) /
// Actual Cash Balance). Recognised only when the paste carries WEX's
// "Show details for ..." row labels or its column header:
//   Show details for $75.00 11/30/2026 Employer Contribution processed on 12/01/2026  ← ignored
//   12/01/2026    11/30/2026 Employer Contribution    EFT    $75.00        $732.39
//   ↑ processed date (used)  ↑ period date → notes    ↑ method → notes ("None" dropped)
//   The empty column between the two amounts says which one holds the value:
//   a deposit is positive, a distribution negative. The balance is ignored.
//   Description "Employer Contribution", notes "11/30/2026 EFT".
//   Deposits get type income; "Payroll Deduction" and "Employer Contribution"
//   get category paycheck, "Interest" gets category banking.
//
// Format R — PayPal Cashback Mastercard activity. Unlike every other format
// the description comes BEFORE the date. Recognised only when the paste holds
// at least one "MMM D ∙ TYPE" line (U+2219, also "·" or "•"); then every
// "MMM D" or "MMM D ∙ TYPE" line is a date, and nothing else is a header:
//   Pending                    ← section heading — ignored
//   PAYPAL PURCHASE            ← description (the line before the date)
//   Dec 12 ∙ Purchase          ← date ∙ type
//   $21.41                     ← transaction amount
//   Completed / Export         ← section heading / button — ignored
//   Payment                    ← description
//   Dec 9                      ← payments have no "∙ TYPE" suffix
//   -$0.01                     ← signed amount (credit to the card)
//   3% cash back               ← optional rewards line — ignored
//   "Payment" rows get type transfer and category bill_pay.
//
// Format S — Synchrony Bank (Lowe's card) activity. Every field carries its
// own label line, and the date and the "Description" label share a line.
// Recognised only when the paste holds a "DateMMM D, YYYY ... Description" line:
//   Type    Date    Description    Status    Amount   ← column header — ignored
//   Type                       ← label
//   Purchase                   ← type: Purchase / Refund / Payment
//   DateDec 22, 2026    Description  ← date (label glued on) + next label
//   STORE 1833 COON RAPID MN   ← description
//   Status                     ← label
//   Pending                    ← status (Pending / Completed) — ignored
//   Amount                     ← label
//   $7.98                      ← signed amount (refunds and payments are "-$")
//   "Completed" section headings between rows are ignored.
//   "Payment" rows get type transfer and category bill_pay.
//
// Rules shared by all formats:
//   • Invisible glyphs (U+FFFC icon placeholders, zero-width characters) are
//     removed first, so a line holding only one counts as blank.
//   • Reference / suffix lines starting with '#' are ignored.
//   • Only the FIRST dollar amount on an amount line is captured.
//   • Negative amounts (refunds) are preserved.
// ─────────────────────────────────────────────────────────────────────────────

/** "Transaction Details for Row N" or Wells Fargo's newer "Expand Row1" prefix. */
const FORMAT_A = /^(?:Transaction Details for|Expand) Row\s*\d+/i;
const FORMAT_B =
  /^\d{1,2}\/\d{1,2}\/\d{2,4}[\s\t]+\d{1,2}\/\d{1,2}\/\d{2,4}[\s\t]+\S/;
/** Single-date single-line debit: "MM/DD/YY    DESCRIPTION    $AMOUNT". Must come after FORMAT_B. */
const FORMAT_G = /^\d{1,2}\/\d{1,2}\/\d{2,4}[\s\t]+(?!\d{1,2}\/\d{1,2}\/\d)\S/;
const FORMAT_C =
  /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}$/i;
/** MM-DD-YYYY with dashes and a 4-digit year — distinct from Formats A/B/C. */
const FORMAT_D = /^\d{2}-\d{2}-\d{4}$/;
/** "Pending (MM-DD-YYYY)" pending transaction — Target card statement. */
const FORMAT_H = /^Pending\s*\(\d{2}-\d{2}-\d{4}\)/i;
/** "Tuesday, Apr 28 -" or "Thursday, Dec 31, 2026 -" — weekday+date day-section header with amount on follow-on lines. */
const FORMAT_I =
  /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}(?:,\s*\d{4})?\s*-?$/i;
/** Single-letter icon glyph text (Material icon ligatures) that appears between a Format I header and its description. */
const FORMAT_I_ICON_ARTIFACT = /^[a-z]$/i;
/** "MMM DD, YYYY" — comma + full year distinguishes it from Format C's "MMM DD". */
const FORMAT_E =
  /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},\s*\d{4}$/i;
/** "MMM DD    STATUS" — Amex-style: date + reward/status on same line (must precede FORMAT_C). */
const FORMAT_J =
  /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}[\s\t]+\S/i;
/** Discover Card: abbreviated day-of-week on its own line, followed by "Month Day" then "Invalid Date Month Day" artifact. */
const FORMAT_K = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s*$/i;
/** Chase website: standalone MM/DD/YYYY date (4-digit year, no trailing content). */
const FORMAT_L = /^\d{1,2}\/\d{1,2}\/\d{4}$/;
/** US Bank promo text interleaved in transaction blocks (e.g. "ExtendPay eligible"). */
const US_BANK_PROMO = /extendpay/i;
/** Bank of America pending-transactions table export. */
const FORMAT_M = /^Expand transaction for Transaction date:/i;
/**
 * The same table copied without its hidden leading label, so the row starts at
 * the date: "12/29/2026    Expand transaction for Transaction date: 12/29/2026DESC    Type TYPE"
 * or "Pending    Expand transactionDESC    Type TYPE".
 */
const FORMAT_M_SHORT =
  /^(Pending|\d{1,2}\/\d{1,2}\/\d{4})\s+Expand transaction(?:\s+for Transaction date:\s*(?:Pending|\d{1,2}\/\d{1,2}\/\d{4}))?\s*(\S.*?)\s+(Type\s+\S.*)$/i;
/** Capital One checking: bare month abbreviation on its own line; the day follows on the next line. */
const FORMAT_O = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/i;
/** Day of month, 1–31 (optionally zero-padded). */
const FORMAT_O_DAY = /^(0?[1-9]|[12]\d|3[01])$/;
/** Capital One always signs the transaction amount ("+$8.77" / "-$48.00"); the running balance is unsigned. */
const SIGNED_AMOUNT = /^[+-]\$/;
/** Capital One's running balance: an unsigned dollar amount on its own line. */
const UNSIGNED_AMOUNT = /^\$[\d,]+\.\d{2}$/;
/** Format C amount line: "$1.89", "-$2.25", "+$3.00", or a bare "1.89" with cents. */
const FORMAT_C_AMOUNT = /^(?:[+]?-?\$-?[\d,]+(?:\.\d+)?|-?[\d,]+\.\d{2})\b/;
/** How many non-blank lines after the day a Format O block may span through its amount. */
const FORMAT_O_LOOKAHEAD = 6;

/** WEX HSA paste marker: its per-row "Show details for $X ..." label or its table header. */
const FORMAT_Q_MARKER =
  /^\s*(?:Show details for \$|.*Contribution \(Deposit\)\s+Distribution \(Withdrawal\))/im;
/** WEX HSA data row: processed date, then a column gap. */
const FORMAT_Q_ROW = /^\d{1,2}\/\d{1,2}\/\d{4}(?:\t| {2,})\S/;
/** WEX's "Show details for ..." label line — carries nothing the data row lacks. */
const FORMAT_Q_LABEL = /^Show details for \$/i;
/** Optional period date leading the WEX description ("11/30/2026 Payroll Deduction"). */
const FORMAT_Q_PERIOD = /^(\d{1,2}\/\d{1,2}\/\d{4})\s+(.*)$/;
/** A WEX amount cell. */
const FORMAT_Q_AMOUNT = /^-?\$[\d,]+\.\d{2}$/;

/** PayPal Cashback Mastercard date line with its type: "Dec 12 ∙ Purchase". */
const FORMAT_R_TYPED =
  /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s*[\u2219\u00B7\u2022]\s*\S/im;
/** PayPal date line, with or without "∙ TYPE": captures "MMM D" and the type. */
const FORMAT_R_DATE =
  /^((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2})(?:\s*[\u2219\u00B7\u2022]\s*(.+))?$/i;
/** PayPal page text that is never a description: section headings and buttons. */
const FORMAT_R_NOISE = /^(Pending|Completed|Export)$/i;

/** Synchrony date line: "DateDec 22, 2026    Description" — captures "Dec 22, 2026". */
const FORMAT_S_DATE =
  /^Date\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},\s*\d{4})\s*Description\s*$/i;
/** Synchrony field labels, each on its own line before its value. */
const FORMAT_S_LABEL = /^(Type|Status|Amount)$/i;

/** Menards BIG Card: bare "Pending" in the date column. */
const FORMAT_P = /^Pending$/i;
/** Menards BIG Card cardholder line: "Brian H. ...0002" (name, then masked card number). */
const FORMAT_P_CARD = /^(.+?)\s*(?:\.{3}|\u2026)\s*\d{4}$/;
/** Menards BIG Card amount line: "$0.32", "-$2.90". */
const FORMAT_P_AMOUNT = /^[+-]?\$[\d,]+\.\d{2}$/;

/**
 * Characters copied from icon images and layout markup that carry no text:
 * U+FFFC object replacement (Capital One's site leaves one per icon, sometimes
 * on a line of its own), zero-width spaces/joiners, and the byte-order mark.
 */
const INVISIBLE_GLYPHS = /[\uFFFC\u200B-\u200D\u2060\uFEFF]/g;

const MONTH_IDX: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/**
 * Format O's header is a bare month ("Dec"), which could also be a description
 * in another format. All four of these must hold before it counts:
 *   1. the very next line is a valid day of month (1–31);
 *   2. within the next few lines there is a dollar line; and
 *   3. the first dollar line is explicitly signed (+$ / -$), as Capital One's
 *      amounts always are. Other formats' unsigned "$1.89" fails this check.
 * So "May" followed by "5" and an unsigned amount is never taken as a header.
 */
/**
 * Index of the Format O day line for a month line at `idx`: the next non-blank
 * line, when it is a day of month (browsers sometimes copy a blank line between
 * the two). -1 when `idx` is not a month line followed by a day.
 */
function formatODayIndex(lines: string[], idx: number): number {
  if (!FORMAT_O.test(lines[idx])) return -1;
  let d = idx + 1;
  while (d < lines.length && !lines[d]) d++;
  return d < lines.length && FORMAT_O_DAY.test(lines[d]) ? d : -1;
}

function isFormatOHeader(lines: string[], idx: number): boolean {
  const dayIdx = formatODayIndex(lines, idx);
  if (dayIdx < 0) return false;
  // Look ahead a fixed number of non-blank lines, so blank-line padding from
  // the copy does not push the amount out of reach.
  let seen = 0;
  for (let k = dayIdx + 1; k < lines.length && seen < FORMAT_O_LOOKAHEAD; k++) {
    if (!lines[k]) continue;
    seen++;
    if (!/^[+-]?\$/.test(lines[k])) continue;
    if (!SIGNED_AMOUNT.test(lines[k])) return false;
    // 4. Capital One follows the signed amount with an unsigned running
    //    balance. Requiring it (or the end of the paste, for a last block
    //    copied without its balance) rules out a lone signed amount elsewhere.
    const after = lines.slice(k + 1).find((l) => l !== "");
    return after === undefined || UNSIGNED_AMOUNT.test(after);
  }
  return false;
}

/** Recognized Format P block: its date line count and the lines that follow. */
interface FormatPBlock {
  /** "Pending" = 1 line; "Nov" + "09" = 2 lines. */
  headerLines: number;
  /** null for a pending row (no posting date yet). */
  monthDay: string | null;
  /** Description, optional category / rewards lines, card line, then amount. */
  body: string[];
}

/**
 * Format P's header is a bare "Pending" (pending rows) or a bare month with
 * the day on the next line (posted rows). "Pending" is also an optional status
 * line inside Formats C and N, and "Nov" / "09" is also Format O's header, so
 * it only counts when the next non-blank lines are: description, up to two
 * extra lines (category, rewards), a masked card line ("Brian H. ...0002"),
 * then an amount.
 */
function formatPBlock(lines: string[], idx: number): FormatPBlock | null {
  let headerLines: number;
  let monthDay: string | null;
  if (FORMAT_P.test(lines[idx])) {
    headerLines = 1;
    monthDay = null;
  } else if (
    FORMAT_O.test(lines[idx]) &&
    FORMAT_O_DAY.test(lines[idx + 1] ?? "")
  ) {
    headerLines = 2;
    monthDay = `${lines[idx]} ${lines[idx + 1]}`;
  } else {
    return null;
  }
  const following: string[] = [];
  for (
    let k = idx + headerLines;
    k < lines.length && following.length < 5;
    k++
  ) {
    if (lines[k]) following.push(lines[k]);
  }
  for (const cardIdx of [1, 2, 3]) {
    if (
      FORMAT_P_CARD.test(following[cardIdx] ?? "") &&
      FORMAT_P_AMOUNT.test(following[cardIdx + 1] ?? "")
    ) {
      return { headerLines, monthDay, body: following.slice(0, cardIdx + 2) };
    }
  }
  return null;
}

/** Returns true when lines[idx] begins a new transaction block in any format. */
function isTransactionHeader(lines: string[], idx: number): boolean {
  const line = lines[idx];
  return (
    FORMAT_A.test(line) ||
    FORMAT_B.test(line) ||
    FORMAT_G.test(line) || // single-date debit — must come after FORMAT_B (two-date)
    FORMAT_E.test(line) || // must precede FORMAT_C — both start with month abbreviation
    FORMAT_J.test(line) || // must precede FORMAT_C — both start with month abbreviation
    FORMAT_C.test(line) ||
    FORMAT_D.test(line) ||
    FORMAT_H.test(line) ||
    FORMAT_I.test(line) ||
    FORMAT_K.test(line) ||
    FORMAT_L.test(line) ||
    FORMAT_M.test(line) ||
    isFormatOHeader(lines, idx) ||
    formatPBlock(lines, idx) !== null
  );
}

// ─── Date helpers ─────────────────────────────────────────────────────────────

/** Parse MM/DD/YY or MM/DD/YYYY into a Date; appends to errors on failure. */
function parseDateStr(dateStr: string, errors: string[]): Date | null {
  const parts = dateStr.split("/");
  if (parts.length !== 3) {
    errors.push(`Cannot parse date: "${dateStr}"`);
    return null;
  }
  let year = parseInt(parts[2], 10);
  if (year < 100) year += 2000; // 26 → 2026
  const d = new Date(year, parseInt(parts[0], 10) - 1, parseInt(parts[1], 10));
  if (!isNaN(d.getTime())) return d;
  errors.push(`Cannot parse date: "${dateStr}"`);
  return null;
}

/**
 * Parse a "MMM DD" date (e.g. "Apr 16") and infer the year.
 * Uses the current year unless the resulting date is more than 30 days in the
 * future, in which case it falls back to the previous year (handles Dec→Jan
 * paste sessions).
 */
function parseMonthDay(line: string, errors: string[]): Date | null {
  const m = line.match(
    /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})$/i,
  );
  if (!m) {
    errors.push(`Cannot parse date: "${line}"`);
    return null;
  }
  const month = MONTH_IDX[m[1].toLowerCase()];
  const day = parseInt(m[2], 10);
  const now = new Date();
  const year =
    new Date(now.getFullYear(), month, day) >
    new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
      ? now.getFullYear() - 1
      : now.getFullYear();
  return new Date(year, month, day);
}

/** Parse "MMM DD, YYYY" (e.g. "Apr 12, 2026") into a Date; appends to errors on failure. */
function parseDateMonthDayYear(line: string, errors: string[]): Date | null {
  const m = line.match(
    /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2}),\s*(\d{4})$/i,
  );
  if (!m) {
    errors.push(`Cannot parse date: "${line}"`);
    return null;
  }
  const d = new Date(
    parseInt(m[3], 10),
    MONTH_IDX[m[1].toLowerCase()],
    parseInt(m[2], 10),
  );
  if (!isNaN(d.getTime())) return d;
  errors.push(`Cannot parse date: "${line}"`);
  return null;
}

/**
 * Parse "Tuesday, Apr 28 -" into a Date using the month+day portion.
 * An explicit year ("Thursday, Dec 31, 2026 -") is used as is; otherwise it is
 * inferred like Format C (current year unless result would be >30 days in the future).
 */
function parseDateWeekdayMonthDay(line: string, errors: string[]): Date | null {
  const m = line.match(
    /,\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})(?:,\s*(\d{4}))?/i,
  );
  if (!m) {
    errors.push(`Cannot parse date: "${line}"`);
    return null;
  }
  const month = MONTH_IDX[m[1].toLowerCase()];
  const day = parseInt(m[2], 10);
  if (m[3]) return new Date(parseInt(m[3], 10), month, day);
  const now = new Date();
  const year =
    new Date(now.getFullYear(), month, day) >
    new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
      ? now.getFullYear() - 1
      : now.getFullYear();
  return new Date(year, month, day);
}

/**
 * Split a Format I (BCU-style) description into a short description and notes.
 *   ACH:      "Deposit ACH ... CO: ACME CORPORATION Entry Class Code: ..." →
 *             "ACME CORPORATION" + the line minus the "CO: name" segment.
 *   Dividend: "Deposit Dividend Split Rate Annual Percentage Yield ..." →
 *             "Deposit Dividend" + "Split Rate Annual Percentage Yield ...".
 *   Transfer: "Deposit Home Banking Transfer From Share 75 REF # 123" →
 *             "Deposit Home Banking Transfer" + "From Share 75 REF # 123".
 * Anything else is returned unchanged with empty notes.
 */
function splitFormatIDescription(raw: string): {
  description: string;
  notes: string;
} {
  const coMatch = raw.match(/\s*\bCO:\s+(.+?)\s+(?=Entry Class Code:)/i);
  if (coMatch) {
    return {
      description: coMatch[1].trim(),
      notes: compactAchNotes(raw.replace(coMatch[0], " ")),
    };
  }
  const dividend = raw.match(/^(Deposit Dividend)\b\s*(.*)$/i);
  if (dividend) {
    return { description: dividend[1], notes: dividend[2].trim() };
  }
  const transfer = raw.match(
    /^((?:Deposit|Withdrawal) Home Banking Transfer)\b\s*(.*)$/i,
  );
  if (transfer) {
    return { description: transfer[1], notes: transfer[2].trim() };
  }
  return { description: raw, notes: "" };
}

/**
 * Shorten BCU ACH notes so they fit the server's 100-character notes limit,
 * keeping the identifying parts (payer, type, ID, entry class, trace number):
 *   "Deposit ACH PAYCO TYPE: PAYROLL ID: 9000000013 Entry Class Code: PPD ACH Trace Number: 021000000000084"
 *   → "Deposit ACH PAYCO PAYROLL ID: 9000000013 PPD Trace: 021000000000084"
 */
function compactAchNotes(notes: string): string {
  return notes
    .replace(/\bTYPE:\s*/i, "")
    .replace(/\bEntry Class Code:\s*/i, "")
    .replace(/\bACH Trace Number:/i, "Trace:")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Infer income/expense/transfer from the full, unshortened Format I description
 * (its leading "Deposit" / "Withdrawal" word is lost once splitFormatIDescription
 * keeps only the CO: name). Amount sign is deliberately not used here.
 */
function formatITypeHint(rawDescription: string): TransactionType | undefined {
  const fromText = inferTransactionType(rawDescription, null, undefined);
  if (fromText !== "expense") return fromText; // transfer / income keyword matched
  if (/^Withdrawal\b/i.test(rawDescription)) return "expense";
  if (/^Deposit\b/i.test(rawDescription)) return "income";
  return undefined;
}

/** Category implied by the full Format I description, e.g. ACH payroll → "paycheck". */
function formatICategoryHint(rawDescription: string): string | undefined {
  if (/\bPAYROLL\b/i.test(rawDescription)) return "paycheck";
  if (/^Deposit Dividend\b/i.test(rawDescription)) return "banking";
  return undefined;
}

/** A reference/ID token: 6+ chars containing at least one digit (e.g. "261106", "0-2809070C"). */
const ID_TOKEN = /^(?=.*\d)[A-Z0-9-]{6,}$/i;

/**
 * Split a Wells Fargo ACH-style description into a short merchant name and notes.
 * These lines look like "ORIGINATOR [ENTRY TYPE] <ID> <ID> <PERSON NAME>", e.g.
 * "ACME CORP PAYROLL 261106 261106000000 JANE DOE" → "ACME CORP PAYROLL" + notes.
 * Splits at the first run of 2+ consecutive ID tokens; a lone number (e.g. a
 * store number like "BRAKES PLUS 112233 SPRINGFIELD") is left alone.
 */
function splitAchStyleDescription(desc: string): {
  description: string;
  notes: string;
} {
  const tokens = desc.split(/\s+/).filter(Boolean);
  for (let k = 1; k < tokens.length - 1; k++) {
    if (ID_TOKEN.test(tokens[k]) && ID_TOKEN.test(tokens[k + 1])) {
      return {
        description: tokens.slice(0, k).join(" "),
        notes: tokens.slice(k).join(" "),
      };
    }
  }
  return { description: desc, notes: "" };
}

/** Parse MM-DD-YYYY (dashes, 4-digit year) into a Date; appends to errors on failure. */
function parseDateDashed(dateStr: string, errors: string[]): Date | null {
  const m = dateStr.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) {
    errors.push(`Cannot parse date: "${dateStr}"`);
    return null;
  }
  const d = new Date(
    parseInt(m[3], 10),
    parseInt(m[1], 10) - 1,
    parseInt(m[2], 10),
  );
  if (!isNaN(d.getTime())) return d;
  errors.push(`Cannot parse date: "${dateStr}"`);
  return null;
}

// ─── Amount helper ────────────────────────────────────────────────────────────

/**
 * Extract the FIRST dollar amount from a line that may contain multiple values.
 *
 *   "$60.21"               → 60.21
 *   "-$60.21"              → -60.21
 *   "$-60.21"              → -60.21
 *   "$50.00    $16,896.48" → 50   (running balance ignored)
 *   "60.21"                → 60.21
 *   "+$135.19" (credit acct) → -135.19  (credit/refund on a credit account)
 */
function parseFirstAmount(
  line: string,
  isCreditAccount = false,
): number | null {
  const trimmed = line.trim();
  const match = trimmed.match(/([+]?-?\$-?|[+]?-?\$|^[+]?-?)([\d,]+\.?\d*)/);
  if (!match) return null;
  const digits = match[2].replace(/,/g, "");
  const num = parseFloat(digits);
  if (isNaN(num)) return null;
  const sign = match[1];
  if (sign.includes("-")) return -Math.abs(num);
  if (sign.includes("+") && isCreditAccount) return -Math.abs(num);
  return num;
}

/** Known "Type" column values on tabular card exports (Format D / Format H). */
const TXN_TYPE_WORD =
  "(?:Sale|Return|Payment|Credit|Refund|Purchase|Adjustment|Withdrawal|Deposit|Fee)";
const DATA_LINE_TAIL = new RegExp(
  `\\s+${TXN_TYPE_WORD}\\b\\s*(\\*{0,2}[\\dXx]{2,6})?\\s*(-?\\$[\\d,]+\\.?\\d*)\\s*$`,
  "i",
);

/**
 * Strip the trailing "TYPE  [**CARD]  $AMOUNT" tail from a tabular data line,
 * returning just the description prefix (or "" if no such tail is found).
 *
 * Anchored to the END of the line so a type keyword that also happens to
 * appear inside the description itself (e.g. "STORE.COM 800-555- CREDIT")
 * isn't mistaken for the real Type field — only a match that reaches all the
 * way to the end of the string (through an optional card suffix and the
 * amount) counts.
 *
 * Tolerates single-space or tab column separators, not just the 2+-space
 * padding some exports use — this is what a plain `\s{2,}` split misses.
 */
function stripDataLineTail(line: string): string {
  const tail = line.match(DATA_LINE_TAIL);
  return tail ? line.slice(0, tail.index).trim() : "";
}

interface FormatQRow {
  date: Date | null;
  description: string;
  notes: string;
  amount: number | null;
  typeHint?: TransactionType;
  categoryHint?: string;
}

/**
 * Parse one WEX HSA data row. Columns are tab-separated in a direct copy;
 * when the tabs arrive as 4-space runs, splitting on each run keeps the empty
 * Deposit or Withdrawal cell, so the amount's column is still known.
 * Returns null when the line is not shaped like a WEX row.
 */
function parseFormatQRow(line: string, errors: string[]): FormatQRow | null {
  const cells = (
    line.includes("\t") ? line.split("\t") : line.split(/ {4}/)
  ).map((c) => c.trim());
  // Drop the trailing balance and any empty cells after it.
  while (cells.length && !cells[cells.length - 1]) cells.pop();
  if (cells.length < 4) return null;
  const balance = cells[cells.length - 1];
  if (!FORMAT_Q_AMOUNT.test(balance)) return null;

  const [processed, rawDesc, method] = cells;
  const amountCells = cells.slice(3, cells.length - 1);
  if (!rawDesc || !method || FORMAT_Q_AMOUNT.test(method)) return null;
  if (amountCells.some((c) => c && !FORMAT_Q_AMOUNT.test(c))) return null;

  const date = parseDateStr(processed, errors);

  let description = rawDesc;
  const notes: string[] = [];
  const period = rawDesc.match(FORMAT_Q_PERIOD);
  if (period) {
    notes.push(period[1]);
    description = period[2].trim();
  }
  if (!/^None$/i.test(method)) notes.push(method);
  if (!description) errors.push("Description is empty");

  // amountCells is [deposit, withdrawal] when the empty cell survived the
  // split; with only one cell left, it is taken as a deposit.
  const depositCell = amountCells[0] ?? "";
  const withdrawalCell = amountCells[1] ?? "";
  let amount: number | null = null;
  let isDeposit = false;
  if (depositCell) {
    amount = parseFirstAmount(depositCell);
    isDeposit = true;
  } else if (withdrawalCell) {
    const value = parseFirstAmount(withdrawalCell);
    amount = value === null ? null : -Math.abs(value);
  }
  if (amount === null) errors.push("No amount found");

  const isInterest = /^Interest$/i.test(description);
  const isPaycheck = /^(?:Payroll Deduction|Employer Contribution)$/i.test(
    description,
  );
  return {
    date,
    description,
    notes: notes.join(" "),
    amount,
    typeHint: isDeposit || isInterest || isPaycheck ? "income" : undefined,
    categoryHint: isPaycheck ? "paycheck" : isInterest ? "banking" : undefined,
  };
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Parse raw bank statement text into transaction rows.
 *
 * Supports Format A, Format B, and Format C — all three may appear in a single
 * paste. Blocks may be separated by blank lines; unrecognised lines are ignored.
 * Rows with parseErrors.length > 0 are flagged for manual review before inserting.
 *
 * Pass `accountType: 'credit'` so that amounts prefixed with `+$` (credits /
 * refunds on credit-card statements) are stored as negative numbers.
 */
export function parseTransactionPaste(
  raw: string,
  accountType?: string,
): ParsedTransactionRow[] {
  const isCreditAccount = accountType ? isLiabilityAccount(accountType) : false;
  const isDebitAccount = accountType ? isAssetAccount(accountType) : false;
  const lines = raw.split(/\r\n|[\r\n\u2028\u2029]/).map((l) =>
    l
      .replace(INVISIBLE_GLYPHS, "")
      .trim()
      // Sign glued back onto a leading amount: "+ $1.18" / "+\u00A0$1.18" → "+$1.18",
      // and a typographic minus ("\u2212$1.18") → "-$1.18".
      .replace(/^[\u2212\u2012\u2013\u2014]\s*(?=\$)/, "-")
      .replace(/^([+-])\s+(?=\$)/, "$1")
      // Bank of America rows missing their leading label → the full Format M shape.
      .replace(
        FORMAT_M_SHORT,
        "Expand transaction for Transaction date: $1 $2 $1    Expand transaction$2    $3",
      ),
  );
  const rows: ParsedTransactionRow[] = [];
  const isWexPaste = FORMAT_Q_MARKER.test(raw);
  const isPaypalPaste = FORMAT_R_TYPED.test(raw.replace(INVISIBLE_GLYPHS, ""));
  const isSynchronyPaste = lines.some((l) => FORMAT_S_DATE.test(l));
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // ── Format S (Synchrony Bank / Lowe's) ──────────────────────────────────
    // Every value follows its own label line, so only the date line starts a
    // row; the type sits just above it and the other fields below it.
    if (isSynchronyPaste) {
      const s = line.match(FORMAT_S_DATE);
      if (!s) {
        i++;
        continue;
      }
      const sErrors: string[] = [];
      const dateS = parseDateMonthDayYear(s[1].replace(/\s+/g, " "), sErrors);

      // Type: the nearest non-blank line above, when a "Type" label precedes it.
      let typeS = "";
      for (let k = i - 1; k >= 0; k--) {
        if (!lines[k]) continue;
        let j = k - 1;
        while (j >= 0 && !lines[j]) j--;
        if (j >= 0 && /^Type$/i.test(lines[j])) typeS = lines[k];
        break;
      }

      // Description, then the labeled fields, up to the next row.
      let descriptionS = "";
      let amountS: number | null = null;
      i++;
      while (i < lines.length && !FORMAT_S_DATE.test(lines[i])) {
        const cur = lines[i];
        if (!cur) {
          i++;
          continue;
        }
        if (FORMAT_S_LABEL.test(cur)) {
          const label = cur.toLowerCase();
          if (label === "type") break; // the next row's type
          let v = i + 1;
          while (v < lines.length && !lines[v]) v++;
          if (label === "amount" && v < lines.length) {
            amountS = parseFirstAmount(lines[v], isCreditAccount);
          }
          i = v + 1;
          if (label === "amount") break;
          continue;
        }
        if (!descriptionS) descriptionS = cur;
        i++;
      }
      if (!descriptionS) sErrors.push("Description is empty");
      if (amountS === null) sErrors.push("No amount found");

      const isPaymentS =
        /^Payments?$/i.test(typeS) || /^PAYMENT\b/i.test(descriptionS);
      rows.push({
        id: crypto.randomUUID(),
        date: dateS,
        description: descriptionS,
        notes: "",
        cardholder: "",
        amount: amountS,
        parseErrors: sErrors,
        ...(isPaymentS
          ? {
              typeHint: "transfer" as TransactionType,
              categoryHint: "bill_pay",
            }
          : {}),
      });
      continue;
    }

    // ── Format R (PayPal Cashback Mastercard) ───────────────────────────────
    // The description precedes the date, so no other format applies: in a
    // PayPal paste only date lines start a row, and other lines are skipped.
    if (isPaypalPaste) {
      const r = line.match(FORMAT_R_DATE);
      if (!r) {
        i++;
        continue;
      }
      const rErrors: string[] = [];
      const dateR = parseMonthDay(r[1].replace(/\s+/, " "), rErrors);

      let descriptionR = "";
      for (let k = i - 1; k >= 0; k--) {
        if (!lines[k]) continue;
        if (!FORMAT_R_NOISE.test(lines[k]) && !FORMAT_C_AMOUNT.test(lines[k])) {
          descriptionR = lines[k];
        }
        break;
      }
      if (!descriptionR) rErrors.push("Description is empty");

      let amountR: number | null = null;
      i++;
      while (i < lines.length) {
        const next = lines[i];
        if (!next) {
          i++;
          continue;
        }
        if (FORMAT_C_AMOUNT.test(next)) {
          amountR = parseFirstAmount(next, isCreditAccount);
          i++;
        }
        break;
      }
      if (amountR === null) rErrors.push("No amount found");

      const isPaymentR =
        /^Payments?$/i.test(descriptionR) || /^Payments?$/i.test(r[2] ?? "");
      rows.push({
        id: crypto.randomUUID(),
        date: dateR,
        description: descriptionR,
        notes: "",
        cardholder: "",
        amount: amountR,
        parseErrors: rErrors,
        ...(isPaymentR
          ? {
              typeHint: "transfer" as TransactionType,
              categoryHint: "bill_pay",
            }
          : {}),
      });
      continue;
    }

    // ── Format Q (WEX HSA) ──────────────────────────────────────────────────
    // Checked first: its rows would otherwise read as Format B / Format G.
    if (isWexPaste && line) {
      if (FORMAT_Q_LABEL.test(line)) {
        i++;
        continue;
      }
      if (FORMAT_Q_ROW.test(line)) {
        const qErrors: string[] = [];
        const q = parseFormatQRow(line, qErrors);
        if (q) {
          rows.push({
            id: crypto.randomUUID(),
            date: q.date,
            description: q.description,
            notes: q.notes,
            cardholder: "",
            amount: q.amount,
            parseErrors: qErrors,
            ...(q.typeHint ? { typeHint: q.typeHint } : {}),
            ...(q.categoryHint ? { categoryHint: q.categoryHint } : {}),
          });
          i++;
          continue;
        }
      }
    }

    if (!line || !isTransactionHeader(lines, i)) {
      i++;
      continue;
    }

    const errors: string[] = [];

    // ── Format A / Format F ──────────────────────────────────────────────────
    // Format A: amount on a follow-on line.  Format F: amount on the header line.
    if (FORMAT_A.test(line)) {
      const m = line.match(
        /^(?:Transaction Details for|Expand) Row\s*\d+[\s\t]+(\d{1,2}\/\d{1,2}\/\d{2,4})[\s\t]+(.*?)$/i,
      );
      let date: Date | null = null;
      let description = "";
      // undefined = not detected (scan follow-on lines); null/number = inline amount
      let inlineAmount: number | null | undefined = undefined;

      if (m) {
        date = parseDateStr(m[1], errors);
        const descTail = m[2].trim();
        // Format F: "DESCRIPTION\t$26.78" or "DESCRIPTION    $26.78" — amount on same line
        const inlineAmtMatch = descTail.match(
          /^(.*?)\s+(-?\$[\d,]+\.?\d*)\s*$/,
        );
        if (inlineAmtMatch) {
          description = inlineAmtMatch[1].trim();
          inlineAmount = parseFirstAmount(inlineAmtMatch[2], isCreditAccount);
          if (inlineAmount === null) errors.push("No amount found");
        } else {
          description = descTail;
        }
        if (!description) errors.push("Description is empty");
      } else {
        errors.push("Header did not match expected format");
      }

      const achSplit = splitAchStyleDescription(description);
      description = achSplit.description;

      i++;
      if (inlineAmount !== undefined) {
        rows.push({
          id: crypto.randomUUID(),
          date,
          description,
          notes: achSplit.notes,
          cardholder: "",
          amount: inlineAmount,
          parseErrors: errors,
        });
      } else {
        const amount = scanForAmount(
          lines,
          i,
          errors,
          (next) => {
            if (/^#/.test(next)) return "skip"; // card-suffix line
            return "try";
          },
          isCreditAccount,
        );
        i = amount.nextIndex;
        rows.push({
          id: crypto.randomUUID(),
          date,
          description,
          notes: achSplit.notes,
          cardholder: "",
          amount: amount.value,
          parseErrors: errors,
        });
      }

      // ── Format B ────────────────────────────────────────────────────────────
    } else if (FORMAT_B.test(line)) {
      const m = line.match(
        /^(\d{1,2}\/\d{1,2}\/\d{2,4})[\s\t]+\d{1,2}\/\d{1,2}\/\d{2,4}[\s\t]+(.*?)$/,
      );
      let date: Date | null = null;
      let description = "";
      if (m) {
        date = parseDateStr(m[1], errors);
        description = m[2].trim();
        // Wells Fargo artifacts: drop embedded phone numbers ("651-2012732",
        // "212-2531234"), short parenthetical location/register codes ("(G)"),
        // and tighten a stray space before a trailing-apostrophe contraction
        // ("JOE 'S MARKET" → "JOE'S MARKET").
        description = description
          .replace(/\s*\b\d{3}-\d{7}\b\s*/g, " ")
          .replace(/\s*\([A-Z]{1,2}\)/g, "")
          .replace(/(\w)\s+'(S)\b/gi, "$1'$2")
          .replace(/\s{2,}/g, " ")
          .trim();
        if (!description) errors.push("Description is empty");
      } else {
        errors.push("Header did not match expected format");
      }

      const achSplit = splitAchStyleDescription(description);
      description = achSplit.description;

      i++;
      const amount = scanForAmount(
        lines,
        i,
        errors,
        (next) => {
          if (/^#/.test(next)) return "skip"; // reference line
          return "try";
        },
        isCreditAccount,
      );
      i = amount.nextIndex;

      rows.push({
        id: crypto.randomUUID(),
        date,
        description,
        notes: achSplit.notes,
        cardholder: "",
        amount: amount.value,
        parseErrors: errors,
      });

      // ── Format G ────────────────────────────────────────────────────────────
    } else if (FORMAT_G.test(line)) {
      // "MM/DD/YY    DESCRIPTION    $AMOUNT"  (inline amount)
      // OR "MM/DD/YY    DESCRIPTION" with amount on a follow-on line (Wells Fargo style)
      const m = line.match(/^(\d{1,2}\/\d{1,2}\/\d{2,4})[\s\t]+(.*)/);
      let date: Date | null = null;
      let description = "";
      let amount: number | null = null;
      let hasInlineAmount = false;

      if (m) {
        date = parseDateStr(m[1], errors);
        const rest = m[2];
        // Description is everything before the first 2+-space-delimited $AMOUNT
        const amtMatch = rest.match(/^(.*?)\s+(-?\$[\d,]+\.?\d*)/);
        if (amtMatch) {
          description = amtMatch[1].trim();
          amount = parseFirstAmount(amtMatch[2], isCreditAccount);
          hasInlineAmount = true;
        } else {
          description = rest.trim();
        }
        if (!description) errors.push("Description is empty");
      } else {
        errors.push("Header did not match expected format");
      }

      const achSplit = splitAchStyleDescription(description);
      description = achSplit.description;

      i++;
      if (hasInlineAmount) {
        rows.push({
          id: crypto.randomUUID(),
          date,
          description,
          notes: achSplit.notes,
          cardholder: "",
          amount,
          parseErrors: errors,
        });
      } else {
        // No inline amount — scan follow-on lines (e.g. Wells Fargo: "#...card" then "$X.XX")
        const scanned = scanForAmount(
          lines,
          i,
          errors,
          (next) => {
            if (/^#/.test(next)) return "skip"; // card-suffix line
            return "try";
          },
          isCreditAccount,
        );
        i = scanned.nextIndex;
        rows.push({
          id: crypto.randomUUID(),
          date,
          description,
          notes: achSplit.notes,
          cardholder: "",
          amount: scanned.value,
          parseErrors: errors,
        });
      }

      // ── Format D ────────────────────────────────────────────────────────────
    } else if (FORMAT_D.test(line)) {
      const date = parseDateDashed(line, errors);
      i++;

      // Skip the blank/space separator line, then read the single data line
      let description = "";
      let amount: number | null = null;

      while (i < lines.length && !isTransactionHeader(lines, i)) {
        const next = lines[i].trim();
        i++;
        if (!next) continue; // blank separator — skip

        // Data line: "DESCRIPTION    Sale/Return    **XXXX    $AMOUNT"
        // Description = everything before the Type/Card/Amount tail (falls
        // back to the 2+-space split for lines with no recognized Type word).
        const tailStripped = stripDataLineTail(next);
        if (tailStripped) {
          description = tailStripped;
        } else {
          const firstField = next.match(/^(.+?)\s{2,}/);
          description = firstField ? firstField[1].trim() : next.trim();
        }

        // Amount = first dollar-sign value anywhere on the line
        amount = parseFirstAmount(next, isCreditAccount);
        break; // entire block is on this one line
      }

      if (!description) errors.push("Description is empty");
      if (amount === null) errors.push("No amount found");

      rows.push({
        id: crypto.randomUUID(),
        date,
        description,
        notes: "",
        cardholder: "",
        amount,
        parseErrors: errors,
      });

      // ── Format E ────────────────────────────────────────────────────────────
    } else if (FORMAT_E.test(line)) {
      const date = parseDateMonthDayYear(line, errors);
      i++;

      // A standalone person's name: 2-3 all-letter words (e.g. "JANE DOE").
      // Distinguishes the cardholder line from a merchant description, which
      // typically has digits/# (store numbers) or more than 3 words.
      const NAME_LINE = /^[A-Za-z]+(?:\s+[A-Za-z]+){1,2}$/;
      const PROMO_LINE = /flex pay/i;
      // Citi's website renders a literal "undefined" line after the date on some rows.
      const ARTIFACT_LINE = /^undefined$/i;

      // Collect the meaningful lines between the date and the amount line,
      // dropping blanks, promo text, and rendering artifacts.
      const blockLines: string[] = [];
      while (i < lines.length && !isTransactionHeader(lines, i)) {
        const next = lines[i].trim();
        if (/^[+]?-?\$/.test(next)) break;
        i++;
        if (!next || PROMO_LINE.test(next) || ARTIFACT_LINE.test(next))
          continue;
        blockLines.push(next);
      }

      const toFirstName = (nameLine: string): string => {
        const firstWord = nameLine.split(/\s+/)[0];
        return (
          firstWord.charAt(0).toUpperCase() + firstWord.slice(1).toLowerCase()
        );
      };

      // New order (Citi website): DATE → DESCRIPTION → [PROMO] → CARDHOLDER → AMOUNT
      // Old order (some Citi views, and Chase's "subtitle" line reuses this slot to
      // get skipped): DATE → CARDHOLDER/SUBTITLE → DESCRIPTION → [PROMO] → AMOUNT
      // The order is decided by the line just before the amount: a name there means
      // new order. This keeps name-like merchants ("Holiday Inn", "Costco Gas") in the
      // description slot. A comma in the first line (e.g. Chase's "Amazon Marketplace,
      // Amazon.com") always means old order — real Citi merchants never contain one.
      const first = blockLines[0] || "";
      const last = blockLines[blockLines.length - 1] || "";
      const newOrder =
        !first.includes(",") &&
        (blockLines.length === 1 ||
          (blockLines.length >= 2 && NAME_LINE.test(last)) ||
          !NAME_LINE.test(first));

      let cardholderE = "";
      let description = "";

      if (newOrder) {
        description = first;
        if (blockLines.length >= 2 && NAME_LINE.test(last)) {
          cardholderE = toFirstName(last);
        }
      } else {
        cardholderE = toFirstName(first);
        description = blockLines[1] || "";
      }
      if (!description) errors.push("Description is empty");

      // Scan for first line that starts with $ or -$ (skips promo text and stops after amount)
      const amount = scanForAmount(
        lines,
        i,
        errors,
        (next) => (/^[+]?-?\$/.test(next) ? "try" : "skip"),
        isCreditAccount,
      );
      i = amount.nextIndex;

      rows.push({
        id: crypto.randomUUID(),
        date,
        description,
        notes: "",
        cardholder: cardholderE,
        amount: amount.value,
        parseErrors: errors,
      });

      // ── Format H ────────────────────────────────────────────────────────────
    } else if (FORMAT_H.test(line)) {
      // "Pending (MM-DD-YYYY)     DESCRIPTION    TYPE    [CARD]    $AMOUNT"
      const dateMatch = line.match(/\((\d{2}-\d{2}-\d{4})\)/);
      const date = dateMatch ? parseDateDashed(dateMatch[1], errors) : null;
      if (!dateMatch) errors.push("No date found");

      // Everything after the closing paren is the data portion
      const rest = line.replace(/^Pending\s*\(\d{2}-\d{2}-\d{4}\)\s*/i, "");
      let description = "";
      let amount: number | null = null;

      if (rest) {
        const tailStripped = stripDataLineTail(rest);
        if (tailStripped) {
          description = tailStripped;
        } else {
          const firstField = rest.match(/^(.+?)\s{2,}/);
          description = firstField ? firstField[1].trim() : rest.trim();
        }
        amount = parseFirstAmount(rest, isCreditAccount);
      }

      if (!description) errors.push("Description is empty");
      if (amount === null) errors.push("No amount found");

      i++;
      rows.push({
        id: crypto.randomUUID(),
        date,
        description,
        notes: "",
        cardholder: "",
        amount,
        parseErrors: errors,
      });

      // ── Format I ────────────────────────────────────────────────────────────
    } else if (FORMAT_I.test(line)) {
      const date = parseDateWeekdayMonthDay(line, errors);
      i++;

      // Read description: next non-empty, non-header line. Skip icon-ligature
      // artifacts (e.g. BCU renders a lone "d" before each deposit description).
      let rawDescription = "";
      while (i < lines.length && !isTransactionHeader(lines, i)) {
        const next = lines[i].trim();
        i++;
        if (!next || FORMAT_I_ICON_ARTIFACT.test(next)) continue;
        rawDescription = next;
        break;
      }

      // Bare day-group heading ("Sunday, Nov 29") immediately followed by the
      // per-transaction header ("Sunday, Nov 29 -") — not a transaction itself.
      if (!rawDescription) continue;

      const split = splitFormatIDescription(rawDescription);
      const description = split.description || rawDescription;
      if (!description) errors.push("Description is empty");

      // Find ", Amount:$X.XX" line; skip ", Balance:..." and "arrow_drop_down"
      let amount: number | null = null;
      while (i < lines.length && !isTransactionHeader(lines, i)) {
        const next = lines[i].trim();
        i++;
        if (
          !next ||
          /^arrow_drop_down$/i.test(next) ||
          /^,\s*Balance:/i.test(next)
        )
          continue;
        if (/^,\s*Amount:/i.test(next)) {
          amount = parseFirstAmount(
            next.replace(/^,\s*Amount:\s*/i, ""),
            isCreditAccount,
          );
          break;
        }
      }
      if (amount === null) errors.push("No amount found");

      rows.push({
        id: crypto.randomUUID(),
        date,
        description,
        notes: split.notes,
        cardholder: "",
        amount,
        parseErrors: errors,
        typeHint: formatITypeHint(rawDescription),
        categoryHint: formatICategoryHint(rawDescription),
      });

      // ── Format J ────────────────────────────────────────────────────────────
    } else if (FORMAT_J.test(line)) {
      // Header is "MMM DD    STATUS" — extract just the date prefix
      const datePrefix = line.match(
        /^((Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2})/i,
      )![1];
      const date = parseMonthDay(datePrefix, errors);
      i++;

      // Read description: first non-empty, non-footer line
      let description = "";
      while (i < lines.length && !isTransactionHeader(lines, i)) {
        const next = lines[i].trim();
        i++;
        if (!next || /^Show Transaction$/i.test(next)) continue;
        description = next;
        break;
      }
      if (!description) errors.push("Description is empty");

      // Scan for amount; capture cardholder full name (e.g. "Jane A Doe") if encountered
      let cardholderJ = "";
      const amount = scanForAmount(
        lines,
        i,
        errors,
        (next) => {
          if (/^Show Transaction$/i.test(next)) return "stop";
          // Detect a person's name: "Firstname [Middle] Lastname" — no $ or digits
          if (/^[A-Z][a-z]+\s+[A-Z]/.test(next) && !/[$\d]/.test(next)) {
            cardholderJ = next.split(/\s+/)[0];
            return "skip";
          }
          return "try";
        },
        isCreditAccount,
      );
      i = amount.nextIndex;

      rows.push({
        id: crypto.randomUUID(),
        date,
        description,
        notes: "",
        cardholder: cardholderJ,
        amount: amount.value,
        parseErrors: errors,
      });

      // ── Format K — Discover Card ─────────────────────────────────────────────
    } else if (FORMAT_K.test(line)) {
      // Skip the abbreviated day-of-week line; next line is "Month Day"
      i++;

      let date: Date | null = null;
      if (i < lines.length && FORMAT_C.test(lines[i])) {
        date = parseMonthDay(lines[i], errors);
        i++;
      } else {
        errors.push("Expected Month Day line after day-of-week");
      }

      // Skip "Invalid Date Month Day" artifact produced by Discover's website
      if (i < lines.length && /^Invalid Date\b/i.test(lines[i])) {
        i++;
      }

      // Read description
      let descriptionK = "";
      while (i < lines.length && !isTransactionHeader(lines, i)) {
        const next = lines[i].trim();
        i++;
        if (!next) continue;
        descriptionK = next;
        break;
      }
      if (!descriptionK) errors.push("Description is empty");

      // First $ amount is the transaction amount; category and running balance lines that
      // follow are naturally skipped once scanForAmount returns.
      const amountK = scanForAmount(
        lines,
        i,
        errors,
        () => "try",
        isCreditAccount,
      );
      i = amountK.nextIndex;

      // Consume the non-$ category name line and running balance line so the main
      // loop does not stumble on them as malformed headers.
      while (i < lines.length && !isTransactionHeader(lines, i)) {
        const next = lines[i].trim();
        i++;
        if (!next) continue;
        // Stop after we've passed both the category and the balance line
        if (/^\$/.test(next)) break; // running balance consumed
      }

      rows.push({
        id: crypto.randomUUID(),
        date,
        description: descriptionK,
        notes: "",
        cardholder: "",
        amount: amountK.value,
        parseErrors: errors,
      });

      // ── Format L — Chase / US Bank website ──────────────────────────────────
    } else if (FORMAT_L.test(line)) {
      // "MM/DD/YYYY" standalone — Chase or US Bank website copy-paste
      const date = parseDateStr(line, errors);
      i++;

      // Peek ahead to count non-blank lines before the first $ amount line —
      // Chase has 3 (subtitle, description, domain-line); US Bank has just 1
      // (description). This tells the two shapes apart without a distinct header.
      const peekedLines: string[] = [];
      let peekIdx = i;
      while (peekIdx < lines.length && !isTransactionHeader(lines, peekIdx)) {
        const next = lines[peekIdx].trim();
        if (/^[+]?-?\$/.test(next)) break;
        if (next && !US_BANK_PROMO.test(next)) peekedLines.push(next);
        peekIdx++;
      }

      let descriptionL = "";
      if (peekedLines.length <= 1) {
        // US Bank format: date → [blank] → description → $amount → [Posted]
        descriptionL = peekedLines[0] || "";
        i = peekIdx;
      } else {
        // Chase format: date → subtitle → blank → description → domain-line → $amount
        // Skip subtitle line (e.g. "Amazon Marketplace, Amazon.com")
        while (i < lines.length && !isTransactionHeader(lines, i)) {
          const next = lines[i].trim();
          i++;
          if (!next) continue;
          break; // consumed
        }

        // Read description — next non-empty line
        while (i < lines.length && !isTransactionHeader(lines, i)) {
          const next = lines[i].trim();
          i++;
          if (!next) continue;
          descriptionL = next;
          break;
        }
      }
      if (!descriptionL) errors.push("Description is empty");

      // Scan for amount; skip non-dollar lines (domain line, etc.)
      const amountL = scanForAmount(
        lines,
        i,
        errors,
        (next) => (/^[+]?-?\$/.test(next) ? "try" : "skip"),
        isCreditAccount,
      );
      i = amountL.nextIndex;

      rows.push({
        id: crypto.randomUUID(),
        date,
        description: descriptionL,
        notes: "",
        cardholder: "",
        amount: amountL.value,
        parseErrors: errors,
      });

      // ── Format M — Bank of America credit card ───────────────────────────────
    } else if (FORMAT_M.test(line)) {
      // Pending: "Expand transaction for Transaction date: Pending DESC Pending    Expand transactionDESC    Type TYPE"
      // Posted:  "Expand transaction for Transaction date: 12/04/2026 DESC 12/04/2026    Expand transaction for Transaction date: 12/04/2026DESC    Type TYPE"
      // The date token (or "Pending") appears before and after the description.
      // The greedy ".*" before "Type" anchors on the LAST "Type " column.
      const m = line.match(
        /^Expand transaction for Transaction date:\s+(Pending|\d{1,2}\/\d{1,2}\/\d{4})\s+(.+?)\s+(?:Pending|\d{1,2}\/\d{1,2}\/\d{4})\s+Expand transaction.*\s+Type\s+(.+)$/i,
      );
      let descriptionM = "";
      let dateM: Date | null = null;
      let typeHintM: TransactionType | undefined;
      let categoryHintM: string | undefined;
      if (m) {
        descriptionM = m[2].trim();
        if (/^Pending$/i.test(m[1])) {
          // No posting date exists yet — default to today and flag for the user to confirm/adjust.
          dateM = todayDate();
          errors.push("Transaction is pending — confirm the posting date");
        } else {
          dateM = parseDateStr(m[1], errors);
        }
        // BoA's "Type" column: a card payment is a transfer from another
        // account, recorded like your existing payments (bill_pay).
        if (/^Payments?$/i.test(m[3].trim())) {
          typeHintM = "transfer";
          categoryHintM = "bill_pay";
        }
      } else {
        errors.push("Header did not match expected format");
      }
      if (!descriptionM) errors.push("Description is empty");

      i++;
      let amountM: number | null = null;
      while (i < lines.length && !isTransactionHeader(lines, i)) {
        const next = lines[i].trim();
        i++;
        if (!next) continue;
        amountM = parseFirstAmount(next, isCreditAccount);
        break;
      }
      if (amountM === null) errors.push("No amount found");

      rows.push({
        id: crypto.randomUUID(),
        date: dateM,
        description: descriptionM,
        notes: "",
        cardholder: "",
        amount: amountM,
        parseErrors: errors,
        typeHint: typeHintM,
        categoryHint: categoryHintM,
      });

      // ── Format O — Capital One checking ──────────────────────────────────────
    } else if (isFormatOHeader(lines, i)) {
      const dayIdx = formatODayIndex(lines, i);
      const date = parseMonthDay(`${line} ${lines[dayIdx]}`, errors);
      i = dayIdx + 1;

      // Description, then the optional type column, then the signed amount.
      const blockLines: string[] = [];
      let amountO: number | null = null;
      while (i < lines.length && !isTransactionHeader(lines, i)) {
        const next = lines[i];
        i++;
        if (!next) continue;
        if (/^[+-]?\$/.test(next)) {
          amountO = parseFirstAmount(next, isCreditAccount);
          break; // the running-balance line after this is left for the main loop to skip
        }
        blockLines.push(next);
      }

      const rawDescription = blockLines[0] ?? "";
      const typeWord = blockLines[1] ?? "";
      let descriptionO = rawDescription;
      let notesO = "";
      // Case-sensitive on purpose: Capital One writes the connector in lowercase
      // ("PAYPAL to JANE DOE"), while an all-caps merchant name such as
      // "BACK TO SCHOOL STORE" must not be split.
      const party = rawDescription.match(/^(.+?)\s+((?:to|from)\s+.+)$/);
      if (party) {
        descriptionO = party[1].trim();
        notesO = party[2].trim();
      }
      if (!descriptionO) errors.push("Description is empty");
      if (amountO === null) errors.push("No amount found");

      let typeHintO: TransactionType | undefined;
      let categoryHintO: string | undefined;
      if (/^Transfer$/i.test(typeWord)) {
        typeHintO = "transfer";
      } else if (/^Interest$/i.test(typeWord)) {
        typeHintO = "income";
        categoryHintO = "banking";
      }

      rows.push({
        id: crypto.randomUUID(),
        date,
        description: descriptionO,
        notes: notesO,
        cardholder: "",
        amount: amountO,
        parseErrors: errors,
        typeHint: typeHintO,
        categoryHint: categoryHintO,
      });

      // ── Format P — Capital One card site (Menards BIG Card, Discover) ────────
    } else if (formatPBlock(lines, i) !== null) {
      const { headerLines, monthDay, body: blockP } = formatPBlock(lines, i)!;
      const descriptionP = blockP[0];
      const cardLine = blockP[blockP.length - 2];
      const amountP = parseFirstAmount(
        blockP[blockP.length - 1],
        isCreditAccount,
      );
      const holder = cardLine.match(FORMAT_P_CARD)?.[1] ?? "";
      const cardholderP = holder.split(/\s+/)[0] ?? "";

      // Skip past the amount line this block consumed.
      let consumed = 0;
      i += headerLines;
      while (i < lines.length && consumed < blockP.length) {
        if (lines[i]) consumed++;
        i++;
      }

      let dateP: Date | null;
      if (monthDay) {
        dateP = parseMonthDay(monthDay, errors);
      } else {
        // No posting date exists yet — default to today and flag for review.
        dateP = todayDate();
        errors.push("Transaction is pending — confirm the posting date");
      }
      if (amountP === null) errors.push("No amount found");

      rows.push({
        id: crypto.randomUUID(),
        date: dateP,
        description: descriptionP,
        notes: "",
        cardholder: cardholderP,
        amount: amountP,
        parseErrors: errors,
      });

      // ── Format C / Format N ─────────────────────────────────────────────────
    } else {
      // Both share the same bare "MMM D" header. Format N (Amex website
      // Activity table) additionally carries a "Supplementary card member" /
      // "Card member" label line before the cardholder's full name — peek
      // ahead for that anchor to tell the two apart.
      const CARD_MEMBER_LINE = /\bcard member\b/i;
      let anchorIdx = -1;
      let peekIdx = i + 1;
      while (peekIdx < lines.length && !isTransactionHeader(lines, peekIdx)) {
        const peeked = lines[peekIdx].trim();
        if (CARD_MEMBER_LINE.test(peeked)) {
          anchorIdx = peekIdx;
          break;
        }
        if (/^[+]?-?\$/.test(peeked)) break; // amount reached — not Format N
        peekIdx++;
      }

      if (anchorIdx !== -1) {
        // ── Format N — Amex website Activity table view ───────────────────
        const date = parseMonthDay(line, errors);
        i++;

        // Everything between the date and the "card member" anchor is a
        // reward/status line ("Pending", "3% Cash Back", "Credit") followed
        // by the real description — take the LAST non-blank line as the
        // description regardless of how many status lines precede it.
        const preAnchorLines: string[] = [];
        while (i < anchorIdx) {
          const next = lines[i].trim();
          i++;
          if (next) preAnchorLines.push(next);
        }
        const descriptionN = preAnchorLines[preAnchorLines.length - 1] || "";
        if (!descriptionN) errors.push("Description is empty");

        i = anchorIdx + 1; // skip the "Supplementary card member" line itself

        // Cardholder's full name — next non-empty line; keep first name only
        let cardholderN = "";
        while (i < lines.length && !isTransactionHeader(lines, i)) {
          const next = lines[i].trim();
          i++;
          if (!next) continue;
          const firstWord = next.split(/\s+/)[0];
          cardholderN =
            firstWord.charAt(0).toUpperCase() +
            firstWord.slice(1).toLowerCase();
          break;
        }

        const amount = scanForAmount(
          lines,
          i,
          errors,
          () => "try",
          isCreditAccount,
        );
        i = amount.nextIndex;

        rows.push({
          id: crypto.randomUUID(),
          date,
          description: descriptionN,
          notes: "",
          cardholder: cardholderN,
          amount: amount.value,
          parseErrors: errors,
        });
      } else {
        // ── Format C — mobile/app card view ────────────────────────────────
        const date = parseMonthDay(line, errors);
        i++;

        // Skip optional status line ("Pending", "Posted", etc.)
        if (i < lines.length && /^(Pending|Posted)\s*$/i.test(lines[i])) {
          i++;
        }

        // Read description: first non-empty, non-footer line
        let description = "";
        while (i < lines.length && !isTransactionHeader(lines, i)) {
          const next = lines[i].trim();
          i++;
          if (!next || /^Show Transaction$/i.test(next)) continue;
          description = next;
          break;
        }
        if (!description) errors.push("Description is empty");

        // Scan for amount: skip cardholder initials (exactly 2 uppercase) and "Show Transaction"
        const amount = scanForAmount(
          lines,
          i,
          errors,
          (next) => {
            if (/^Show Transaction$/i.test(next)) return "stop";
            if (/^[A-Z]{2}$/.test(next)) return "skip"; // JD, AS, etc.
            // Only an amount-shaped line counts: "$1.89", "-$2.25", "+$3.00",
            // or a bare "1.89" with cents. A stray number such as "5" is
            // skipped instead of being taken as the amount.
            return FORMAT_C_AMOUNT.test(next) ? "try" : "skip";
          },
          isCreditAccount,
        );
        i = amount.nextIndex;

        rows.push({
          id: crypto.randomUUID(),
          date,
          description,
          notes: "",
          cardholder: "",
          amount: amount.value,
          parseErrors: errors,
        });
      }
    }
  }

  const US_STATE_SUFFIX =
    /\s+(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC|US)$/;

  // Trim "ONLINE TRANSFER" / "ATM WITHDRAWAL" descriptions: keep those two words, move the rest to notes.
  // Strip trailing US state abbreviations from all descriptions.
  // Remove bank website UI artifacts ("Show image for X, Opens a dialog").
  // Collapse Target descriptions to "Target [store#] [City]", or "Target.com" when online —
  // drops terminal/register noise ("TARGET 1234 000 0000" → "Target 1234").
  const TARGET_ONLINE = /^TARGET\.?COM\b/i;
  const TARGET_STORE = /^TARGET\b\s*(.*)$/i;
  // Circle K card descriptor: "CIRCLEK #2746323/CIRRAMSEY" → "CIRCLEK - ramsey".
  // The city follows the slash with Circle K's "CIR" prefix glued on.
  const CIRCLE_K =
    /^CIRCLE\s?K\b\s*(?:#?\d+)?\s*(?:\/\s*(?:CIR)?\s*([A-Za-z][A-Za-z ]*?))?\s*$/i;
  // T-Mobile bill: "T Mobile" / "T-MOBILE" / "TMOBILE*..." → "t-mobile.com".
  // Venues that carry the name (T-Mobile Arena, Park, Center) are left alone.
  const T_MOBILE = /^T[\s-]?MOBILE\b(?!\s+(?:ARENA|PARK|CENTER)\b)/i;
  // Google One: "Google GOOGLE*ONE 14M" / "GOOGLE *Google One" → "Google One".
  const GOOGLE_ONE = /^(?:GOOGLE\s+)?GOOGLE\s*\*?\s*(?:GOOGLE\s+)?ONE\b/i;
  for (const row of rows) {
    // Wells Fargo's newer wording drops "ONLINE" ("TRANSFER FROM ... REF #OP...");
    // normalize it so these rows group with the older "ONLINE TRANSFER" ones.
    const bareTransfer = row.description.match(
      /^TRANSFER\s+((?:FROM|TO)\b.*)$/i,
    );
    if (bareTransfer) {
      row.notes = bareTransfer[1].trim();
      row.description = "ONLINE TRANSFER";
      continue;
    }
    // Wells Fargo teller deposit: "eDeposit in Branch 12/31/26 04:48:45 PM 100 MAIN ST ..."
    // (also worded "Branch/Store") → "eDeposit in Branch", time and address to notes.
    const branchDeposit = row.description.match(
      /^eDeposit in Branch(?:\/Store)?(?:\s+(.*))?$/i,
    );
    if (branchDeposit) {
      row.notes = (branchDeposit[1] ?? "").trim();
      row.description = "eDeposit in Branch";
      row.typeHint = "income";
      continue;
    }
    for (const prefix of ["ONLINE TRANSFER", "ATM WITHDRAWAL"]) {
      if (new RegExp(`^${prefix}\\b`, "i").test(row.description)) {
        row.notes = row.description.slice(prefix.length).trim();
        row.description = prefix;
      }
    }
    row.description = row.description
      .replace(/Show image for[^,]+,\s*Opens a dialog/gi, "")
      .replace(/,\s*Opens a dialog\b[^,]*/gi, "")
      .trim();
    row.description = row.description.replace(US_STATE_SUFFIX, "");
    // "BILL 'S SUPERETTE #8 (G)" → "Bills Superette #8" (the "(G)" gas marker is dropped).
    const superette = row.description.match(
      /^BILL\s*'?\s*S\s+SUPERETTE\b\s*(#\s*\d+)?/i,
    );
    if (superette) {
      const store = superette[1] ? ` ${superette[1].replace(/\s+/g, "")}` : "";
      row.description = `Bills Superette${store}`;
      continue;
    }
    // "COBORN 'S SUPERSTORE - 1234" → "COBORNS SUPERSTORE" (drops the trailing dash/store number).
    row.description = row.description
      .replace(/^COBORN\s*['’]?\s*S\b/i, "COBORNS")
      .replace(/^(COBORNS\s+SUPERSTORE)\b[\s\d#-]*$/i, "$1");
    // Toast POS prefix: "TST* CARIBOU COFFEE" / "TST CARIBOU COFFEE" → "CARIBOU COFFEE".
    row.description = row.description.replace(/^TST\s*\*?\s+|^TST\*\s*/i, "");
    // "SPO*" POS prefix: "SPO*201TAVERN ANOKA" → "201TAVERN ANOKA".
    row.description = row.description.replace(/^SPO\s*\*\s*/i, "");

    const circleK = row.description.match(CIRCLE_K);
    if (circleK) {
      const city = (circleK[1] ?? "").trim().toLowerCase();
      row.description = city ? `CIRCLEK - ${city}` : "CIRCLEK";
      row.categoryHint = "fuel";
      continue;
    }

    if (T_MOBILE.test(row.description)) {
      row.description = "t-mobile.com";
      row.categoryHint = "communication";
      continue;
    }

    if (GOOGLE_ONE.test(row.description)) {
      row.description = "Google One";
      row.categoryHint = "online";
      continue;
    }

    if (TARGET_ONLINE.test(row.description)) {
      row.description = "Target.com";
    } else {
      const storeMatch = row.description.match(TARGET_STORE);
      if (storeMatch) {
        const tokens = storeMatch[1].trim().split(/\s+/).filter(Boolean);
        let idx = 0;
        if (tokens[0] && /^STORE$/i.test(tokens[0])) idx = 1; // "TARGET STORE T-3380 ..." — drop the word "STORE"
        let storeNumber = "";
        if (tokens[idx] && /^\d{3,6}$/.test(tokens[idx])) {
          storeNumber = tokens[idx];
          idx++;
        } else if (tokens[idx] && /^[A-Za-z]-\d{3,6}$/.test(tokens[idx])) {
          // "T-3380" → "T3380"
          storeNumber = tokens[idx].replace("-", "").toUpperCase();
          idx++;
        }
        const cityTokens: string[] = [];
        while (idx < tokens.length && /^[A-Za-z]+$/.test(tokens[idx])) {
          cityTokens.push(tokens[idx]);
          idx++;
        }
        const city = cityTokens
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(" ");
        row.description = ["Target", storeNumber, city]
          .filter(Boolean)
          .join(" ");
      }
    }
  }

  // On debit accounts these descriptions are always withdrawals — override any positive amount
  // that whitespace-column detection may have assigned incorrectly.
  if (isDebitAccount) {
    const DEBIT_WITHDRAWAL_PATTERNS = [
      /^CHECK\s*#/i,
      /^Foreign Currency Purchase\b/i,
    ];
    for (const row of rows) {
      if (
        row.amount !== null &&
        row.amount > 0 &&
        DEBIT_WITHDRAWAL_PATTERNS.some((p) => p.test(row.description))
      ) {
        row.amount = -row.amount;
      }
    }
  }

  return rows;
}

// ─── Internal scanner ─────────────────────────────────────────────────────────

type LineDecision = "try" | "skip" | "stop";

/**
 * Advance through lines starting at index `start`, stopping at the next
 * transaction header or when the classifier returns 'stop'.
 * Returns the first parsed amount found (or null) and the new line index.
 */
function scanForAmount(
  lines: string[],
  start: number,
  errors: string[],
  classify: (line: string) => LineDecision,
  isCreditAccount = false,
): { value: number | null; nextIndex: number } {
  let i = start;
  while (i < lines.length && !isTransactionHeader(lines, i)) {
    const next = lines[i].trim();
    i++;
    if (!next) continue;

    const decision = classify(next);
    if (decision === "stop") break;
    if (decision === "skip") continue;

    const parsed = parseFirstAmount(next, isCreditAccount);
    if (parsed !== null) return { value: parsed, nextIndex: i };
  }
  errors.push("No amount found");
  return { value: null, nextIndex: i };
}
