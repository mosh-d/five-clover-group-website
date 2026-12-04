import { Tip } from "./Tip";
import { page } from "./ui";

// The heading at the top of a tab's content, with its (i) (owner, 2026-12-04:
// "The same way we have this heading and the i icon for info [on Future
// Booking], we should have it for other booking types and every other page
// that needs one"). A tab itself never carries an (i) (owner, 2026-10-05), so
// the heading under it is where the tab's explanation goes.
//
// <SectionHeading title="Stock" tip="inventory.stock.heading" />
export default function SectionHeading({ title, tip, id, as: Tag = "h2", children }) {
  return (
    <div className="w-full">
      <Tag id={id} className={page.sectionTitle}>
        {title}
        {tip && <Tip id={tip} />}
      </Tag>
      {children && <p className={`${page.sectionIntro} mt-1`}>{children}</p>}
    </div>
  );
}
