import {
  dateForDayOfMonth,
  isAtOrBelowSmallBalance,
  parseDayOfMonth,
  parsePositiveAmount,
  payDownAmount,
} from "../../utils/smallBalance";

describe("payDownAmount", () => {
  it("pays the balance down to the small-balance amount", () => {
    expect(payDownAmount(9.72, 0, 1)).toBe(8.72);
  });

  it("counts outstanding (pending) charges and payments", () => {
    expect(payDownAmount(239.61, -238.61, 1)).toBe(0);
    expect(payDownAmount(50, 25.5, 1.99)).toBe(73.51);
  });

  it("returns 0 when the balance is already at or below the small amount", () => {
    expect(payDownAmount(1, 0, 1)).toBe(0);
    expect(payDownAmount(0.5, 0, 1)).toBe(0);
    expect(payDownAmount(-20, 0, 1)).toBe(0);
  });

  it("avoids floating-point drift", () => {
    expect(payDownAmount(0.1 + 0.2, 1, 0.3)).toBe(1);
  });
});

describe("isAtOrBelowSmallBalance", () => {
  it("is true when cleared + outstanding is at or below the small amount", () => {
    expect(isAtOrBelowSmallBalance(1, 0, 1)).toBe(true);
    expect(isAtOrBelowSmallBalance(0.4, 0.35, 1)).toBe(true);
    // A pending payment brings a large cleared balance down to the small amount
    expect(isAtOrBelowSmallBalance(239.61, -238.61, 1)).toBe(true);
  });

  it("is false when cleared + outstanding is above the small amount", () => {
    expect(isAtOrBelowSmallBalance(1.01, 0, 1)).toBe(false);
    expect(isAtOrBelowSmallBalance(0.5, 3, 1)).toBe(false);
  });
});

describe("parsePositiveAmount", () => {
  it.each([
    ["1.00", 1],
    ["8.72", 8.72],
    [" 12 ", 12],
  ])("accepts %p", (input, expected) => {
    expect(parsePositiveAmount(input)).toBe(expected);
  });

  it.each(["", "0", "0.00", "-1", "1.001", "abc", "1,000.00"])(
    "rejects %p",
    (input) => {
      expect(parsePositiveAmount(input)).toBeNull();
    },
  );
});

describe("dateForDayOfMonth", () => {
  const dec5 = new Date(2026, 11, 5);

  it("uses the given day in the current month", () => {
    expect(dateForDayOfMonth(6, dec5)).toBe("2026-12-06");
  });

  it("falls back to today when no day is set", () => {
    expect(dateForDayOfMonth(null, dec5)).toBe("2026-12-05");
  });

  it("clamps a day past the end of a short month", () => {
    expect(dateForDayOfMonth(31, new Date(2027, 1, 10))).toBe("2027-02-28");
  });
});

describe("parseDayOfMonth", () => {
  it("treats blank as no day", () => {
    expect(parseDayOfMonth("  ")).toBeNull();
  });

  it.each([
    ["1", 1],
    ["06", 6],
    ["31", 31],
  ])("accepts %p", (input, n) => {
    expect(parseDayOfMonth(input)).toBe(n);
  });

  it.each(["0", "32", "5.5", "abc", "-1"])("rejects %p", (input) => {
    expect(parseDayOfMonth(input)).toBeUndefined();
  });
});
