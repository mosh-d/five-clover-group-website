"use client";

import Link from "next/link";
import { useRewardsStatus } from "@/lib/rewards";

// The footer's Rewards link: shown only while Head Office has website
// sign-ups switched on (backend phase-112).
export default function RewardsFooterLink() {
  const rewards = useRewardsStatus();
  if (!rewards?.open) return null;
  return (
    <Link href="/rewards" className="underline">
      {rewards.programme_name}
    </Link>
  );
}
