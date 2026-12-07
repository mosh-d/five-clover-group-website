"use client";

import { useRef } from "react";
import { IoHelpCircleOutline } from "react-icons/io5";
import PageHeader from "@/components/pms/PageHeader";
import { usePmsSession } from "@/components/pms/PmsSessionContext";
import { canOpen } from "@/components/pms/pmsNavItems";
import { HELP_SECTIONS } from "@/components/pms/help/sections";
import { card, page } from "@/components/pms/ui";
import { Tip } from "@/components/pms/Tip";

// Help & Workflow Guide - the branch PMS's Help page. A section describes a
// page, so it shows exactly when this role can open that page: the guide
// follows the sidebar's own role matrix rather than keeping a second copy.
export default function PmsHelpPage() {
  const { role } = usePmsSession();
  const sections = HELP_SECTIONS.filter((s) => canOpen(role, s.id));
  const jumpRef = useRef(null);

  // Scrolls the page area so the section's heading lands just below the
  // pinned row of jump links, never hidden under it.
  const scrollTo = (id) => {
    const target = document.getElementById(id);
    const scroller = target?.closest("main");
    if (!target || !scroller) return;
    const pinned = jumpRef.current?.getBoundingClientRect().height || 0;
    const top = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - pinned - 16;
    scroller.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  };

  return (
    <div className={`${page.wrap} gap-[3rem]!`}>
      <PageHeader
        icon={IoHelpCircleOutline}
        tipId="help.page"
        title="Help & Workflow Guide"
        description={<>What each page does, in plain words. Jump to a section:<Tip id="help.jump" /></>}
      />

      {/* The jump links stay pinned at the top of the page area as it
          scrolls (owner, 2026-11-30: "so we can pick sections to scroll to
          without having to scroll all the way up"). Edge to edge, on the
          page's own colour, so the guide scrolls cleanly under them. On a
          phone they are one line that slides sideways, not eight rows
          covering the screen. They scroll to a section, so they are links,
          not switches. */}
      <nav
        ref={jumpRef}
        aria-label="Jump to a section"
        className="sticky -top-12 max-sm:-top-8 z-20 self-stretch -mx-12 max-lg:-mx-8 max-sm:-mx-4 px-12 max-lg:px-8 max-sm:px-4 py-4 bg-(--background-color) border-b border-(--accent-2)"
      >
        <div className="flex gap-3 text-xl flex-wrap max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:pb-1">
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => scrollTo(s.id)}
              className="shrink-0 whitespace-nowrap flex items-center gap-2 px-5 py-3 rounded-lg font-bold cursor-pointer transition-all bg-black/4 hover:bg-black/8"
            >
              <s.icon size={18} className="shrink-0" />
              {s.label}
            </button>
          ))}
        </div>
      </nav>

      <div className="w-full flex flex-col gap-8">
        {sections.map((s) => (
          <section key={s.id} id={s.id} className="w-full flex flex-col gap-4">
            <div className="flex items-center gap-4">
              <span className="w-[3.6rem] h-[3.6rem] rounded-xl bg-(--emphasis)/10 text-(--emphasis) flex items-center justify-center shrink-0">
                <s.icon size={20} />
              </span>
              <h2 className={page.sectionTitle}>{s.label}</h2>
            </div>
            <div className={`${card.surface} p-8 flex flex-col gap-4 w-full`}>
              <p className="text-2xl text-(--text-color)/84">{s.summary}</p>
              <ul className="flex flex-col gap-3 list-disc pl-6">
                {s.workflow.map((line, i) => (
                  <li key={i} className="text-xl leading-relaxed text-(--text-color)/76">{line}</li>
                ))}
              </ul>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
