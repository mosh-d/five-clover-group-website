"use client";

import { useDraft } from "@/lib/pms/drafts";
import { useCallback, useEffect, useState } from "react";
import { IoMegaphoneOutline } from "react-icons/io5";
import PageHeader from "@/components/pms/PageHeader";
import PageTabs from "@/components/pms/PageTabs";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import Modal from "@/components/pms/Modal";
import ConfirmPanel from "@/components/pms/ConfirmPanel";
import Notice from "@/components/pms/Notice";
import Pagination from "@/components/pms/Pagination";
import FilterBar, { FilterField } from "@/components/pms/FilterBar";
import BranchTicks from "@/components/pms/hq/BranchTicks";
import EmailMarketingSection from "@/components/pms/hq/EmailMarketingSection";
import AffiliatesSection from "@/components/pms/hq/AffiliatesSection";
import ModuleSwitch from "@/components/pms/hq/ModuleSwitch";
import { StatTile, StatRow } from "@/components/pms/hq/metrics/parts";
import { Tip } from "@/components/pms/Tip";
import { btn, card, field, filter, page, table } from "@/components/pms/ui";
import { formatDate, formatDateTime, money } from "@/lib/pms/format";
import { PmsApiError } from "@/lib/pms/client";
import {
  fetchBranches,
  fetchLoyaltySummary,
  fetchLoyaltySettings,
  updateLoyaltySettings,
  createLoyaltyTier,
  updateLoyaltyTier,
  deleteLoyaltyTier,
  fetchLoyaltyMembers,
  fetchLoyaltyMember,
  adjustLoyaltyPoints,
  setLoyaltyMemberActive,
} from "@/lib/pms/api/hq-api";
import SectionHeading from "@/components/pms/SectionHeading";
import Select from "@/components/pms/Select";
import TableScroll from "@/components/pms/TableScroll";

// Marketing (owner, 2026-12-01; backend phase-108, docs/MARKETING-PLAN.md):
// the Head Digital Marketer's page, with three parts - the Loyalty Program,
// Email Marketing and Affiliates (phase-110). Every change is a dialog:
// fill it in, review what will happen in words, then confirm.

const errorText = (err) => (err instanceof PmsApiError ? err.message : "Could not reach the server. Check your connection and try again.");
const n = (v) => Number(v || 0).toLocaleString("en-NG");

const KIND_LABELS = {
  earn: "Earned",
  reverse: "Taken back",
  redeem: "Spent",
  unredeem: "Given back",
  bonus: "Bonus",
  expire: "Expired",
  adjust: "Adjusted by Head Office",
};

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// A birthday given on a website: day and month, the year only if they gave one.
const birthdayText = (b) => `${b.day} ${MONTH_NAMES[b.month - 1] || ""}${b.year ? ` ${b.year}` : ""}`.trim();

const TIER_BASIS_TEXT = { points: "points earned in the last 12 months", nights: "nights stayed in the last 12 months" };

// ----------------------------------------------------------------- settings

const SETTING_ROWS = [
  ["enabled", "Programme", (v) => (v ? "On" : "Off")],
  ["programme_name", "Name", (v) => v],
  ["branch_ids", "Branches", (v, names) => (v?.length ? names(v) : "Every branch")],
  ["auto_join", "Joining", (v) => (v ? "Every guest with a phone joins at their first check-out" : "Only when the desk adds them")],
  ["earn_per_1000", "Points earned", (v) => `${v} points for every ₦1,000 of room nights paid`],
  ["point_value", "A point is worth", (v) => money(v)],
  ["min_redeem_points", "Fewest points to spend", (v) => `${n(v)} points`],
  ["max_redeem_percent", "Most points can pay", (v) => `${v}% of a stay's room charges`],
  ["welcome_bonus", "Welcome bonus", (v) => (v ? `${n(v)} points` : "None")],
  ["birthday_bonus", "Birthday bonus", (v) => (v ? `${n(v)} points, once a year in the birthday month` : "None")],
  ["expiry_months", "Points expire", (v) => (v ? `After ${v} months with no stay` : "Never")],
  ["tier_basis", "Tiers are reached by", (v) => TIER_BASIS_TEXT[v] || v],
  ["website_signups", "Joining on the websites", (v) => (v ? "On: the Rewards form shows on every site" : "Off: the sites say “Coming soon”")],
  ["unconfirmed_keep_months", "Website sign-ups with no stay", (v) => `Removed after ${v} months`],
];

