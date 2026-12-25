import {
  describeValidationAge,
  getValidationInfo,
} from "../../utils/validationStatus";

describe("getValidationInfo", () => {
  const now = new Date(2026, 11, 20, 9, 30); // Dec 20 2026, local time

  it("treats a validation earlier today as current", () => {
    const info = getValidationInfo(new Date(2026, 11, 20, 0, 5), now);
    expect(info.status).toBe("current");
    expect(info.daysAgo).toBe(0);
  });

  it("treats a future date as current", () => {
    expect(getValidationInfo(new Date(2026, 11, 22), now).status).toBe(
      "current",
    );
  });

  it("counts calendar days, not 24h periods", () => {
    const info = getValidationInfo(new Date(2026, 11, 19, 23, 59), now);
    expect(info.status).toBe("current");
    expect(info.daysAgo).toBe(1);
  });

  it("keeps 3 days old as current and flags 4 days old as stale", () => {
    expect(getValidationInfo(new Date(2026, 11, 17), now).status).toBe(
      "current",
    );
    expect(getValidationInfo(new Date(2026, 11, 16), now).status).toBe("stale");
  });

  it("keeps 7 days old as stale and 8 days old as overdue", () => {
    expect(getValidationInfo(new Date(2026, 11, 13), now).status).toBe("stale");
    expect(getValidationInfo(new Date(2026, 11, 12), now).status).toBe(
      "overdue",
    );
  });

  it("treats never validated as overdue", () => {
    for (const value of [null, undefined, "", "not-a-date", new Date(0)]) {
      const info = getValidationInfo(value, now);
      expect(info.status).toBe("overdue");
      expect(info.daysAgo).toBeNull();
      expect(info.label).toBeNull();
    }
  });

  it("accepts ISO strings and epoch seconds", () => {
    const iso = new Date(2026, 11, 18, 12).toISOString();
    expect(getValidationInfo(iso, now).daysAgo).toBe(2);
    const epochSeconds = Math.floor(
      new Date(2026, 11, 18, 12).getTime() / 1000,
    );
    expect(getValidationInfo(epochSeconds, now).daysAgo).toBe(2);
  });
});

describe("describeValidationAge", () => {
  it("describes each case", () => {
    expect(
      describeValidationAge({ status: "overdue", daysAgo: null, label: null }),
    ).toBe("Never validated");
    expect(
      describeValidationAge({ status: "current", daysAgo: 0, label: "x" }),
    ).toBe("Validated today");
    expect(
      describeValidationAge({ status: "stale", daysAgo: 1, label: "x" }),
    ).toBe("Validated 1 day ago");
    expect(
      describeValidationAge({ status: "overdue", daysAgo: 9, label: "x" }),
    ).toBe("Validated 9 days ago");
  });
});
