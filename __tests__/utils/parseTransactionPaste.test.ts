import { parseTransactionPaste } from "../../utils/parseTransactionPaste";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ─── Builders ─────────────────────────────────────────────────────────────────

function blockA(
  n: number,
  date: string,
  desc: string,
  ref: string,
  amount: string,
): string {
  return `Transaction Details for Row ${n}    ${date}    ${desc}\n${ref}\n${amount}`;
}

function blockB(
  date: string,
  desc: string,
  ref: string,
  amount: string,
): string {
  return `${date}    ${date}    ${desc}\n${ref}\n${amount}`;
}

/**
 * Format D block: MM-DD-YYYY date, blank line, single data line.
 * type defaults to "Sale". Card suffix is optional.
 */
function blockD(
  date: string,
  desc: string,
  amount: string,
  type = "Sale",
  cardSuffix = "**9999",
): string {
  const dataLine = cardSuffix
    ? `${desc}    ${type}    ${cardSuffix}    ${amount}`
    : `${desc}    ${type}        ${amount}`;
  return `${date}\n \n${dataLine}`;
}

/** Format C block with optional "Pending" status line and 2-letter initials. */
function blockC(
  date: string,
  desc: string,
  amount: string,
  initials = "JD",
  pending = false,
): string {
  const statusLine = pending ? "Pending" : "";
  return [date, statusLine, desc, "", initials, amount, "", "Show Transaction"]
    .filter((l) => l !== undefined)
    .join("\n");
}

/** Format F: Transaction Details header with amount on the same line. */
function blockF(n: number, date: string, desc: string, amount: string): string {
  return `Transaction Details for Row ${n}    ${date}    ${desc}    ${amount}`;
}

/** Format G: single-date single-line debit — "MM/DD/YY    DESCRIPTION    $AMOUNT". */
function blockG(date: string, desc: string, amount: string): string {
  return `${date}    ${desc}    ${amount}`;
}

/** Format H: Target pending — "Pending (MM-DD-YYYY)     DESCRIPTION    TYPE    [CARD]    $AMOUNT". */
function blockH(
  date: string,
  desc: string,
  amount: string,
  type = "Sale",
  cardSuffix = "",
): string {
  const card = cardSuffix ? `    ${cardSuffix}` : "       ";
  return `Pending (${date})     ${desc}    ${type}${card}    ${amount}`;
}

/**
 * Format E block: "MMM DD, YYYY" date, cardholder name, description,
 * optional promo line, transaction amount, running balance.
 */
function blockE(
  date: string,
  cardholder: string,
  desc: string,
  amount: string,
  runningBalance = "$999.00",
  promoLine?: string,
): string {
  const lines = [date, cardholder, desc];
  if (promoLine) lines.push(promoLine);
  lines.push(amount, runningBalance);
  return lines.join("\n");
}

/**
 * Mirror the year-inference logic used by the parser so test assertions stay
 * correct regardless of when the tests are run.
 */
function inferredYear(month: number, day: number): number {
  const now = new Date();
  const candidate = new Date(now.getFullYear(), month, day);
  const thirtyDaysAhead = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  return candidate > thirtyDaysAhead
    ? now.getFullYear() - 1
    : now.getFullYear();
}

// ─────────────────────────────────────────────────────────────────────────────

