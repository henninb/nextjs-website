import Account from "../../model/Account";
import {
  compareDaysUntilDue,
  computeCurrentDueDate,
  computeNextStatementCloseDate,
  daysBetween,
  daysUntilDue,
  getBillingAlerts,
} from "../../utils/billingAlerts";

const ymd = (d: Date | null) =>
  d
    ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    : null;

const card = (overrides: Partial<Account>): Account =>
  ({
    accountNameOwner: "test-card_test",
    accountType: "credit_card",
    activeStatus: true,
    moniker: "0000",
    outstanding: 0,
    future: 0,
    cleared: 50,
    ...overrides,
  }) as Account;

// Monday, Dec 7 2026, mid-afternoon
const NOW = new Date(2026, 11, 7, 15, 30);

describe("daysBetween", () => {
  it("counts whole calendar days regardless of time of day", () => {
    expect(daysBetween(NOW, new Date(2026, 11, 7))).toBe(0);
    expect(daysBetween(NOW, new Date(2026, 11, 8, 1))).toBe(1);
    expect(daysBetween(NOW, new Date(2026, 11, 14))).toBe(7);
  });
});

describe("computeCurrentDueDate", () => {
  it("keeps a due date of today as current", () => {
    const account = card({
      billingStatementCloseDay: 1,
      billingDueDaySameMonth: 7,
    });
    expect(ymd(computeCurrentDueDate(account, NOW))).toBe("2026-12-07");
  });

  it("rolls to the next cycle once the due date has passed", () => {
    const account = card({
      billingStatementCloseDay: 10,
      billingDueDayNextMonth: 5,
    });
    expect(ymd(computeCurrentDueDate(account, NOW))).toBe("2027-01-05");
  });

  it("returns null for non-credit-card accounts", () => {
    const account = card({
      accountType: "checking",
      billingStatementCloseDay: 1,
      billingDueDaySameMonth: 7,
    });
    expect(computeCurrentDueDate(account, NOW)).toBeNull();
  });

  it("uses a fixed monthly due day for a mortgage without a statement cycle", () => {
    const dueLater = card({
      accountType: "mortgage",
      billingDueDaySameMonth: 9,
    });
    expect(ymd(computeCurrentDueDate(dueLater, NOW))).toBe("2026-12-09");
    const dueToday = card({
      accountType: "mortgage",
      billingDueDaySameMonth: 7,
    });
    expect(ymd(computeCurrentDueDate(dueToday, NOW))).toBe("2026-12-07");
    const duePassed = card({
      accountType: "mortgage",
      billingDueDaySameMonth: 1,
    });
    expect(ymd(computeCurrentDueDate(duePassed, NOW))).toBe("2027-01-01");
  });

  it("clamps a fixed monthly due day past the end of a short month", () => {
    const account = card({
      accountType: "auto_loan",
      billingDueDaySameMonth: 31,
    });
    const lateFeb = new Date(2027, 1, 10);
    expect(ymd(computeCurrentDueDate(account, lateFeb))).toBe("2027-02-28");
  });

  it("returns null for a mortgage with no due day", () => {
    expect(
      computeCurrentDueDate(card({ accountType: "mortgage" }), NOW),
    ).toBeNull();
  });
});

describe("daysUntilDue", () => {
  it("returns 0 when the payment is due today", () => {
    const account = card({
      billingStatementCloseDay: 1,
      billingDueDaySameMonth: 7,
    });
    expect(daysUntilDue(account, NOW)).toBe(0);
  });

  it("counts calendar days to a later due date", () => {
    const account = card({
      billingStatementCloseDay: 10,
      billingDueDayNextMonth: 5,
    });
    // Dec 7 2026 -> Jan 5 2027
    expect(daysUntilDue(account, NOW)).toBe(29);
  });

  it("returns null when the account has no billing settings", () => {
    expect(daysUntilDue(card({}), NOW)).toBeNull();
  });

  it("returns null for non-credit-card accounts", () => {
    const account = card({
      accountType: "checking",
      billingStatementCloseDay: 1,
      billingDueDaySameMonth: 7,
    });
    expect(daysUntilDue(account, NOW)).toBeNull();
  });
});

describe("compareDaysUntilDue", () => {
  const values = [12, null, 0, 5, null];

  it("sorts soonest first and nulls last when ascending", () => {
    expect([...values].sort(compareDaysUntilDue("asc"))).toEqual([
      0,
      5,
      12,
      null,
      null,
    ]);
  });

  it("sorts latest first and keeps nulls last when descending", () => {
    expect([...values].sort(compareDaysUntilDue("desc"))).toEqual([
      12,
      5,
      0,
      null,
      null,
    ]);
  });
});

describe("computeNextStatementCloseDate", () => {
  it("uses this month's close date when it is today or later", () => {
    expect(
      ymd(
        computeNextStatementCloseDate(
          card({ billingStatementCloseDay: 10 }),
          NOW,
        ),
      ),
    ).toBe("2026-12-10");
    expect(
      ymd(
        computeNextStatementCloseDate(
          card({ billingStatementCloseDay: 7 }),
          NOW,
        ),
      ),
    ).toBe("2026-12-07");
  });

  it("moves to next month once this month's close has passed", () => {
    expect(
      ymd(
        computeNextStatementCloseDate(
          card({ billingStatementCloseDay: 5 }),
          NOW,
        ),
      ),
    ).toBe("2027-01-05");
  });

  it("clamps a close day past the end of a short month", () => {
    expect(
      ymd(
        computeNextStatementCloseDate(
          card({ billingStatementCloseDay: 31 }),
          new Date(2026, 1, 26),
        ),
      ),
    ).toBe("2026-02-28");
  });

  it("supports business-day close dates", () => {
    // 5th business day of Dec 2026 is Monday Dec 7
    expect(
      ymd(
        computeNextStatementCloseDate(
          card({ billingStatementCloseBusinessDay: 5 }),
          NOW,
        ),
      ),
    ).toBe("2026-12-07");
  });

  it("returns null without a close day", () => {
    expect(computeNextStatementCloseDate(card({}), NOW)).toBeNull();
  });
});

