import { formatAccountLabel } from "../../utils/accountLabel";

describe("formatAccountLabel", () => {
  it("appends the moniker in parentheses", () => {
    expect(
      formatAccountLabel({ accountNameOwner: "chase_brian", moniker: "1234" }),
    ).toBe("chase_brian (1234)");
  });

  it("shows the default 0000 moniker", () => {
    expect(
      formatAccountLabel({ accountNameOwner: "chase_brian", moniker: "0000" }),
    ).toBe("chase_brian (0000)");
  });

  it("falls back to the name when the moniker is missing or blank", () => {
    expect(
      formatAccountLabel({ accountNameOwner: "chase_brian", moniker: "" }),
    ).toBe("chase_brian");
    expect(
      formatAccountLabel({
        accountNameOwner: "chase_brian",
        moniker: undefined as unknown as string,
      }),
    ).toBe("chase_brian");
  });

  it("returns an empty string for a null account", () => {
    expect(formatAccountLabel(null)).toBe("");
  });
});
