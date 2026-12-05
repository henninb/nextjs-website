import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import SmallBalanceMenu, {
  SmallBalanceMenuProps,
} from "../../components/SmallBalanceMenu";
import { SmallBalance } from "../../model/SmallBalance";

let mockRows: SmallBalance[] = [];
const mockSave = jest.fn();
const mockInsertTransaction = jest.fn();
const mockInsertPayment = jest.fn();

jest.mock("../../hooks/useSmallBalance", () => ({
  useSmallBalanceFetch: () => ({ data: mockRows }),
  useSmallBalanceSave: () => ({ mutateAsync: mockSave }),
}));
jest.mock("../../hooks/useTransactionInsert", () => ({
  __esModule: true,
  default: () => ({ mutateAsync: mockInsertTransaction }),
}));
jest.mock("../../hooks/usePaymentInsert", () => ({
  __esModule: true,
  default: () => ({ mutateAsync: mockInsertPayment }),
}));

const configured: SmallBalance = {
  smallBalanceId: 7,
  accountId: 42,
  amount: 1,
  dayOfMonth: null,
  chargeDescription: "sample utility",
  chargeCategory: "utilities",
  activeStatus: true,
};

function renderMenu(overrides: Partial<SmallBalanceMenuProps> = {}) {
  const props: SmallBalanceMenuProps = {
    accountNameOwner: "samplecard_jane",
    accountId: 42,
    accountType: "credit_card",
    cleared: 9.72,
    outstanding: 0,
    categories: ["utilities", "small_balance_payment"],
    paymentSourceAccounts: ["sample-checking_jane", "sample-savings_jane"],
    defaultPaymentSource: "sample-checking_jane",
    onInserted: jest.fn(),
    onError: jest.fn(),
    ...overrides,
  };
  render(<SmallBalanceMenu {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Small Balance" }));
  return props;
}

const addButton = () => screen.getByRole("button", { name: "Add" });

describe("SmallBalanceMenu", () => {
  beforeEach(() => {
    mockRows = [configured];
    mockSave.mockReset().mockResolvedValue({});
    mockInsertTransaction.mockReset().mockResolvedValue({});
    mockInsertPayment.mockReset().mockResolvedValue({});
  });

  it("offers only setup on a card that has no settings", () => {
    mockRows = [];
    renderMenu();
    expect(
      screen.getByRole("menuitem", { name: "Set up small balance…" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Issuer credit/)).not.toBeInTheDocument();
  });

  it("hides quick actions when the card's settings are turned off", () => {
    mockRows = [{ ...configured, activeStatus: false }];
    renderMenu();
    expect(screen.queryByText(/Issuer credit/)).not.toBeInTheDocument();
    expect(screen.getByText(/turned off for this card/)).toBeInTheDocument();
  });

  it("inserts the issuer credit as a negative, cleared transfer", async () => {
    const props = renderMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /Issuer credit/ }));
    fireEvent.click(addButton());

    await waitFor(() => expect(mockInsertTransaction).toHaveBeenCalled());
    const { newRow } = mockInsertTransaction.mock.calls[0][0];
    expect(newRow).toMatchObject({
      accountNameOwner: "samplecard_jane",
      description: "small balance payment",
      category: "small_balance_payment",
      amount: -1,
      transactionType: "transfer",
      transactionState: "cleared",
    });
    expect(props.onInserted).toHaveBeenCalledWith(
      "Small balance credit of $1.00 added.",
    );
  });

  it("pays the balance down to the small amount from the default account", async () => {
    const props = renderMenu();
    fireEvent.click(
      screen.getByRole("menuitem", {
        name: "Pay down to $1.00 (pay $8.72)",
      }),
    );
    expect(
      screen.getByText(/Balance \$9\.72.*leaves \$1\.00/),
    ).toBeInTheDocument();
    fireEvent.click(addButton());

    await waitFor(() => expect(mockInsertPayment).toHaveBeenCalled());
    expect(mockInsertPayment.mock.calls[0][0].payload).toMatchObject({
      sourceAccount: "sample-checking_jane",
      destinationAccount: "samplecard_jane",
      amount: 8.72,
    });
    expect(props.onInserted).toHaveBeenCalled();
  });

  it("disables pay down when the balance is already at the small amount", () => {
    renderMenu({ cleared: 1, outstanding: 0 });
    expect(
      screen.getByRole("menuitem", { name: /balance already \$1\.00 or less/ }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("pre-fills the small charge from the card's default merchant", async () => {
    renderMenu();
    fireEvent.click(
      screen.getByRole("menuitem", { name: "$1.00 charge: sample utility" }),
    );
    fireEvent.click(addButton());

    await waitFor(() => expect(mockInsertTransaction).toHaveBeenCalled());
    expect(mockInsertTransaction.mock.calls[0][0].newRow).toMatchObject({
      description: "sample utility",
      category: "utilities",
      amount: 1,
      transactionType: "expense",
      transactionState: "outstanding",
    });
  });

  it("blocks Add for an invalid amount", () => {
    renderMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /Issuer credit/ }));
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "-5" },
    });
    expect(addButton()).toBeDisabled();
  });

  it("saves new settings for an unconfigured card", async () => {
    mockRows = [];
    renderMenu();
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Set up small balance…" }),
    );
    fireEvent.change(screen.getByLabelText("Small balance amount"), {
      target: { value: "1.99" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(mockSave).toHaveBeenCalled());
    expect(mockSave.mock.calls[0][0].payload).toEqual({
      smallBalanceId: undefined,
      accountId: 42,
      amount: 1.99,
      dayOfMonth: null,
      chargeDescription: null,
      chargeCategory: null,
      activeStatus: true,
    });
  });

  it("defaults the credit's date to the card's usual day this month", () => {
    mockRows = [{ ...configured, dayOfMonth: 6 }];
    renderMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /Issuer credit/ }));
    const now = new Date();
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-06`;
    expect(screen.getByLabelText("Date")).toHaveValue(expected);
  });

  it("defaults pay down to today even when the card has a usual day", () => {
    mockRows = [{ ...configured, dayOfMonth: 6 }];
    renderMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /Pay down to/ }));
    const now = new Date();
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    expect(screen.getByLabelText("Date")).toHaveValue(expected);
  });

  it("saves the usual day from settings and rejects an invalid one", async () => {
    renderMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Settings…" }));
    const day = screen.getByLabelText("Usual day of month (optional)");

    fireEvent.change(day, { target: { value: "32" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.change(day, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockSave).toHaveBeenCalled());
    expect(mockSave.mock.calls[0][0].payload).toMatchObject({
      smallBalanceId: 7,
      dayOfMonth: 5,
    });
  });

  it("reports a failed insert and keeps the dialog open", async () => {
    mockInsertTransaction.mockRejectedValue(new Error("boom"));
    const props = renderMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /Issuer credit/ }));
    fireEvent.click(addButton());

    await waitFor(() =>
      expect(props.onError).toHaveBeenCalledWith(
        "Small balance credit failed: boom",
      ),
    );
    expect(screen.getByText("Small balance credit")).toBeInTheDocument();
  });
});