describe("getBillingAlerts", () => {
  it("flags a payment due within 7 days", () => {
    // Closed Nov 20 + 21-day grace = due Dec 11 (4 days away)
    const { dueSoon, closingSoon } = getBillingAlerts(
      card({ billingStatementCloseDay: 20, billingGracePeriodDays: 21 }),
      NOW,
    );
    expect(dueSoon?.daysAway).toBe(4);
    expect(ymd(dueSoon!.date)).toBe("2026-12-11");
    expect(closingSoon).toBeNull(); // next close Dec 20
  });

  it("flags a payment due today", () => {
    const { dueSoon } = getBillingAlerts(
      card({ billingStatementCloseDay: 1, billingDueDaySameMonth: 7 }),
      NOW,
    );
    expect(dueSoon?.daysAway).toBe(0);
  });

  it("does not flag a due date more than 7 days away", () => {
    // Close Nov 25 + 22-day grace = due Dec 17 (10 days away)
    const { dueSoon } = getBillingAlerts(
      card({ billingStatementCloseDay: 25, billingGracePeriodDays: 22 }),
      NOW,
    );
    expect(dueSoon).toBeNull();
  });

  it("does not flag a due date when nothing cleared is owed", () => {
    const account = card({
      billingStatementCloseDay: 20,
      billingGracePeriodDays: 21,
    });
    expect(
      getBillingAlerts({ ...account, cleared: 0 }, NOW).dueSoon,
    ).toBeNull();
    expect(
      getBillingAlerts({ ...account, cleared: -5 }, NOW).dueSoon,
    ).toBeNull();
  });

  it("flags a statement closing within 3 days, regardless of balance", () => {
    const { closingSoon } = getBillingAlerts(
      card({ billingStatementCloseDay: 10, cleared: 0 }),
      NOW,
    );
    expect(closingSoon?.daysAway).toBe(3);
    expect(
      getBillingAlerts(card({ billingStatementCloseDay: 11 }), NOW).closingSoon,
    ).toBeNull();
  });

  it("returns no alerts for non-credit-card accounts", () => {
    expect(
      getBillingAlerts(
        card({
          accountType: "checking",
          billingStatementCloseDay: 10,
          billingGracePeriodDays: 21,
        }),
        NOW,
      ),
    ).toEqual({ dueSoon: null, closingSoon: null });
  });

  it("flags a mortgage payment due soon on its fixed monthly day", () => {
    const { dueSoon, closingSoon } = getBillingAlerts(
      card({ accountType: "mortgage", billingDueDaySameMonth: 10 }),
      NOW,
    );
    expect(ymd(dueSoon?.date ?? null)).toBe("2026-12-10");
    expect(dueSoon?.daysAway).toBe(3);
    expect(closingSoon).toBeNull();
  });
});

describe("utility accounts with a statement cycle", () => {
  // Connexus-style: closes on the 17th, due the 9th of the next month,
  // weekend closes move to the nearest weekday.
  const utility = (overrides: Partial<Account>): Account =>
    card({
      accountNameOwner: "test-utility_test",
      accountType: "utility",
      billingStatementCloseDay: 17,
      billingDueDayNextMonth: 9,
      billingCycleWeekendShift: "nearest",
      ...overrides,
    });

  it("computes the due date from the statement cycle", () => {
    expect(ymd(computeCurrentDueDate(utility({}), NOW))).toBe("2026-12-09");
  });

  it("computes the next statement close date", () => {
    expect(ymd(computeNextStatementCloseDate(utility({}), NOW))).toBe(
      "2026-12-17",
    );
  });

  it("moves a Sunday close forward to Monday with nearest", () => {
    // Jan 17 2027 is a Sunday
    expect(
      ymd(computeNextStatementCloseDate(utility({}), new Date(2026, 11, 20))),
    ).toBe("2027-01-18");
  });

  it("moves a Saturday close back to Friday with nearest", () => {
    // Oct 17 2026 is a Saturday
    expect(
      ymd(computeNextStatementCloseDate(utility({}), new Date(2026, 9, 1))),
    ).toBe("2026-10-16");
  });

  it("raises closing-soon and due-soon alerts", () => {
    const alerts = getBillingAlerts(utility({}), new Date(2026, 11, 15));
    expect(alerts.closingSoon?.daysAway).toBe(2);
    const dueAlerts = getBillingAlerts(utility({}), NOW);
    expect(dueAlerts.dueSoon?.daysAway).toBe(2);
  });

  it("skips due-soon when nothing is owed", () => {
    expect(getBillingAlerts(utility({ cleared: -18.03 }), NOW).dueSoon).toBe(
      null,
    );
  });

  it("returns no close date for a utility without a close day", () => {
    expect(
      computeNextStatementCloseDate(
        utility({ billingStatementCloseDay: undefined }),
        NOW,
      ),
    ).toBeNull();
  });

  it("still ignores close days on non-utility payables", () => {
    expect(
      computeNextStatementCloseDate(utility({ accountType: "mortgage" }), NOW),
    ).toBeNull();
  });
});
