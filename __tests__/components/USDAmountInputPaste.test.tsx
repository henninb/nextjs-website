import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import USDAmountInput, {
  normalizePastedAmount,
} from "../../components/USDAmountInput";

describe("normalizePastedAmount", () => {
  it.each([
    ["$1,234.56", "1234.56"],
    ["1234.5", "1234.50"],
    ["-$15.95", "-15.95"],
    ["$-15.95", "-15.95"],
    ["($15.95)", "-15.95"],
    ["\u2212$1.00", "-1.00"],
    ["  $7.98 \n", "7.98"],
    ["+$3.00", "3.00"],
    ["12.345", "12.35"],
    ["7.98 USD", "7.98"],
    ["$0.00", "0.00"],
  ])("%j → %s", (input, expected) => {
    expect(normalizePastedAmount(input)).toBe(expected);
  });

  it.each(["abc", "", "$", "1.2.3", "12-34", "$7.98 $10.00"])(
    "rejects %j",
    (input) => {
      expect(normalizePastedAmount(input)).toBeNull();
    },
  );
});

describe("USDAmountInput paste", () => {
  function setup() {
    const onChange = jest.fn();
    render(<USDAmountInput label="Amount" value="" onChange={onChange} />);
    return { onChange, input: screen.getByLabelText("Amount") };
  }

  it("accepts a pasted dollar figure with $ and commas", () => {
    const { onChange, input } = setup();
    fireEvent.paste(input, {
      clipboardData: { getData: () => "$1,234.56" },
    });
    expect(onChange).toHaveBeenCalledWith("1234.56");
    expect(input).toHaveValue("1234.56");
  });

  it("leaves non-amount pastes to the normal validator", () => {
    const { onChange, input } = setup();
    fireEvent.paste(input, { clipboardData: { getData: () => "hello" } });
    expect(onChange).not.toHaveBeenCalled();
  });
});
