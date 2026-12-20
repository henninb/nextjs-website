import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import SearchFilterBar from "../../components/SearchFilterBar";

describe("SearchFilterBar", () => {
  const mockOnSearchChange = jest.fn();
  const mockOnFilterChange = jest.fn();
  const mockOnClearFilters = jest.fn();

  const defaultFilters = {
    accountType: "all" as const,
    activeStatus: "all" as const,
    balanceStatus: "all" as const,
    accountNamePattern: "all" as const,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders search input", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    const searchInput = screen.getByPlaceholderText(/search accounts/i);
    expect(searchInput).toBeInTheDocument();
  });

  it("handles search input change", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    const searchInput = screen.getByPlaceholderText(/search accounts/i);
    fireEvent.change(searchInput, { target: { value: "Chase" } });
    expect(mockOnSearchChange).toHaveBeenCalledWith("Chase");
  });

  it("displays clear search button when search term exists", () => {
    render(
      <SearchFilterBar
        searchTerm="test"
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    const clearButton = screen.getByLabelText(/clear search/i);
    expect(clearButton).toBeInTheDocument();
  });

  it("clears search term when clear button is clicked", () => {
    render(
      <SearchFilterBar
        searchTerm="test"
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    const clearButton = screen.getByLabelText(/clear search/i);
    fireEvent.click(clearButton);
    expect(mockOnSearchChange).toHaveBeenCalledWith("");
  });

  it("renders account type filter chips", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    expect(screen.getByText("Asset")).toBeInTheDocument();
    expect(screen.getByText("Liability")).toBeInTheDocument();
  });

  it("renders quick filter presets", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    expect(screen.getByText("Payment Required")).toBeInTheDocument();
    expect(screen.getByText("Needs Attention")).toBeInTheDocument();
    expect(screen.getByText("Investments")).toBeInTheDocument();
    expect(screen.getByText("Banking")).toBeInTheDocument();
  });

  it("renders zero balance filter chip", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    expect(screen.getByText("Zero Balance")).toBeInTheDocument();
  });

  it("handles account type filter change", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    fireEvent.click(screen.getByText("Asset"));
    expect(mockOnFilterChange).toHaveBeenCalledWith({
      ...defaultFilters,
      accountType: "asset",
    });
  });

  it("handles quick filter preset", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    fireEvent.click(screen.getByText("Needs Attention"));
    expect(mockOnFilterChange).toHaveBeenCalledWith({
      accountType: "all",
      activeStatus: "active",
      balanceStatus: "hasOutstanding",
      accountNamePattern: "all",
    });
  });

  it("handles zero balance filter change", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    fireEvent.click(screen.getByText("Zero Balance"));
    expect(mockOnFilterChange).toHaveBeenCalledWith({
      ...defaultFilters,
      balanceStatus: "zeroBalance",
    });
  });

  it("hides Clear All button when no filters are active", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    expect(screen.queryByText("Clear All")).not.toBeInTheDocument();
  });

  it("shows Clear All button when search term exists", () => {
    render(
      <SearchFilterBar
        searchTerm="test"
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    expect(screen.getByText("Clear All")).toBeInTheDocument();
  });

  it("shows Clear All button when accountType filter is active", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={{ ...defaultFilters, accountType: "asset" }}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    expect(screen.getByText("Clear All")).toBeInTheDocument();
  });

  it("shows Clear All button when activeStatus filter is active", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={{ ...defaultFilters, activeStatus: "active" }}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    expect(screen.getByText("Clear All")).toBeInTheDocument();
  });

  it("shows Clear All button when balanceStatus filter is active", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={{ ...defaultFilters, balanceStatus: "zeroBalance" }}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    expect(screen.getByText("Clear All")).toBeInTheDocument();
  });

  it("shows Clear All button when accountNamePattern filter is active", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={{ ...defaultFilters, accountNamePattern: "banking" }}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    expect(screen.getByText("Clear All")).toBeInTheDocument();
  });

  it("renders banking accounts filter chip", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    expect(screen.getByText("Banking")).toBeInTheDocument();
  });

  it("handles banking accounts filter toggle", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    fireEvent.click(screen.getByText("Banking"));
    expect(mockOnFilterChange).toHaveBeenCalledWith({
      ...defaultFilters,
      accountNamePattern: "banking",
    });
  });

  it("calls onClearFilters when Clear All is clicked", () => {
    render(
      <SearchFilterBar
        searchTerm="test"
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
      />,
    );

    fireEvent.click(screen.getByText("Clear All"));
    expect(mockOnClearFilters).toHaveBeenCalled();
  });

  it("displays result count when provided", () => {
    render(
      <SearchFilterBar
        searchTerm=""
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
        resultCount={5}
        totalCount={10}
      />,
    );

    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
  });

  it("shows filtered indicator in result count when filters are active", () => {
    render(
      <SearchFilterBar
        searchTerm="test"
        onSearchChange={mockOnSearchChange}
        activeFilters={defaultFilters}
        onFilterChange={mockOnFilterChange}
        onClearFilters={mockOnClearFilters}
        resultCount={3}
        totalCount={10}
      />,
    );

    expect(screen.getByText(/filtered/i)).toBeInTheDocument();
  });
  describe("pinned quick filter", () => {
    const pinButtonName = /open page with payment required filter by default/i;

    it("shows no pin button unless a toggle handler is passed", () => {
      render(
        <SearchFilterBar
          searchTerm=""
          onSearchChange={mockOnSearchChange}
          activeFilters={defaultFilters}
          onFilterChange={mockOnFilterChange}
          onClearFilters={mockOnClearFilters}
        />,
      );
      expect(
        screen.queryByRole("button", { name: pinButtonName }),
      ).not.toBeInTheDocument();
    });

    it("pins only the Payment Required quick filter", () => {
      render(
        <SearchFilterBar
          searchTerm=""
          onSearchChange={mockOnSearchChange}
          activeFilters={defaultFilters}
          onFilterChange={mockOnFilterChange}
          onClearFilters={mockOnClearFilters}
          onTogglePinnedQuickFilter={jest.fn()}
        />,
      );
      expect(
        screen.getAllByRole("button", { name: /by default/i }),
      ).toHaveLength(1);
    });

    it("reflects the pinned state and toggles without changing filters", () => {
      const onToggle = jest.fn();
      render(
        <SearchFilterBar
          searchTerm=""
          onSearchChange={mockOnSearchChange}
          activeFilters={defaultFilters}
          onFilterChange={mockOnFilterChange}
          onClearFilters={mockOnClearFilters}
          pinnedQuickFilter="Payment Required"
          onTogglePinnedQuickFilter={onToggle}
        />,
      );
      const pin = screen.getByRole("button", { name: pinButtonName });
      expect(pin).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(pin);
      expect(onToggle).toHaveBeenCalledWith("Payment Required");
      expect(mockOnFilterChange).not.toHaveBeenCalled();
    });
  });
});
