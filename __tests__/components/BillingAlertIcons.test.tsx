import React from "react";
import { render, screen } from "@testing-library/react";
import BillingAlertIcons from "../../components/BillingAlertIcons";
import Account from "../../model/Account";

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

describe("BillingAlertIcons", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 7, 15, 30)); // Mon Dec 7 2026
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("shows both icons with descriptive labels", () => {
    render(
      <BillingAlertIcons
        account={card({
          billingStatementCloseDay: 10,
          billingDueDaySameMonth: 9,
        })}
      />,
    );
    expect(screen.getByTestId("billing-alert-due-soon")).toHaveAttribute(
      "aria-label",
      "Payment due 12/9/2026 (in 2 days)",
    );
    expect(screen.getByTestId("billing-alert-closing-soon")).toHaveAttribute(
      "aria-label",
      "Statement closes 12/10/2026 (in 3 days)",
    );
  });

  it("renders nothing when no alert applies", () => {
    const { container } = render(
      <BillingAlertIcons account={card({ billingStatementCloseDay: 20 })} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
