"use client";

import { field } from "@/components/pms/ui";
import { Tip } from "@/components/pms/Tip";

// Every branch with a tick box: the branches a person works at (owner,
// 2026-12-01: one person can run several branches, and opening any of them
// shows all of theirs ticked). `value` is the ticked branch ids, in the
// order they were ticked.
export default function BranchTicks({ id = "branch-ticks", branches, value, onChange, tip = "staffAccounts.branches" }) {
  const ticked = new Set(value.map(Number));
  const toggle = (branchId) => onChange(ticked.has(branchId) ? value.filter((v) => Number(v) !== branchId) : [...value, branchId]);

  return (
    <fieldset className="flex flex-col gap-2 min-w-0">
      <legend className={`${field.label} mb-2`}>
        Branches<Tip id={tip} />
      </legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
        {branches.map((b) => {
          const boxId = `${id}-${b.id}`;
          return (
            <label key={b.id} htmlFor={boxId} className="flex items-center gap-3 text-xl cursor-pointer min-w-0">
              <input id={boxId} type="checkbox" checked={ticked.has(Number(b.id))} onChange={() => toggle(Number(b.id))} className="w-5 h-5 shrink-0 cursor-pointer" />
              <span className="min-w-0">{b.name}</span>
            </label>
          );
        })}
      </div>
      <p className={field.hint}>
        Tick every branch they work at. They sign in once and switch between these branches from the top bar.
      </p>
    </fieldset>
  );
}
