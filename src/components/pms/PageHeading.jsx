import InfoTip from "./InfoTip";
import { HelpButton } from "./GuidedTour";
import { tipText } from "@/lib/pms/tips";

// A page's heading: the brand-tinted icon chip and the heading face,
// Playfair Display (.font-accent) - the same on every PMS page, branch or
// Head Office.
// Usage: <PageHeading icon={IoPeopleOutline}>Staff Accounts</PageHeading>
// `tipId` puts an (i) beside the title: an entry in lib/pms/tips.js saying
// what the page is for (and an abbreviation in full - "OTA Payments").
// `help` (on by default): the "?" that plays this page's guide (GuidedTour).
export default function PageHeading({ icon: Icon, children, badge, tipId, help = true, className = "" }) {
  const tip = tipText(tipId);
  return (
    <div className={`flex items-center gap-5 ${className}`}>
      {Icon && (
        // A solid tile in the brand's colour (2026-12-04 revamp).
        <span className="relative w-[5.2rem] h-[5.2rem] rounded-2xl bg-(--emphasis) text-white flex items-center justify-center shrink-0 shadow-(--shadow-soft)">
          <Icon size={26} aria-hidden="true" />
        </span>
      )}
      <h1 className="font-accent text-5xl md:text-6xl font-bold leading-none tracking-tight text-(--black)">{children}</h1>
      {tip && <InfoTip text={tip} size={22} />}
      {badge}
      {help && <HelpButton kind="page" />}
    </div>
  );
}
