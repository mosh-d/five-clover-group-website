import { describe, expect, it } from "vitest";
import { msUntilLagosHour } from "./dates";

// The refresh at a known moment instead of every minute (owner, 2026-12-04).
describe("msUntilLagosHour", () => {
  const at = (iso) => new Date(iso);
  it("counts to the next 6am Lagos (5am UTC)", () => {
    expect(msUntilLagosHour([6], at("2026-12-04T04:00:00Z"))).toBe(3600000);
    expect(msUntilLagosHour([6], at("2026-12-04T05:00:00Z"))).toBe(86400000);
    expect(msUntilLagosHour([6], at("2026-12-04T05:00:01Z"))).toBe(86399000);
  });
  it("takes the nearer of several hours, across midnight Lagos (11pm UTC)", () => {
    expect(msUntilLagosHour([0, 6], at("2026-12-04T22:30:00Z"))).toBe(1800000);
    expect(msUntilLagosHour([0, 6], at("2026-12-04T23:30:00Z"))).toBe(5.5 * 3600000);
  });
});
