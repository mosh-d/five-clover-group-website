import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import MoneyInput, { formatMoneyInput } from "./MoneyInput";

const Host = ({ onChange, ...props }) => {
  const [value, setValue] = useState("");
  return (
    <MoneyInput
      aria-label="Amount"
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
      {...props}
    />
  );
};

describe("money formatting while typing", () => {
  it("groups thousands", () => {
    expect(formatMoneyInput("1234567")).toBe("1,234,567");
    expect(formatMoneyInput("43625")).toBe("43,625");
  });

  it("survives a pasted figure with a naira sign, commas and spaces", () => {
    expect(formatMoneyInput("₦ 1,234,567 ")).toBe("1,234,567");
  });

  it("keeps kobo only where the field allows it", () => {
    expect(formatMoneyInput("1234.5", { allowDecimal: true })).toBe("1,234.5");
    expect(formatMoneyInput("1234.567", { allowDecimal: true })).toBe("1,234.56");
    expect(formatMoneyInput("1234.5")).toBe("12,345");
  });

  it("formats the field as the figure is typed, and hands the page plain digits", () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);
    const input = screen.getByLabelText("Amount");

    fireEvent.change(input, { target: { value: "1234567" } });
    expect(input.value).toBe("1,234,567");
    expect(onChange).toHaveBeenLastCalledWith("1234567");

    fireEvent.change(input, { target: { value: "1,234,5678" } });
    expect(input.value).toBe("12,345,678");
    expect(onChange).toHaveBeenLastCalledWith("12345678");
  });

  it("leaves a percentage field alone when grouping is off", () => {
    render(<Host grouped={false} allowDecimal />);
    const input = screen.getByLabelText("Amount");
    fireEvent.change(input, { target: { value: "12.5" } });
    expect(input.value).toBe("12.5");
  });
});
