"use client";
"use no memo";

// Carried over from the branch PMS's components/shared/PageOrSection.jsx (2026-09-28).
import PageHeading from "@/components/pms/PageHeading";
import { Tip } from "@/components/pms/Tip";
import { page } from "@/components/pms/ui";

// A sales page renders two ways (owner, 2026-09-24): on its own route with
// its own page heading, or as one part of a combined page - F&B Sales holds
// the guest and non-guest halves, Laundry Sales does the same. The body is
// identical either way; only the frame around it changes, so neither page
// can drift from the other.
//
// hideTitle drops the heading. The combined pages used it for their tabs
// (owner, 2026-09-25) until the owner asked for a heading with its (i) under
// every tab (2026-12-04), so the (i) can say what the tab is for.
// `tipId`: the (i) after the title (lib/pms/tips.js).
export default function PageOrSection({ asSection = false, hideTitle = false, icon, title, dataComponent, tipId, children }) {
  if (asSection) {
    return (
      <section
        data-component={dataComponent}
        aria-label={title}
        className="w-full flex flex-col items-start gap-[3rem]"
      >
        {!hideTitle && (
          <h2 className={page.sectionTitle}>
            {title}
            {tipId && <Tip id={tipId} />}
          </h2>
        )}
        {children}
      </section>
    );
  }
  return (
    <div
      data-component={dataComponent}
      className="flex flex-col items-start gap-[3rem]"
    >
      <PageHeading icon={icon} tipId={tipId}>{title}</PageHeading>
      {children}
    </div>
  );
}
