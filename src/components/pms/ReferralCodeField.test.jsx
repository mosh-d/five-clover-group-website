import { describe, expect, it } from "vitest";
import { codeDiscountPerNight } from "./ReferralCodeField";
import { AFFILIATE_ACCOUNTANT_ROLES, AFFILIATE_DESK_ROLES, roleMayUse } from "./pmsNavItems";

// The desk's preview of a referral code's discount must be the server's own
// sum (backend affiliate.rules discountPerRoomNight), or the walk-in total
// shown would differ from the bill.
describe("codeDiscountPerNight", () => {
  const tomi = { valid: true, discount_percent: 10, discount_cap: 5000 };

  it("is a percent of the room price, in whole naira", () => {
    expect(codeDiscountPerNight({ valid: true, discount_percent: 5, discount_cap: null }, 69625)).toBe(3481);
  });

  it("is capped a night", () => {
    expect(codeDiscountPerNight(tomi, 69625)).toBe(5000);
    expect(codeDiscountPerNight(tomi, 40000)).toBe(4000);
  });

  it("is nothing for a code that isn't valid, has no discount, or not yet checked", () => {
    expect(codeDiscountPerNight({ valid: false, discount_percent: 10 }, 40000)).toBe(0);
    expect(codeDiscountPerNight({ valid: true, discount_percent: null }, 40000)).toBe(0);
    expect(codeDiscountPerNight(null, 40000)).toBe(0);
  });
});

// Affiliates sit behind Marketing's switch: the developer only, for now
// (owner, 2026-12-02).
describe("affiliate roles", () => {
  it("lets only the developer use the desk code field and the commissions tab", () => {
    for (const roles of [AFFILIATE_DESK_ROLES, AFFILIATE_ACCOUNTANT_ROLES]) {
      expect(roleMayUse("developer", roles)).toBe(true);
      for (const role of ["receptionist", "manager", "accountant", "head_marketer"]) expect(roleMayUse(role, roles)).toBe(false);
    }
  });
});
