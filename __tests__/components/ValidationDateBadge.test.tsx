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
    expect(screen.queryByText("3d")).not.toBeInTheDocument();
  });

  it.each([4, 8])("shows the age chip after the date at %i days", (days) => {
    const date = daysAgo(days);
    const onClick = jest.fn();
    render(<ValidationDateBadge validationDate={date} onClick={onClick} />);
    const button = screen.getByRole("button");
    const chip = screen.getByText(`${days}d`);
    expect(button).toHaveTextContent(date.toLocaleDateString("en-US"));
    expect(
      button.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("shows Never for an account that was never validated", () => {
    render(<ValidationDateBadge validationDate={new Date(0)} />);
    expect(screen.getByText("Never")).toBeInTheDocument();
  });
});
