import { describe, expect, it } from "vitest";
import { canOpen, groupedNavItems, landingPath, NAV_GROUPS, navGroupLabel, navItemFor, PMS_NAV_ITEMS, ROLES, visibleNavItems } from "./pmsNavItems";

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

describe("the sidebar's sections (2026-12-04 revamp)", () => {
  it("puts every page but the PMS Rules and Alerts in a section", () => {
    const loose = PMS_NAV_ITEMS.filter((item) => !item.group).map((item) => item.slug);
    expect(loose).toEqual(["rules", "alerts"]);
    const known = NAV_GROUPS.map((group) => group.key);
    PMS_NAV_ITEMS.filter((item) => item.group).forEach((item) => expect(known).toContain(item.group));
  });

  it("shows a role exactly its own pages, the PMS Rules and Alerts first", () => {
    for (const role of [...ROLES, "developer"]) {
      const sections = groupedNavItems(role);
      const shown = sections.flatMap((section) => section.items.map((item) => item.slug));
      expect(new Set(shown)).toEqual(new Set(visibleNavItems(role).map((item) => item.slug)));
      expect(shown.length).toBe(visibleNavItems(role).length);
      expect(shown[0]).toBe("rules");
    }
    expect(groupedNavItems("receptionist")[0].items.map((item) => item.slug)).toEqual(["rules", "alerts"]);
  });

  it("leaves where signing in lands as it was", () => {
    expect(landingPath("accountant")).toBe("/pms/accounting");
    expect(landingPath("receptionist")).toBe("/pms/overview");
    expect(landingPath("head_hr", "hq")).toBe("/pms/critical");
  });

  it("names a page's section for the breadcrumb", () => {
    expect(navGroupLabel(navItemFor("folios"))).toBe("Front Desk");
    expect(navGroupLabel(navItemFor("rules"))).toBe(null);
  });
});