describe("parseTransactionPaste", () => {
  // ── Return value shape ────────────────────────────────────────────────────

  describe("return value shape", () => {
    it("should return an empty array for an empty string", () => {
      expect(parseTransactionPaste("")).toEqual([]);
    });

    it("should return an empty array when no transaction header is found", () => {
      expect(
        parseTransactionPaste("just some random\ntext with no blocks"),
      ).toEqual([]);
    });

    it("should assign a valid unique UUID to each row", () => {
      const raw = [
        blockA(1, "04/16/26", "FOOD MART", "#...9999", "$60.21"),
        blockA(2, "04/16/26", "THRIFT WORLD", "#...9999", "$60.47"),
      ].join("\n");
      const rows = parseTransactionPaste(raw);

      expect(rows).toHaveLength(2);
      expect(rows[0].id).toMatch(UUID_REGEX);
      expect(rows[1].id).toMatch(UUID_REGEX);
      expect(rows[0].id).not.toBe(rows[1].id);
    });
  });

  // ── Format A ─────────────────────────────────────────────────────────────

  describe("Format A — labeled row header", () => {
    it("should parse a single transaction", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/26", "FOOD MART 55555", "#...9999", "$60.21"),
      );
      expect(row.description).toBe("FOOD MART 55555");
      expect(row.amount).toBe(60.21);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse the date from a 2-digit year", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/26", "FOOD MART", "#...9999", "$60.21"),
      );
      expect(row.date).toBeInstanceOf(Date);
      expect(row.date!.getFullYear()).toBe(2026);
      expect(row.date!.getMonth()).toBe(3); // April (0-indexed)
      expect(row.date!.getDate()).toBe(16);
    });

    it("should parse the date from a 4-digit year", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/2026", "FOOD MART", "#...9999", "$60.21"),
      );
      expect(row.date!.getFullYear()).toBe(2026);
      expect(row.date!.getDate()).toBe(16);
    });

    it("should parse multiple consecutive blocks", () => {
      const raw = [
        blockA(1, "04/16/26", "FOOD MART 55555", "#...9999", "$60.21"),
        blockA(2, "04/16/26", "THRIFT WORLD - 9876", "#...9999", "$60.47"),
        blockA(3, "04/16/26", "BUDGET STORE", "#...9999", "$29.73"),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(3);
      expect(rows.map((r) => r.description)).toEqual([
        "FOOD MART 55555",
        "THRIFT WORLD - 9876",
        "BUDGET STORE",
      ]);
    });

    it("should ignore the card-suffix line (#...XXXX)", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/26", "FOOD MART", "#...9999", "$60.21"),
      );
      expect(row.description).not.toContain("#");
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should preserve descriptions with special characters (apostrophe, numbers)", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/26", "BURGER JOINT 'S F99999", "#...9999", "$1.07"),
      );
      expect(row.description).toBe("BURGER JOINT 'S F99999");
    });
  });

  // ── Format B ─────────────────────────────────────────────────────────────

  describe("Format B — plain double-date header", () => {
    it("should parse a single transaction", () => {
      const [row] = parseTransactionPaste(
        blockB(
          "04/13/26",
          "WEBPAY*LAKEWOOD-DISTRICT 555-867-5309 XX",
          "#1234567FXXYYZZ001",
          "$50.00    $12,345.67",
        ),
      );
      expect(row.description).toBe("WEBPAY*LAKEWOOD-DISTRICT 555-867-5309 XX");
      expect(row.amount).toBe(50);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should use the first (posted) date when two dates appear on the header", () => {
      const [row] = parseTransactionPaste(
        "04/13/26    04/15/26    SOME MERCHANT\n#REF\n$25.00",
      );
      expect(row.date!.getMonth()).toBe(3);
      expect(row.date!.getDate()).toBe(13);
    });

    it("should ignore the alphanumeric reference line", () => {
      const [row] = parseTransactionPaste(
        blockB(
          "04/13/26",
          "JOHN'S DISCOUNT FOODS RIVERSIDE XX",
          "#9876543FAABBCC002",
          "$44.55    $12,295.67",
        ),
      );
      expect(row.description).toBe("JOHN'S DISCOUNT FOODS RIVERSIDE XX");
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should extract only the first (charge) amount and ignore the running balance", () => {
      const [row] = parseTransactionPaste(
        blockB(
          "04/13/26",
          "BRAKES PLUS 112233 SPRINGFIELD XX",
          "#REF",
          "$41.03    $12,245.27",
        ),
      );
      expect(row.amount).toBe(41.03);
      expect(row.amount).not.toBe(12245.27);
    });

    it("should parse multiple consecutive blocks", () => {
      const raw = [
        blockB("04/13/26", "MERCHANT A", "#REF1", "$50.00    $100.00"),
        blockB("04/12/26", "MERCHANT B", "#REF2", "$44.55    $50.00"),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0].amount).toBe(50);
      expect(rows[1].amount).toBe(44.55);
    });
  });

  // ── Format C ─────────────────────────────────────────────────────────────

  describe("Format C — mobile/app card view", () => {
    it("should parse a pending transaction", () => {
      const raw = blockC("Apr 16", "FOOD MART", "$1.89", "JD", true);
      const [row] = parseTransactionPaste(raw);

      expect(row.description).toBe("FOOD MART");
      expect(row.amount).toBe(1.89);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse a posted (non-pending) transaction", () => {
      const raw = blockC(
        "Apr 13",
        "SAM'S CORNER MART #5 RIVERSIDE XX",
        "$44.45",
        "JD",
        false,
      );
      const [row] = parseTransactionPaste(raw);

      expect(row.description).toBe("SAM'S CORNER MART #5 RIVERSIDE XX");
      expect(row.amount).toBe(44.45);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse the month and day correctly", () => {
      const [row] = parseTransactionPaste(
        blockC("Apr 16", "FOOD MART", "$1.89"),
      );
      expect(row.date).toBeInstanceOf(Date);
      expect(row.date!.getMonth()).toBe(3); // April
      expect(row.date!.getDate()).toBe(16);
    });

    it("should infer the current year for recent dates", () => {
      const [row] = parseTransactionPaste(
        blockC("Apr 16", "FOOD MART", "$1.89"),
      );
      expect(row.date!.getFullYear()).toBe(inferredYear(3, 16));
    });

    it("should infer the previous year when the date would be > 30 days in the future", () => {
      // Pin the clock so the result does not depend on when the suite runs.
      jest.useFakeTimers({ now: new Date(2026, 5, 15) }); // Jun 15, 2026
      try {
        const [row] = parseTransactionPaste(
          blockC("Aug 14", "FUTURE MERCHANT", "$9.99"),
        );
        expect(row.date!.getFullYear()).toBe(2025);
        expect(row.date!.getMonth()).toBe(7); // August
        expect(row.date!.getDate()).toBe(14);
      } finally {
        jest.useRealTimers();
      }
    });

    it("should keep the current year for a date within 30 days in the future", () => {
      jest.useFakeTimers({ now: new Date(2026, 5, 15) }); // Jun 15, 2026
      try {
        const [row] = parseTransactionPaste(
          blockC("Jul 10", "NEAR FUTURE MERCHANT", "$9.99"),
        );
        expect(row.date!.getFullYear()).toBe(2026);
      } finally {
        jest.useRealTimers();
      }
    });

    it("should assign December dates to the previous year when pasting in January", () => {
      jest.useFakeTimers({ now: new Date(2027, 0, 5) }); // Jan 5, 2027
      try {
        const [row] = parseTransactionPaste(
          blockC("Dec 28", "YEAR END MERCHANT", "$9.99"),
        );
        expect(row.date!.getFullYear()).toBe(2026);
        expect(row.date!.getMonth()).toBe(11); // December
      } finally {
        jest.useRealTimers();
      }
    });

    it('should skip the "Pending" status line', () => {
      const raw = "Apr 16\nPending\nFOOD MART\n\nJD\n$1.89\n\nShow Transaction";
      const [row] = parseTransactionPaste(raw);

      expect(row.description).toBe("FOOD MART");
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should skip the cardholder initials line (JD)", () => {
      const [row] = parseTransactionPaste(
        blockC("Apr 16", "FOOD MART", "$1.89", "JD"),
      );
      expect(row.amount).toBe(1.89);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should skip the cardholder initials line (AS)", () => {
      const [row] = parseTransactionPaste(
        blockC("Apr 12", "GENERAL STORE 011445SPRINGFIELD XX", "$5.40", "AS"),
      );
      expect(row.amount).toBe(5.4);
      expect(row.parseErrors).toHaveLength(0);
    });

    it('should skip the "Show Transaction" footer', () => {
      // If Show Transaction were parsed as description or amount it would create errors
      const [row] = parseTransactionPaste(
        blockC("Apr 16", "FOOD MART", "$1.89"),
      );
      expect(row.description).toBe("FOOD MART");
      expect(row.amount).toBe(1.89);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse multiple consecutive blocks", () => {
      const raw = [
        blockC("Apr 16", "FOOD MART", "$1.89", "JD", true),
        blockC("Apr 16", "GENERAL STORE T9999", "$17.28", "JD", true),
        blockC(
          "Apr 13",
          "SAM'S CORNER MART #5 RIVERSIDE XX",
          "$44.45",
          "JD",
          false,
        ),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(3);
      expect(rows[0]).toMatchObject({ description: "FOOD MART", amount: 1.89 });
      expect(rows[1]).toMatchObject({
        description: "GENERAL STORE T9999",
        amount: 17.28,
      });
      expect(rows[2]).toMatchObject({
        description: "SAM'S CORNER MART #5 RIVERSIDE XX",
        amount: 44.45,
      });
    });

    it("should handle all months of the year", () => {
      const months = [
        ["Jan", 0],
        ["Feb", 1],
        ["Mar", 2],
        ["Apr", 3],
        ["May", 4],
        ["Jun", 5],
        ["Jul", 6],
        ["Aug", 7],
        ["Sep", 8],
        ["Oct", 9],
        ["Nov", 10],
        ["Dec", 11],
      ] as [string, number][];

      for (const [abbrev, monthIdx] of months) {
        const [row] = parseTransactionPaste(
          blockC(`${abbrev} 15`, "MERCHANT", "$10.00"),
        );
        expect(row.date!.getMonth()).toBe(monthIdx);
        expect(row.date!.getDate()).toBe(15);
        expect(row.parseErrors).toHaveLength(0);
      }
    });
  });

  // ── Format D ─────────────────────────────────────────────────────────────

  describe("Format D — tabular single-line export", () => {
    it("should parse a single Sale transaction", () => {
      const [row] = parseTransactionPaste(
        blockD("03-10-2026", "GENERAL STORE 9999 SPRINGFIELD XX", "$23.69"),
      );
      expect(row.description).toBe("GENERAL STORE 9999 SPRINGFIELD XX");
      expect(row.amount).toBe(23.69);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse the date from MM-DD-YYYY format", () => {
      const [row] = parseTransactionPaste(
        blockD("03-10-2026", "GENERAL STORE 9999 SPRINGFIELD XX", "$23.69"),
      );
      expect(row.date).toBeInstanceOf(Date);
      expect(row.date!.getFullYear()).toBe(2026);
      expect(row.date!.getMonth()).toBe(2); // March (0-indexed)
      expect(row.date!.getDate()).toBe(10);
    });

    it("should parse a Return (negative amount)", () => {
      const [row] = parseTransactionPaste(
        blockD(
          "03-09-2026",
          "GENERAL STORE.COM 800-555- CREDIT",
          "-$2.25",
          "Return",
          "",
        ),
      );
      expect(row.description).toBe("GENERAL STORE.COM 800-555- CREDIT");
      expect(row.amount).toBe(-2.25);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should ignore the card suffix (**XXXX) and transaction type field", () => {
      const [row] = parseTransactionPaste(
        blockD(
          "03-10-2026",
          "GENERAL STORE 9999 SPRINGFIELD XX",
          "$2.51",
          "Sale",
          "**9999",
        ),
      );
      expect(row.description).toBe("GENERAL STORE 9999 SPRINGFIELD XX");
      expect(row.description).not.toContain("**");
      expect(row.description).not.toContain("Sale");
    });

    it("should extract the description as the first field before the 2+-space separator", () => {
      const raw =
        "03-10-2026\n \nGENERAL STORE 9999 SPRINGFIELD XX    Sale    **9999    $23.69";
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("GENERAL STORE 9999 SPRINGFIELD XX");
    });

    it("should tolerate the blank/space separator line between date and data line", () => {
      // Space-only separator (as seen in the real paste)
      const raw =
        "03-10-2026\n \nGENERAL STORE 9999 SPRINGFIELD XX    Sale    **9999    $23.69";
      expect(parseTransactionPaste(raw)[0].parseErrors).toHaveLength(0);

      // Blank separator
      const raw2 =
        "03-10-2026\n\nGENERAL STORE 9999 SPRINGFIELD XX    Sale    **9999    $23.69";
      expect(parseTransactionPaste(raw2)[0].parseErrors).toHaveLength(0);
    });

    it("should drop the Type/Card/Amount tail even when columns are tab- or single-space-separated", () => {
      // Some exports use a single tab (or single space) between columns instead of
      // the 2+-space padding other exports use — the plain 2+-space split misses this.
      const tabSeparated =
        "03-10-2026\n \nGENERAL STORE 9999 SPRINGFIELD XX\tSale\t**9999\t$23.69";
      const singleSpaceSeparated =
        "03-10-2026\n \nGENERAL STORE 9999 SPRINGFIELD XX Sale **9999 $23.69";

      for (const raw of [tabSeparated, singleSpaceSeparated]) {
        const [row] = parseTransactionPaste(raw);
        expect(row.description).toBe("GENERAL STORE 9999 SPRINGFIELD XX");
        expect(row.description).not.toContain("Sale");
        expect(row.amount).toBe(23.69);
        expect(row.parseErrors).toHaveLength(0);
      }
    });

    it("should not mistake a Type-like word inside the description for the real Type field", () => {
      const raw =
        "03-09-2026\n \nGENERAL STORE.COM 800-555- CREDIT\tReturn\t\t-$2.25";
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("GENERAL STORE.COM 800-555- CREDIT");
      expect(row.amount).toBe(-2.25);
    });

    it("should strip the trailing state code and Sale/Type word from Target descriptions with tab-separated columns", () => {
      const raw =
        "03-10-2026\n \nTARGET 1234 SPRINGFIELD IL\tSale\t**0000\t$11.43";
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("Target 1234 Springfield");
      expect(row.description).not.toContain("Sale");
      expect(row.description).not.toContain("Il");
      expect(row.amount).toBe(11.43);
    });

    it("should parse multiple consecutive Format D blocks", () => {
      const raw = [
        blockD("03-10-2026", "GENERAL STORE 9999 SPRINGFIELD XX", "$23.69"),
        blockD("03-10-2026", "GENERAL STORE 9999 SPRINGFIELD XX", "$2.51"),
        blockD(
          "03-09-2026",
          "GENERAL STORE.COM 800-555- CREDIT",
          "-$2.25",
          "Return",
          "",
        ),
        blockD("03-09-2026", "GENERAL STORE 9999 SPRINGFIELD XX", "$18.17"),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(4);
      expect(rows[0]).toMatchObject({
        description: "GENERAL STORE 9999 SPRINGFIELD XX",
        amount: 23.69,
      });
      expect(rows[1]).toMatchObject({
        description: "GENERAL STORE 9999 SPRINGFIELD XX",
        amount: 2.51,
      });
      expect(rows[2]).toMatchObject({
        description: "GENERAL STORE.COM 800-555- CREDIT",
        amount: -2.25,
      });
      expect(rows[3]).toMatchObject({
        description: "GENERAL STORE 9999 SPRINGFIELD XX",
        amount: 18.17,
      });
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should flag a row when the data line is missing", () => {
      const raw = "03-10-2026\n \n03-11-2026"; // second date immediately follows
      const [row] = parseTransactionPaste(raw);
      expect(row.amount).toBeNull();
      expect(
        row.parseErrors.some((e) => e.toLowerCase().includes("amount")),
      ).toBe(true);
    });

    it("should parse the real-world 4-row Format D sample", () => {
      const raw = `03-10-2026

GENERAL STORE 9999 SPRINGFIELD XX    Sale    **9999    $23.69
03-10-2026

GENERAL STORE 9999 SPRINGFIELD XX    Sale    **9999    $2.51
03-09-2026

GENERAL STORE.COM 800-555- CREDIT    Return        -$2.25
03-09-2026

GENERAL STORE 9999 SPRINGFIELD XX    Sale    **9999    $18.17    `;

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(4);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));

      expect(rows[0]).toMatchObject({
        description: "GENERAL STORE 9999 SPRINGFIELD XX",
        amount: 23.69,
      });
      expect(rows[1]).toMatchObject({
        description: "GENERAL STORE 9999 SPRINGFIELD XX",
        amount: 2.51,
      });
      expect(rows[2]).toMatchObject({
        description: "GENERAL STORE.COM 800-555- CREDIT",
        amount: -2.25,
      });
      expect(rows[3]).toMatchObject({
        description: "GENERAL STORE 9999 SPRINGFIELD XX",
        amount: 18.17,
      });

      // Dates
      expect(rows[0].date!.getMonth()).toBe(2); // March
      expect(rows[0].date!.getDate()).toBe(10);
      expect(rows[2].date!.getDate()).toBe(9);
    });
  });

  // ── Format E ─────────────────────────────────────────────────────────────

  describe("Format E — Citi-style card view (MMM DD, YYYY)", () => {
    it("should parse a transaction without a promo line", () => {
      const [row] = parseTransactionPaste(
        blockE(
          "Apr 12, 2026",
          "JANE DOE",
          "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
          "$3.23",
        ),
      );
      expect(row.description).toBe("WAREHOUSE CLUB #1234 SPRINGFIELD XX");
      expect(row.amount).toBe(3.23);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse a transaction with an optional promo line", () => {
      const [row] = parseTransactionPaste(
        blockE(
          "Apr 12, 2026",
          "JANE DOE",
          "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
          "$122.84",
          "$5,678.90",
          "Eligible for Citi® Flex Pay",
        ),
      );
      expect(row.description).toBe("WAREHOUSE CLUB #1234 SPRINGFIELD XX");
      expect(row.amount).toBe(122.84);
      expect(row.parseErrors).toHaveLength(0);
    });

    it('should parse the date from "MMM DD, YYYY" format', () => {
      const [row] = parseTransactionPaste(
        blockE(
          "Apr 12, 2026",
          "JANE DOE",
          "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
          "$3.23",
        ),
      );
      expect(row.date).toBeInstanceOf(Date);
      expect(row.date!.getFullYear()).toBe(2026);
      expect(row.date!.getMonth()).toBe(3); // April (0-indexed)
      expect(row.date!.getDate()).toBe(12);
    });

    it('should parse single-digit days ("Apr 7, 2026")', () => {
      const [row] = parseTransactionPaste(
        blockE("Apr 07, 2026", "JANE DOE", "SOME MERCHANT", "$15.98"),
      );
      expect(row.date!.getDate()).toBe(7);
    });

    it("should skip the cardholder name line", () => {
      const [row] = parseTransactionPaste(
        blockE(
          "Apr 12, 2026",
          "JANE DOE",
          "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
          "$3.23",
        ),
      );
      expect(row.description).not.toContain("JANE");
      expect(row.description).toBe("WAREHOUSE CLUB #1234 SPRINGFIELD XX");
    });

    it("should skip optional promo text and still find the amount", () => {
      const raw = [
        "Apr 12, 2026",
        "JANE DOE",
        "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
        "Eligible for Citi® Flex Pay",
        "$122.84",
        "$5,678.90",
      ].join("\n");
      const [row] = parseTransactionPaste(raw);
      expect(row.amount).toBe(122.84);
      expect(row.description).toBe("WAREHOUSE CLUB #1234 SPRINGFIELD XX");
    });

    it("should take the first dollar amount and ignore the running balance", () => {
      const [row] = parseTransactionPaste(
        blockE(
          "Apr 12, 2026",
          "JANE DOE",
          "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
          "$122.84",
          "$5,678.90",
        ),
      );
      expect(row.amount).toBe(122.84);
      expect(row.amount).not.toBe(5678.9);
    });

    it("should not be confused by a # in the description", () => {
      const [row] = parseTransactionPaste(
        blockE(
          "Apr 12, 2026",
          "JANE DOE",
          "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
          "$3.23",
        ),
      );
      expect(row.description).toContain("#1234");
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse multiple consecutive blocks", () => {
      const raw = [
        blockE(
          "Apr 12, 2026",
          "JANE DOE",
          "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
          "$122.84",
          "$5,678.90",
          "Eligible for Citi® Flex Pay",
        ),
        blockE(
          "Apr 12, 2026",
          "JANE DOE",
          "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
          "$3.23",
          "$5,555.06",
        ),
        blockE(
          "Apr 07, 2026",
          "JANE DOE",
          "7890 PARKWAY AVE CENTERVILLE XX",
          "$15.98",
          "$5,551.83",
        ),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(3);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows[0]).toMatchObject({
        description: "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
        amount: 122.84,
      });
      expect(rows[1]).toMatchObject({
        description: "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
        amount: 3.23,
      });
      expect(rows[2]).toMatchObject({
        description: "7890 PARKWAY AVE CENTERVILLE XX",
        amount: 15.98,
      });
    });

    it('should not confuse Format E ("Apr 12, 2026") with Format C ("Apr 16")', () => {
      const raw = [
        blockE(
          "Apr 12, 2026",
          "JANE DOE",
          "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
          "$3.23",
        ),
        blockC("Apr 16", "FOOD MART", "$1.89", "JD", false),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
        amount: 3.23,
      });
      expect(rows[0].date!.getFullYear()).toBe(2026);
      expect(rows[1]).toMatchObject({ description: "FOOD MART", amount: 1.89 });
    });

    it("should parse the real-world 3-row Format E sample", () => {
      const raw = `Apr 12, 2026
JANE DOE
WAREHOUSE CLUB #1234 SPRINGFIELD XX
Eligible for Citi® Flex Pay
$122.84
$5,678.90
Apr 12, 2026
JANE DOE
WAREHOUSE CLUB #1234 SPRINGFIELD XX
$3.23
$5,555.06
Apr 07, 2026
JANE DOE
7890 PARKWAY AVE CENTERVILLE XX
$15.98
$5,551.83`;

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(3);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));

      expect(rows[0]).toMatchObject({
        description: "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
        amount: 122.84,
      });
      expect(rows[1]).toMatchObject({
        description: "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
        amount: 3.23,
      });
      expect(rows[2]).toMatchObject({
        description: "7890 PARKWAY AVE CENTERVILLE XX",
        amount: 15.98,
      });

      expect(rows[0].date!.getFullYear()).toBe(2026);
      expect(rows[0].date!.getMonth()).toBe(3); // April
      expect(rows[0].date!.getDate()).toBe(12);
      expect(rows[2].date!.getDate()).toBe(7);
    });

    it("should parse a Citi sample where description precedes the cardholder line", () => {
      const raw = `Apr 12, 2026
FUEL STOP #0372 RIVERTON TX
JANE DOE
$60.29
Apr 13, 2026
WAREHOUSE CLUB #1234 LAKEVIEW FL
Eligible for Citi® Flex Pay
JANE DOE
$226.11
$2,240.14
Apr 14, 2026
FUEL STOP #0480 CEDARVILLE NV
JOHN SMITH
$52.31
$2,014.03
Apr 14, 2026
SUNSHINE CAR RENTAL METROPOLIS AZ
Eligible for Citi® Flex Pay
JANE DOE
$748.49
$1,961.72
Apr 15, 2026
FUEL STOP #0480 CEDARVILLE NV
JANE DOE
$30.06
$1,213.23`;

      const rows = parseTransactionPaste(raw, "credit");
      expect(rows).toHaveLength(5);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));

      expect(rows[0]).toMatchObject({
        description: "FUEL STOP #0372 RIVERTON",
        cardholder: "Jane",
        amount: 60.29,
      });
      expect(rows[1]).toMatchObject({
        description: "WAREHOUSE CLUB #1234 LAKEVIEW",
        cardholder: "Jane",
        amount: 226.11,
      });
      expect(rows[2]).toMatchObject({
        description: "FUEL STOP #0480 CEDARVILLE",
        cardholder: "John",
        amount: 52.31,
      });
      expect(rows[3]).toMatchObject({
        description: "SUNSHINE CAR RENTAL METROPOLIS",
        cardholder: "Jane",
        amount: 748.49,
      });
      expect(rows[4]).toMatchObject({
        description: "FUEL STOP #0480 CEDARVILLE",
        cardholder: "Jane",
        amount: 30.06,
      });
    });

    it("should skip Citi 'undefined' artifacts and 'Citi® Flex Pay Eligible' promo lines", () => {
      const raw = `Posted Total
Posted Total
$944.53
Oct 21, 2026
ERACTOLL 58Q1JV TOLLPASSCUSTOMN
JANE DOE
$13.53
$1,457.06
Oct 19, 2026
undefined
Costco

Citi® Flex Pay Eligible
JANE DOE
$123.19
$1,443.53
Oct 19, 2026
undefined
Costco Gas
JANE DOE
$61.27
$1,320.34
Oct 16, 2026
undefined
JOE'S Market
JOHN SMITH
$51.12
$1,256.92
Oct 09, 2026
Love's Travel Stops
JOHN SMITH
$45.50
$721.86
Oct 07, 2026
undefined
Holiday Inn

Citi® Flex Pay Eligible
JANE DOE
$117.34
$655.44`;

      const rows = parseTransactionPaste(raw, "credit");
      expect(rows).toHaveLength(6);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows.map((r) => [r.description, r.cardholder, r.amount])).toEqual([
        ["ERACTOLL 58Q1JV TOLLPASSCUSTOMN", "Jane", 13.53],
        ["Costco", "Jane", 123.19],
        ["Costco Gas", "Jane", 61.27],
        ["JOE'S Market", "John", 51.12],
        ["Love's Travel Stops", "John", 45.5],
        ["Holiday Inn", "Jane", 117.34],
      ]);
    });
  });

  // ── Format F ─────────────────────────────────────────────────────────────

  describe("Format Q — WEX HSA account activity table", () => {
    const header =
      "    Processed Date    Description    Method    Contribution (Deposit)    Distribution (Withdrawal)    Actual Cash Balance";
    const spaced = [
      header,
      "Show details for $50.00 10/31/2026 Employer Contribution processed on 11/01/2026    ",
      "11/01/2026    10/31/2026 Employer Contribution    EFT    $50.00        $600.00",
      "Show details for $200.00 10/31/2026 Payroll Deduction processed on 11/01/2026    ",
      "11/01/2026    10/31/2026 Payroll Deduction    EFT    $200.00        $550.00",
      "Show details for $0.05 Interest processed on 10/31/2026    ",
      "10/31/2026    Interest    None    $0.05        $350.00",
    ].join("\n");

    it("moves the period date and method out of the description into notes", () => {
      const rows = parseTransactionPaste(spaced);
      expect(rows).toHaveLength(3);
      expect(rows.map((r) => r.description)).toEqual([
        "Employer Contribution",
        "Payroll Deduction",
        "Interest",
      ]);
      expect(rows.map((r) => r.notes)).toEqual([
        "10/31/2026 EFT",
        "10/31/2026 EFT",
        "",
      ]);
      expect(rows.map((r) => r.amount)).toEqual([50, 200, 0.05]);
      rows.forEach((r) => expect(r.parseErrors).toEqual([]));
    });

    it("uses the processed date", () => {
      const [row] = parseTransactionPaste(spaced);
      expect(row.date).toEqual(new Date(2026, 10, 1));
    });

    it("marks contributions as income/paycheck and interest as banking", () => {
      const rows = parseTransactionPaste(spaced);
      expect(rows[0].typeHint).toBe("income");
      expect(rows[0].categoryHint).toBe("paycheck");
      expect(rows[1].typeHint).toBe("income");
      expect(rows[1].categoryHint).toBe("paycheck");
      expect(rows[2].typeHint).toBe("income");
      expect(rows[2].categoryHint).toBe("banking");
    });

    it("reads tab-separated columns and signs distributions negative", () => {
      const raw = [
        "Show details for $25.00 Pharmacy processed on 11/05/2026\t",
        "11/05/2026\tPharmacy\tDebit Card\t\t$25.00\t$325.00",
        "Show details for $10.00 10/31/2026 Employer Contribution processed on 11/01/2026\t",
        "11/01/2026\t10/31/2026 Employer Contribution\tEFT\t$10.00\t\t$350.00",
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "Pharmacy",
        notes: "Debit Card",
        amount: -25,
      });
      expect(rows[0].typeHint).toBeUndefined();
      expect(rows[1]).toMatchObject({
        description: "Employer Contribution",
        notes: "10/31/2026 EFT",
        amount: 10,
        typeHint: "income",
      });
    });

    it("leaves non-WEX two-date rows to Format B", () => {
      const rows = parseTransactionPaste(
        "11/01/2026    11/01/2026    STORE NAME\n#REF\n$5.00    $100.00",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].description).toBe("STORE NAME");
      expect(rows[0].typeHint).toBeUndefined();
    });
  });

  describe("Format O — Capital One checking (month and day on separate lines)", () => {
    const blockO = (
      month: string,
      day: string,
      desc: string,
      type: string,
      amount: string,
      balance: string,
    ) => `${month}\n${day}\n\n${desc}\n${type}\n${amount}\n${balance}`;

    const raw = [
      blockO(
        "Dec",
        "01",
        "PAYPAL to JANE DOE",
        "Transfer",
        "-$48.00",
        "$58.78",
      ),
      blockO(
        "Dec",
        "01",
        "PAYPAL from JANE DOE",
        "Transfer",
        "+$8.77",
        "$106.78",
      ),
      blockO(
        "Nov",
        "30",
        "Monthly Interest Paid",
        "Interest",
        "+$0.01",
        "$98.01",
      ),
      blockO("Nov", "30", "VENMO", "Transfer", "+$73.00", "$123.00"),
      blockO("Nov", "27", "SAMPLE CU", "Transfer", "-$136.68", "$50.00"),
    ].join("\n");

    it("should emit one row per block and ignore the running balance", () => {
      const rows = parseTransactionPaste(raw, "checking");
      expect(rows.map((r) => r.amount)).toEqual([-48, 8.77, 0.01, 73, -136.68]);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should combine the month and day lines into the date", () => {
      const [first, , interest] = parseTransactionPaste(raw, "checking");
      expect(first.date!.getMonth()).toBe(11);
      expect(first.date!.getDate()).toBe(1);
      expect(interest.date!.getMonth()).toBe(10);
      expect(interest.date!.getDate()).toBe(30);
    });

    it("should split '<NAME> to/from <PERSON>' into description and notes", () => {
      const [to, from, interest, venmo] = parseTransactionPaste(
        raw,
        "checking",
      );
      expect(to).toMatchObject({ description: "PAYPAL", notes: "to JANE DOE" });
      expect(from).toMatchObject({
        description: "PAYPAL",
        notes: "from JANE DOE",
      });
      expect(interest).toMatchObject({
        description: "Monthly Interest Paid",
        notes: "",
      });
      expect(venmo).toMatchObject({ description: "VENMO", notes: "" });
    });

    it("should map the type column to type and category hints", () => {
      const [to, , interest] = parseTransactionPaste(raw, "checking");
      expect(to.typeHint).toBe("transfer");
      expect(to.categoryHint).toBeUndefined();
      expect(interest.typeHint).toBe("income");
      expect(interest.categoryHint).toBe("banking");
    });

    describe("guardrail — a month-name description is not a Format O header", () => {
      it("keeps a Format C row whose description is exactly 'May'", () => {
        const rows = parseTransactionPaste("Apr 16\nMay\n\nJD\n$1.89");
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ description: "May", amount: 1.89 });
        expect(rows[0].parseErrors).toHaveLength(0);
      });

      it("keeps a US Bank (Format L) row whose description is exactly 'May'", () => {
        const rows = parseTransactionPaste("08/28/2026\n\nMay\n$59.97\nPosted");
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ description: "May", amount: 59.97 });
      });

      it("keeps a Capital One row whose description is a month name", () => {
        const rows = parseTransactionPaste(
          "Dec\n01\n\nMay\nTransfer\n-$1.00\n$2.00",
          "checking",
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ description: "May", amount: -1 });
      });

      it("does not treat 'May' + a day number + an unsigned amount as a Capital One header", () => {
        // Citi (Format E): date, description "May", a line "5", then an unsigned amount.
        const rows = parseTransactionPaste("Apr 12, 2026\nMay\n5\n$1.89");
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ description: "May", amount: 1.89 });
      });

      it("Format C skips a stray number line and takes the real $ amount", () => {
        const rows = parseTransactionPaste("Apr 16\nMay\n5\n$1.89");
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ description: "May", amount: 1.89 });
        expect(rows[0].parseErrors).toHaveLength(0);
      });

      it("Format C still accepts a bare amount with cents", () => {
        const [row] = parseTransactionPaste("Apr 16\nALDI\n\nJD\n1.89");
        expect(row).toMatchObject({ description: "ALDI", amount: 1.89 });
      });

      it("rejects a signed amount that is not followed by a running balance", () => {
        expect(
          parseTransactionPaste(
            "Dec\n01\n\nVENMO\nTransfer\n+$1.00\nSOMETHING ELSE",
            "checking",
          ),
        ).toEqual([]);
      });

      it("accepts a final Capital One block copied without its balance", () => {
        const rows = parseTransactionPaste(
          "Dec\n01\n\nVENMO\nTransfer\n+$1.00",
          "checking",
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ description: "VENMO", amount: 1 });
      });

      it("rejects an impossible day number", () => {
        expect(
          parseTransactionPaste(
            "Dec\n45\n\nVENMO\nTransfer\n+$1.00",
            "checking",
          ),
        ).toEqual([]);
      });

      it("rejects a month + day with no signed amount nearby", () => {
        expect(
          parseTransactionPaste(
            "Dec\n01\n\nA\nB\nC\nD\nE\nF\nG\n+$1.00",
            "checking",
          ),
        ).toEqual([]);
      });

      it("does not split an all-caps merchant containing TO/FROM", () => {
        const [row] = parseTransactionPaste(
          "Dec\n01\n\nBACK TO SCHOOL STORE\nDebit\n-$12.00\n$40.00",
          "checking",
        );
        expect(row).toMatchObject({
          description: "BACK TO SCHOOL STORE",
          notes: "",
          amount: -12,
        });
      });

      it("still splits back-to-back Capital One blocks", () => {
        const rows = parseTransactionPaste(
          "Dec\n01\n\nVENMO\nTransfer\n+$1.00\n$2.00\nNov\n30\n\nVENMO\nTransfer\n+$3.00\n$1.00",
          "checking",
        );
        expect(rows.map((r) => r.amount)).toEqual([1, 3]);
      });
    });

    it("should ignore a bare month line that is not followed by a day", () => {
      expect(parseTransactionPaste("Dec\nPAYPAL\n-$1.00", "checking")).toEqual(
        [],
      );
    });
  });

  describe("Wells Fargo bare 'TRANSFER FROM' wording", () => {
    it("should normalize it to ONLINE TRANSFER and move the rest to notes", () => {
      const [row] = parseTransactionPaste(
        "11/30/26    TRANSFER FROM DOE J REF #AB1234CDEF SAMPLE SAVINGS CAR INSURANCE    $50.00",
        "checking",
      );
      expect(row.description).toBe("ONLINE TRANSFER");
      expect(row.notes).toBe(
        "FROM DOE J REF #AB1234CDEF SAMPLE SAVINGS CAR INSURANCE",
      );
      expect(row.amount).toBe(50);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should not treat a description merely starting with TRANSFER as a bank transfer", () => {
      const [row] = parseTransactionPaste(
        "11/30/26    TRANSFERWISE PAYMENT    $5.00",
        "checking",
      );
      expect(row.description).toBe("TRANSFERWISE PAYMENT");
      expect(row.notes).toBe("");
    });
  });

  describe("Format F — labeled row header with inline amount", () => {
    it("should parse a single transaction with inline amount", () => {
      const [row] = parseTransactionPaste(
        blockF(
          2,
          "04/27/26",
          "ONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX",
          "$26.78",
        ),
      );
      expect(row.description).toBe("ONLINE TRANSFER");
      expect(row.notes).toBe("FROM SAVINGS REF #XXXXXXXXXX");
      expect(row.amount).toBe(26.78);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse the date correctly", () => {
      const [row] = parseTransactionPaste(
        blockF(
          2,
          "04/27/26",
          "ONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX",
          "$26.78",
        ),
      );
      expect(row.date).toBeInstanceOf(Date);
      expect(row.date!.getFullYear()).toBe(2026);
      expect(row.date!.getMonth()).toBe(3); // April
      expect(row.date!.getDate()).toBe(27);
    });

    it("should parse multiple consecutive Format F blocks", () => {
      const raw = [
        blockF(
          2,
          "04/27/26",
          "ONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX",
          "$26.78",
        ),
        blockF(
          3,
          "04/27/26",
          "ONLINE TRANSFER FROM CHECKING REF #YYYYYYYYYY",
          "$20.09",
        ),
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM SAVINGS REF #XXXXXXXXXX",
        amount: 26.78,
      });
      expect(rows[1]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM CHECKING REF #YYYYYYYYYY",
        amount: 20.09,
      });
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should parse inline amount when separated by a single tab", () => {
      const raw = `Transaction Details for Row 2\t04/27/26\tONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX\t$26.78`;
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("ONLINE TRANSFER");
      expect(row.notes).toBe("FROM SAVINGS REF #XXXXXXXXXX");
      expect(row.amount).toBe(26.78);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should not confuse Format F (inline $) with Format A (follow-on $ line)", () => {
      const raw = [
        blockF(1, "04/27/26", "INLINE AMOUNT TRANSFER", "$26.78"),
        blockA(2, "04/27/26", "FOLLOW ON AMOUNT", "#...9999", "$60.21"),
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "INLINE AMOUNT TRANSFER",
        amount: 26.78,
      });
      expect(rows[1]).toMatchObject({
        description: "FOLLOW ON AMOUNT",
        amount: 60.21,
      });
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should parse the Wells Fargo 'Expand RowN' header variant", () => {
      const raw = [
        "Posted Transactions",
        "￼",
        "Expand Row1    11/13/26    ONLINE TRANSFER FROM DOE J REF #AB1234CDEF SAMPLE SAVINGS UTILITY FOR 11/13    $1.00    ",
        "Expand Row2\t11/12/26\tCOFFEE SHOP\t$4.50",
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM DOE J REF #AB1234CDEF SAMPLE SAVINGS UTILITY FOR 11/13",
        amount: 1.0,
      });
      expect(rows[0].date?.getFullYear()).toBe(2026);
      expect(rows[0].date?.getMonth()).toBe(10);
      expect(rows[0].date?.getDate()).toBe(13);
      expect(rows[1]).toMatchObject({
        description: "COFFEE SHOP",
        amount: 4.5,
      });
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });
  });

  // ── Format G ─────────────────────────────────────────────────────────────

  describe("Format G — single-date single-line debit", () => {
    it("should parse a single transaction", () => {
      const [row] = parseTransactionPaste(
        blockG(
          "04/24/26",
          "ONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A",
          "$21.76",
        ),
      );
      expect(row.description).toBe("ONLINE TRANSFER");
      expect(row.notes).toBe(
        "FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A",
      );
      expect(row.amount).toBe(21.76);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse the date correctly", () => {
      const [row] = parseTransactionPaste(
        blockG("04/24/26", "BANK REWARDS CREDIT", "$164.16"),
      );
      expect(row.date).toBeInstanceOf(Date);
      expect(row.date!.getFullYear()).toBe(2026);
      expect(row.date!.getMonth()).toBe(3); // April
      expect(row.date!.getDate()).toBe(24);
    });

    it("should parse multiple consecutive Format G blocks", () => {
      const raw = [
        blockG(
          "04/24/26",
          "ONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A",
          "$21.76",
        ),
        blockG(
          "04/24/26",
          "ONLINE TRANSFER FROM CHECKING REF #YYYYYYYYYY WAY2SAVE SAVINGS STORE B",
          "$10.88",
        ),
        blockG("04/21/26", "BANK REWARDS CREDIT", "$164.16"),
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(3);
      expect(rows[0]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A",
        amount: 21.76,
      });
      expect(rows[1]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM CHECKING REF #YYYYYYYYYY WAY2SAVE SAVINGS STORE B",
        amount: 10.88,
      });
      expect(rows[2]).toMatchObject({
        description: "BANK REWARDS CREDIT",
        amount: 164.16,
      });
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should parse amount when separated by a single tab", () => {
      const raw = `04/24/26\tONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A\t$21.76`;
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("ONLINE TRANSFER");
      expect(row.notes).toBe(
        "FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A",
      );
      expect(row.amount).toBe(21.76);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should ignore trailing text after the amount", () => {
      const raw =
        "04/21/26    BANK REWARDS CREDIT    $164.16     here is some example text.";
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("BANK REWARDS CREDIT");
      expect(row.amount).toBe(164.16);
      expect(row.parseErrors).toHaveLength(0);
    });

    it('should ignore a "Posted Transactions" section header between blocks', () => {
      const raw = [
        "Posted Transactions",
        blockG(
          "04/24/26",
          "ONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A",
          "$21.76",
        ),
        blockG("04/21/26", "BANK REWARDS CREDIT", "$164.16"),
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should parse a debit account sample with inline-amount and single-line rows", () => {
      const raw = `Transaction Details for Row 2    04/27/26    ONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX    $26.78
Transaction Details for Row 3    04/27/26    ONLINE TRANSFER FROM CHECKING REF #YYYYYYYYYY    $20.09
Posted Transactions
04/24/26    ONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A    $21.76
04/24/26    ONLINE TRANSFER FROM CHECKING REF #YYYYYYYYYY WAY2SAVE SAVINGS STORE B    $10.88
04/21/26    BANK REWARDS CREDIT    $164.16`;
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(5);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows[0]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM SAVINGS REF #XXXXXXXXXX",
        amount: 26.78,
      });
      expect(rows[1]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM CHECKING REF #YYYYYYYYYY",
        amount: 20.09,
      });
      expect(rows[2]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A",
        amount: 21.76,
      });
      expect(rows[3]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM CHECKING REF #YYYYYYYYYY WAY2SAVE SAVINGS STORE B",
        amount: 10.88,
      });
      expect(rows[4]).toMatchObject({
        description: "BANK REWARDS CREDIT",
        amount: 164.16,
      });
      expect(rows[0].date!.getMonth()).toBe(3); // April
      expect(rows[0].date!.getDate()).toBe(27);
      expect(rows[4].date!.getDate()).toBe(21);
    });

    it("should not confuse Format G with Format B (double-date)", () => {
      const raw = [
        blockG("04/24/26", "SINGLE DATE MERCHANT", "$21.76"),
        blockB(
          "04/13/26",
          "DOUBLE DATE MERCHANT",
          "#REF",
          "$50.00    $12,345.67",
        ),
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "SINGLE DATE MERCHANT",
        amount: 21.76,
      });
      expect(rows[1]).toMatchObject({
        description: "DOUBLE DATE MERCHANT",
        amount: 50,
      });
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should parse Wells Fargo style: date+desc header, card suffix, amount on follow-on lines", () => {
      const raw = `6/12/26    REGIONAL HOSP CAFETERIA\n#...9999\n$9.60\nTransaction Details for Row 3    06/12/26    JOE'S MARKET #8\n#...9999\n$11.86`;
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "REGIONAL HOSP CAFETERIA",
        amount: 9.6,
      });
      expect(rows[0].parseErrors).toHaveLength(0);
      expect(rows[1]).toMatchObject({
        description: "JOE'S MARKET #8",
        amount: 11.86,
      });
      expect(rows[1].parseErrors).toHaveLength(0);
    });

    it("should flag a row when no amount is found", () => {
      const raw = "04/24/26    BANK REWARDS CREDIT";
      const [row] = parseTransactionPaste(raw);
      expect(row.amount).toBeNull();
      expect(
        row.parseErrors.some((e) => e.toLowerCase().includes("amount")),
      ).toBe(true);
    });

    it.each([
      ["inline amount", "eDeposit in Branch", "    $100.00    $2,000.00"],
      ["follow-on amount", "eDeposit in Branch", "\n$100.00"],
      ["Branch/Store wording", "EDEPOSIT IN BRANCH/STORE", "    $100.00"],
    ])(
      "should shorten a Wells Fargo branch eDeposit (%s)",
      (_label, prefix, tail) => {
        const detail =
          "12/31/26 04:48:45 PM 100 MAIN ST NW SPRINGFIELD MN 1234";
        const rows = parseTransactionPaste(
          `12/31/26    ${prefix} ${detail}${tail}`,
          "debit",
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
          date: new Date(2026, 11, 31),
          description: "eDeposit in Branch",
          notes: detail,
          amount: 100,
          typeHint: "income",
          parseErrors: [],
        });
      },
    );

    it("should move Wells Fargo ACH reference IDs and payee name into notes", () => {
      const raw = [
        "Posted Transactions",
        "11/10/26    ACME TRAVEL, INC 0-1234567A A1B2C3D4E5F6789 JOHN DOE    $1,234.56    ",
        "11/06/26    SAMPLE HEALTH SY PAYROLL 261106 261106000000 JANE DOE    $2,000.00    ",
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "ACME TRAVEL, INC",
        notes: "0-1234567A A1B2C3D4E5F6789 JOHN DOE",
        amount: 1234.56,
      });
      expect(rows[1]).toMatchObject({
        description: "SAMPLE HEALTH SY PAYROLL",
        notes: "261106 261106000000 JANE DOE",
        amount: 2000,
      });
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it.each([
      [
        "Expand Row header",
        "Expand Row1    11/24/26    ACME TRAVEL, INC 0-AB12CD34 1A2B3C4D5E6F7A8 JOHN DOE    $1,052.25",
      ],
      [
        "Transaction Details header",
        "Transaction Details for Row 1    11/24/26    ACME TRAVEL, INC 0-AB12CD34 1A2B3C4D5E6F7A8 JOHN DOE\n$1,052.25",
      ],
      [
        "two-date header",
        "11/24/26    11/24/26    ACME TRAVEL, INC 0-AB12CD34 1A2B3C4D5E6F7A8 JOHN DOE\n$1,052.25",
      ],
      [
        "tab-separated deposit column",
        "Posted Transactions\n11/24/26\tACME TRAVEL, INC 0-AB12CD34 1A2B3C4D5E6F7A8 JOHN DOE\t$1,052.25\t",
      ],
    ])("should move ACH IDs into notes for %s layout", (_label, raw) => {
      const [row] = parseTransactionPaste(raw);
      expect(row).toMatchObject({
        description: "ACME TRAVEL, INC",
        notes: "0-AB12CD34 1A2B3C4D5E6F7A8 JOHN DOE",
        amount: 1052.25,
      });
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should not split a description containing only a single store number", () => {
      const [row] = parseTransactionPaste(
        "11/10/26    BRAKES PLUS 112233 SPRINGFIELD    $41.03",
      );
      expect(row).toMatchObject({
        description: "BRAKES PLUS 112233 SPRINGFIELD",
        notes: "",
      });
    });

    it('should trim "ATM WITHDRAWAL" descriptions and move the rest to notes', () => {
      const [row] = parseTransactionPaste(
        "11/09/26    ATM WITHDRAWAL AUTHORIZED ON 11/07 100 Main St Springfield IL 0000123 ATM ID 0000X CARD 0000        $100.00",
      );
      expect(row).toMatchObject({
        description: "ATM WITHDRAWAL",
        notes:
          "AUTHORIZED ON 11/07 100 Main St Springfield IL 0000123 ATM ID 0000X CARD 0000",
        amount: 100,
      });
    });
  });

  // ── Format H ─────────────────────────────────────────────────────────────

  describe("Format H — Target pending transaction", () => {
    it("should parse a pending Sale transaction", () => {
      const [row] = parseTransactionPaste(
        blockH("04-27-2026", "TGT.COM 912003433044748", "$54.97"),
      );
      expect(row.description).toBe("TGT.COM 912003433044748");
      expect(row.amount).toBe(54.97);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse the date from the parenthesised MM-DD-YYYY", () => {
      const [row] = parseTransactionPaste(
        blockH("04-27-2026", "TGT.COM 912003433044748", "$54.97"),
      );
      expect(row.date).toBeInstanceOf(Date);
      expect(row.date!.getFullYear()).toBe(2026);
      expect(row.date!.getMonth()).toBe(3); // April (0-indexed)
      expect(row.date!.getDate()).toBe(27);
    });

    it("should parse a pending transaction without a card suffix", () => {
      const [row] = parseTransactionPaste(
        blockH("04-27-2026", "TGT PLUS 912003433044749", "$86.67"),
      );
      expect(row.description).toBe("TGT PLUS 912003433044749");
      expect(row.amount).toBe(86.67);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse multiple consecutive Format H blocks", () => {
      const raw = [
        blockH("04-27-2026", "TGT.COM 912003433044748", "$54.97"),
        blockH("04-27-2026", "TGT PLUS 912003433044749", "$86.67"),
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "TGT.COM 912003433044748",
        amount: 54.97,
      });
      expect(rows[1]).toMatchObject({
        description: "TGT PLUS 912003433044749",
        amount: 86.67,
      });
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should parse Format H mixed with Format D in the same paste", () => {
      const raw = `Pending (04-27-2026)     TGT.COM 912003433044748    Sale        $54.97
Pending (04-27-2026)     TGT PLUS 912003433044749    Sale        $86.67
04-24-2026

E-PAYMENT - THANK YOU * MN    Payment        -$348.00
04-08-2026

TARGET 1234 PINE HOLLOW MN    Sale    **0000    $59.83`;

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(4);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows[0]).toMatchObject({
        description: "TGT.COM 912003433044748",
        amount: 54.97,
      });
      expect(rows[1]).toMatchObject({
        description: "TGT PLUS 912003433044749",
        amount: 86.67,
      });
      expect(rows[2]).toMatchObject({
        description: "E-PAYMENT - THANK YOU *",
        amount: -348.0,
      });
      expect(rows[3]).toMatchObject({
        description: "Target 1234 Pine Hollow",
        amount: 59.83,
      });
      expect(rows[0].date!.getDate()).toBe(27);
      expect(rows[2].date!.getDate()).toBe(24);
      expect(rows[3].date!.getDate()).toBe(8);
    });

    it("should ignore the table header line from Target.com", () => {
      const raw = `Date Sort    Description    Type Sort    Card    Amount Sort
Pending (04-27-2026)     TGT.COM 912003433044748    Sale        $54.97`;
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(1);
      expect(rows[0].description).toBe("TGT.COM 912003433044748");
    });

    it("should normalize store-number/terminal Target descriptions to a clean merchant name", () => {
      const raw = `Date Sort    Description    Type Sort    Card    Amount Sort
Pending (07-10-2026)     TARGET 1234 000 0000    Sale        $47.50
07-03-2026

TARGET 5678 BROOKSIDE MN    Sale    **0000    $28.50
07-01-2026

TARGET 1234 PINE HOLLOW MN    Sale    **1111    $30.99`;

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(3);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows[0]).toMatchObject({
        description: "Target 1234",
        amount: 47.5,
      });
      expect(rows[1]).toMatchObject({
        description: "Target 5678 Brookside",
        amount: 28.5,
      });
      expect(rows[2]).toMatchObject({
        description: "Target 1234 Pine Hollow",
        amount: 30.99,
      });
      expect(rows[0].date!.getDate()).toBe(10);
      expect(rows[1].date!.getDate()).toBe(3);
      expect(rows[2].date!.getDate()).toBe(1);
    });

    it('should normalize online Target.com purchases to "Target.com"', () => {
      const [row] = parseTransactionPaste(
        blockD(
          "03-09-2026",
          "TARGET.COM 800-591- CREDIT",
          "-$2.25",
          "Return",
          "",
        ),
      );
      expect(row.description).toBe("Target.com");
      expect(row.amount).toBe(-2.25);
    });
  });

  // ── Format I ─────────────────────────────────────────────────────────────

  /** Format I block: "Weekday, Mon DD -" date, ACH description, Amount/Balance lines, arrow_drop_down. */
  function blockI(
    weekday: string,
    monthDay: string,
    desc: string,
    amount: string,
    balance = "$1,000.00",
  ): string {
    return `${weekday}, ${monthDay} -\n${desc}\n, Amount:${amount}\n, Balance:${balance}\narrow_drop_down`;
  }

  describe("Format I — weekday+date section header with ACH deposit lines", () => {
    it("should parse a single Format I block", () => {
      const raw = blockI(
        "Tuesday",
        "Apr 28",
        "Deposit ACH PAYCO TYPE: PAYROLL ID: 9000000013 CO: ACME CORPORATION Entry Class Code: PPD ACH Trace Number: 021000000000084",
        "$1,009.16",
      );
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("ACME CORPORATION");
      expect(row.amount).toBe(1009.16);
      expect(row.parseErrors).toHaveLength(0);
      expect(row.date!.getMonth()).toBe(3); // April = 3
      expect(row.date!.getDate()).toBe(28);
    });

    it("should parse multiple consecutive Format I blocks", () => {
      const raw = [
        blockI(
          "Tuesday",
          "Apr 28",
          "Deposit ACH PAYCO TYPE: PAYROLL ID: 9000000013 CO: ACME CORPORATION Entry Class Code: PPD ACH Trace Number: 021000000000084",
          "$1,009.16",
        ),
        blockI(
          "Tuesday",
          "Apr 28",
          "Deposit ACH PAYCO TYPE: PAYROLL ID: 9000000013 CO: ACME CORPORATION Entry Class Code: PPD ACH Trace Number: 021000000000085",
          "$54.91",
        ),
        blockI(
          "Tuesday",
          "Apr 28",
          "Deposit ACH PAYCO TYPE: PAYROLL ID: 9000000013 CO: ACME CORPORATION Entry Class Code: PPD ACH Trace Number: 021000000000086",
          "$125.00",
        ),
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(3);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows[0]).toMatchObject({
        description: "ACME CORPORATION",
        amount: 1009.16,
      });
      expect(rows[1]).toMatchObject({
        description: "ACME CORPORATION",
        amount: 54.91,
      });
      expect(rows[2]).toMatchObject({
        description: "ACME CORPORATION",
        amount: 125.0,
      });
    });

    it("should fall back to full description when no CO: field is present", () => {
      const raw = blockI(
        "Monday",
        "Mar 10",
        "Deposit Wire Transfer ACME CORP",
        "$500.00",
      );
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("Deposit Wire Transfer ACME CORP");
      expect(row.amount).toBe(500);
    });

    describe("BCU variant — day-group heading and icon artifact", () => {
      const achDesc = (trace: string) =>
        `Deposit ACH PAYCO TYPE: PAYROLL ID: 9000000013 CO: ACME CORPORATION Entry Class Code: PPD ACH Trace Number: ${trace}`;
      /** BCU block: header, lone "d" icon line, description, amount, balance, toggle. */
      const blockBcu = (trace: string, amount: string, balance: string) =>
        `Sunday, Nov 29 -\nd\n${achDesc(trace)}\n, Amount:${amount}\n, Balance:${balance}\narrow_drop_down`;

      const raw = [
        "",
        "Sunday, Nov 29",
        blockBcu("021000000000101", "$1,000.00", "$1,200.00"),
        blockBcu("021000000000102", "$800.00", "$1,050.00"),
        blockBcu("021000000000103", "$125.00", "$1,175.00"),
      ].join("\n");

      it("should not emit a row for the bare day-group heading", () => {
        expect(parseTransactionPaste(raw, "debit")).toHaveLength(3);
      });

      it("should skip the icon letter and use the CO: company name", () => {
        const rows = parseTransactionPaste(raw, "debit");
        rows.forEach((r) => {
          expect(r.description).toBe("ACME CORPORATION");
          expect(r.parseErrors).toHaveLength(0);
          expect(r.date!.getMonth()).toBe(10); // November
          expect(r.date!.getDate()).toBe(29);
        });
        expect(rows.map((r) => r.amount)).toEqual([1000, 800, 125]);
      });

      it("should hint income for ACH payroll deposits even though the description is shortened", () => {
        const rows = parseTransactionPaste(raw, "debit");
        rows.forEach((r) => expect(r.typeHint).toBe("income"));
      });

      it("should hint the paycheck category for ACH payroll deposits only", () => {
        const [payroll, dividend] = parseTransactionPaste(
          [
            blockBcu("021000000000104", "$10.00", "$20.00"),
            "Sunday, Nov 29 -\nd\nDeposit Dividend\n, Amount:$0.12",
          ].join("\n"),
          "debit",
        );
        expect(payroll.categoryHint).toBe("paycheck");
        expect(dividend.categoryHint).toBe("banking");
      });

      it("should move the compacted ACH remainder (minus the CO: name) into notes", () => {
        const [row] = parseTransactionPaste(
          blockBcu("021000000000105", "$10.00", "$20.00"),
          "debit",
        );
        expect(row.description).toBe("ACME CORPORATION");
        expect(row.notes).toBe(
          "Deposit ACH PAYCO PAYROLL ID: 9000000013 PPD Trace: 021000000000105",
        );
      });

      it("should keep ACH notes within the 100-character server limit for a long payer name", () => {
        // Real-world shape that the server rejected at 111 characters before compaction.
        const [row] = parseTransactionPaste(
          "Sunday, Dec 13\nSunday, Dec 13 -\nd\nDeposit ACH HUMAN SECURITY TYPE: PAYROLL ID: 9111111103 CO: HUMAN SECURITY Entry Class Code: PPD ACH Trace Number: 021000020415813\n, Amount:$4,184.32\n, Balance:$5,000.00\narrow_drop_down\n",
          "debit",
        );
        expect(row.description).toBe("HUMAN SECURITY");
        expect(row.notes).toBe(
          "Deposit ACH HUMAN SECURITY PAYROLL ID: 9111111103 PPD Trace: 021000020415813",
        );
        expect(row.notes.length).toBeLessThanOrEqual(100);
        expect(row.categoryHint).toBe("paycheck");
      });

      it("should shorten a dividend to 'Deposit Dividend' and move the rate detail into notes", () => {
        const dividendBlock = (rate: string, amount: string) =>
          `Monday, Nov 30\nMonday, Nov 30 -\nd\nDeposit Dividend Split Rate Annual Percentage Yield Earned ${rate} from 11/01/26 through 11/30/26\n, Amount:${amount}\n, Balance:$1,000.00\narrow_drop_down\n\n`;
        const rows = parseTransactionPaste(
          dividendBlock("1.23%", "$12.34") +
            dividendBlock("2.34%", "$1,234.56") +
            "arrow_drop_up",
          "savings",
        );
        expect(rows).toHaveLength(2);
        expect(rows[0]).toMatchObject({
          description: "Deposit Dividend",
          notes:
            "Split Rate Annual Percentage Yield Earned 1.23% from 11/01/26 through 11/30/26",
          amount: 12.34,
          typeHint: "income",
          categoryHint: "banking",
          parseErrors: [],
        });
        expect(rows[1]).toMatchObject({
          description: "Deposit Dividend",
          amount: 1234.56,
        });
      });

      it("should hint expense for a withdrawal and income for a plain deposit", () => {
        const [withdrawal, deposit] = parseTransactionPaste(
          [
            "Sunday, Nov 29 -\nd\nWithdrawal ACH UTILCO TYPE: BILL CO: CITY POWER Entry Class Code: PPD ACH Trace Number: 1\n, Amount:-$50.00",
            "Sunday, Nov 29 -\nd\nDeposit Dividend\n, Amount:$0.12",
          ].join("\n"),
          "debit",
        );
        expect(withdrawal).toMatchObject({
          description: "CITY POWER",
          amount: -50,
          typeHint: "expense",
        });
        expect(deposit).toMatchObject({ amount: 0.12, typeHint: "income" });
      });

      it.each([
        ["Deposit Home Banking Transfer", "From Share 12 REF # 10000001"],
        ["Withdrawal Home Banking Transfer", "To Share 12 REF # 10000002"],
      ])(
        "should shorten '%s' and move '%s' into notes",
        (description, notes) => {
          const rows = parseTransactionPaste(
            `Thursday, Dec 31, 2026 -\nd\n${description} ${notes}\n, Amount:$100.00\n, Balance:$1,000.00\narrow_drop_down`,
            "debit",
          );
          expect(rows).toHaveLength(1);
          expect(rows[0]).toMatchObject({
            description,
            notes,
            amount: 100,
            typeHint: "transfer",
            parseErrors: [],
          });
        },
      );

      it("should parse headings that include a year and use that year", () => {
        const rows = parseTransactionPaste(
          "Transactions\n\nsearch\nTuesday, Dec 31, 2024\nTuesday, Dec 31, 2024 -\nd\nDeposit Dividend Split Rate Annual Percentage Yield Earned 1.23% from 12/01/24 through 12/31/24\n, Amount:$12.34\n, Balance:$1,000.00\narrow_drop_down\n",
          "debit",
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
          date: new Date(2024, 11, 31),
          description: "Deposit Dividend",
          amount: 12.34,
          parseErrors: [],
        });
      });

      it("should not treat a heading-only paste as a transaction", () => {
        expect(parseTransactionPaste("Sunday, Nov 29\n", "debit")).toEqual([]);
      });
    });
  });

  // ── Format J ─────────────────────────────────────────────────────────────

  /** Format J block: "MMM DD    STATUS" header, description, cardholder full name, amount. */
  function blockJ(
    monthDay: string,
    status: string,
    desc: string,
    cardholder: string,
    amount: string,
    transactionId = "111122223333444455",
  ): string {
    return `${transactionId}\n${monthDay}    ${status}\n${desc}\n${cardholder}\n${amount}`;
  }

  describe("Format J — Amex-style date+status header with full cardholder name", () => {
    it("should parse a single Format J block", () => {
      const raw = blockJ(
        "May 11",
        "3% Cash Back",
        "ACME GROCERY #8 SPRINGFIELD",
        "Jane A Doe",
        "$46.37",
      );
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("ACME GROCERY #8 SPRINGFIELD");
      expect(row.amount).toBe(46.37);
      expect(row.parseErrors).toHaveLength(0);
      expect(row.date!.getMonth()).toBe(4); // May = 4
      expect(row.date!.getDate()).toBe(11);
    });

    it("should parse multiple consecutive Format J blocks", () => {
      const raw = [
        blockJ(
          "May 11",
          "3% Cash Back",
          "ACME GROCERY #8 SPRINGFIELD",
          "Jane A Doe",
          "$46.37",
        ),
        blockJ(
          "May 10",
          "1% Cash Back",
          "GENERAL STORE 1234 SPRINGFIELD",
          "John Q Smith",
          "$23.99",
        ),
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "ACME GROCERY #8 SPRINGFIELD",
        amount: 46.37,
      });
      expect(rows[1]).toMatchObject({
        description: "GENERAL STORE 1234 SPRINGFIELD",
        amount: 23.99,
      });
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should handle Pending status in Format J", () => {
      const raw = blockJ(
        "May 12",
        "Pending",
        "ONLINE SHOP 987654321",
        "Robert B Jones",
        "$19.99",
      );
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("ONLINE SHOP 987654321");
      expect(row.amount).toBe(19.99);
      expect(row.parseErrors).toHaveLength(0);
    });
  });

  // ── Format N ─────────────────────────────────────────────────────────────

  /**
   * Format N block: Amex website Activity table view — bare "MMM D" date,
   * optional status line, description, "Supplementary card member" anchor,
   * cardholder full name, amount.
   */
  function blockN(
    date: string,
    status: string | null,
    desc: string,
    cardholderFullName: string,
    amount: string,
  ): string {
    const statusLine = status ? `${status}\n` : "";
    return `Select ${desc}, ${date}\n${date}\n${statusLine}${desc}\nSupplementary card member\n${cardholderFullName}\n${amount}`;
  }

  describe("Format N — Amex website Activity table view", () => {
    it("should parse a block with a status line and drop it from the description", () => {
      const [row] = parseTransactionPaste(
        blockN(
          "Aug 25",
          "3% Cash Back",
          "BP#1234567FAIRVIEW BP FAIRVIEW MN",
          "Jane A Doe",
          "$60.66",
        ),
        "credit",
      );
      expect(row.description).toBe("BP#1234567FAIRVIEW BP FAIRVIEW");
      expect(row.amount).toBe(60.66);
      expect(row.cardholder).toBe("Jane");
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse a block with no status line at all", () => {
      const [row] = parseTransactionPaste(
        blockN(
          "Aug 23",
          null,
          "OUTDOOR GEAR #0129 0000041PINE HOLLOW MN",
          "Jane A Doe",
          "$8.21",
        ),
        "credit",
      );
      expect(row.description).toBe("OUTDOOR GEAR #0129 0000041PINE HOLLOW");
      expect(row.amount).toBe(8.21);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should handle a 'Pending' status line", () => {
      const [row] = parseTransactionPaste(
        blockN("Aug 27", "Pending", "TIRES PLUS", "Mark T Sample", "$52.93"),
        "credit",
      );
      expect(row.description).toBe("TIRES PLUS");
      expect(row.amount).toBe(52.93);
      expect(row.cardholder).toBe("Mark");
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should handle a 'Credit' status line and preserve a negative amount", () => {
      const [row] = parseTransactionPaste(
        blockN(
          "Aug 24",
          "Credit",
          "ELECTRONIC PAYMENT RECEIVED-THANK",
          "Alex R Sample",
          "-$253.03",
        ),
        "credit",
      );
      expect(row.description).toBe("ELECTRONIC PAYMENT RECEIVED-THANK");
      expect(row.amount).toBe(-253.03);
      expect(row.cardholder).toBe("Alex");
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse a comma-containing negative amount", () => {
      const [row] = parseTransactionPaste(
        blockN(
          "Aug 21",
          "Credit",
          "ELECTRONIC PAYMENT RECEIVED-THANK",
          "Alex R Sample",
          "-$1,334.00",
        ),
        "credit",
      );
      expect(row.amount).toBe(-1334);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse multiple consecutive Format N blocks, mixing status and no-status rows", () => {
      const raw = [
        blockN("Aug 27", "Pending", "TIRES PLUS", "Mark T Sample", "$52.93"),
        blockN(
          "Aug 25",
          "3% Cash Back",
          "BP#1234567FAIRVIEW BP FAIRVIEW MN",
          "Jane A Doe",
          "$60.66",
        ),
        blockN(
          "Aug 23",
          null,
          "TARGET T-1234 000001PINE HOLLOW MN",
          "Jane A Doe",
          "$5.40",
        ),
      ].join("\n\n");
      const rows = parseTransactionPaste(raw, "credit");
      expect(rows).toHaveLength(3);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows[0]).toMatchObject({
        description: "TIRES PLUS",
        amount: 52.93,
      });
      expect(rows[1]).toMatchObject({
        description: "BP#1234567FAIRVIEW BP FAIRVIEW",
        amount: 60.66,
      });
      expect(rows[2]).toMatchObject({
        description: "Target T1234",
        amount: 5.4,
      });
    });
  });

  // ── Format L ─────────────────────────────────────────────────────────────

  /** Format L block: standalone MM/DD/YYYY date, subtitle, blank, description, domain, amount. */
  function blockL(
    date: string,
    title: string,
    desc: string,
    domain: string,
    amount: string,
  ): string {
    return `${date}\n${title}\n\n${desc}\n${domain}\n${amount}`;
  }

  describe("Format L — Chase website copy-paste", () => {
    it("should parse a single Format L transaction", () => {
      const [row] = parseTransactionPaste(
        blockL(
          "05/28/2026",
          "Amazon Marketplace, Amazon.com",
          "Amazon Marketplace",
          "Amazon.com",
          "$50.80",
        ),
      );
      expect(row.description).toBe("Amazon Marketplace");
      expect(row.amount).toBe(50.8);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should parse the date from MM/DD/YYYY format", () => {
      const [row] = parseTransactionPaste(
        blockL(
          "05/28/2026",
          "Amazon Marketplace, Amazon.com",
          "Amazon Marketplace",
          "Amazon.com",
          "$50.80",
        ),
      );
      expect(row.date).toBeInstanceOf(Date);
      expect(row.date!.getFullYear()).toBe(2026);
      expect(row.date!.getMonth()).toBe(4); // May (0-indexed)
      expect(row.date!.getDate()).toBe(28);
    });

    it("should skip the subtitle line and domain line", () => {
      const [row] = parseTransactionPaste(
        blockL(
          "05/28/2026",
          "Amazon Marketplace, Amazon.com",
          "Amazon Marketplace",
          "Amazon.com",
          "$50.80",
        ),
      );
      expect(row.description).toBe("Amazon Marketplace");
      expect(row.description).not.toContain("Amazon.com");
    });

    it("should parse multiple consecutive Format L blocks", () => {
      const raw = [
        blockL(
          "05/28/2026",
          "Amazon Marketplace, Amazon.com",
          "Amazon Marketplace",
          "Amazon.com",
          "$50.80",
        ),
        blockL(
          "05/28/2026",
          "Amazon Marketplace, Amazon.com",
          "Amazon Marketplace",
          "Amazon.com",
          "$24.92",
        ),
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "Amazon Marketplace",
        amount: 50.8,
      });
      expect(rows[1]).toMatchObject({
        description: "Amazon Marketplace",
        amount: 24.92,
      });
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should parse the real-world 2-row Chase sample (Format E + Format L)", () => {
      const raw = `May 28, 2026
Amazon Marketplace, Amazon.com

Amazon Marketplace
Amazon.com
$50.80
05/28/2026
Amazon Marketplace, Amazon.com

Amazon Marketplace
Amazon.com
$24.92`;

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows[0]).toMatchObject({
        description: "Amazon Marketplace",
        amount: 50.8,
      });
      expect(rows[1]).toMatchObject({
        description: "Amazon Marketplace",
        amount: 24.92,
      });
      expect(rows[0].date!.getMonth()).toBe(4); // May
      expect(rows[0].date!.getDate()).toBe(28);
      expect(rows[0].date!.getFullYear()).toBe(2026);
      expect(rows[1].date!.getMonth()).toBe(4); // May
      expect(rows[1].date!.getDate()).toBe(28);
      expect(rows[1].date!.getFullYear()).toBe(2026);
    });

    it("should handle Format E (MMM DD, YYYY) Chase layout — subtitle and domain skipped", () => {
      // The "May 28, 2026" date form is handled transparently by Format E
      const raw = `May 28, 2026
Amazon Marketplace, Amazon.com

Amazon Marketplace
Amazon.com
$50.80`;
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("Amazon Marketplace");
      expect(row.amount).toBe(50.8);
      expect(row.parseErrors).toHaveLength(0);
      expect(row.date!.getFullYear()).toBe(2026);
      expect(row.date!.getMonth()).toBe(4); // May
      expect(row.date!.getDate()).toBe(28);
    });
  });

  // ── Format L (US Bank sub-shape) ────────────────────────────────────────

  describe("Format L — US Bank website copy-paste", () => {
    it("should parse a block with a blank line before the description", () => {
      const raw = "08/28/2026\n\nLyft\n$59.97";
      const [row] = parseTransactionPaste(raw, "credit");
      expect(row.description).toBe("Lyft");
      expect(row.amount).toBe(59.97);
      expect(row.parseErrors).toHaveLength(0);
      expect(row.date!.getFullYear()).toBe(2026);
      expect(row.date!.getMonth()).toBe(7); // Aug (0-indexed)
      expect(row.date!.getDate()).toBe(28);
    });

    it("should parse a block with no blank line before the description", () => {
      const raw = "08/25/2026\nCity of Springfield\n$0.41";
      const [row] = parseTransactionPaste(raw, "credit");
      expect(row.description).toBe("City of Springfield");
      expect(row.amount).toBe(0.41);
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should ignore a trailing 'Posted' status line", () => {
      const raw =
        "08/28/2026\nConnexus Residential\n$37.18\nPosted\n08/28/2026\n\nLyft\n$13.18";
      const rows = parseTransactionPaste(raw, "credit");
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "Connexus Residential",
        amount: 37.18,
      });
      expect(rows[1]).toMatchObject({ description: "Lyft", amount: 13.18 });
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should preserve negative amounts for credits/adjustments", () => {
      const raw = "08/13/2026\n\nCredit Adjustment\n-$1.00";
      const [row] = parseTransactionPaste(raw, "credit");
      expect(row.description).toBe("Credit Adjustment");
      expect(row.amount).toBe(-1);
    });

    it("should parse the real-world US Bank paste sample end-to-end", () => {
      const raw = `08/28/2026

Lyft
$59.97
08/28/2026

Lyft
$14.99
08/28/2026
Connexus Residential
$37.18
Posted
08/25/2026
City of Springfield
$0.41
08/13/2026

Credit Adjustment
-$1.00`;
      const rows = parseTransactionPaste(raw, "credit");
      expect(rows).toHaveLength(5);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows.map((r) => [r.description, r.amount])).toEqual([
        ["Lyft", 59.97],
        ["Lyft", 14.99],
        ["Connexus Residential", 37.18],
        ["City of Springfield", 0.41],
        ["Credit Adjustment", -1],
      ]);
    });

    it("should skip 'ExtendPay eligible' promo lines and the ExtendPay banner", () => {
      const raw = `Split large expenses into fixed monthly payments.
Explore ExtendPay
Posted
10/23/2026

Lyft
ExtendPay eligible
$106.22
10/23/2026

Lyft
$74.91
10/22/2026

Lyft
ExtendPay eligible
$106.40
10/14/2026

Lyft
ExtendPay eligible
$116.90`;
      const rows = parseTransactionPaste(raw, "credit");
      expect(rows).toHaveLength(4);
      rows.forEach((r) => {
        expect(r.parseErrors).toHaveLength(0);
        expect(r.notes).toBe("");
      });
      expect(rows.map((r) => [r.description, r.amount])).toEqual([
        ["Lyft", 106.22],
        ["Lyft", 74.91],
        ["Lyft", 106.4],
        ["Lyft", 116.9],
      ]);
    });
  });

  // ── Format M ─────────────────────────────────────────────────────────────

  /** Format M block: Bank of America pending-transactions table export. */
  function blockM(
    desc: string,
    type: string,
    amount: string,
    balance: string,
  ): string {
    return `Expand transaction for Transaction date: Pending ${desc} Pending    Expand transaction${desc}    Type ${type}\n${amount}    ${balance}`;
  }

  describe("Format M — Bank of America pending transactions", () => {
    it("should parse a single Format M transaction", () => {
      const [row] = parseTransactionPaste(
        blockM(
          "WIDGET CO FEE ABCDEF",
          "Temporary Transactions",
          "$25.00",
          "$1,005.81",
        ),
      );
      expect(row.description).toBe("WIDGET CO FEE ABCDEF");
      expect(row.amount).toBe(25.0);
    });

    it("should default the date to today and flag the row as pending for review", () => {
      const [row] = parseTransactionPaste(
        blockM(
          "WIDGET CO FEE ABCDEF",
          "Temporary Transactions",
          "$25.00",
          "$1,005.81",
        ),
      );
      const today = new Date();
      expect(row.date).toBeInstanceOf(Date);
      expect(row.date!.getFullYear()).toBe(today.getFullYear());
      expect(row.date!.getMonth()).toBe(today.getMonth());
      expect(row.date!.getDate()).toBe(today.getDate());
      expect(row.parseErrors).toContain(
        "Transaction is pending — confirm the posting date",
      );
    });

    it("should ignore the running balance and only take the first dollar amount", () => {
      const [row] = parseTransactionPaste(
        blockM(
          "SAMPLE AIRLINE XY QRSTUV",
          "Temporary Transactions",
          "$488.40",
          "$980.81",
        ),
      );
      expect(row.amount).toBe(488.4);
    });

    it("should parse multiple consecutive Format M blocks", () => {
      const raw = [
        blockM(
          "SAMPLE AIRLINE XY QRSTUV",
          "Temporary Transactions",
          "$488.40",
          "$980.81",
        ),
        blockM(
          "SAMPLE AIRLINE XY QRSTUV",
          "Temporary Transactions",
          "$443.40",
          "$492.41",
        ),
        blockM(
          "CURBSIDE HAULING SVC",
          "Temporary Transactions",
          "$49.01",
          "$49.01",
        ),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(3);
      expect(rows[0]).toMatchObject({
        description: "SAMPLE AIRLINE XY QRSTUV",
        amount: 488.4,
      });
      expect(rows[1]).toMatchObject({
        description: "SAMPLE AIRLINE XY QRSTUV",
        amount: 443.4,
      });
      expect(rows[2]).toMatchObject({
        description: "CURBSIDE HAULING SVC",
        amount: 49.01,
      });
      rows.forEach((r) => expect(r.date).toBeInstanceOf(Date));
    });
  });

  /** Format M posted row: the date appears where "Pending" does on a pending row. */
  function blockMPosted(
    date: string,
    desc: string,
    type: string,
    amount: string,
    balance: string,
  ): string {
    return `Expand transaction for Transaction date: ${date} ${desc} ${date}    Expand transaction for Transaction date: ${date}${desc}    Type ${type}\n${amount}    ${balance}`;
  }

  describe("Format M — Bank of America posted transactions", () => {
    const COLUMN_HEADERS =
      "Posting Date in chronological order↓    sort byDescription in alphabetical order    Type Expand Type of transactions\nsort byAmount in ascending order    Balance";

    const raw = [
      COLUMN_HEADERS,
      blockM("SAMPLE WINGS 1234", "Temporary Transactions", "$20.61", "$88.73"),
      blockMPosted(
        "12/04/2026",
        "SAMPLE COFFEE T1 CONC C MS SPRINGFIELD MN",
        "Purchases",
        "$1.23",
        "$68.12",
      ),
      blockMPosted(
        "11/27/2026",
        "SAMPLE ELECTRONIC PAYMENT",
        "Payment",
        "-$397.00",
        "$66.89",
      ),
    ].join("\n");

    it("parses pending and posted rows together, ignoring the column headers", () => {
      const rows = parseTransactionPaste(raw, "credit");
      expect(rows.map((r) => r.description)).toEqual([
        "SAMPLE WINGS 1234",
        "SAMPLE COFFEE T1 CONC C MS SPRINGFIELD",
        "SAMPLE ELECTRONIC PAYMENT",
      ]);
      expect(rows.map((r) => r.amount)).toEqual([20.61, 1.23, -397]);
    });

    it("uses the posted date and does not flag posted rows as pending", () => {
      const [, purchase, payment] = parseTransactionPaste(raw, "credit");
      expect(purchase.parseErrors).toHaveLength(0);
      expect(purchase.date!.getFullYear()).toBe(2026);
      expect(purchase.date!.getMonth()).toBe(11);
      expect(purchase.date!.getDate()).toBe(4);
      expect(payment.parseErrors).toHaveLength(0);
      expect(payment.date!.getMonth()).toBe(10);
      expect(payment.date!.getDate()).toBe(27);
    });

    it("still flags the pending row for review", () => {
      const [pending] = parseTransactionPaste(raw, "credit");
      expect(pending.parseErrors).toContain(
        "Transaction is pending — confirm the posting date",
      );
    });

    it("hints transfer + bill_pay for a Payment row only", () => {
      const [pending, purchase, payment] = parseTransactionPaste(raw, "credit");
      expect(payment).toMatchObject({
        typeHint: "transfer",
        categoryHint: "bill_pay",
      });
      expect(purchase.typeHint).toBeUndefined();
      expect(purchase.categoryHint).toBeUndefined();
      expect(pending.typeHint).toBeUndefined();
    });

    it("takes the last 'Type' column even if the description contains 'Type'", () => {
      const [row] = parseTransactionPaste(
        blockMPosted(
          "12/01/2026",
          "TYPE A SHOP",
          "Purchases",
          "$5.00",
          "$9.00",
        ),
        "credit",
      );
      expect(row.description).toBe("TYPE A SHOP");
      expect(row.parseErrors).toHaveLength(0);
    });
  });

  // ── Mixed formats ─────────────────────────────────────────────────────────

  // ── Format P ─────────────────────────────────────────────────────────────

  /** Format P: Menards BIG Card pending-transactions table. */
  const FORMAT_P_TABLE_HEADER = [
    "Pending Transactions",
    "More Information",
    "",
    "Print",
    "Date",
    "Description",
    "Category",
    "Card",
    "Amount",
    "Details",
  ].join("\n");

  function blockP(desc: string, category: string, amount: string): string {
    return ["Pending", "", desc, category, "Jane D. ...0002", amount].join(
      "\n",
    );
  }

  describe("Format P — Menards BIG Card pending transactions", () => {
    it("should parse the pasted table including its column headers", () => {
      const raw = [
        FORMAT_P_TABLE_HEADER,
        blockP("Menards", "Merchandise", "$0.32"),
        blockP("Menards", "Merchandise", "$2.90"),
      ].join("\n");
      const rows = parseTransactionPaste(raw, "credit");

      expect(rows).toHaveLength(2);
      expect(rows.map((r) => r.description)).toEqual(["Menards", "Menards"]);
      expect(rows.map((r) => r.amount)).toEqual([0.32, 2.9]);
      expect(rows.map((r) => r.cardholder)).toEqual(["Jane", "Jane"]);
      expect(rows.every((r) => r.notes === "")).toBe(true);
    });

    it("should default the date to today and flag the row as pending for review", () => {
      const [row] = parseTransactionPaste(
        blockP("Menards", "Merchandise", "$0.32"),
      );
      const today = new Date();
      expect(row.date).toBeInstanceOf(Date);
      expect(row.date!.getUTCFullYear()).toBe(today.getFullYear());
      expect(row.date!.getUTCMonth()).toBe(today.getMonth());
      expect(row.date!.getUTCDate()).toBe(today.getDate());
      expect(row.parseErrors).toEqual([
        "Transaction is pending — confirm the posting date",
      ]);
    });

    it("should parse a row with no category line", () => {
      const raw = ["Pending", "Menards", "Jane D. ...0002", "$4.15"].join("\n");
      const [row] = parseTransactionPaste(raw);
      expect(row.description).toBe("Menards");
      expect(row.amount).toBe(4.15);
    });

    it("should keep a negative amount (return / credit)", () => {
      const [row] = parseTransactionPaste(
        blockP("Menards", "Merchandise", "-$12.99"),
        "credit",
      );
      expect(row.amount).toBe(-12.99);
    });

    it("should not treat a Format C 'Pending' status line as a header", () => {
      const raw = ["Apr 16", "Pending", "ALDI", "", "JD", "$1.89"].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(1);
      expect(rows[0].description).toBe("ALDI");
      expect(rows[0].amount).toBe(1.89);
    });

    it("should ignore a bare 'Pending' line with no card line after it", () => {
      expect(
        parseTransactionPaste(["Pending", "Menards", "$4.15"].join("\n")),
      ).toEqual([]);
    });
  });

  describe("Format P — Capital One posted transactions (Discover)", () => {
    const POSTED_HEADER = [
      "Posted Transactions Since Your Last Statement",
      "",
      "Print",
      "Date",
      "Description",
      "Category",
      "Card",
      "Amount",
      "Details",
    ].join("\n");

    function postedBlock(
      month: string,
      day: string,
      desc: string,
      amount: string,
      rewards: string | null = "5% cash back",
    ): string {
      return [
        month,
        day,
        "",
        desc,
        "Utilities",
        ...(rewards ? [rewards] : []),
        "Jane D. ...0002",
        amount,
      ].join("\n");
    }

    it("should parse a posted row with a rewards line", () => {
      const raw = [
        POSTED_HEADER,
        postedBlock("Nov", "09", "SAMPLE HAULING", "$1.00"),
      ].join("\n");
      const rows = parseTransactionPaste(raw, "credit_card");

      expect(rows).toHaveLength(1);
      const [row] = rows;
      expect(row.description).toBe("SAMPLE HAULING");
      expect(row.amount).toBe(1);
      expect(row.cardholder).toBe("Jane");
      expect(row.date!.getMonth()).toBe(10);
      expect(row.date!.getDate()).toBe(9);
      expect(row.parseErrors).toEqual([]);
    });

    it("should parse several posted rows, with and without a rewards line", () => {
      const raw = [
        POSTED_HEADER,
        postedBlock("Nov", "09", "SAMPLE HAULING", "$1.00"),
        postedBlock("Nov", "12", "SAMPLE MARKET", "$23.45", null),
        postedBlock("Nov", "15", "SAMPLE REFUND", "-$5.00"),
      ].join("\n");
      const rows = parseTransactionPaste(raw, "credit_card");

      expect(rows.map((r) => r.description)).toEqual([
        "SAMPLE HAULING",
        "SAMPLE MARKET",
        "SAMPLE REFUND",
      ]);
      expect(rows.map((r) => r.amount)).toEqual([1, 23.45, -5]);
      expect(rows.map((r) => r.date!.getDate())).toEqual([9, 12, 15]);
    });

    it("should ignore icon placeholder glyphs (U+FFFC) copied from the statement view", () => {
      const O = "\uFFFC";
      const raw = [
        "Statement Ending Dec 3, 2026",
        O,
        "Download Transactions",
        O,
        "Print",
        `${O}DATE`,
        `${O}DESCRIPTION`,
        `${O}CATEGORY`,
        `${O}CARD`,
        `${O}AMOUNT`,
        "DETAILS",
        "Dec",
        "03",
        O,
        "CHARGE ADJUSTMENT",
        "Other",
        "Jane D. ...0002",
        "-$1.00",
        "Nov",
        "23",
        ` ${O} `,
        "SAMPLE GAS STATION",
        "Gas/Automotive",
        "Jane D. ...0002",
        "$1.00",
      ].join("\n");
      const rows = parseTransactionPaste(raw, "credit_card");

      expect(rows.map((r) => r.description)).toEqual([
        "CHARGE ADJUSTMENT",
        "SAMPLE GAS STATION",
      ]);
      expect(rows.map((r) => r.amount)).toEqual([-1, 1]);
      expect(rows.map((r) => [r.date!.getMonth(), r.date!.getDate()])).toEqual([
        [11, 3],
        [10, 23],
      ]);
      expect(rows.every((r) => r.parseErrors.length === 0)).toBe(true);
    });

    it("should parse pending and posted rows in one paste", () => {
      const raw = [
        blockP("Menards", "Merchandise", "$0.32"),
        postedBlock("Nov", "09", "SAMPLE HAULING", "$1.00"),
      ].join("\n");
      const rows = parseTransactionPaste(raw, "credit_card");

      expect(rows.map((r) => r.description)).toEqual([
        "Menards",
        "SAMPLE HAULING",
      ]);
      expect(rows[0].parseErrors).toEqual([
        "Transaction is pending — confirm the posting date",
      ]);
      expect(rows[1].parseErrors).toEqual([]);
    });
  });

  describe("mixed formats in one paste", () => {
    it("should parse Format A and Format C in the same paste", () => {
      const raw = [
        blockA(1, "04/16/26", "FOOD MART 55555", "#...9999", "$60.21"),
        blockC("Apr 16", "GENERAL STORE T9999", "$17.28", "JD", true),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        description: "FOOD MART 55555",
        amount: 60.21,
      });
      expect(rows[1]).toMatchObject({
        description: "GENERAL STORE T9999",
        amount: 17.28,
      });
    });

    it("should parse Format B and Format C in the same paste", () => {
      const raw = [
        blockB(
          "04/13/26",
          "WEBPAY*LAKEWOOD-DISTRICT 555-867-5309 XX",
          "#REF1",
          "$50.00    $12,345.67",
        ),
        blockC(
          "Apr 13",
          "SAM'S CORNER MART #5 RIVERSIDE XX",
          "$44.45",
          "JD",
          false,
        ),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(2);
      expect(rows[0].amount).toBe(50);
      expect(rows[1].amount).toBe(44.45);
    });

    it("should parse all three formats in the same paste", () => {
      const raw = [
        blockA(1, "04/16/26", "FOOD MART 55555", "#...9999", "$60.21"),
        blockB(
          "04/13/26",
          "BRAKES PLUS SPRINGFIELD XX",
          "#REF",
          "$41.03    $200.00",
        ),
        blockC(
          "Apr 12",
          "SAM'S CORNER MART #5 RIVERSIDE XX",
          "$7.37",
          "JD",
          false,
        ),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(3);
      expect(rows[0].amount).toBe(60.21);
      expect(rows[1].amount).toBe(41.03);
      expect(rows[2].amount).toBe(7.37);
    });

    it("should parse all four formats in the same paste", () => {
      const raw = [
        blockA(1, "04/16/26", "FOOD MART 55555", "#...9999", "$60.21"),
        blockB(
          "04/13/26",
          "BRAKES PLUS SPRINGFIELD XX",
          "#REF",
          "$41.03    $200.00",
        ),
        blockC(
          "Apr 12",
          "SAM'S CORNER MART #5 RIVERSIDE XX",
          "$7.37",
          "JD",
          false,
        ),
        blockD("03-10-2026", "GENERAL STORE 9999 SPRINGFIELD XX", "$23.69"),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(4);
      expect(rows[0].amount).toBe(60.21);
      expect(rows[1].amount).toBe(41.03);
      expect(rows[2].amount).toBe(7.37);
      expect(rows[3].amount).toBe(23.69);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should parse all five formats in the same paste", () => {
      const raw = [
        blockA(1, "04/16/26", "FOOD MART 55555", "#...9999", "$60.21"),
        blockB(
          "04/13/26",
          "BRAKES PLUS SPRINGFIELD XX",
          "#REF",
          "$41.03    $200.00",
        ),
        blockC(
          "Apr 12",
          "SAM'S CORNER MART #5 RIVERSIDE XX",
          "$7.37",
          "JD",
          false,
        ),
        blockD("03-10-2026", "GENERAL STORE 9999 SPRINGFIELD XX", "$23.69"),
        blockE(
          "Apr 12, 2026",
          "JANE DOE",
          "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
          "$3.23",
        ),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(5);
      expect(rows[0].amount).toBe(60.21);
      expect(rows[1].amount).toBe(41.03);
      expect(rows[2].amount).toBe(7.37);
      expect(rows[3].amount).toBe(23.69);
      expect(rows[4].amount).toBe(3.23);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });

    it("should parse all seven formats in the same paste", () => {
      const raw = [
        blockA(1, "04/16/26", "FOOD MART 55555", "#...9999", "$60.21"),
        blockB(
          "04/13/26",
          "BRAKES PLUS SPRINGFIELD XX",
          "#REF",
          "$41.03    $200.00",
        ),
        blockC(
          "Apr 12",
          "SAM'S CORNER MART #5 RIVERSIDE XX",
          "$7.37",
          "JD",
          false,
        ),
        blockD("03-10-2026", "GENERAL STORE 9999 SPRINGFIELD XX", "$23.69"),
        blockE(
          "Apr 12, 2026",
          "JANE DOE",
          "WAREHOUSE CLUB #1234 SPRINGFIELD XX",
          "$3.23",
        ),
        blockF(
          2,
          "04/27/26",
          "ONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX",
          "$26.78",
        ),
        blockG(
          "04/24/26",
          "ONLINE TRANSFER FROM CHECKING REF #YYYYYYYYYY WAY2SAVE SAVINGS",
          "$10.88",
        ),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(7);
      expect(rows[0].amount).toBe(60.21);
      expect(rows[1].amount).toBe(41.03);
      expect(rows[2].amount).toBe(7.37);
      expect(rows[3].amount).toBe(23.69);
      expect(rows[4].amount).toBe(3.23);
      expect(rows[5].amount).toBe(26.78);
      expect(rows[6].amount).toBe(10.88);

      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
    });
  });

  // ── State stripping ───────────────────────────────────────────────────────

  describe("trailing US state stripping", () => {
    it("should strip a trailing state abbreviation from the description", () => {
      const [row] = parseTransactionPaste(
        blockA(
          1,
          "04/16/26",
          "WAREHOUSE CLUB #0372 PINE HOLLOW MN",
          "#...9999",
          "$122.84",
        ),
      );
      expect(row.description).toBe("WAREHOUSE CLUB #0372 PINE HOLLOW");
    });

    it("should strip different state codes", () => {
      const states = ["MN", "CA", "TX", "FL", "NY", "WA", "CO"];
      for (const st of states) {
        const [row] = parseTransactionPaste(
          blockA(1, "04/16/26", `SOME MERCHANT ${st}`, "#...9999", "$10.00"),
        );
        expect(row.description).toBe("SOME MERCHANT");
      }
    });

    it("should not strip a non-state two-letter suffix", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/26", "MERCHANT XX", "#...9999", "$10.00"),
      );
      expect(row.description).toBe("MERCHANT XX");
    });

    it("should not strip a state abbreviation that is part of the merchant name", () => {
      const [row] = parseTransactionPaste(
        blockA(
          1,
          "04/16/26",
          "PAYPAL *GLOBALPAYINC 800-555-1234 INTL",
          "#...9999",
          "$4.95",
        ),
      );
      expect(row.description).toBe("PAYPAL *GLOBALPAYINC 800-555-1234 INTL");
    });
  });

  // ── Amount parsing ────────────────────────────────────────────────────────

  describe("amount parsing", () => {
    it("should parse a positive dollar amount", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/26", "FOOD MART", "#...9999", "$60.21"),
      );
      expect(row.amount).toBe(60.21);
    });

    it("should parse a negative amount with leading minus before $", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/26", "REFUND", "#...9999", "-$12.00"),
      );
      expect(row.amount).toBe(-12);
    });

    it("should parse a negative amount with minus after $", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/26", "REFUND", "#...9999", "$-12.00"),
      );
      expect(row.amount).toBe(-12);
    });

    it("should parse amounts with comma thousands separators", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/26", "BIG PURCHASE", "#...9999", "$1,234.56"),
      );
      expect(row.amount).toBe(1234.56);
    });

    it("should parse a zero amount", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/26", "FREE ITEM", "#...9999", "$0.00"),
      );
      expect(row.amount).toBe(0);
    });

    it("should ignore running balance and capture only the first amount", () => {
      const [row] = parseTransactionPaste(
        blockB("04/12/26", "BRAKES PLUS", "#REF", "$36.45    $12,204.24"),
      );
      expect(row.amount).toBe(36.45);
      expect(row.amount).not.toBe(12204.24);
    });
  });

  // ── Error cases ───────────────────────────────────────────────────────────

  describe("error / ambiguous rows", () => {
    it("should flag a row when no amount line is found", () => {
      const raw =
        "Transaction Details for Row 1    04/16/26    FOOD MART 55555\n#...9999";
      const [row] = parseTransactionPaste(raw);
      expect(row.amount).toBeNull();
      expect(
        row.parseErrors.some((e) => e.toLowerCase().includes("amount")),
      ).toBe(true);
    });

    it("should flag a Format C row when amount is absent", () => {
      const raw = "Apr 16\nPending\nFOOD MART\n\nJD\n\nShow Transaction";
      const [row] = parseTransactionPaste(raw);
      expect(row.amount).toBeNull();
      expect(
        row.parseErrors.some((e) => e.toLowerCase().includes("amount")),
      ).toBe(true);
    });

    it("should not add errors for rows that parse cleanly", () => {
      const [row] = parseTransactionPaste(
        blockA(1, "04/16/26", "FOOD MART 55555", "#...9999", "$60.21"),
      );
      expect(row.parseErrors).toHaveLength(0);
    });

    it("should isolate errors to the problematic row without affecting neighbours", () => {
      const raw = [
        blockA(1, "04/16/26", "FOOD MART 55555", "#...9999", "$60.21"),
        "Transaction Details for Row 2    04/16/26    BAD ROW\n#...9999", // missing amount
        blockA(3, "04/16/26", "BUDGET STORE", "#...9999", "$29.73"),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(3);
      expect(rows[0].parseErrors).toHaveLength(0);
      expect(rows[1].parseErrors.length).toBeGreaterThan(0);
      expect(rows[2].parseErrors).toHaveLength(0);
    });
  });

  // ── Whitespace tolerance ──────────────────────────────────────────────────

  describe("whitespace tolerance", () => {
    it("should tolerate blank lines between Format A blocks", () => {
      const raw = [
        blockA(1, "04/16/26", "FOOD MART", "#...9999", "$60.21"),
        "",
        "",
        blockA(2, "04/16/26", "THRIFT WORLD", "#...9999", "$60.47"),
      ].join("\n");
      expect(parseTransactionPaste(raw)).toHaveLength(2);
    });

    it("should tolerate blank lines between Format C blocks", () => {
      const raw = [
        blockC("Apr 16", "FOOD MART", "$1.89"),
        "",
        "",
        blockC("Apr 15", "FOOD MART", "$34.72"),
      ].join("\n");
      expect(parseTransactionPaste(raw)).toHaveLength(2);
    });

    it("should ignore unrelated lines before and between blocks", () => {
      const raw = [
        "Exported statement — April 2026",
        blockA(1, "04/16/26", "FOOD MART", "#...9999", "$60.21"),
        "Page 1 of 3",
        blockA(2, "04/16/26", "THRIFT WORLD", "#...9999", "$60.47"),
      ].join("\n");
      expect(parseTransactionPaste(raw)).toHaveLength(2);
    });
  });

  // ── Real-world samples ────────────────────────────────────────────────────

  describe("real-world sample data", () => {
    it("should parse the original 8-row Format A sample", () => {
      const raw = `Transaction Details for Row 1    04/16/26    FOOD MART 55555
#...9999
$60.21
Transaction Details for Row 2    04/16/26    THRIFT WORLD - 9876
#...9999
$60.47
Transaction Details for Row 3    04/16/26    MEDCARE CTR 200
#...9999
$290.55
Transaction Details for Row 4    04/16/26    BURGER JOINT 'S F99999
#...9999
$1.07
Transaction Details for Row 5    04/16/26    CITY PARKING CTR SM
#...9999
$7.00
Transaction Details for Row 6    04/16/26    REGIONAL HOSP CAFETERIA
#...9999
$2.57
Transaction Details for Row 7    04/16/26    REGIONAL HOSP CAFETERIA
#...9999
$23.49
Transaction Details for Row 8    04/16/26    BUDGET STORE
#...9999
$29.73`;

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(8);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows[0]).toMatchObject({
        description: "FOOD MART 55555",
        amount: 60.21,
      });
      expect(rows[3]).toMatchObject({
        description: "BURGER JOINT 'S F99999",
        amount: 1.07,
      });
      expect(rows[7]).toMatchObject({
        description: "BUDGET STORE",
        amount: 29.73,
      });
    });

    it("should parse the 5-row Format B sample", () => {
      const raw = `04/13/26    04/13/26    WEBPAY*LAKEWOOD-DISTRICT 555-867-5309 XX
#1234567FXXYYZZ001
$50.00    $12,345.67
04/13/26    04/13/26    JOHN 'S DISCOUNT FOODS RIVERSIDE XX
#9876543FAABBCC002
$44.55    $12,295.67
04/13/26    04/13/26    PAYPAL *GLOBALPAYINC 800-555-1234 CA
#5544332FDDEEFF003
$4.95    $12,250.22
04/12/26    04/12/26    BRAKES PLUS 112233 SPRINGFIELD XX
#7788990FGGHHIJ004
$41.03    $12,245.27
04/12/26    04/12/26    BRAKES PLUS 112233 SPRINGFIELD XX
#6655441FKKLLMM005
$36.45    $12,204.24`;

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(5);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows[0]).toMatchObject({
        description: "WEBPAY*LAKEWOOD-DISTRICT 555-867-5309 XX",
        amount: 50,
      });
      expect(rows[1]).toMatchObject({
        description: "JOHN'S DISCOUNT FOODS RIVERSIDE XX",
        amount: 44.55,
      });
      expect(rows[4]).toMatchObject({
        description: "BRAKES PLUS 112233 SPRINGFIELD XX",
        amount: 36.45,
      });
    });

    it("should drop an embedded XXX-XXXXXXX phone number but keep a standard XXX-XXX-XXXX number", () => {
      const raw = [
        blockB(
          "07/23/26",
          "CITY LICENSE BOARD 651-1234567 MN",
          "#1234567FXXYYZZ001",
          "$1.83    $37,783.49",
        ),
        blockB(
          "07/20/26",
          "SOME HOTEL CHAIN 212-5551212 NY",
          "#1234567FXXYYZZ002",
          "$930.73    $37,454.62",
        ),
        blockB(
          "04/13/26",
          "WEBPAY*LAKEWOOD-DISTRICT 555-867-5309 XX",
          "#1234567FXXYYZZ003",
          "$50.00    $12,345.67",
        ),
      ].join("\n");

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(3);
      expect(rows[0].description).toBe("CITY LICENSE BOARD");
      expect(rows[1].description).toBe("SOME HOTEL CHAIN");
      // XXX-XXX-XXXX (two hyphens) is a different shape and is left intact.
      expect(rows[2].description).toBe(
        "WEBPAY*LAKEWOOD-DISTRICT 555-867-5309 XX",
      );
    });

    it("should drop a short parenthetical location/register code and tighten a stray apostrophe space", () => {
      const [row] = parseTransactionPaste(
        blockB(
          "07/21/26",
          "ANN 'S CORNER SHOP #3 (Q) LAKEVIEW MN",
          "#1234567FXXYYZZ001",
          "$15.36    $37,499.53",
        ),
      );
      expect(row.description).toBe("ANN'S CORNER SHOP #3 LAKEVIEW");
    });

    it('should normalize "TARGET STORE T-####" descriptions, dropping the word STORE', () => {
      const [row] = parseTransactionPaste(
        blockB(
          "07/22/26",
          "TARGET STORE T-9942 RIVERTON TX",
          "#1234567FXXYYZZ001",
          "$26.76    $37,544.32",
        ),
      );
      expect(row.description).toBe("Target T9942 Riverton");
    });

    it("should parse the 7-row Format C sample", () => {
      const raw = `Apr 16
Pending
FOOD MART

JD
$1.89

Show Transaction
Apr 16
Pending
GENERAL STORE T9999

JD
$17.28

Show Transaction
Apr 15
Pending
FOOD MART

JD
$34.72

Show Transaction
Apr 13
SAM'S CORNER MART #5 RIVERSIDE XX

JD
$44.45

Show Transaction
Apr 12
SAM'S CORNER MART #5 RIVERSIDE XX

JD
$7.37

Show Transaction
Apr 12
GENERAL STORE 011445SPRINGFIELD XX

AS
$5.40

Show Transaction
Apr 11
SAM'S CORNER MART #5 RIVERSIDE XX

JD
$0.49

Show Transaction`;

      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(7);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));

      expect(rows[0]).toMatchObject({ description: "FOOD MART", amount: 1.89 });
      expect(rows[1]).toMatchObject({
        description: "GENERAL STORE T9999",
        amount: 17.28,
      });
      expect(rows[2]).toMatchObject({
        description: "FOOD MART",
        amount: 34.72,
      });
      expect(rows[3]).toMatchObject({
        description: "SAM'S CORNER MART #5 RIVERSIDE XX",
        amount: 44.45,
      });
      expect(rows[4]).toMatchObject({
        description: "SAM'S CORNER MART #5 RIVERSIDE XX",
        amount: 7.37,
      });
      expect(rows[5]).toMatchObject({
        description: "GENERAL STORE 011445SPRINGFIELD XX",
        amount: 5.4,
      });
      expect(rows[6]).toMatchObject({
        description: "SAM'S CORNER MART #5 RIVERSIDE XX",
        amount: 0.49,
      });

      // Verify months and days
      expect(rows[0].date!.getMonth()).toBe(3); // April
      expect(rows[0].date!.getDate()).toBe(16);
      expect(rows[6].date!.getDate()).toBe(11);
    });

    it("should parse a 7-row Format F + G debit sample (space-separated)", () => {
      const raw = `Transaction Details for Row 1    04/27/26    ONLINE TRANSFER FROM PREMIER CHECKING    $1,905.48
Transaction Details for Row 2    04/27/26    ONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX    $26.78
Transaction Details for Row 3    04/27/26    ONLINE TRANSFER FROM CHECKING REF #YYYYYYYYYY    $20.09
Posted Transactions
04/24/26    ONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A    $21.76
04/24/26    ONLINE TRANSFER FROM CHECKING REF #YYYYYYYYYY WAY2SAVE SAVINGS STORE B    $10.88
04/21/26    BANK REWARDS CREDIT    $164.16
04/20/26    ONLINE TRANSFER REF #ZZZZZZZZZZ TO VISA CARD XXXXXXXXXXXX1111 ON 04/18/26        $169.00`;
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(7);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows[0]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM PREMIER CHECKING",
        amount: 1905.48,
      });
      expect(rows[1]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM SAVINGS REF #XXXXXXXXXX",
        amount: 26.78,
      });
      expect(rows[2]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM CHECKING REF #YYYYYYYYYY",
        amount: 20.09,
      });
      expect(rows[3]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A",
        amount: 21.76,
      });
      expect(rows[4]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM CHECKING REF #YYYYYYYYYY WAY2SAVE SAVINGS STORE B",
        amount: 10.88,
      });
      expect(rows[5]).toMatchObject({
        description: "BANK REWARDS CREDIT",
        notes: "",
        amount: 164.16,
      });
      expect(rows[6]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "REF #ZZZZZZZZZZ TO VISA CARD XXXXXXXXXXXX1111 ON 04/18/26",
        amount: 169.0,
      });
      expect(rows[0].date!.getMonth()).toBe(3); // April
      expect(rows[0].date!.getDate()).toBe(27);
    });

    it("should parse a 7-row Format F + G debit sample (tab-separated)", () => {
      const raw = [
        "Transaction Details for Row 1\t04/27/26\tONLINE TRANSFER FROM PREMIER CHECKING\t$1,905.48",
        "Transaction Details for Row 2\t04/27/26\tONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX\t$26.78",
        "Transaction Details for Row 3\t04/27/26\tONLINE TRANSFER FROM CHECKING REF #YYYYYYYYYY\t$20.09",
        "Posted Transactions",
        "04/24/26\tONLINE TRANSFER FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A\t$21.76",
        "04/24/26\tONLINE TRANSFER FROM CHECKING REF #YYYYYYYYYY WAY2SAVE SAVINGS STORE B\t$10.88",
        "04/21/26\tBANK REWARDS CREDIT\t$164.16",
        "04/20/26\tONLINE TRANSFER REF #ZZZZZZZZZZ TO VISA CARD XXXXXXXXXXXX1111 ON 04/18/26\t$169.00",
      ].join("\n");
      const rows = parseTransactionPaste(raw);
      expect(rows).toHaveLength(7);
      rows.forEach((r) => expect(r.parseErrors).toHaveLength(0));
      expect(rows[0]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM PREMIER CHECKING",
        amount: 1905.48,
      });
      expect(rows[1]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM SAVINGS REF #XXXXXXXXXX",
        amount: 26.78,
      });
      expect(rows[2]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM CHECKING REF #YYYYYYYYYY",
        amount: 20.09,
      });
      expect(rows[3]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM SAVINGS REF #XXXXXXXXXX PLATINUM SAVINGS STORE A",
        amount: 21.76,
      });
      expect(rows[4]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "FROM CHECKING REF #YYYYYYYYYY WAY2SAVE SAVINGS STORE B",
        amount: 10.88,
      });
      expect(rows[5]).toMatchObject({
        description: "BANK REWARDS CREDIT",
        notes: "",
        amount: 164.16,
      });
      expect(rows[6]).toMatchObject({
        description: "ONLINE TRANSFER",
        notes: "REF #ZZZZZZZZZZ TO VISA CARD XXXXXXXXXXXX1111 ON 04/18/26",
        amount: 169.0,
      });
    });
  });

  describe("Format R — PayPal Cashback Mastercard", () => {
    const paste = [
      "Pending",
      "PAYPAL PURCHASE",
      "",
      "Dec 12 \u2219 Purchase",
      "",
      "$21.41",
      "",
      "Completed",
      "Export",
      "",
      "",
      "Payment",
      "",
      "Dec 9",
      "",
      "-$0.01",
      "",
      "",
      "ALIPAYUSINC",
      "",
      "Nov 30 \u2219 Purchase",
      "",
      "$18.08",
      "3% cash back",
      "",
      "",
      "",
      "Payment",
      "",
      "Nov 30",
      "",
      "-$48.00",
      "",
      "",
      "EBAY",
      "",
      "Nov 28 \u2219 Purchase",
      "",
      "$1,222.50",
      "3% cash back",
    ].join("\n");

    const ymd = (d: Date | null) =>
      d ? `${d.getMonth() + 1}/${d.getDate()}` : null;

    it("takes the description from the line before the date", () => {
      const rows = parseTransactionPaste(paste, "credit_card");
      expect(rows.map((r) => [r.description, ymd(r.date), r.amount])).toEqual([
        ["PAYPAL PURCHASE", "12/12", 21.41],
        ["Payment", "12/9", -0.01],
        ["ALIPAYUSINC", "11/30", 18.08],
        ["Payment", "11/30", -48],
        ["EBAY", "11/28", 1222.5],
      ]);
      expect(rows.every((r) => r.parseErrors.length === 0)).toBe(true);
    });

    it("marks payments as bill_pay transfers and leaves purchases alone", () => {
      const rows = parseTransactionPaste(paste, "credit_card");
      expect(rows[1]).toMatchObject({
        typeHint: "transfer",
        categoryHint: "bill_pay",
      });
      expect(rows[0].typeHint).toBeUndefined();
      expect(rows[0].categoryHint).toBeUndefined();
    });

    it("accepts a middle dot as the date separator and object-replacement glyphs", () => {
      const rows = parseTransactionPaste(
        "\uFFFC\nEBAY\n\nNov 28 \u00B7 Purchase\n\n$292.43\n3% cash back",
        "credit_card",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ description: "EBAY", amount: 292.43 });
    });

    it("flags a row whose description is missing", () => {
      const rows = parseTransactionPaste(
        "Export\nDec 12 \u2219 Purchase\n$21.41",
        "credit_card",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].parseErrors).toContain("Description is empty");
    });

    it("does not change Format J pastes without the bullet separator", () => {
      const rows = parseTransactionPaste(
        "May 11    3% Cash Back\nJOE'S MARKET #8 LAKEVIEW MN\nJane A Doe\n$46.37",
        "credit_card",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].amount).toBe(46.37);
    });
  });
  describe("Format S — Synchrony Bank (Lowe's) credit card", () => {
    const paste = [
      "Type    Date    Description    Status    Amount    ",
      "Type",
      "Purchase",
      "DateDec 22, 2026    \uFFFCDescription",
      "STORE 0000 SAMPLETOWN XX",
      "",
      "Status",
      "Pending",
      "Amount",
      "$7.98",
      "",
      "Completed",
      "Type    Date    Description    Status    Amount    ",
      "Type",
      "Refund",
      "DateDec 17, 2026    \uFFFCDescription",
      "STORE 0000 SAMPLETOWN XX",
      "",
      "Status",
      "Completed",
      "Amount",
      "-$15.95",
      "",
      "Type",
      "Payment",
      "DateDec 8, 2026    \uFFFCDescription",
      "PAYMENT - THANK YOU",
      "",
      "Status",
      "Completed",
      "Amount",
      "-$1.00",
      "",
      "Type",
      "Purchase",
      "DateNov 29, 2026    \uFFFCDescription",
      "STORE 0000 SAMPLETOWN XX",
      "",
      "Status",
      "Completed",
      "Amount",
      "$1,234.56",
      "",
    ].join("\n");

    it("parses every row with date, description and signed amount", () => {
      const rows = parseTransactionPaste(paste, "credit_card");
      expect(rows).toHaveLength(4);
      expect(
        rows.map((r) => [
          r.date?.getFullYear(),
          r.date?.getMonth(),
          r.date?.getDate(),
          r.description,
          r.amount,
        ]),
      ).toEqual([
        [2026, 11, 22, "STORE 0000 SAMPLETOWN XX", 7.98],
        [2026, 11, 17, "STORE 0000 SAMPLETOWN XX", -15.95],
        [2026, 11, 8, "PAYMENT - THANK YOU", -1],
        [2026, 10, 29, "STORE 0000 SAMPLETOWN XX", 1234.56],
      ]);
      rows.forEach((r) => expect(r.parseErrors).toEqual([]));
    });

    it("marks payments as bill_pay transfers and leaves purchases alone", () => {
      const rows = parseTransactionPaste(paste, "credit_card");
      expect(rows[2]).toMatchObject({
        typeHint: "transfer",
        categoryHint: "bill_pay",
      });
      expect(rows[0].typeHint).toBeUndefined();
      expect(rows[1].typeHint).toBeUndefined();
    });

    it("flags a row with no amount", () => {
      const rows = parseTransactionPaste(
        "Type\nPurchase\nDateDec 22, 2026    Description\nSTORE 0000\nStatus\nPending",
        "credit_card",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].parseErrors).toContain("No amount found");
    });
  });
  describe("Circle K description cleanup", () => {
    it("shortens the descriptor to CIRCLEK - city and marks it fuel", () => {
      const rows = parseTransactionPaste(
        "12/20/2026    CIRCLEK #1234567/CIRSAMPLETOWN    $40.00",
        "credit_card",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        description: "CIRCLEK - sampletown",
        categoryHint: "fuel",
        amount: 40,
      });
    });

    it("drops a trailing state and handles a missing city", () => {
      const withState = parseTransactionPaste(
        "12/20/2026    CIRCLEK #1234567/CIRSAMPLETOWN MN    $40.00",
        "credit_card",
      );
      expect(withState[0].description).toBe("CIRCLEK - sampletown");
      const noCity = parseTransactionPaste(
        "12/20/2026    CIRCLE K #1234567    $40.00",
        "credit_card",
      );
      expect(noCity[0]).toMatchObject({
        description: "CIRCLEK",
        categoryHint: "fuel",
      });
    });
  });
  describe("Coborns description cleanup", () => {
    it.each([
      ["COBORN 'S SUPERSTORE -", "COBORNS SUPERSTORE"],
      ["COBORN'S SUPERSTORE - 1234", "COBORNS SUPERSTORE"],
      ["COBORNS SUPERSTORE", "COBORNS SUPERSTORE"],
      ["COBORN 'S LIQUOR", "COBORNS LIQUOR"],
    ])("%s → %s", (input, expected) => {
      const rows = parseTransactionPaste(
        `Transaction Details for Row 1    01/01/27    ${input}\n#...9999\n$10.00`,
        "credit_card",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ description: expected, amount: 10 });
    });
  });
  describe("Toast POS prefix cleanup", () => {
    it.each([
      ["TST SAMPLE COFFEE -1234", "SAMPLE COFFEE -1234"],
      ["TST* SAMPLE COFFEE -1234", "SAMPLE COFFEE -1234"],
      ["TST*SAMPLE COFFEE", "SAMPLE COFFEE"],
      ["TSTAR DINER", "TSTAR DINER"],
      ["SPO*SAMPLETAVERN", "SAMPLETAVERN"],
      ["SPO* SAMPLE TAVERN", "SAMPLE TAVERN"],
      ["SPORTS DINER", "SPORTS DINER"],
    ])("%s → %s", (input, expected) => {
      const rows = parseTransactionPaste(
        `12/20/2026    ${input}    $5.00`,
        "credit_card",
      );
      expect(rows[0].description).toBe(expected);
    });
  });
  describe("T-Mobile description cleanup", () => {
    it("parses a pending card-site row as t-mobile.com / communication", () => {
      const rows = parseTransactionPaste(
        [
          FORMAT_P_TABLE_HEADER,
          blockP("T Mobile", "Phone/Cable", "$100.00"),
        ].join("\n"),
        "credit_card",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        description: "t-mobile.com",
        categoryHint: "communication",
        amount: 100,
        cardholder: "Jane",
      });
    });

    it.each([
      ["T-MOBILE", "t-mobile.com"],
      ["TMOBILE*AUTO PAY", "t-mobile.com"],
      ["T-Mobile Arena", "T-Mobile Arena"],
      ["MOBIL 1234", "MOBIL 1234"],
    ])("%s → %s", (input, expected) => {
      const rows = parseTransactionPaste(
        `12/20/2026    ${input}    $5.00`,
        "credit_card",
      );
      expect(rows[0].description).toBe(expected);
    });
  });
  describe("Google One description cleanup", () => {
    it.each([
      ["Google GOOGLE*ONE 14M", "Google One"],
      ["GOOGLE *Google One", "Google One"],
      ["GOOGLE*ONE", "Google One"],
      ["GOOGLE *YouTube", "GOOGLE *YouTube"],
      ["GOOGLE*ONEPLUS", "GOOGLE*ONEPLUS"],
    ])("%s → %s", (input, expected) => {
      const rows = parseTransactionPaste(
        `Transaction Details for Row 3    01/01/27    ${input}\n#...9999\n$5.00`,
        "credit_card",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        description: expected,
        amount: 5,
        parseErrors: [],
      });
      expect(rows[0].categoryHint).toBe(
        expected === "Google One" ? "online" : undefined,
      );
    });
  });
  describe("Bills Superette description cleanup", () => {
    it.each([
      ["BILL 'S SUPERETTE #8 (G)", "Bills Superette #8"],
      ["BILL'S SUPERETTE #12", "Bills Superette #12"],
      ["BILLS SUPERETTE", "Bills Superette"],
    ])("%s → %s", (input, expected) => {
      const rows = parseTransactionPaste(
        `12/20/2026    ${input}    $30.00`,
        "credit_card",
      );
      expect(rows[0].description).toBe(expected);
    });
  });
  describe("Format O — Capital One checking copy variations", () => {
    const base = [
      "Date",
      "Description",
      "Category",
      "Amount",
      "Balance",
      "Dec",
      "21",
      "",
      "PAYPAL from JANE DOE",
      "Transfer",
      "+$1.18",
      "$51.51",
      "Dec",
      "16",
      "",
      "SAMPLE CARD",
      "Transfer",
      "+$0.28",
      "$50.33",
      "Dec",
      "11",
      "",
      "SAMPLE CARD",
      "Transfer",
      "+$0.05",
      "$50.05",
    ].join("\n");

    const expected = [
      ["PAYPAL", "from JANE DOE", 1.18, 21],
      ["SAMPLE CARD", "", 0.28, 16],
      ["SAMPLE CARD", "", 0.05, 11],
    ];

    it.each([
      ["as shown on the site", base],
      ["with blank lines between every line", base.replace(/\n/g, "\n\n")],
      ["with a space after the sign", base.replace(/\+\$/g, "+ $")],
      [
        "with a non-breaking space after the sign",
        base.replace(/\+\$/g, "+\u00A0$"),
      ],
      ["with carriage-return line breaks", base.replace(/\n/g, "\r")],
      ["with Unicode line separators", base.replace(/\n/g, "\u2028")],
    ])("parses the paste %s", (_label, paste) => {
      const rows = parseTransactionPaste(paste, "checking");
      expect(
        rows.map((r) => [r.description, r.notes, r.amount, r.date?.getDate()]),
      ).toEqual(expected);
      rows.forEach((r) => {
        expect(r.parseErrors).toEqual([]);
        expect(r.typeHint).toBe("transfer");
      });
    });

    it("reads a typographic minus as a withdrawal", () => {
      const rows = parseTransactionPaste(
        base.replace("+$1.18", "\u2212$1.18"),
        "checking",
      );
      expect(rows).toHaveLength(3);
      expect(rows[0].amount).toBe(-1.18);
    });
  });
});

