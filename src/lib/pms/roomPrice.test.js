import { describe, expect, it } from "vitest";
import { checkPriceChange } from "./roomPrice";

// Owner, 2026-12-06: Ilasan's breakfast was saved as N0 on 5 Dec from the
// Rooms page - an empty box counted as 0, and nothing asked first.
const saved = { base_rate: "45625.00", breakfast_rate: "5000.00" };

describe("room price change", () => {
  it("refuses an empty breakfast box instead of saving 0", () => {
    expect(checkPriceChange("Standard Suite", saved, "45625", "", "Caritas Inn Ilasan").error).toMatch(/breakfast price/);
    expect(checkPriceChange("Standard Suite", saved, "45625", "  ", "Caritas Inn Ilasan").error).toMatch(/breakfast price/);
  });

  it("refuses an empty or zero base price", () => {
    expect(checkPriceChange("Standard Suite", saved, "", "5000").error).toMatch(/without breakfast/);
    expect(checkPriceChange("Standard Suite", saved, "0", "5000").error).toMatch(/without breakfast/);
  });

  it("says when nothing has changed", () => {
    expect(checkPriceChange("Standard Suite", saved, "45625", "5000").error).toBe("Nothing has changed.");
  });

  it("asks with the branch, and the price and breakfast before and after", () => {
    const { ask, newPrice, newBreakfast } = checkPriceChange("Standard Suite", saved, "47000", "5000", "Caritas Inn Ilasan");
    expect([newPrice, newBreakfast]).toEqual([47000, 5000]);
    expect(ask.question).toBe("Change the Standard Suite price at Caritas Inn Ilasan?");
    expect(ask.details).toContain("Base price (without breakfast): ₦45,625 → ₦47,000");
    expect(ask.details).toContain("Breakfast: ₦5,000 (no change)");
    expect(ask.details).toContain("A night with breakfast: ₦50,625 → ₦52,000");
    expect(ask.danger).toBe(false);
  });

  it("warns, in red, when breakfast goes to 0 (typed, not left empty)", () => {
    const { ask, newBreakfast } = checkPriceChange("Standard Suite", saved, "45625", "0", "Caritas Inn Ilasan");
    expect(newBreakfast).toBe(0);
    expect(ask.danger).toBe(true);
    expect(ask.details.some((d) => typeof d === "string" && d.startsWith("Breakfast ₦0"))).toBe(true);
  });
});
