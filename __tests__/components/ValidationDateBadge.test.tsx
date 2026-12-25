import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import ValidationDateBadge from "../../components/ValidationDateBadge";

function daysAgo(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

describe("ValidationDateBadge", () => {
  it("shows only the date when recently validated", () => {
    const date = daysAgo(3);
    render(<ValidationDateBadge validationDate={date} />);
    expect(
      screen.getByText(date.toLocaleDateString("en-US")),
    ).toBeInTheDocument();
    expect(screen.queryByTestId(/^validation-/)).not.toBeInTheDocument();
  });

  it.each([
    [4, "stale"],
    [8, "overdue"],
  ])("shows an icon after the date at %i days (%s)", (days, status) => {
    const date = daysAgo(days);
    const onClick = jest.fn();
    render(<ValidationDateBadge validationDate={date} onClick={onClick} />);
    const button = screen.getByRole("button");
    const icon = screen.getByTestId(`validation-${status}`);
    expect(icon).toHaveAttribute("aria-label", `Validated ${days} days ago`);
    expect(button).toHaveTextContent(date.toLocaleDateString("en-US"));
    expect(
      button.compareDocumentPosition(icon) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("shows Never for an account that was never validated", () => {
    render(<ValidationDateBadge validationDate={new Date(0)} />);
    expect(screen.getByText("Never")).toBeInTheDocument();
    expect(screen.getByTestId("validation-overdue")).toBeInTheDocument();
  });
});
