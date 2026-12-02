"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { IoCalculatorOutline } from "react-icons/io5";
import PageHeader from "@/components/pms/PageHeader";
import PageTabs from "@/components/pms/PageTabs";
import { page } from "@/components/pms/ui";
import DayCloseTab from "./DayCloseTab";
import CashUpTab from "./CashUpTab";
import ExceptionsTab from "./ExceptionsTab";
import ReceivablesTab from "./ReceivablesTab";
import DepositsTab from "./DepositsTab";
import ReceiptsTab from "./ReceiptsTab";
import FlashTab from "./FlashTab";
import BalanceTab from "./BalanceTab";
import TaxTab from "./TaxTab";
import MarginTab from "./MarginTab";
import ExportsTab from "./ExportsTab";
import AffiliateCommissionsTab from "./AffiliateCommissionsTab";
import { AFFILIATE_ACCOUNTANT_ROLES, roleMayUse } from "@/components/pms/pmsNavItems";
import { getStoredStaffRole } from "@/lib/pms/auth";

// Accounting - the branch accountant's page (owner, 2026-10-08; the plan is
// docs/ACCOUNTING-PLAN.md in the backend). One tab per part of the job, each
// added as it is built. The tab lives in the address, so a refresh or a
// shared link opens the same one.
const TABS = [
  { key: "day-close", label: "Day Close", Tab: DayCloseTab },
  { key: "cash-up", label: "Cash-Up", Tab: CashUpTab },
  { key: "exceptions", label: "Exceptions", Tab: ExceptionsTab },
  { key: "receivables", label: "Receivables", Tab: ReceivablesTab },
  { key: "deposits", label: "Deposits", Tab: DepositsTab },
  { key: "receipts", label: "Receipts", Tab: ReceiptsTab },
  { key: "flash", label: "Flash Report", Tab: FlashTab },
  { key: "balance", label: "Balance Check", Tab: BalanceTab },
  { key: "tax", label: "Tax & Service", Tab: TaxTab },
  { key: "margin", label: "F&B Margin", Tab: MarginTab },
  { key: "exports", label: "Exports", Tab: ExportsTab },
];
// Affiliate commissions (backend phase-110): the accountant approves and pays
// them - behind Marketing's switch, so the developer only for now.
const AFFILIATES_TAB = { key: "affiliates", label: "Affiliate Commissions", Tab: AffiliateCommissionsTab };

export default function AccountingPage() {
  const router = useRouter();
  const params = useSearchParams();
  const tabs = roleMayUse(getStoredStaffRole(), AFFILIATE_ACCOUNTANT_ROLES) ? [...TABS, AFFILIATES_TAB] : TABS;
  const current = tabs.find((t) => t.key === params.get("tab")) || tabs[0];

  return (
    <div className={page.wrap}>
      <PageHeader
        icon={IoCalculatorOutline}
        tipId="accounting.page"
        title="Accounting"
        description={
          <>
            Sign off each day&apos;s books; check the cash-ups, refunds and discounts, receipt numbers and guest balances; chase what is owed and refund guests&apos; credit; read the day&apos;s flash report and the tax and service charge to pay over; see what food and drink make over what they cost; and download the journal for your books.
          </>
        }
      >
        {tabs.length > 1 && (
          <PageTabs tabs={tabs} active={current.key} onChange={(key) => router.replace(`/pms/accounting?tab=${key}`, { scroll: false })} />
        )}
      </PageHeader>
      <current.Tab />
    </div>
  );
}
