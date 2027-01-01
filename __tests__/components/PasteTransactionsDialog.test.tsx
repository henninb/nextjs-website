import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import PasteTransactionsDialog from "../../components/PasteTransactionsDialog";
import { fetchTransactionsByAccountPaged } from "../../hooks/useTransactionByAccountFetchPaged";

jest.mock("../../hooks/useTransactionByAccountFetchPaged", () => ({
  fetchTransactionsByAccountPaged: jest.fn(),
}));

const mockInsert = jest.fn();
jest.mock("../../hooks/useTransactionInsert", () => ({
  __esModule: true,
  default: () => ({ mutateAsync: mockInsert }),
}));

jest.mock("../../utils/ai/categorization", () => ({
  getCategoryWithAI: jest
    .fn()
    .mockResolvedValue({ category: "misc", metadata: {} }),
  createManualMetadata: () => ({}),
}));

const mockFetch = fetchTransactionsByAccountPaged as jest.Mock;

// US Bank layout (MM/DD/YYYY) — carries the year, so the test does not
// depend on today's date. Placeholder merchants only.
const PASTE = [
  "11/30/2026",
  "",
  "VENMO",
  "$73.00",
  "11/30/2026",
  "",
  "SAMPLE GROCER",
  "$12.34",
  "11/29/2026",
  "",
  "SAMPLE CAFE",
  "$4.50",
].join("\n");

const page = (content: object[], totalElements = content.length) => ({
  content,
  totalElements,
  totalPages: 1,
  number: 0,
  size: 500,
  numberOfElements: content.length,
  first: true,
  last: true,
  empty: content.length === 0,
});

const existingVenmo = {
  guid: "existing-venmo",
  transactionDate: "2026-11-29",
  amount: 73,
  description: "venmo",
};

async function pasteAndReview() {
  render(
    <PasteTransactionsDialog
      open
      onClose={jest.fn()}
      accountNameOwner="sample-checking_jane"
      accountType="checking"
      categories={["misc"]}
      onComplete={jest.fn()}
    />,
  );
  fireEvent.change(
    screen.getByPlaceholderText(/Transaction Details for Row 1/),
    {
      target: { value: PASTE },
    },
  );
  fireEvent.click(screen.getByRole("button", { name: /Parse & Categorize/ }));
  await screen.findByText("Review 3 Transactions");
}

const rowCheckbox = (description: string) =>
  screen.getByRole("checkbox", { name: `Select ${description}` });

describe("PasteTransactionsDialog — duplicate check", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockInsert.mockReset();
  });

  it("looks up existing transactions for the pasted dates padded by 3 days", async () => {
    mockFetch.mockResolvedValue(page([]));
    await pasteAndReview();
    expect(mockFetch).toHaveBeenCalledWith("sample-checking_jane", 0, 500, {
      startDate: "2026-11-26",
      endDate: "2026-12-03",
    });
  });

  it("unticks a matching row and explains the match inline", async () => {
    mockFetch.mockResolvedValue(page([existingVenmo]));
    await pasteAndReview();

    expect(rowCheckbox("VENMO")).not.toBeChecked();
    expect(rowCheckbox("SAMPLE GROCER")).toBeChecked();
    expect(rowCheckbox("SAMPLE CAFE")).toBeChecked();
    expect(screen.getByText(/Possible duplicates: 1/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Possible duplicate of "venmo" on 2026-11-29 (1 day earlier)',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Insert 2 Transactions/ }),
    ).toBeInTheDocument();
  });

  it("select-all never re-ticks a possible duplicate", async () => {
    mockFetch.mockResolvedValue(page([existingVenmo]));
    await pasteAndReview();

    const selectAll = screen.getByRole("checkbox", { name: "Select all rows" });
    fireEvent.click(selectAll); // all non-duplicates ticked → clears everything
    expect(rowCheckbox("SAMPLE GROCER")).not.toBeChecked();
    expect(rowCheckbox("VENMO")).not.toBeChecked();

    fireEvent.click(selectAll); // ticks every row except the duplicate
    expect(rowCheckbox("SAMPLE GROCER")).toBeChecked();
    expect(rowCheckbox("SAMPLE CAFE")).toBeChecked();
    expect(rowCheckbox("VENMO")).not.toBeChecked();
  });

  it("lets the user tick a duplicate individually to insert it anyway", async () => {
    mockFetch.mockResolvedValue(page([existingVenmo]));
    await pasteAndReview();

    fireEvent.click(rowCheckbox("VENMO"));
    expect(rowCheckbox("VENMO")).toBeChecked();
    expect(
      screen.getByRole("button", { name: /Insert 3 Transactions/ }),
    ).toBeInTheDocument();
  });

  it("still reaches review with every row ticked when the lookup fails", async () => {
    mockFetch.mockRejectedValue(new Error("network down"));
    await pasteAndReview();

    expect(
      screen.getByText(/Couldn't check for duplicates/),
    ).toBeInTheDocument();
    expect(rowCheckbox("VENMO")).toBeChecked();
    expect(rowCheckbox("SAMPLE GROCER")).toBeChecked();
    expect(screen.queryByText(/Possible duplicates:/)).not.toBeInTheDocument();
  });

  it("warns when only part of the date range could be checked", async () => {
    mockFetch.mockResolvedValue(page([existingVenmo], 750));
    await pasteAndReview();

    expect(
      screen.getByText(
        /Only the first 1 of 750 existing transactions in this date range were checked/,
      ),
    ).toBeInTheDocument();
  });

  it("disables select-all when every row is a possible duplicate", async () => {
    mockFetch.mockResolvedValue(
      page([
        existingVenmo,
        {
          guid: "g2",
          transactionDate: "2026-11-30",
          amount: 12.34,
          description: "grocer",
        },
        {
          guid: "g3",
          transactionDate: "2026-11-29",
          amount: 4.5,
          description: "cafe",
        },
      ]),
    );
    await pasteAndReview();

    expect(
      screen.getByRole("checkbox", { name: "Select all rows" }),
    ).toBeDisabled();
    expect(screen.getByText(/Possible duplicates: 3/)).toBeInTheDocument();
  });
});

