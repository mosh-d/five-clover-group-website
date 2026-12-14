import {
  IoGridOutline,
  IoBedOutline,
  IoCalendarOutline,
  IoAppsOutline,
  IoPeopleOutline,
  IoReceiptOutline,
  IoLogInOutline,
  IoLogOutOutline,
  IoHomeOutline,
  IoBarChartOutline,
  IoMoonOutline,
  IoNotificationsOutline,
  IoDocumentTextOutline,
  IoKeyOutline,
  IoHelpCircleOutline,
  IoRestaurantOutline,
  IoCubeOutline,
  IoBasketOutline,
  IoFastFoodOutline,
  IoShirtOutline,
  IoSparklesOutline,
  IoBusinessOutline,
  IoWarningOutline,
  IoBulbOutline,
  IoStatsChartOutline,
  IoCalculatorOutline,
  IoWalletOutline,
  IoConstructOutline,
  IoAnalyticsOutline,
  IoMegaphoneOutline,
  IoCheckmarkDoneOutline,
  IoBookOutline,
  IoCheckboxOutline,
  IoShieldCheckmarkOutline,
} from "react-icons/io5";
import { readPmsSession } from "@/lib/pms/session";

// The PMS's pages and who may open each - the owner's role/page matrix
// (2026-09-24), verbatim from the branch PMS (hotel-frontends
// components/shared/adminNavItems.js), where the reasoning behind each line
// lives. Keep the two in step until the branch PMS is retired.
//
// Head Office lives here too (owner, 2026-10-01: it had its own admin at
// /hq). A session is either in a branch or at Head Office (its `scope`, see
// readPmsSession), and each page says who may open it in each: `roles` in a
// branch, `hq` at Head Office. A page with only one opens only there.
//
// A developer sees everything in whichever scope they are in, the same
// override the server's RolesGuard applies. This governs the sidebar, where
// a session lands and which pages refuse it; every endpoint keeps its own
// @Roles guard regardless.
export const ROLES = ["manager", "receptionist", "accountant", "waitron", "storekeeper", "housekeeping_supervisor", "housekeeper", "maintenance"];
const EVERY_ROLE = ROLES;
// Housekeeping's own two (docs/HOUSEKEEPING-PLAN.md in the backend): no money
// pages, so not Reports.
const HOUSEKEEPING = ["housekeeping_supervisor", "housekeeper"];
// Maintenance's own (backend phase-94): no money pages either.
const REPORT_ROLES = ROLES.filter((role) => !HOUSEKEEPING.includes(role) && role !== "maintenance");
const OVERSIGHT = ["manager", "receptionist"];
const FRONT_DESK = ["receptionist"];
const HEAD_OFFICE = ["head_hr", "hr"];
// The Head Digital Marketer (backend phase-96): a Head Office account with its
// own page, Web Analytics, and Account - none of Head HR's pages.
const MARKETING = ["head_marketer"];
// Who opens the Marketing page and the folio's Loyalty and Offers panel: no
// role but the developer, for now (owner, 2026-12-02). Was MARKETING.
const MARKETING_PAGE = [];
// Affiliates' parts outside Head Office (backend phase-110), behind the same
// switch: the desk's Referral Code field (when opened: the receptionist and
// the manager) and the Accounting page's Affiliate Commissions tab (the
// accountant). Empty: the developer only, for now. The backend's
// AFFILIATE_DESK_ROLES and AFFILIATE_ACCOUNTANT_ROLES match.
export const AFFILIATE_DESK_ROLES = [];
export const AFFILIATE_ACCOUNTANT_ROLES = [];
/** Whether a role may use a feature limited to `roles` (the developer always may). */
export const roleMayUse = (role, roles) => role === "developer" || roles.includes(role);
// The Auditor (backend phase-104): Head Office's, with one page - every
// report the branches' accountants sign off - where signing in lands.
const AUDIT = ["auditor"];

