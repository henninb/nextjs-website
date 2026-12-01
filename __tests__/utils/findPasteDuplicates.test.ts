import {
  describeDuplicate,
  duplicateSearchRange,
  findPasteDuplicates,
  toDayString,
} from "../../utils/findPasteDuplicates";

const existing = (
  guid: string,
  transactionDate: string,
  amount: number,
  description = "sample",
) => ({ guid, transactionDate, amount, description });

describe("findPasteDuplicates", () => {
  it("matches the same amount within the day window", () => {
    const dupes = findPasteDuplicates(
      [{ id: "r1", date: "2026-12-01", amount: -48 }],
      [existing("g1", "2026-11-30", -48, "payment")],
    );
    expect(dupes.get("r1")).toMatchObject({
      guid: "g1",
      date: "2026-11-30",
      description: "payment",
    });
  });

  it("does not match outside the window or on a different amount", () => {
    const dupes = findPasteDuplicates(
      [
        { id: "far", date: "2026-12-10", amount: -48 },
        { id: "diff", date: "2026-11-30", amount: -48.01 },
      ],
      [existing("g1", "2026-11-30", -48)],
    );
    expect(dupes.size).toBe(0);
  });

  it("does not match a sign flip (deposit vs withdrawal)", () => {
    const dupes = findPasteDuplicates(
      [{ id: "r1", date: "2026-11-30", amount: 48 }],
      [existing("g1", "2026-11-30", -48)],
    );
    expect(dupes.size).toBe(0);
  });

  it("lets each existing transaction be claimed only once", () => {
    const dupes = findPasteDuplicates(
      [
        { id: "a", date: "2026-12-01", amount: -1 },
        { id: "b", date: "2026-12-01", amount: -1 },
      ],
      [existing("g1", "2026-12-01", -1)],
    );
    expect(dupes.size).toBe(1);
    expect(dupes.has("a")).toBe(true);
  });

  it("prefers the closest-dated match", () => {
    const dupes = findPasteDuplicates(
      [{ id: "r1", date: "2026-11-30", amount: 5 }],
      [existing("far", "2026-11-27", 5), existing("near", "2026-11-29", 5)],
    );
    expect(dupes.get("r1")?.guid).toBe("near");
  });

  it("ignores rows without a date or amount", () => {
    const dupes = findPasteDuplicates(
      [
        { id: "nodate", date: "", amount: 5 },
        { id: "noamt", date: "2026-11-30", amount: null },
      ],
      [existing("g1", "2026-11-30", 5)],
    );
    expect(dupes.size).toBe(0);
  });

  it("compares amounts to the cent (no floating-point misses)", () => {
    const dupes = findPasteDuplicates(
      [{ id: "r1", date: "2026-11-30", amount: 0.1 + 0.2 }],
      [existing("g1", "2026-11-30", 0.3)],
    );
    expect(dupes.size).toBe(1);
  });

  it("accepts full ISO timestamps from the API", () => {
    const dupes = findPasteDuplicates(
      [{ id: "r1", date: "2026-11-30", amount: 5 }],
      [existing("g1", "2026-11-30T00:00:00.000Z", 5)],
    );
    expect(dupes.size).toBe(1);
  });
});

describe("findPasteDuplicates — recurring amounts", () => {
  // Two $1.00 payments existing on Dec 17 and Dec 18; the paste has the Dec 18
  // one first, then the Dec 17 one. Row-by-row "closest wins" would still work
  // here, but a paste ordered the other way must pair each with its own day.
  it("pairs every pasted row with its same-day counterpart regardless of order", () => {
    const pool = [
      existing("dec17", "2026-12-17", -1, "payment"),
      existing("dec18", "2026-12-18", -1, "payment"),
    ];
    const dupes = findPasteDuplicates(
      [
        { id: "p17", date: "2026-12-17", amount: -1 },
        { id: "p18", date: "2026-12-18", amount: -1 },
      ],
      pool,
    );
    expect(dupes.get("p17")?.guid).toBe("dec17");
    expect(dupes.get("p18")?.guid).toBe("dec18");
  });

  it("does not let an earlier row steal a later row's exact-day match", () => {
    // p1 (Dec 16) is 1 day from dec17; p2 (Dec 17) is 0 days from dec17.
    // Only dec17 exists, so p2 must get it and p1 must stay unflagged.
    const dupes = findPasteDuplicates(
      [
        { id: "p1", date: "2026-12-16", amount: -1 },
        { id: "p2", date: "2026-12-17", amount: -1 },
      ],
      [existing("dec17", "2026-12-17", -1)],
    );
    expect(dupes.has("p1")).toBe(false);
    expect(dupes.get("p2")?.guid).toBe("dec17");
  });

  it("counts same-amount transactions nearby so the UI can warn", () => {
    const dupes = findPasteDuplicates(
      [{ id: "r1", date: "2026-12-17", amount: -1 }],
      [
        existing("a", "2026-12-15", -1),
        existing("b", "2026-12-16", -1),
        existing("c", "2026-12-17", -1),
      ],
    );
    expect(dupes.get("r1")).toMatchObject({
      guid: "c",
      daysApart: 0,
      sameAmountNearby: 3,
    });
  });

  it("breaks a date tie in favour of a shared description word", () => {
    const dupes = findPasteDuplicates(
      [{ id: "r1", date: "2026-11-30", amount: 73, description: "VENMO" }],
      [
        existing("other", "2026-11-29", 73, "payment"),
        existing("venmo", "2026-12-01", 73, "venmo"),
      ],
    );
    expect(dupes.get("r1")?.guid).toBe("venmo");
  });
});

describe("describeDuplicate", () => {
  it("says how far apart the dates are", () => {
    expect(
      describeDuplicate({
        guid: "g",
        date: "2026-11-30",
        description: "payment",
        daysApart: -1,
        sameAmountNearby: 1,
      }),
    ).toBe('"payment" on 2026-11-30 (1 day earlier)');
  });

  it("warns when the amount recurs nearby", () => {
    expect(
      describeDuplicate({
        guid: "g",
        date: "2026-12-17",
        description: "payment",
        daysApart: 0,
        sameAmountNearby: 3,
      }),
    ).toMatch(/same day.*3 existing transactions have this amount/);
  });
});

describe("duplicateSearchRange", () => {
  it("pads the earliest and latest dates by the window, across month ends", () => {
    expect(duplicateSearchRange(["2026-12-01", "", "2026-11-25"])).toEqual({
      startDate: "2026-11-22",
      endDate: "2026-12-04",
    });
  });

  it("returns null when no row has a date", () => {
    expect(duplicateSearchRange(["", ""])).toBeNull();
  });
});

describe("toDayString", () => {
  it("formats a local Date without shifting the day", () => {
    expect(toDayString(new Date(2026, 10, 30))).toBe("2026-11-30");
  });
});
