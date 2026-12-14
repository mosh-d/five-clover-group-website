import { describe, expect, it } from "vitest";
import { shouldShowOverdueCheckoutsGate } from "./overdueGateRole";

describe("4pm overdue check-out lock", () => {
  it("shows only for the receptionist account", () => {
    expect(shouldShowOverdueCheckoutsGate("receptionist")).toBe(true);
    expect(shouldShowOverdueCheckoutsGate("manager")).toBe(false);
    expect(shouldShowOverdueCheckoutsGate("developer")).toBe(false);
    expect(shouldShowOverdueCheckoutsGate("accountant")).toBe(false);
    expect(shouldShowOverdueCheckoutsGate(null)).toBe(false);
  });
});
