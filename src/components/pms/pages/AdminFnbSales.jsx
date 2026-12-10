"use client";
"use no memo";

// Carried over from the branch PMS's admin_pages/AdminFnbSales.jsx (2026-09-28).
import { useState } from "react";
import { IoFastFoodOutline } from "react-icons/io5";
import PageHeader from "@/components/pms/PageHeader";
import PageTabs from "@/components/pms/PageTabs";
import AdminGuestSales from "./AdminGuestSales";
import AdminNonGuestSales from "./AdminNonGuestSales";
import BreakfastService from "./BreakfastService";
import CountBadge from "@/components/pms/CountBadge";
import { usePmsLive } from "@/components/pms/live/PmsLive";

// Food and drink in one place (owner, 2026-09-24): posting to an in-house
// guest's folio and selling to someone who isn't staying are the same job on
// the same shift, and were two separate pages to click between.
//
// Each half is a tab rather than a section stacked on the other (owner,
// 2026-09-25) - both halves carry a form, a bill table and their own modals,
// so stacking them made the second one a long scroll away and gave the page
// two competing "this is the thing you came for" points. Plain local state,
// the same as Check-Ins' and Reports' own tabs.
const TABS = [
  { key: "guest", label: "Guest Sales" },
  { key: "non-guest", label: "Non-Guest Sales" },
  { key: "breakfast", label: "Breakfast" },
];

export default function AdminFnbSalesPage() {
  const [tab, setTab] = useState(TABS[0].key);
  const { alertCounts } = usePmsLive();

  return (
    <div
      data-component="AdminFnbSales"
      className="flex flex-col items-start gap-[3rem]"
    >
      <PageHeader
        icon={IoFastFoodOutline}
        tipId="fnbSales.page"
        title="F&B Sales"
        badge={<CountBadge count={Number(alertCounts?.non_guest_credits || 0)} label="unclaimed non-guest credit" size="lg" />}
      >
        <PageTabs tabs={TABS} active={tab} onChange={setTab} />
      </PageHeader>
      {/* Mounted only while selected: each half fetches its own menus, folios
          and credits, and the hidden one has no reason to be holding stale
          copies of all of it. */}
      {tab === "guest" ? <AdminGuestSales asSection /> : tab === "non-guest" ? <AdminNonGuestSales asSection /> : <BreakfastService />}
    </div>
  );
}