export const PMS_NAV_ITEMS = [
  // The PMS Rules (owner, 2026-11-26): every role's, at a branch and at Head
  // Office - first in every sidebar and highlighted (`pinned`), but never
  // where signing in lands (landingPath skips it).
  { slug: "rules", label: "PMS RULES", icon: IoShieldCheckmarkOutline, roles: EVERY_ROLE, hq: [...HEAD_OFFICE, ...MARKETING, ...AUDIT], pinned: true },
  // Alerts, right under the PMS Rules (owner, 2026-12-03). badge: carries a
  // live count (PmsSidebar) - open alerts; OTA payments still to arrive. The
  // accountant reads it too, and nudges the front desk (owner, 2026-11-10).
  // noLanding: signing in still lands on each role's own first page, never here.
  { slug: "alerts", label: "ALERTS", icon: IoNotificationsOutline, roles: [...OVERSIGHT, "accountant", "waitron"], badge: "alerts", noLanding: true },
  // Head Office, in the order its sidebar lists them; Critical is where
  // signing in lands (owner, 2026-10-01).
  { slug: "critical", group: "hq", label: "CRITICAL", icon: IoWarningOutline, hq: HEAD_OFFICE },
  { slug: "signed-reports", group: "hq", label: "SIGNED REPORTS", icon: IoDocumentTextOutline, hq: [...AUDIT, ...HEAD_OFFICE] },
  { slug: "decision-support", group: "hq", label: "DECISION SUPPORT", icon: IoBulbOutline, hq: HEAD_OFFICE },
  { slug: "metrics", group: "hq", label: "METRICS", icon: IoStatsChartOutline, hq: HEAD_OFFICE },
  { slug: "staff-accounts", group: "hq", label: "STAFF ACCOUNTS", icon: IoPeopleOutline, hq: HEAD_OFFICE },
  // Every branch's website bookings, with the guests - where the Head Digital
  // Marketer lands (owner, 2026-11-10).
  { slug: "web-analytics", group: "hq", label: "WEB ANALYTICS", icon: IoAnalyticsOutline, hq: [...MARKETING, ...HEAD_OFFICE] },
  // Marketing (backend phase-108): the Loyalty Program, Email Marketing, Affiliates.
  // The developer only, for now (owner, 2026-12-02): MARKETING_PAGE is empty,
  // and a developer sees every page. The backend's MARKETING_ROLES matches.
  { slug: "marketing", group: "hq", label: "MARKETING", icon: IoMegaphoneOutline, hq: MARKETING_PAGE },
  // Branches not yet on the PMS tick their website bookings, and who missed
  // which (owner, 2026-11-11; backend phase-98): the developer's, and Head
  // HR's and HR's (2026-11-12) - switching a branch on stays the developer's.
  { slug: "booking-attendance", group: "hq", label: "BOOKING ATTENDANCE", icon: IoCheckmarkDoneOutline, hq: HEAD_OFFICE },
  // Every branch's daily checklists (owner, 2026-11-19; backend phase-102).
  { slug: "checklists", group: "hq", label: "DAILY CHECKLISTS", icon: IoCheckboxOutline, hq: HEAD_OFFICE },
  // Every branch's front desk log book, for HR (owner, 2026-11-26).
  { slug: "receptionist-logs", group: "hq", label: "RECEPTIONIST LOGS", icon: IoBookOutline, hq: HEAD_OFFICE },
  // A branch.
  { slug: "overview", group: "desk", label: "OVERVIEW", icon: IoGridOutline, roles: OVERSIGHT },
  // The accountant's own page, and where an accountant lands (docs/ACCOUNTING-PLAN.md, 2026-10-08).
  { slug: "accounting", group: "money", label: "ACCOUNTING", icon: IoCalculatorOutline, roles: ["accountant"], badge: "money" },
  { slug: "rooms", group: "desk", label: "ROOMS", icon: IoBedOutline, roles: OVERSIGHT },
  // Housekeeping's own page, where they land; the manager's too once the
  // developer has switched housekeeping on for the branch (onlyWhenOn).
  { slug: "housekeeping", group: "upkeep", label: "HOUSEKEEPING", icon: IoSparklesOutline, roles: [...HOUSEKEEPING, "manager"], onlyWhenOn: ["manager"], badge: "housekeeping" },
  // Rooms set out of order, with the reason, are maintenance's work: their
  // own page, where they land, and the manager's (owner, 2026-11-06).
  { slug: "maintenance", group: "upkeep", label: "MAINTENANCE", icon: IoConstructOutline, roles: ["maintenance", "manager"], badge: "maintenance" },
  { slug: "room-chart", group: "desk", label: "ROOM CHART", icon: IoAppsOutline, roles: FRONT_DESK },
  { slug: "reservations", group: "desk", label: "BOOKINGS", icon: IoCalendarOutline, roles: FRONT_DESK, badge: "bookings" },
  { slug: "guests", group: "desk", label: "GUESTS", icon: IoPeopleOutline, roles: OVERSIGHT },
  // The accountant reads folios and refunds credit (docs/ACCOUNTING-PLAN.md, Step 4).
  { slug: "folios", group: "desk", label: "GUEST FOLIOS", icon: IoReceiptOutline, roles: [...OVERSIGHT, "accountant"], badge: "folios" },
  { slug: "fnb-sales", group: "sales", label: "F&B SALES", icon: IoFastFoodOutline, roles: ["waitron"], badge: "fnbCredits" },
  { slug: "laundry-sales", group: "sales", label: "LAUNDRY SALES", icon: IoShirtOutline, roles: FRONT_DESK, badge: "fnbCredits" },
  { slug: "check-ins", group: "desk", label: "CHECK-INS", icon: IoLogInOutline, roles: FRONT_DESK, badge: "checkIns" },
  { slug: "check-outs", group: "desk", label: "CHECK-OUTS", icon: IoLogOutOutline, roles: FRONT_DESK },
  { slug: "in-house", group: "desk", label: "IN-HOUSE", icon: IoHomeOutline, roles: OVERSIGHT, badge: "inHouse" },
  { slug: "reports", group: "money", label: "REPORTS", icon: IoBarChartOutline, roles: REPORT_ROLES },
  { slug: "night-audit", group: "desk", label: "NIGHT AUDIT", icon: IoMoonOutline, roles: FRONT_DESK },
  // Notes for the next shift (owner, 2026-11-18; backend phase-99); its
  // badge counts the ones someone else left that no one has read.
  { slug: "log-book", group: "records", label: "LOG BOOK", icon: IoBookOutline, roles: [...OVERSIGHT, "accountant"], badge: "logBook" },
  { slug: "fnb-log-book", group: "records", label: "F&B LOG BOOK", icon: IoBookOutline, roles: ["waitron", "accountant"], badge: "fnbLogBook" },
  // The front desk's and the porters' daily checklists (owner, 2026-11-19;
  // backend phase-102). Porters fill theirs in on the front desk computer.
  { slug: "daily-checklist", group: "records", label: "DAILY CHECKLIST", icon: IoCheckboxOutline, roles: OVERSIGHT },
  // Whoever holds a drawer counts it (docs/ACCOUNTING-PLAN.md, Step 2).
  { slug: "cash-up", group: "money", label: "CASH-UP", icon: IoWalletOutline, roles: ["receptionist", "waitron"], badge: "cashUp" },
  // The accountant marks an OTA's money received, with its commission
  // (Accounting, Step 11; owner, 2026-10-08).
  { slug: "ota-payments", group: "money", label: "OTA PAYMENTS", icon: IoBusinessOutline, roles: ["receptionist", "accountant"], badge: "ota" },
  // Both: a branch's own trail, or - at Head Office - any branch's.
  // Every account, at a branch and at Head Office (owner, 2026-12-02: no one
  // can change it, so reading it is no risk). The backend's AUDIT_TRAIL_ROLES
  // and HQ_AUDIT_TRAIL_ROLES match.
  { slug: "audit-trail", group: "records", label: "AUDIT TRAIL", icon: IoDocumentTextOutline, roles: EVERY_ROLE, hq: [...HEAD_OFFICE, ...MARKETING, ...AUDIT] },
  { slug: "menu", group: "sales", label: "MENU", icon: IoRestaurantOutline, roles: ["storekeeper", "accountant"] },
  // The store's stock (docs/INVENTORY-PLAN.md): the store keeper's; the
  // manager and the accountant read it (owner, 2026-11-05).
  { slug: "inventory", group: "sales", label: "INVENTORY", icon: IoCubeOutline, roles: ["storekeeper", "manager", "accountant"], badge: "inventory" },
  // Asking the store for stock (Inventory, Step 4): the waitron (Bar,
  // Kitchen), the front desk (Front office, Laundry), the housekeeping
  // supervisor and housekeepers (Housekeeping, Laundry), maintenance
  // (Maintenance) and the manager (any department).
  { slug: "store-requests", group: "sales", label: "STORE REQUESTS", icon: IoBasketOutline, roles: ["waitron", "receptionist", "housekeeping_supervisor", "housekeeper", "maintenance", "manager"] },
  // The Auditor's too (owner, 2026-11-26: it was missing) - their password
  // and this device's notifications.
  { slug: "account", group: "you", label: "ACCOUNT", icon: IoKeyOutline, roles: EVERY_ROLE, hq: [...HEAD_OFFICE, ...MARKETING, ...AUDIT] },
  { slug: "help", group: "you", label: "HELP", icon: IoHelpCircleOutline, roles: EVERY_ROLE },
].map((item) => ({ ...item, href: `/pms/${item.slug}` }));