function SettingsDialog({ settings, branches, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    ...settings,
    expiry_months: settings.expiry_months || "",
    branch_ids: settings.branch_ids || [],
    everyBranch: !settings.branch_ids?.length,
  }));
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const branchNames = (ids) => ids.map((id) => branches.find((b) => Number(b.id) === Number(id))?.name || `Branch ${id}`).join(", ");

  const payload = () => ({
    enabled: Boolean(form.enabled),
    programme_name: String(form.programme_name).trim(),
    branch_ids: form.everyBranch ? [] : form.branch_ids.map(Number),
    auto_join: Boolean(form.auto_join),
    earn_per_1000: Number(form.earn_per_1000),
    point_value: Number(form.point_value),
    min_redeem_points: Number(form.min_redeem_points),
    max_redeem_percent: Number(form.max_redeem_percent),
    welcome_bonus: Number(form.welcome_bonus || 0),
    birthday_bonus: Number(form.birthday_bonus || 0),
    expiry_months: form.expiry_months === "" ? 0 : Number(form.expiry_months),
    tier_basis: form.tier_basis,
    website_signups: Boolean(form.website_signups),
    unconfirmed_keep_months: Number(form.unconfirmed_keep_months),
  });

  const changes = () => {
    const next = payload();
    const before = { ...settings, branch_ids: settings.branch_ids || [], expiry_months: settings.expiry_months || 0 };
    return SETTING_ROWS.filter(([k]) => JSON.stringify(before[k] ?? null) !== JSON.stringify(next[k] ?? null)).map(
      ([k, label, show]) => `${label}: ${show(next[k] || (k === "expiry_months" ? null : next[k]), branchNames)}`,
    );
  };

  const review = (e) => {
    e.preventDefault();
    const p = payload();
    let problem = null;
    if (p.programme_name.length < 2) problem = "Give the programme a name.";
    else if (!(p.earn_per_1000 >= 0)) problem = "Type how many points every ₦1,000 earns.";
    else if (!(p.point_value > 0)) problem = "Type what one point is worth, more than ₦0.";
    else if (!(p.min_redeem_points >= 1)) problem = "The fewest points to spend must be at least 1.";
    else if (!(p.max_redeem_percent >= 1 && p.max_redeem_percent <= 100)) problem = "The most points can pay is a percentage from 1 to 100.";
    else if (!form.everyBranch && !p.branch_ids.length) problem = "Tick at least one branch, or choose Every branch.";
    else if (!(Number.isInteger(p.unconfirmed_keep_months) && p.unconfirmed_keep_months >= 1 && p.unconfirmed_keep_months <= 120)) problem = "Website sign-ups are kept for 1 to 120 months.";
    else if (!changes().length) problem = "Nothing has changed.";
    setError(problem);
    if (!problem) setStep("confirm");
  };

  const save = async () => {
    try {
      setBusy(true);
      setError(null);
      await updateLoyaltySettings(payload());
      onSaved("The Loyalty Program settings were saved.");
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const num = (k, label, tip, extra = {}) => (
    <div className="flex flex-col gap-2">
      <label htmlFor={`loyalty-${k}`} className={field.label}>
        {label}
        <Tip id={tip} />
      </label>
      <input id={`loyalty-${k}`} type="number" inputMode="decimal" min="0" value={form[k]} onChange={set(k)} className={field.input} {...extra} />
    </div>
  );

  return (
    <Modal title="Loyalty Program Settings" onClose={busy ? undefined : onClose} size="lg">
      {step === "confirm" ? (
        <ConfirmPanel
          question="Save these Loyalty Program settings?"
          details={[...changes(), "Points already earned or spent stay as they are; the new settings apply from now on."]}
          confirmLabel="Yes, save the settings"
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={save}
        />
      ) : (
        <form onSubmit={review} className="flex flex-col gap-6">
          {error && <p className={field.error} role="alert">{error}</p>}
          <label className="flex items-center gap-3 text-xl font-semibold cursor-pointer w-fit">
            <input type="checkbox" checked={Boolean(form.enabled)} onChange={set("enabled")} className="w-5 h-5 cursor-pointer" />
            The programme is on
            <Tip id="loyalty.enabled" />
          </label>
          <div className="flex flex-col gap-2">
            <label htmlFor="loyalty-name" className={field.label}>
              Programme name
              <Tip id="loyalty.name" />
            </label>
            <input id="loyalty-name" type="text" maxLength={60} value={form.programme_name} onChange={set("programme_name")} className={field.input} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {num("earn_per_1000", "Points per ₦1,000", "loyalty.earn", { step: "0.01" })}
            {num("point_value", "A point is worth (₦)", "loyalty.pointValue", { step: "0.01" })}
            {num("min_redeem_points", "Fewest points to spend", "loyalty.minRedeem", { step: "1", min: "1" })}
            {num("max_redeem_percent", "Most points can pay (%)", "loyalty.maxRedeem", { step: "1", min: "1", max: "100" })}
            {num("welcome_bonus", "Welcome bonus (points)", "loyalty.welcome", { step: "1" })}
            {num("birthday_bonus", "Birthday bonus (points)", "loyalty.birthday", { step: "1" })}
            <div className="flex flex-col gap-2">
              <label htmlFor="loyalty-expiry_months" className={field.label}>
                Points expire after (months)
                <Tip id="loyalty.expiry" />
              </label>
              <input id="loyalty-expiry_months" type="number" min="0" step="1" value={form.expiry_months} onChange={set("expiry_months")} className={field.input} placeholder="Never" />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="loyalty-tier_basis" className={field.label}>
                Tiers are reached by
                <Tip id="loyalty.tierBasis" />
              </label>
              <Select id="loyalty-tier_basis" value={form.tier_basis} onChange={set("tier_basis")} className={`${field.select} w-full`}>
                <option value="points">Points earned (last 12 months)</option>
                <option value="nights">Nights stayed (last 12 months)</option>
              </Select>
            </div>
          </div>
          <label className="flex items-center gap-3 text-xl cursor-pointer w-fit">
            <input type="checkbox" checked={Boolean(form.auto_join)} onChange={set("auto_join")} className="w-5 h-5 cursor-pointer" />
            Every guest with a phone joins at their first check-out
            <Tip id="loyalty.autoJoin" />
          </label>
          <label className="flex items-center gap-3 text-xl cursor-pointer w-fit">
            <input type="checkbox" checked={Boolean(form.website_signups)} onChange={set("website_signups")} className="w-5 h-5 cursor-pointer" />
            Guests can join on the websites
            <Tip id="loyalty.websiteSignups" />
          </label>
          <div className="flex flex-col gap-2 sm:max-w-sm">
            <label htmlFor="loyalty-unconfirmed_keep_months" className={field.label}>
              Remove website sign-ups with no stay after (months)
              <Tip id="loyalty.keepUnconfirmed" />
            </label>
            <input id="loyalty-unconfirmed_keep_months" type="number" min="1" max="120" step="1" value={form.unconfirmed_keep_months} onChange={set("unconfirmed_keep_months")} className={field.input} />
          </div>
          <fieldset className="flex flex-col gap-3">
            <legend className={`${field.label} mb-2`}>
              Branches taking part
              <Tip id="loyalty.branches" />
            </legend>
            <label className="flex items-center gap-3 text-xl cursor-pointer w-fit">
              <input type="radio" name="loyalty-branches" checked={form.everyBranch} onChange={() => setForm({ ...form, everyBranch: true })} className="w-5 h-5 cursor-pointer" />
              Every branch
            </label>
            <label className="flex items-center gap-3 text-xl cursor-pointer w-fit">
              <input type="radio" name="loyalty-branches" checked={!form.everyBranch} onChange={() => setForm({ ...form, everyBranch: false })} className="w-5 h-5 cursor-pointer" />
              Only these branches
            </label>
            {!form.everyBranch && (
              <BranchTicks id="loyalty-branch" branches={branches} value={form.branch_ids} onChange={(ids) => setForm({ ...form, branch_ids: ids })} tip="loyalty.branches" />
            )}
          </fieldset>
          <button type="submit" className={`${btn.primary} self-start`}>Review</button>
        </form>
      )}
    </Modal>
  );
}

function TierDialog({ tier, basis, onClose, onSaved }) {
  const isNew = !tier;
  const [form, setForm] = useState(() => ({ name: tier?.name || "", threshold: tier?.threshold ?? "", multiplier: tier?.multiplier ?? 1, perks: tier?.perks || "" }));
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const unit = basis === "nights" ? "nights" : "points";
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const review = (e) => {
    e.preventDefault();
    let problem = null;
    if (!form.name.trim()) problem = "Give the tier a name.";
    else if (form.threshold === "" || Number(form.threshold) < 0) problem = `Type the ${unit} it starts at (0 or more).`;
    else if (!(Number(form.multiplier) >= 1 && Number(form.multiplier) <= 10)) problem = "Points are multiplied by 1 to 10.";
    setError(problem);
    if (!problem) setStep("confirm");
  };

  const save = async () => {
    const body = { name: form.name.trim(), threshold: Number(form.threshold), multiplier: Number(form.multiplier), perks: form.perks.trim() || null };
    try {
      setBusy(true);
      setError(null);
      if (isNew) await createLoyaltyTier(body);
      else await updateLoyaltyTier(tier.id, body);
      onSaved(isNew ? `Added the "${body.name}" tier.` : `Saved the "${body.name}" tier.`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={isNew ? "Add Tier" : `Edit Tier — ${tier.name}`} onClose={busy ? undefined : onClose} size="sm">
      {step === "confirm" ? (
        <ConfirmPanel
          question={isNew ? `Add the "${form.name.trim()}" tier?` : `Save the "${form.name.trim()}" tier?`}
          details={[
            `Reached at ${n(form.threshold)} ${TIER_BASIS_TEXT[basis] || unit}.`,
            `Points earned ×${Number(form.multiplier)}.`,
            form.perks.trim() ? `Perks shown at check-in: ${form.perks.trim()}` : "No perks shown at check-in.",
          ]}
          confirmLabel={isNew ? "Yes, add the tier" : "Yes, save the tier"}
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={save}
        />
      ) : (
        <form onSubmit={review} className="flex flex-col gap-5">
          {error && <p className={field.error} role="alert">{error}</p>}
          <div className="flex flex-col gap-2">
            <label htmlFor="tier-name" className={field.label}>Name<Tip id="loyalty.tierName" /></label>
            <input id="tier-name" type="text" maxLength={40} value={form.name} onChange={set("name")} className={field.input} placeholder="e.g. Gold" />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="tier-threshold" className={field.label}>Starts at ({unit})<Tip id="loyalty.tierThreshold" /></label>
            <input id="tier-threshold" type="number" min="0" step="1" value={form.threshold} onChange={set("threshold")} className={field.input} disabled={!isNew && tier.threshold === 0} />
            {!isNew && tier.threshold === 0 && <p className={field.hint}>The first tier always starts at 0, so every member has a tier.</p>}
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="tier-multiplier" className={field.label}>Points multiplied by<Tip id="loyalty.tierMultiplier" /></label>
            <input id="tier-multiplier" type="number" min="1" max="10" step="0.05" value={form.multiplier} onChange={set("multiplier")} className={field.input} />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="tier-perks" className={field.label}>Perks<Tip id="loyalty.tierPerks" /></label>
            <textarea id="tier-perks" maxLength={500} rows={3} value={form.perks} onChange={set("perks")} className={field.textarea} placeholder="e.g. Late check-out on request" />
          </div>
          <button type="submit" className={`${btn.primary} self-start`}>Review</button>
        </form>
      )}
    </Modal>
  );
}

function SettingsView({ branches, onNotice }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // Kept, so leaving the page and coming back lands on it again (owner, 2026-12-02).
  const [dialog, setDialog] = useDraft("dialog:MarketingPage:SettingsView", null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetchLoyaltySettings()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((err) => setError(errorText(err)));
  }, []);
  useEffect(load, [load]);

  const saved = (message) => {
    setDialog(null);
    setBusy(false);
    onNotice(message);
    load();
  };
  const branchNames = (ids) => ids.map((id) => branches.find((b) => Number(b.id) === Number(id))?.name || `Branch ${id}`).join(", ");

  if (error) return <p className={`${field.error} w-full`} role="alert">{error}</p>;
  if (!data) return <div className="w-full flex justify-center py-10"><LoadingSpinner size="lg" /></div>;
  const { settings, tiers } = data;
  const unit = settings.tier_basis === "nights" ? "nights" : "points";

  // Never null while drawing (null = no dialog open): the React Compiler
  // reads a dialog's fields before checking one is open, which crashed
  // the Campaigns tab (2026-12-03), even with ?. in the source.
  const openDialog = dialog || {};
  return (
    <div className="w-full flex flex-col gap-10">
      <section className="w-full flex flex-col gap-4">
        <div className="w-full flex flex-wrap items-end justify-between gap-3">
          <h2 className={page.sectionTitle}>Programme<Tip id="loyalty.settings" /></h2>
          <button type="button" className={btn.primary} onClick={() => setDialog({ kind: "settings" })}>Edit Settings</button>
        </div>
        <dl className={`${card.surface} w-full grid grid-cols-1 md:grid-cols-[18rem_1fr] gap-x-6 gap-y-3 p-6 text-xl`}>
          {SETTING_ROWS.map(([k, label, show]) => (
            <div key={k} className="contents">
              <dt className="font-semibold text-(--text-color)/68">{label}</dt>
              <dd>{show(settings[k], branchNames)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="w-full flex flex-col gap-4">
        <div className="w-full flex flex-wrap items-end justify-between gap-3">
          <h2 className={page.sectionTitle}>Tiers<Tip id="loyalty.tiers" /></h2>
          <button type="button" className={btn.primary} onClick={() => setDialog({ kind: "tier", tier: null })}>+ Add Tier</button>
        </div>
        <p className={page.sectionIntro}>A member is in the highest tier they have reached by {TIER_BASIS_TEXT[settings.tier_basis]}.</p>
        <div className={table.card}>
          <TableScroll>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={table.th}>Tier<Tip id="loyalty.col.tier" /></th>
                  <th className={table.th}>Starts At<Tip id="loyalty.col.threshold" /></th>
                  <th className={table.th}>Points ×<Tip id="loyalty.col.multiplier" /></th>
                  <th className={table.th}>Perks<Tip id="loyalty.col.perks" /></th>
                  <th className={table.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {tiers.map((t) => (
                  <tr key={t.id} className={table.row}>
                    <td className={`${table.td} font-semibold`}>{t.name}</td>
                    <td className={table.td}>{n(t.threshold)} {unit}</td>
                    <td className={table.td}>×{Number(t.multiplier)}</td>
                    <td className={`${table.td} whitespace-normal min-w-[16rem]`}>{t.perks || "—"}</td>
                    <td className={table.td}>
                      <div className={table.actions}>
                        <button type="button" className={btn.rowSecondary} onClick={() => setDialog({ kind: "tier", tier: t })}>Edit</button>
                        {t.threshold !== 0 && (
                          <button type="button" className={btn.rowDanger} onClick={() => setDialog({ kind: "remove", tier: t })}>Remove</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      </section>

      {openDialog.kind === "settings" && <SettingsDialog settings={settings} branches={branches} onClose={() => setDialog(null)} onSaved={saved} />}
      {openDialog.kind === "tier" && <TierDialog tier={openDialog.tier} basis={settings.tier_basis} onClose={() => setDialog(null)} onSaved={saved} />}
      {openDialog.kind === "remove" && (
        <Modal title={`Remove Tier — ${dialog.tier.name}`} onClose={busy ? undefined : () => setDialog(null)} size="sm">
          <ConfirmPanel
            question={`Remove the "${dialog.tier.name}" tier?`}
            details={["Its members move to the highest tier below it they have reached.", "Points they hold stay."]}
            confirmLabel="Yes, remove it"
            busyLabel="Removing..."
            danger
            busy={busy}
            error={dialog.error}
            backLabel="Cancel"
            onBack={() => setDialog(null)}
            onConfirm={async () => {
              try {
                setBusy(true);
                await deleteLoyaltyTier(dialog.tier.id);
                saved(`Removed the "${dialog.tier.name}" tier.`);
              } catch (err) {
                setBusy(false);
                setDialog({ ...dialog, error: errorText(err) });
              }
            }}
          />
        </Modal>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ members

function AdjustPanel({ member, onDone, onCancel }) {
  const [form, setForm] = useState({ direction: "add", points: "", note: "" });
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const signed = (form.direction === "add" ? 1 : -1) * Math.trunc(Number(form.points) || 0);

  const review = (e) => {
    e.preventDefault();
    let problem = null;
    if (!(Math.abs(signed) > 0)) problem = "Type how many points.";
    else if (signed < 0 && -signed > member.balance) problem = `They hold ${n(member.balance)} points, so at most that many can be taken away.`;
    else if (form.note.trim().length < 3) problem = "Say why the points are changing. It goes in the member's history.";
    setError(problem);
    if (!problem) setStep("confirm");
  };

  if (step === "confirm") {
    return (
      <ConfirmPanel
        question={`${signed > 0 ? "Add" : "Take away"} ${n(Math.abs(signed))} points ${signed > 0 ? "to" : "from"} ${member.name}?`}
        details={[`Balance: ${n(member.balance)} → ${n(member.balance + signed)} points.`, `Reason: ${form.note.trim()}`]}
        confirmLabel="Yes, change the points"
        busyLabel="Saving..."
        danger={signed < 0}
        busy={busy}
        error={error}
        onBack={() => setStep("form")}
        onConfirm={async () => {
          try {
            setBusy(true);
            setError(null);
            await adjustLoyaltyPoints(member.id, { points: signed, note: form.note.trim() });
            onDone(`${signed > 0 ? "Added" : "Took away"} ${n(Math.abs(signed))} points ${signed > 0 ? "to" : "from"} ${member.name}.`);
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      />
    );
  }
  return (
    <form onSubmit={review} className="flex flex-col gap-5">
      {error && <p className={field.error} role="alert">{error}</p>}
      <fieldset className="flex flex-wrap gap-6">
        <legend className={`${field.label} mb-2`}>Change<Tip id="loyalty.adjust" /></legend>
        {[["add", "Add points"], ["take", "Take points away"]].map(([v, label]) => (
          <label key={v} className="flex items-center gap-3 text-xl cursor-pointer">
            <input type="radio" name="adjust-direction" checked={form.direction === v} onChange={() => setForm({ ...form, direction: v })} className="w-5 h-5 cursor-pointer" />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-2">
        <label htmlFor="adjust-points" className={field.label}>Points<Tip id="loyalty.adjustPoints" /></label>
        <input id="adjust-points" type="number" min="1" step="1" value={form.points} onChange={(e) => setForm({ ...form, points: e.target.value })} className={field.input} />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="adjust-note" className={field.label}>Reason<Tip id="loyalty.adjustNote" /></label>
        <textarea id="adjust-note" maxLength={500} rows={3} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={field.textarea} placeholder="e.g. Points for a stay at a branch not yet on the PMS" />
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={btn.primary}>Review</button>
        <button type="button" className={btn.secondary} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function MemberDialog({ memberId, onClose, onChanged }) {
  const [m, setM] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("view");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = useCallback(() => {
    fetchLoyaltyMember(memberId)
      .then(setM)
      .catch((err) => setError(errorText(err)));
  }, [memberId]);
  useEffect(load, [load]);

  const done = (message) => {
    setMode("view");
    setBusy(false);
    setNotice(message);
    load();
    onChanged();
  };

  const unit = m?.tier_basis === "nights" ? "nights" : "points";
  return (
    <Modal title={m ? `Member — ${m.name}` : "Member"} onClose={busy ? undefined : onClose} size="lg" loading={!m && !error}>
      {error && <p className={field.error} role="alert">{error}</p>}
      {m && mode === "adjust" && <AdjustPanel member={m} onDone={done} onCancel={() => setMode("view")} />}
      {m && mode === "freeze" && (
        <ConfirmPanel
          question={m.is_active ? `Freeze ${m.name}'s points?` : `Unfreeze ${m.name}'s points?`}
          details={m.is_active ? ["They earn nothing and cannot spend points until unfrozen.", "The points they hold stay."] : ["They earn and spend points again from now on."]}
          confirmLabel={m.is_active ? "Yes, freeze" : "Yes, unfreeze"}
          busyLabel="Saving..."
          danger={m.is_active}
          busy={busy}
          backLabel="Cancel"
          onBack={() => setMode("view")}
          onConfirm={async () => {
            try {
              setBusy(true);
              await setLoyaltyMemberActive(m.id, !m.is_active);
              done(m.is_active ? `Froze ${m.name}'s points.` : `Unfroze ${m.name}'s points.`);
            } catch (err) {
              setBusy(false);
              setError(errorText(err));
            }
          }}
        />
      )}
      {m && mode === "view" && (
        <div className="flex flex-col gap-8">
          <Notice message={notice} onDismiss={() => setNotice(null)} />
          <dl className="grid grid-cols-1 sm:grid-cols-[14rem_1fr] gap-x-6 gap-y-3 text-xl">
            <dt className="font-semibold text-(--text-color)/68">Points</dt>
            <dd>{n(m.balance)} (worth {money(m.value)}){!m.is_active && <span className="ml-3 text-sm font-bold uppercase px-2.5 py-1 rounded-full bg-gray-200 text-gray-700">Frozen</span>}</dd>
            <dt className="font-semibold text-(--text-color)/68">Tier</dt>
            <dd>
              {m.tier?.name || "—"} ({n(m.metric)} {unit} in 12 months)
              {m.next_tier && <span className="block text-lg text-(--text-color)/68">{n(m.next_tier.remaining)} more {unit} to {m.next_tier.tier.name}</span>}
            </dd>
            <dt className="font-semibold text-(--text-color)/68">Phone</dt>
            <dd>{m.phone || "—"}</dd>
            {m.email && (
              <>
                <dt className="font-semibold text-(--text-color)/68">Email</dt>
                <dd className="break-all">{m.email}</dd>
              </>
            )}
            {m.birthday && (
              <>
                <dt className="font-semibold text-(--text-color)/68">Birthday</dt>
                <dd>{birthdayText(m.birthday)}</dd>
              </>
            )}
            <dt className="font-semibold text-(--text-color)/68">Email offers</dt>
            <dd>{m.consent ? (m.consent.consent ? `Yes (${formatDate(m.consent.at)})` : `No (${formatDate(m.consent.at)})`) : "Not asked yet"}</dd>
            <dt className="font-semibold text-(--text-color)/68">Joined</dt>
            <dd>
              {formatDate(m.joined_at)}
              {m.source === "website" && (
                <span className="block text-lg text-(--text-color)/68">
                  On a website{m.confirmed_at ? `, confirmed at check-out on ${formatDate(m.confirmed_at)}` : ": not confirmed yet (confirmed at the check-out of their first stay)"}
                </span>
              )}
            </dd>
            <dt className="font-semibold text-(--text-color)/68">Last stay</dt>
            <dd>{m.last_stay_at ? formatDate(m.last_stay_at) : "—"}</dd>
          </dl>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={btn.primary} onClick={() => setMode("adjust")}>Adjust Points</button>
            <button type="button" className={m.is_active ? btn.secondary : btn.success} onClick={() => setMode("freeze")}>{m.is_active ? "Freeze" : "Unfreeze"}</button>
          </div>
          <section className="flex flex-col gap-3">
            <h3 className="text-2xl font-bold">History<Tip id="loyalty.history" /></h3>
            <div className={table.card}>
              <TableScroll>
                <table className={table.el}>
                  <thead>
                    <tr className={table.headRow}>
                      <th className={table.th}>When</th>
                      <th className={table.th}>What</th>
                      <th className={table.th}>Points</th>
                      <th className={table.th}>Branch</th>
                      <th className={table.th}>By</th>
                      <th className={table.th}>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {m.ledger.length === 0 ? (
                      <tr><td colSpan={6} className={table.empty}>No points yet.</td></tr>
                    ) : (
                      m.ledger.map((l) => (
                        <tr key={l.id} className={table.row}>
                          <td className={table.td}>{formatDateTime(l.created_at)}</td>
                          <td className={table.td}>{KIND_LABELS[l.kind] || l.kind}{l.value ? ` (${money(l.value)})` : ""}</td>
                          <td className={`${table.td} font-semibold ${l.points < 0 ? "text-red-700" : "text-green-700"}`}>{l.points > 0 ? "+" : ""}{n(l.points)}</td>
                          <td className={table.td}>{l.branch || "—"}</td>
                          <td className={table.td}>{l.by_name || "—"}</td>
                          <td className={`${table.td} whitespace-normal min-w-[14rem]`}>{l.note || ""}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </TableScroll>
            </div>
          </section>
        </div>
      )}
    </Modal>
  );
}

function MembersView({ tiers, onNotice }) {
  const [search, setSearch] = useDraft("filters:loyalty:members:search", "");
  const [applied, setApplied] = useDraft("filters:loyalty:members:applied", { search: "", tier: "", joined: "" });
  const [tier, setTier] = useDraft("filters:loyalty:members:tier", "");
  const [joined, setJoined] = useDraft("filters:loyalty:members:joined", "");
  const [pageNo, setPageNo] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // Kept, so leaving the page and coming back lands on it again (owner, 2026-12-02).
  const [open, setOpen] = useDraft("dialog:MarketingPage:MembersView", null);

  const load = useCallback(() => {
    fetchLoyaltyMembers({ search: applied.search || undefined, tier: applied.tier || undefined, joined: applied.joined || undefined, page: pageNo })
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((err) => setError(errorText(err)));
  }, [applied, pageNo]);
  useEffect(load, [load]);

  const unit = data?.tier_basis === "nights" ? "nights" : "points";
  const totalPages = data ? Math.ceil(data.total / data.page_size) : 0;

  return (
    <div className="w-full flex flex-col gap-6">
      <SectionHeading title="Members" tip="loyalty.members.heading" />
      <form
        className="w-full"
        onSubmit={(e) => {
          e.preventDefault();
          setPageNo(1);
          setApplied({ search: search.trim(), tier, joined });
        }}
      >
        <FilterBar
          actions={
            <button type="submit" className={filter.primary}>Search</button>
          }
        >
          <FilterField label="Name or phone" tip="loyalty.search" htmlFor="loyalty-search" wide>
            <input id="loyalty-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} className={filter.input} placeholder="e.g. Ada or 0803..." />
          </FilterField>
          <FilterField label="Tier" tip="loyalty.tierFilter" htmlFor="loyalty-tier">
            <Select id="loyalty-tier" value={tier} onChange={(e) => setTier(e.target.value)} className={filter.select}>
              <option value="">Every tier</option>
              {tiers.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
            </Select>
          </FilterField>
          <FilterField label="Joined" tip="loyalty.joinedFilter" htmlFor="loyalty-joined">
            <Select id="loyalty-joined" value={joined} onChange={(e) => setJoined(e.target.value)} className={filter.select}>
              <option value="">Anywhere</option>
              <option value="website">On a website</option>
              <option value="unconfirmed">On a website, not confirmed yet</option>
            </Select>
          </FilterField>
        </FilterBar>
      </form>
      {error && <p className={`${field.error} w-full`} role="alert">{error}</p>}
      {!data && !error ? (
        <div className="w-full flex justify-center py-10"><LoadingSpinner size="lg" /></div>
      ) : data ? (
        <>
          <div className={table.card}>
            <TableScroll>
              <table className={table.el}>
                <thead>
                  <tr className={table.headRow}>
                    <th className={`${table.th} ${table.stickyTh}`}>Member<Tip id="loyalty.col.member" /></th>
                    <th className={table.th}>Tier<Tip id="loyalty.col.memberTier" /></th>
                    <th className={table.th}>Points<Tip id="loyalty.col.points" /></th>
                    <th className={table.th}>12-Month {unit === "nights" ? "Nights" : "Points"}<Tip id="loyalty.col.metric" /></th>
                    <th className={table.th}>Stays<Tip id="loyalty.col.stays" /></th>
                    <th className={table.th}>Branches<Tip id="loyalty.col.branches" /></th>
                    <th className={table.th}>Last Stay<Tip id="loyalty.col.lastStay" /></th>
                    <th className={table.th}>Joined<Tip id="loyalty.col.joined" /></th>
                    <th className={table.th}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.members.length === 0 ? (
                    <tr><td colSpan={9} className={table.empty}>{applied.search || applied.tier || applied.joined ? "No members match." : "No members yet. Guests join at their first check-out once the programme is on."}</td></tr>
                  ) : (
                    data.members.map((m) => (
                      <tr key={m.id} className={table.row}>
                        <td className={`${table.td} ${table.stickyTd}`}>
                          <span className="font-semibold">{m.name}</span>
                          {m.phone && <span className="block text-lg text-(--text-color)/68">{m.phone}</span>}
                        </td>
                        <td className={table.td}>{m.tier || "—"}{!m.is_active && <span className="ml-2 text-sm font-bold uppercase px-2 py-0.5 rounded-full bg-gray-200 text-gray-700">Frozen</span>}</td>
                        <td className={`${table.td} font-semibold`}>{n(m.points_balance)}</td>
                        <td className={table.td}>{n(m.metric)}</td>
                        <td className={table.td}>{n(m.stays)}</td>
                        <td className={table.td}>{n(m.branches)}</td>
                        <td className={table.td}>{m.last_stay_at ? formatDate(m.last_stay_at) : "—"}</td>
                        <td className={table.td}>
                          {formatDate(m.joined_at)}
                          {m.joined_branch && <span className="block text-lg text-(--text-color)/68">{m.joined_branch}</span>}
                          {m.source === "website" && (
                            <span className="block text-lg text-(--text-color)/68">{m.confirmed ? "On a website" : "On a website, not confirmed yet"}</span>
                          )}
                        </td>
                        <td className={table.td}>
                          <button type="button" className={btn.rowPrimary} onClick={() => setOpen(m.id)}>View</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </TableScroll>
          </div>
          <Pagination page={pageNo} totalPages={totalPages} onPage={setPageNo} />
        </>
      ) : null}
      {open && (
        <MemberDialog
          memberId={open}
          onClose={() => setOpen(null)}
          onChanged={() => {
            load();
            onNotice(null);
          }}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ loyalty

function LoyaltySection() {
  const [view, setView] = useState("members");
  const [summary, setSummary] = useState(null);
  const [tiers, setTiers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const loadSummary = useCallback(() => {
    Promise.all([fetchLoyaltySummary(), fetchLoyaltySettings()])
      .then(([s, settings]) => {
        setSummary(s);
        setTiers(settings.tiers);
        setError(null);
      })
      .catch((err) => setError(errorText(err)));
  }, []);
  useEffect(loadSummary, [loadSummary]);
  useEffect(() => {
    fetchBranches().then((b) => setBranches(b || [])).catch(() => {});
  }, []);

  const showNotice = (message) => {
    if (message) setNotice(message);
    loadSummary();
  };

  return (
    <section className="w-full flex flex-col gap-8">
      <Notice message={notice} onDismiss={() => setNotice(null)} />
      {error && <p className={`${field.error} w-full`} role="alert">{error}</p>}
      <ModuleSwitch
        name="The Loyalty Program"
        tip="loyalty.switch"
        on={summary ? Boolean(summary.enabled) : null}
        onText="Finished stays earn points and the desk can spend them on the Room bill."
        offText="Nothing is earned or spent. Members and their points stay as they are."
        onToggle={(enabled) => updateLoyaltySettings({ enabled })}
        onDone={showNotice}
      />
      {summary && (
        <>
          <StatRow>
            <StatTile label="Members" tip="loyalty.members" value={n(summary.members)} sub={`${n(summary.active_members)} stayed in the last 12 months`} />
            <StatTile label="Points Held" tip="loyalty.outstanding" value={n(summary.points_outstanding)} sub={`Worth ${money(summary.outstanding_value)} if all were spent`} />
            <StatTile label="Discounts Given" tip="loyalty.discountGiven" value={money(summary.discount_given)} sub="Taken off bills with points, since the start" />
          </StatRow>
          <StatRow>
            <StatTile label="Earned This Month" tip="loyalty.earnedMonth" value={n(summary.earned_this_month)} sub="Points from stays and bonuses" />
            <StatTile label="Spent This Month" tip="loyalty.spentMonth" value={n(summary.spent_this_month)} sub="Points used on bills" />
            <StatTile label="Programme" tip="loyalty.status" value={summary.enabled ? "On" : "Off"} sub={summary.programme_name} />
          </StatRow>
        </>
      )}
      <PageTabs
        tabs={[
          { key: "members", label: "Members" },
          { key: "settings", label: "Settings" },
        ]}
        active={view}
        onChange={setView}
      />
      {view === "members" && <MembersView tiers={tiers} onNotice={showNotice} />}
      {view === "settings" && <SettingsView branches={branches} onNotice={showNotice} />}
    </section>
  );
}

export default function MarketingPage() {
  const [tab, setTab] = useState("loyalty");
  return (
    <div className={`${page.wrap} gap-[3rem]!`}>
      <PageHeader icon={IoMegaphoneOutline} tipId="marketing.page" title="Marketing" description="The Loyalty Program, email offers and affiliates, for every branch.">
        <PageTabs
          tabs={[
            { key: "loyalty", label: "Loyalty Program" },
            { key: "email", label: "Email Marketing" },
            { key: "affiliates", label: "Affiliates" },
          ]}
          active={tab}
          onChange={setTab}
        />
      </PageHeader>
      {tab === "loyalty" && <LoyaltySection />}
      {tab === "email" && <EmailMarketingSection />}
      {tab === "affiliates" && <AffiliatesSection />}
    </div>
  );
}