describe("Format M — Bank of America rows without the leading label", () => {
  const raw = [
    "sort byPosting Date in chronological order↓    sort byDescription in alphabetical order    Type \uFFFCExpand Type of transactions",
    "sort byAmount in ascending order    Balance",
    "\uFFFC Pending    Expand transactionSAMPLE GRILL #1234    Type Temporary Transactions",
    "$12.34    $300.00",
    "\uFFFC 12/29/2026    Expand transaction for Transaction date: 12/29/2026SAMPLE CAFE SPRINGFIELD MN    Type Purchases",
    "$17.00    $287.66",
    "\uFFFC 12/26/2026    Expand transaction for Transaction date: 12/26/2026SPO*SAMPLETAVERN SPRINGFIELD MN    Type Purchases",
    "$35.00    $270.66",
    "\uFFFC 12/20/2026    Expand transaction for Transaction date: 12/20/2026SAMPLE PAYMENT    Type Payment",
    "-$50.00    $235.66",
  ].join("\n");

  it.each([
    ["spaces", raw],
    ["tabs", raw.replace(/ {4}/g, "\t")],
  ])("parses every row with columns separated by %s", (_label, text) => {
    const rows = parseTransactionPaste(text, "credit");
    expect(rows.map((r) => [r.description, r.amount])).toEqual([
      ["SAMPLE GRILL #1234", 12.34],
      ["SAMPLE CAFE SPRINGFIELD", 17],
      ["SAMPLETAVERN SPRINGFIELD", 35],
      ["SAMPLE PAYMENT", -50],
    ]);
    expect(rows[0].parseErrors).toEqual([
      "Transaction is pending — confirm the posting date",
    ]);
    rows.slice(1).forEach((r) => expect(r.parseErrors).toEqual([]));
    expect(rows[1].date).toEqual(new Date(2026, 11, 29));
    expect(rows[3]).toMatchObject({
      typeHint: "transfer",
      categoryHint: "bill_pay",
    });
  });
});