// The sidebar's sections (2026-12-04 revamp, for ease of use: a role's pages
// sorted by the work they are for, not one long list). Display only: where
// signing in lands still follows PMS_NAV_ITEMS' own order (landingPath). The
// PMS Rules and Alerts have no group and stay first; "you" sits at the foot.
export const NAV_GROUPS = [
  { key: "hq", label: "Head Office" },
  { key: "desk", label: "Front Desk" },
  { key: "upkeep", label: "Rooms Upkeep" },
  { key: "sales", label: "Sales & Stock" },
  { key: "money", label: "Money" },
  { key: "records", label: "Records" },
  { key: "you", label: "You" },
];

/** A role's sidebar: [{ key, label, items }], the ungrouped first (label null). */
export const groupedNavItems = (role, scope = "branch", branch = null) => {
  const items = visibleNavItems(role, scope, branch);
  const sections = [{ key: "top", label: null, items: items.filter((item) => !item.group) }];
  for (const group of NAV_GROUPS) {
    const inGroup = items.filter((item) => item.group === group.key);
    if (inGroup.length) sections.push({ ...group, items: inGroup });
  }
  return sections.filter((section) => section.items.length);
};

/** The sidebar section a page sits in ("Front Desk"), or null. */
export const navGroupLabel = (item) => NAV_GROUPS.find((group) => group.key === item?.group)?.label || null;