describe("PasteTransactionsDialog — server length limits", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockInsert.mockReset();
    mockFetch.mockResolvedValue(page([]));
  });

  // Description and notes are the first two text inputs in a review row.
  const rowTextboxes = (description: string) =>
    within(screen.getByDisplayValue(description).closest("tr")).getAllByRole(
      "textbox",
    );

  it("flags notes over 100 characters and blocks insert until shortened", async () => {
    await pasteAndReview();
    const notes = rowTextboxes("SAMPLE CAFE")[1];

    fireEvent.change(notes, { target: { value: "x".repeat(111) } });

    expect(
      screen.getByText("111/100 characters — shorten to 100 or fewer"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/1 row still have invalid fields/),
    ).toHaveTextContent(
      "1 of them has a description over 75 or notes over 100 characters.",
    );
    expect(
      screen.getByRole("button", { name: /Insert 3 Transactions/ }),
    ).toBeDisabled();

    fireEvent.change(notes, { target: { value: "x".repeat(100) } });

    expect(
      screen.queryByText(/characters — shorten to/),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Insert 3 Transactions/ }),
    ).toBeEnabled();
  });

  it("flags a description over 75 characters", async () => {
    await pasteAndReview();
    const description = rowTextboxes("SAMPLE GROCER")[0];

    fireEvent.change(description, { target: { value: "y".repeat(76) } });

    expect(
      screen.getByText("76/75 characters — shorten to 75 or fewer"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Insert 3 Transactions/ }),
    ).toBeDisabled();
  });
});

describe("PasteTransactionsDialog — category overrides", () => {
  it.each([
    "OUTBACK #1234",
    "TEXAS ROADHOUSE #1234 SPRINGFIELD",
    "BABA SAJ MEDITERRANEAN R SPRINGFIELD",
    "201TAVERN SPRINGFIELD",
  ])("categorizes %s as restaurant over the AI", async (description) => {
    mockInsert.mockReset().mockResolvedValue({});
    mockFetch.mockReset().mockResolvedValue(page([]));
    render(
      <PasteTransactionsDialog
        open
        onClose={jest.fn()}
        accountNameOwner="sample-checking_jane"
        accountType="checking"
        categories={["misc", "restaurant"]}
        onComplete={jest.fn()}
      />,
    );
    fireEvent.change(
      screen.getByPlaceholderText(/Transaction Details for Row 1/),
      { target: { value: `11/30/2026\n\n${description}\n$12.34` } },
    );
    fireEvent.click(screen.getByRole("button", { name: /Parse & Categorize/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: /Insert 1 Transaction/ }),
    );
    await waitFor(() => expect(mockInsert).toHaveBeenCalledTimes(1));
    expect(mockInsert.mock.calls[0][0].newRow).toMatchObject({
      description,
      category: "restaurant",
    });
  });
});
