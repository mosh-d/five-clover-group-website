import { describe, expect, it } from "vitest";
import { EMPTY_SPLIT, splitsComplete } from "./PaymentSplitRows";

// Every payment form starts with no method picked, so staff have to choose
// Cash, POS or Transfer (owner, 2026-12-05): a POS payment left on the old
// Transfer default was saved as a transfer.
describe("payment rows", () => {
  it("start with no method", () => {
    expect(EMPTY_SPLIT).toEqual({ amount: "", payment_method: "" });
  });

  it("can't be recorded until every row has an amount and a method", () => {
    expect(splitsComplete([{ amount: "45625", payment_method: "" }])).toBe(false);
    expect(splitsComplete([{ amount: "", payment_method: "pos" }])).toBe(false);
    expect(splitsComplete([{ amount: "45625", payment_method: "pos" }, { amount: "5000", payment_method: "" }])).toBe(false);
    expect(splitsComplete([])).toBe(false);
    expect(splitsComplete([{ amount: "40625", payment_method: "pos" }, { amount: "5000", payment_method: "cash" }])).toBe(true);
  });
});