export const navItemFor = (slug) => PMS_NAV_ITEMS.find((item) => item.slug === slug) || null;

// The page a pathname belongs to ("/pms/folios/12" -> the Guest Folios item).
export const navItemForPath = (pathname) => navItemFor(String(pathname || "").split("/")[2]);

// Who may open an item in a scope ("branch" or "hq"); none = it doesn't open there.
const rolesIn = (item, scope) => (scope === "hq" ? item.hq : item.roles);

// `branch`, when given (the sidebar), hides a page offered to some roles only
// once the branch has switched it on - Housekeeping, for the manager.
export const visibleNavItems = (role, scope = "branch", branch = null) =>
  PMS_NAV_ITEMS.filter((item) => {
    const roles = rolesIn(item, scope);
    if (branch && item.onlyWhenOn?.includes(role) && !branch.housekeeping_on) return false;
    return Boolean(roles) && (role === "developer" || roles.includes(role));
  });

export const canOpen = (role, slug, scope = "branch") => visibleNavItems(role, scope).some((item) => item.slug === slug);

// Whether a page opens in the other scope only - to say "switch to Head
// Office" (or "to a branch") rather than "your role isn't authorized".
export const opensOnlyIn = (item, scope) => Boolean(item) && !rolesIn(item, scope) && Boolean(rolesIn(item, scope === "hq" ? "branch" : "hq"));

// Where a session lands after signing in: the first page of its own sidebar,
// so no role can land somewhere it may not open.
export const landingPath = (role, scope = "branch") => visibleNavItems(role, scope).find((item) => !item.pinned && !item.noLanding)?.href || "/pms/account";

// Where signing in goes on to: the page that sent someone to sign in (?next=,
// e.g. /pms/reservations?reservation_id=12 from a branch PMS's "moved" card
// or a bookmark) if their role may open it, otherwise their own first page.
// Only ever a /pms page of this site.
export const pathAfterSignIn = (role, next, scope = "branch") => {
  const target = String(next || "");
  if (!/^\/pms\/[a-z-]+([/?#].*)?$/.test(target)) return landingPath(role, scope);
  return canOpen(role, target.split(/[/?#]/)[2], scope) ? target : landingPath(role, scope);
};

// "GUEST FOLIOS" -> "Guest Folios", "OTA PAYMENTS" -> "OTA Payments".
const KEEP_UPPERCASE = ["OTA", "PMS", "F&B"];
export const pageTitle = (item) =>
  item
    ? item.label
        .split(/([ -])/)
        .map((part) => (KEEP_UPPERCASE.includes(part) ? part : part.charAt(0) + part.slice(1).toLowerCase()))
        .join("")
    : "that page";

// The branch PMS's questions about its sidebar (its adminNavItems.js), asked
// of the signed-in role - for pages moved over from it. `to` may be a /pms
// or an /admin path, with or without a query.
const slugOf = (to) => String(to || "").split("?")[0].split("#")[0].replace(/\/+$/, "").split("/").pop();
export const canAccessNavItem = (to) => {
  const session = readPmsSession();
  return canOpen(session?.role, slugOf(to), session?.scope || "branch");
};
export const canViewAuditTrail = () => canAccessNavItem("/pms/audit-trail");
export const adminPageTitle = (to) => pageTitle(navItemFor(slugOf(to)));
export const accessDenial = (to) => (canAccessNavItem(to) ? null : `Your role isn't authorized to open ${adminPageTitle(to)}.`);
