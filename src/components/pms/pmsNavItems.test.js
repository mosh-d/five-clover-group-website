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

// The Audit Trail is every account's (owner, 2026-12-02), but never where
// signing in lands.
describe("Audit Trail for every account", () => {
  it("opens for every branch role and every Head Office role", async () => {
    const m = await import("./pmsNavItems");
    for (const role of m.ROLES) {
      expect(m.canOpen(role, "audit-trail")).toBe(true);
      expect(m.landingPath(role)).not.toBe("/pms/audit-trail");
    }
    for (const role of ["head_hr", "hr", "head_marketer", "auditor"]) {
      expect(m.canOpen(role, "audit-trail", "hq")).toBe(true);
      expect(m.landingPath(role, "hq")).not.toBe("/pms/audit-trail");
    }
  });
});

// Alerts sits right under the PMS Rules (owner, 2026-12-03), but signing in
// still lands on each role's own first page.
describe("Alerts under the PMS Rules", () => {
  it("is second in the sidebar of everyone who has it, and never where they land", async () => {
    const m = await import("./pmsNavItems");
    for (const role of m.ROLES) {
      if (!m.canOpen(role, "alerts")) continue;
      expect(m.visibleNavItems(role).map((i) => i.slug).slice(0, 2)).toEqual(["rules", "alerts"]);
      expect(m.landingPath(role)).not.toBe("/pms/alerts");
    }
    expect(m.landingPath("accountant")).toBe("/pms/accounting");
    expect(m.landingPath("manager")).toBe("/pms/overview");
  });
});
