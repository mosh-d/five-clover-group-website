import { describe, expect, it } from "vitest";
import { canOpen, landingPath } from "./pmsNavItems";

// The Marketing page is the developer's only, for now (owner, 2026-12-02);
// the backend's MARKETING_ROLES refuses everyone else too.
describe("Marketing page access", () => {
  it("opens for the developer at Head Office", () => {
    expect(canOpen("developer", "marketing", "hq")).toBe(true);
  });

  it("is hidden from every other Head Office role, the Head Digital Marketer included", () => {
    for (const role of ["head_marketer", "head_hr", "hr", "auditor"]) {
      expect(canOpen(role, "marketing", "hq")).toBe(false);
    }
  });

  it("leaves the Head Digital Marketer their Web Analytics page, where they still land", () => {
    expect(canOpen("head_marketer", "web-analytics", "hq")).toBe(true);
    expect(landingPath("head_marketer", "hq")).toBe("/pms/web-analytics");
  });
});
