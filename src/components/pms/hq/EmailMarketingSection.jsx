"use client";

import { useDraft } from "@/lib/pms/drafts";
import { useCallback, useEffect, useState } from "react";
import PageTabs from "@/components/pms/PageTabs";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import Modal from "@/components/pms/Modal";
import ConfirmPanel from "@/components/pms/ConfirmPanel";
import Notice from "@/components/pms/Notice";
import BranchTicks from "@/components/pms/hq/BranchTicks";
import ModuleSwitch from "@/components/pms/hq/ModuleSwitch";
import { DateRangeFields } from "@/components/pms/FilterBar";
import { StatTile, StatRow } from "@/components/pms/hq/metrics/parts";
import { Tip } from "@/components/pms/Tip";
import { btn, card, field, page, table } from "@/components/pms/ui";
import MoneyInput from "@/components/pms/MoneyInput";
import { formatDate, formatDateTime, money } from "@/lib/pms/format";
import { PmsApiError } from "@/lib/pms/client";
import {
  fetchBranches,
  fetchLoyaltySettings,
  fetchEmailOverview,
  fetchEmailSettings,
  updateEmailSettings,
  fetchEmailTemplates,
  createEmailTemplate,
  updateEmailTemplate,
  deleteEmailTemplate,
  previewEmail,
  sendTestEmail,
  fetchEmailAudiences,
  previewEmailAudience,
  createEmailAudience,
  updateEmailAudience,
  deleteEmailAudience,
  fetchEmailCampaigns,
  fetchEmailCampaignRecipients,
  createEmailCampaign,
  updateEmailCampaign,
  scheduleEmailCampaign,
  cancelEmailCampaign,
  deleteEmailCampaign,
  fetchEmailAutomations,
  saveEmailAutomation,
} from "@/lib/pms/api/hq-api";
import SectionHeading from "@/components/pms/SectionHeading";
import Select from "@/components/pms/Select";
import TableScroll from "@/components/pms/TableScroll";

// Email Marketing (owner, 2026-12-01; backend phase-109): offers go only to
// guests whose latest answer to "Send me offers and news" is yes. Templates
// in each hotel's colours, saved audiences, campaigns sent now or later,
// automatic emails, and the sending settings. Every change is a dialog: fill
// it in, review it in words, confirm.

const errorText = (err) => (err instanceof PmsApiError ? err.message : "Could not reach the server. Check your connection and try again.");
const n = (v) => Number(v || 0).toLocaleString("en-NG");
const pctOf = (part, whole) => (whole ? `${Math.round((Number(part) / Number(whole)) * 100)}%` : "—");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const BRAND_OPTIONS = [
  ["fc", "Five Clover"],
  ["ci", "Caritas Inn"],
  ["rr", "Ring Ruby"],
];
const STATUS_STYLES = {
  draft: ["Draft", "bg-gray-100 text-gray-700"],
  scheduled: ["Scheduled", "bg-blue-100 text-blue-700"],
  sending: ["Sending", "bg-yellow-100 text-yellow-800"],
  sent: ["Sent", "bg-green-100 text-green-700"],
  cancelled: ["Stopped", "bg-red-100 text-red-700"],
};
const AUTOMATIONS = {
  post_stay: { name: "Thank you after a stay", what: "Goes the given number of days after a guest checks out.", days: "Days after check-out", min: 0 },
  birthday: { name: "Happy birthday", what: "Goes on the guest's birthday, from the date of birth on their guest record.", days: null },
  win_back: { name: "We miss you", what: "Goes when a guest's last stay was the given number of months ago.", days: "Months with no stay", min: 1 },
  points_expiring: { name: "Points about to expire", what: "Goes the given number of days before a member's points expire (when Loyalty points expire).", days: "Days before they expire", min: 1 },
};

function StatusTag({ status }) {
  const [label, cls] = STATUS_STYLES[status] || [status, "bg-gray-100 text-gray-700"];
  return <span className={`text-sm font-bold uppercase tracking-wide px-2.5 py-1 rounded-full whitespace-nowrap ${cls}`}>{label}</span>;
}

const Spinner = () => (
  <div className="w-full flex justify-center py-10">
    <LoadingSpinner size="lg" />
  </div>
);

// ------------------------------------------------------------------ overview

function OverviewView() {
  const [o, setO] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    fetchEmailOverview().then(setO).catch((err) => setError(errorText(err)));
  }, []);
  if (error) return <p className={`${field.error} w-full`} role="alert">{error}</p>;
  if (!o) return <Spinner />;
  return (
    <div className="w-full flex flex-col gap-6">
      <SectionHeading title="Overview" tip="email.overview.heading" />
      {!o.setup.configured && (
        <p className={`${field.error} w-full`} role="status">Email is not set up on the server (RESEND_API_KEY is missing), so nothing is sent yet.</p>
      )}
      <StatRow>
        <StatTile label="Said Yes" tip="email.yes" value={n(o.yes)} sub={`${n(o.reachable)} with an email we can send to`} />
        <StatTile label="Said No" tip="email.no" value={n(o.no)} sub="Including everyone who unsubscribed" />
        <StatTile label="Sent Today" tip="email.today" value={`${n(o.sent_today)} of ${n(o.daily_limit)}`} sub={`${n(o.queued)} waiting to go`} />
      </StatRow>
      <StatRow>
        <StatTile label="Sent (30 Days)" tip="email.sent30" value={n(o.sent_30)} sub={`${n(o.unsubscribed_30)} unsubscribed`} />
        <StatTile label="Opened / Clicked" tip="email.engagement" value={`${pctOf(o.opened_30, o.sent_30)} / ${pctOf(o.clicked_30, o.sent_30)}`} sub={`${n(o.opened_30)} opened, ${n(o.clicked_30)} clicked`} />
        <StatTile label="Bookings From Email" tip="email.bookings" value={n(o.bookings_30)} sub={`${money(o.booking_value_30)} booked after a click, last 30 days`} />
      </StatRow>
    </div>
  );
}

// ----------------------------------------------------------------- templates

const EMPTY_TEMPLATE = { name: "", subject: "", preview_text: "", heading: "", body: "", image_url: "", button_text: "", button_url: "" };

function TemplateDialog({ template, branches, onClose, onSaved }) {
  const isNew = !template;
  const [form, setForm] = useState(() => ({ ...EMPTY_TEMPLATE, ...Object.fromEntries(Object.entries(template || {}).map(([k, v]) => [k, v ?? ""])) }));
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [previewBranch, setPreviewBranch] = useState("");
  const [testTo, setTestTo] = useState("");
  const [testNote, setTestNote] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const content = () => ({
    subject: form.subject.trim(),
    preview_text: form.preview_text.trim() || null,
    heading: form.heading.trim() || null,
    body: form.body,
    image_url: form.image_url.trim() || null,
    button_text: form.button_text.trim() || null,
    button_url: form.button_url.trim() || null,
  });

  const problem = () => {
    if (!form.name.trim()) return "Give the template a name.";
    if (!form.subject.trim()) return "Type the subject line.";
    if (!form.body.trim()) return "Type the message.";
    if (form.button_text.trim() && !/^https?:\/\//.test(form.button_url.trim())) return "The button needs a web address starting with https://.";
    if (form.image_url.trim() && !/^https?:\/\//.test(form.image_url.trim())) return "The picture must be a web address starting with https://.";
    return null;
  };

  const showPreview = async (branchId = previewBranch) => {
    setError(null);
    try {
      setPreview(await previewEmail({ ...content(), branch_id: branchId ? Number(branchId) : null }));
      setStep("preview");
    } catch (err) {
      setError(errorText(err));
    }
  };

  const sendTest = async () => {
    setTestNote(null);
    try {
      setBusy(true);
      const r = await sendTestEmail({ ...content(), branch_id: previewBranch ? Number(previewBranch) : null, to: testTo.trim() });
      setTestNote({ ok: true, text: `A test was sent to ${r.to}.` });
    } catch (err) {
      setTestNote({ ok: false, text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const body = { name: form.name.trim(), ...content() };
    try {
      setBusy(true);
      setError(null);
      if (isNew) await createEmailTemplate(body);
      else await updateEmailTemplate(template.id, body);
      onSaved(isNew ? `Added the template "${body.name}".` : `Saved the template "${body.name}".`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const text = (k, label, tip, props = {}) => (
    <div className="flex flex-col gap-2">
      <label htmlFor={`tpl-${k}`} className={field.label}>
        {label}
        <Tip id={tip} />
      </label>
      <input id={`tpl-${k}`} type="text" value={form[k]} onChange={set(k)} className={field.input} {...props} />
    </div>
  );

  return (
    <Modal title={isNew ? "New Template" : `Edit Template — ${template.name}`} onClose={busy ? undefined : onClose} size="lg">
      {step === "confirm" && (
        <ConfirmPanel
          question={isNew ? `Add the template "${form.name.trim()}"?` : `Save the template "${form.name.trim()}"?`}
          details={[`Subject: ${form.subject.trim()}`, "Campaigns already sent keep the copy they went with."]}
          confirmLabel={isNew ? "Yes, add it" : "Yes, save it"}
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={save}
        />
      )}
      {step === "preview" && preview && (
        <div className="flex flex-col gap-5">
          {error && <p className={field.error} role="alert">{error}</p>}
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex flex-col gap-2">
              <label htmlFor="tpl-preview-branch" className={field.label}>As a guest of<Tip id="email.previewBranch" /></label>
              <Select
                id="tpl-preview-branch"
                value={previewBranch}
                onChange={(e) => {
                  setPreviewBranch(e.target.value);
                  showPreview(e.target.value);
                }}
                className={field.select}
              >
                <option value="">Five Clover (the group)</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </div>
          </div>
          <p className="text-xl"><span className="font-semibold">Subject:</span> {preview.subject}</p>
          <iframe title="Email preview" srcDoc={preview.html} sandbox="" className="w-full h-[36rem] rounded-lg border border-(--accent-2) bg-white" />
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-2 grow min-w-[16rem]">
              <label htmlFor="tpl-test-to" className={field.label}>Send a test to<Tip id="email.testTo" /></label>
              <input id="tpl-test-to" type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} className={field.input} placeholder="you@example.com" />
            </div>
            <button type="button" className={btn.secondary} disabled={busy || !testTo.trim()} onClick={sendTest}>{busy ? "Sending..." : "Send Test"}</button>
          </div>
          {testNote && <p className={testNote.ok ? field.success : field.error} role="status">{testNote.text}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="button" className={btn.primary} onClick={() => setStep("confirm")}>Review and Save</button>
            <button type="button" className={btn.secondary} onClick={() => setStep("form")}>Back to Editing</button>
          </div>
        </div>
      )}
      {step === "form" && (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const p = problem();
            setError(p);
            if (!p) setStep("confirm");
          }}
        >
          {error && <p className={field.error} role="alert">{error}</p>}
          <p className={field.hint}>
            Fill-ins: <code>{"{first_name}"}</code> <code>{"{hotel}"}</code> <code>{"{points}"}</code> <code>{"{tier}"}</code> — each guest&apos;s own. The hotel&apos;s logo, colour and the Unsubscribe link are added for you.
          </p>
          {text("name", "Template name", "email.tplName", { maxLength: 80, placeholder: "e.g. December weekend offer" })}
          {text("subject", "Subject line", "email.tplSubject", { maxLength: 150, placeholder: "e.g. {first_name}, a weekend at {hotel} for less" })}
          {text("preview_text", "Preview text", "email.tplPreview", { maxLength: 200, placeholder: "The line shown after the subject in the inbox" })}
          {text("heading", "Heading", "email.tplHeading", { maxLength: 150 })}
          <div className="flex flex-col gap-2">
            <label htmlFor="tpl-body" className={field.label}>Message<Tip id="email.tplBody" /></label>
            <textarea id="tpl-body" rows={9} maxLength={10000} value={form.body} onChange={set("body")} className={field.textarea} placeholder={"Dear {first_name},\n\nLeave a blank line between paragraphs."} />
          </div>
          {text("image_url", "Picture (web address)", "email.tplImage", { maxLength: 500, placeholder: "https://..." })}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {text("button_text", "Button words", "email.tplButton", { maxLength: 60, placeholder: "e.g. Book now" })}
            {text("button_url", "Button goes to", "email.tplButtonUrl", { maxLength: 500, placeholder: "https://..." })}
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={btn.secondary} onClick={() => { const p = problem(); setError(p); if (!p) showPreview(); }}>Preview</button>
            <button type="submit" className={btn.primary}>Review</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function TemplatesView({ branches, onNotice }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  // Kept, so leaving the page and coming back lands on it again (owner, 2026-12-02).
  const [dialog, setDialog] = useDraft("dialog:EmailMarketingSection:TemplatesView", null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetchEmailTemplates().then(setRows).catch((err) => setError(errorText(err)));
  }, []);
  useEffect(load, [load]);
  const saved = (message) => {
    setDialog(null);
    setBusy(false);
    onNotice(message);
    load();
  };
  // Never null while drawing (null = no dialog open): the React Compiler
  // reads a dialog's fields before checking one is open, which crashed
  // the Campaigns tab (2026-12-03), even with ?. in the source.
  const openDialog = dialog || {};
  return (
    <div className="w-full flex flex-col gap-4">
      <div className="w-full flex flex-wrap items-end justify-between gap-3">
        <h2 className={page.sectionTitle}>Templates<Tip id="email.templates" /></h2>
        <button type="button" className={btn.primary} onClick={() => setDialog({ kind: "edit", template: null })}>+ New Template</button>
      </div>
      {error && <p className={`${field.error} w-full`} role="alert">{error}</p>}
      {!rows ? (
        !error && <Spinner />
      ) : (
        <div className={table.card}>
          <TableScroll>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={table.th}>Template<Tip id="email.col.template" /></th>
                  <th className={table.th}>Subject<Tip id="email.col.subject" /></th>
                  <th className={table.th}>Last Changed</th>
                  <th className={table.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={4} className={table.empty}>No templates yet. Start with + New Template.</td></tr>
                ) : (
                  rows.map((t) => (
                    <tr key={t.id} className={table.row}>
                      <td className={`${table.td} font-semibold`}>{t.name}</td>
                      <td className={`${table.td} whitespace-normal min-w-[18rem]`}>{t.subject}</td>
                      <td className={table.td}>{formatDateTime(t.updated_at)}</td>
                      <td className={table.td}>
                        <div className={table.actions}>
                          <button type="button" className={btn.rowPrimary} onClick={() => setDialog({ kind: "edit", template: t })}>Edit</button>
                          <button type="button" className={btn.rowDanger} onClick={() => setDialog({ kind: "remove", template: t })}>Remove</button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
      {openDialog.kind === "edit" && <TemplateDialog template={openDialog.template} branches={branches} onClose={() => setDialog(null)} onSaved={saved} />}
      {openDialog.kind === "remove" && (
        <Modal title={`Remove Template — ${dialog.template.name}`} onClose={busy ? undefined : () => setDialog(null)} size="sm">
          <ConfirmPanel
            question={`Remove the template "${dialog.template.name}"?`}
            details={["Campaigns already sent keep their own copy.", "It can no longer be picked for a new campaign."]}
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
                await deleteEmailTemplate(dialog.template.id);
                saved(`Removed the template "${dialog.template.name}".`);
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

// ----------------------------------------------------------------- audiences

const filterWords = (f = {}, branches = []) => {
  const words = [];
  if (f.brands?.length) words.push(`Brand: ${f.brands.map((b) => BRAND_OPTIONS.find(([k]) => k === b)?.[1] || b).join(", ")}`);
  if (f.branch_ids?.length) words.push(`Stayed at: ${f.branch_ids.map((id) => branches.find((b) => Number(b.id) === Number(id))?.name || `branch ${id}`).join(", ")}`);
  if (f.last_stay_from || f.last_stay_to) words.push(`Last stay ${f.last_stay_from ? `from ${formatDate(`${f.last_stay_from}T12:00:00Z`)}` : ""}${f.last_stay_to ? ` to ${formatDate(`${f.last_stay_to}T12:00:00Z`)}` : ""}`.trim());
  if (f.min_stays) words.push(`At least ${f.min_stays} stays`);
  if (f.min_spent) words.push(`Spent at least ${money(f.min_spent)}`);
  if (f.tiers?.length) words.push(`Tier: ${f.tiers.join(", ")}`);
  if (f.guest_types?.includes("vip")) words.push("VIP guests");
  if (f.birthday_month) words.push(`Birthday in ${MONTHS[f.birthday_month - 1]}`);
  if (f.never_stayed) words.push("Never stayed yet");
  return words.length ? words : ["Everyone who said yes"];
};

function AudienceDialog({ audience, branches, tiers, onClose, onSaved }) {
  const isNew = !audience;
  const f0 = audience?.filters || {};
  const [name, setName] = useState(audience?.name || "");
  const [f, setF] = useState({
    brands: f0.brands || [],
    branch_ids: f0.branch_ids || [],
    last_stay_from: f0.last_stay_from || "",
    last_stay_to: f0.last_stay_to || "",
    min_stays: f0.min_stays || "",
    min_spent: f0.min_spent || "",
    tiers: f0.tiers || [],
    vip: (f0.guest_types || []).includes("vip"),
    birthday_month: f0.birthday_month || "",
    never_stayed: Boolean(f0.never_stayed),
  });
  const [count, setCount] = useState(null);
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const filters = () => ({
    brands: f.brands,
    branch_ids: f.branch_ids.map(Number),
    last_stay_from: f.last_stay_from || null,
    last_stay_to: f.last_stay_to || null,
    min_stays: f.min_stays ? Number(f.min_stays) : null,
    min_spent: f.min_spent ? Number(f.min_spent) : null,
    tiers: f.tiers,
    guest_types: f.vip ? ["vip"] : [],
    birthday_month: f.birthday_month ? Number(f.birthday_month) : null,
    never_stayed: f.never_stayed,
  });
  const toggle = (k, v) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });

  const countNow = async () => {
    setError(null);
    try {
      setCount(await previewEmailAudience(filters()));
    } catch (err) {
      setError(errorText(err));
    }
  };
  // The count follows the filters as they change.
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      previewEmailAudience(filters())
        .then((c) => live && setCount(c))
        .catch(() => {});
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f]);

  const save = async () => {
    try {
      setBusy(true);
      setError(null);
      const body = { name: name.trim(), filters: filters() };
      if (isNew) await createEmailAudience(body);
      else await updateEmailAudience(audience.id, body);
      onSaved(isNew ? `Added the audience "${body.name}".` : `Saved the audience "${body.name}".`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const check = (checked, onChange, label) => (
    <label className="flex items-center gap-3 text-xl cursor-pointer">
      <input type="checkbox" checked={checked} onChange={onChange} className="w-5 h-5 cursor-pointer" />
      {label}
    </label>
  );

  return (
    <Modal title={isNew ? "New Audience" : `Edit Audience — ${audience.name}`} onClose={busy ? undefined : onClose} size="lg">
      {step === "confirm" ? (
        <ConfirmPanel
          question={isNew ? `Add the audience "${name.trim()}"?` : `Save the audience "${name.trim()}"?`}
          details={[...filterWords(filters(), branches), count ? `Reaches ${n(count.count)} people now.` : ""].filter(Boolean)}
          confirmLabel={isNew ? "Yes, add it" : "Yes, save it"}
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={save}
        />
      ) : (
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) setError("Give the audience a name.");
            else {
              setError(null);
              setStep("confirm");
            }
          }}
        >
          {error && <p className={field.error} role="alert">{error}</p>}
          <p className={field.hint}>Only guests who said yes to offers are ever included. Leave a filter empty to include everyone on it.</p>
          <div className="flex flex-col gap-2">
            <label htmlFor="aud-name" className={field.label}>Audience name<Tip id="email.audName" /></label>
            <input id="aud-name" type="text" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={field.input} placeholder="e.g. Ring Ruby guests, last 6 months" />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className={`${field.label} mb-2`}>Brand of their last hotel<Tip id="email.audBrands" /></legend>
            <div className="flex flex-wrap gap-6">
              {BRAND_OPTIONS.map(([k, label]) => <span key={k}>{check(f.brands.includes(k), () => toggle("brands", k), label)}</span>)}
            </div>
          </fieldset>
          <BranchTicks id="aud-branch" branches={branches} value={f.branch_ids} onChange={(ids) => setF({ ...f, branch_ids: ids })} tip="email.audBranches" />
          <div className="flex flex-col gap-2">
            <span className={field.label}>Last stay<Tip id="email.audLastStay" /></span>
            <DateRangeFields
              idPrefix="aud-stay"
              from={f.last_stay_from}
              to={f.last_stay_to}
              onChange={(r) => setF({ ...f, last_stay_from: r.from || "", last_stay_to: r.to || "" })}
              clearable
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="flex flex-col gap-2">
              <label htmlFor="aud-stays" className={field.label}>At least (stays)<Tip id="email.audStays" /></label>
              <input id="aud-stays" type="number" min="0" step="1" value={f.min_stays} onChange={(e) => setF({ ...f, min_stays: e.target.value })} className={field.input} />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="aud-spent" className={field.label}>Spent at least (₦)<Tip id="email.audSpent" /></label>
              <MoneyInput id="aud-spent" allowDecimal value={f.min_spent} onChange={(min_spent) => setF({ ...f, min_spent })} className={field.input} />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="aud-month" className={field.label}>Birthday in<Tip id="email.audBirthday" /></label>
              <Select id="aud-month" value={f.birthday_month} onChange={(e) => setF({ ...f, birthday_month: e.target.value })} className={`${field.select} w-full`}>
                <option value="">Any month</option>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </Select>
            </div>
          </div>
          {tiers.length > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className={`${field.label} mb-2`}>Loyalty tier<Tip id="email.audTiers" /></legend>
              <div className="flex flex-wrap gap-6">
                {tiers.map((t) => <span key={t.id}>{check(f.tiers.includes(t.name), () => toggle("tiers", t.name), t.name)}</span>)}
              </div>
            </fieldset>
          )}
          <div className="flex flex-wrap gap-8">
            {check(f.vip, () => setF({ ...f, vip: !f.vip }), "VIP guests only")}
            {check(f.never_stayed, () => setF({ ...f, never_stayed: !f.never_stayed }), "Only people who have never stayed yet")}
          </div>
          <section className={`${card.surface} p-5 flex flex-col gap-3`}>
            <div className="flex flex-wrap items-center gap-4">
              <span className="text-2xl font-bold">{count ? `${n(count.count)} people` : "Counting..."}</span>
              <button type="button" className={btn.rowSecondary} onClick={countNow}>Count Again</button>
            </div>
            {count?.sample?.length > 0 && (
              <ul className="text-lg flex flex-col gap-1">
                {count.sample.map((s, i) => (
                  <li key={i}>
                    {s.name} · {s.email}
                    {s.hotel ? ` · ${s.hotel}` : ""}
                    {s.last_stay_at ? ` · last stay ${formatDate(s.last_stay_at)}` : " · no stay yet"}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <button type="submit" className={`${btn.primary} self-start`}>Review</button>
        </form>
      )}
    </Modal>
  );
}

function AudiencesView({ branches, tiers, onNotice }) {
  const [rows, setRows] = useState(null);
  const [everyone, setEveryone] = useState(null);
  const [error, setError] = useState(null);
  // Kept, so leaving the page and coming back lands on it again (owner, 2026-12-02).
  const [dialog, setDialog] = useDraft("dialog:EmailMarketingSection:AudiencesView", null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    Promise.all([fetchEmailAudiences(), previewEmailAudience({})])
      .then(([a, all]) => {
        setRows(a);
        setEveryone(all.count);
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
  // Never null while drawing (null = no dialog open): the React Compiler
  // reads a dialog's fields before checking one is open, which crashed
  // the Campaigns tab (2026-12-03), even with ?. in the source.
  const openDialog = dialog || {};
  return (
    <div className="w-full flex flex-col gap-4">
      <div className="w-full flex flex-wrap items-end justify-between gap-3">
        <h2 className={page.sectionTitle}>Audiences<Tip id="email.audiences" /></h2>
        <button type="button" className={btn.primary} onClick={() => setDialog({ kind: "edit", audience: null })}>+ New Audience</button>
      </div>
      {error && <p className={`${field.error} w-full`} role="alert">{error}</p>}
      {!rows ? (
        !error && <Spinner />
      ) : (
        <div className={table.card}>
          <TableScroll>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={table.th}>Audience<Tip id="email.col.audience" /></th>
                  <th className={table.th}>Who<Tip id="email.col.who" /></th>
                  <th className={table.th}>People Now<Tip id="email.col.people" /></th>
                  <th className={table.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr className={table.row}>
                  <td className={`${table.td} font-semibold`}>Everyone</td>
                  <td className={table.td}>Everyone who said yes</td>
                  <td className={table.td}>{n(everyone)}</td>
                  <td className={table.td}>—</td>
                </tr>
                {rows.map((a) => (
                  <tr key={a.id} className={table.row}>
                    <td className={`${table.td} font-semibold`}>{a.name}</td>
                    <td className={`${table.td} whitespace-normal min-w-[18rem]`}>{filterWords(a.filters, branches).join(" · ")}</td>
                    <td className={table.td}>{n(a.count)}</td>
                    <td className={table.td}>
                      <div className={table.actions}>
                        <button type="button" className={btn.rowPrimary} onClick={() => setDialog({ kind: "edit", audience: a })}>Edit</button>
                        <button type="button" className={btn.rowDanger} onClick={() => setDialog({ kind: "remove", audience: a })}>Remove</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
      {openDialog.kind === "edit" && <AudienceDialog audience={openDialog.audience} branches={branches} tiers={tiers} onClose={() => setDialog(null)} onSaved={saved} />}
      {openDialog.kind === "remove" && (
        <Modal title={`Remove Audience — ${dialog.audience.name}`} onClose={busy ? undefined : () => setDialog(null)} size="sm">
          <ConfirmPanel
            question={`Remove the audience "${dialog.audience.name}"?`}
            details={["Draft campaigns that use it go back to Everyone who said yes."]}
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
                await deleteEmailAudience(dialog.audience.id);
                saved(`Removed the audience "${dialog.audience.name}".`);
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

// ----------------------------------------------------------------- campaigns

function CampaignDialog({ campaign, templates, audiences, onClose, onSaved }) {
  const isNew = !campaign;
  const [form, setForm] = useState({ name: campaign?.name || "", template_id: campaign?.template_id || "", audience_id: campaign?.audience_id || "" });
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const tName = templates.find((t) => Number(t.id) === Number(form.template_id))?.name;
  const aName = form.audience_id ? audiences.find((a) => Number(a.id) === Number(form.audience_id))?.name : "Everyone who said yes";
  const save = async () => {
    const body = { name: form.name.trim(), template_id: Number(form.template_id), audience_id: form.audience_id ? Number(form.audience_id) : null };
    try {
      setBusy(true);
      setError(null);
      if (isNew) await createEmailCampaign(body);
      else await updateEmailCampaign(campaign.id, body);
      onSaved(isNew ? `Added the campaign "${body.name}" as a draft.` : `Saved the campaign "${body.name}".`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <Modal title={isNew ? "New Campaign" : `Edit Campaign — ${campaign.name}`} onClose={busy ? undefined : onClose} size="sm">
      {step === "confirm" ? (
        <ConfirmPanel
          question={isNew ? `Add the campaign "${form.name.trim()}" as a draft?` : `Save the campaign "${form.name.trim()}"?`}
          details={[`Template: ${tName}`, `To: ${aName}`, "Nothing is sent until you choose Send."]}
          confirmLabel={isNew ? "Yes, add it" : "Yes, save it"}
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={save}
        />
      ) : (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const p = !form.name.trim() ? "Give the campaign a name." : !form.template_id ? "Pick a template." : null;
            setError(p);
            if (!p) setStep("confirm");
          }}
        >
          {error && <p className={field.error} role="alert">{error}</p>}
          <div className="flex flex-col gap-2">
            <label htmlFor="cmp-name" className={field.label}>Campaign name<Tip id="email.cmpName" /></label>
            <input id="cmp-name" type="text" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field.input} placeholder="e.g. December weekends" />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="cmp-template" className={field.label}>Template<Tip id="email.cmpTemplate" /></label>
            <Select id="cmp-template" value={form.template_id} onChange={(e) => setForm({ ...form, template_id: e.target.value })} className={`${field.select} w-full`}>
              <option value="">-- Pick a template --</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="cmp-audience" className={field.label}>Send to<Tip id="email.cmpAudience" /></label>
            <Select id="cmp-audience" value={form.audience_id} onChange={(e) => setForm({ ...form, audience_id: e.target.value })} className={`${field.select} w-full`}>
              <option value="">Everyone who said yes</option>
              {audiences.map((a) => <option key={a.id} value={a.id}>{a.name} ({n(a.count)})</option>)}
            </Select>
          </div>
          <button type="submit" className={`${btn.primary} self-start`}>Review</button>
        </form>
      )}
    </Modal>
  );
}

// "2026-12-05T10:00" typed as Lagos time → the instant.
const lagosLocalToIso = (local) => (local ? new Date(`${local}:00+01:00`).toISOString() : null);

function SendDialog({ campaign, audiences, onClose, onSaved }) {
  const [when, setWhen] = useState("now");
  const [at, setAt] = useState("");
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(null);
  useEffect(() => {
    const filters = campaign.audience_id ? audiences.find((a) => Number(a.id) === Number(campaign.audience_id))?.filters || {} : {};
    previewEmailAudience(filters).then((c) => setCount(c.count)).catch(() => {});
  }, [campaign, audiences]);
  const go = async () => {
    try {
      setBusy(true);
      setError(null);
      await scheduleEmailCampaign(campaign.id, when === "later" ? lagosLocalToIso(at) : null);
      onSaved(when === "later" ? `Scheduled "${campaign.name}" for ${formatDateTime(lagosLocalToIso(at))}.` : `"${campaign.name}" is sending.`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <Modal title={`Send — ${campaign.name}`} onClose={busy ? undefined : onClose} size="sm">
      {step === "confirm" ? (
        <ConfirmPanel
          question={when === "later" ? `Schedule "${campaign.name}" for ${formatDateTime(lagosLocalToIso(at))}?` : `Send "${campaign.name}" now?`}
          details={[
            `To about ${count === null ? "…" : n(count)} people who said yes${campaign.audience_name ? ` (${campaign.audience_name})` : ""}.`,
            "It goes out a few a minute, within the daily limit and outside quiet hours, so a big list can take more than a day.",
            "Anyone who says no before their email goes is skipped.",
          ]}
          confirmLabel={when === "later" ? "Yes, schedule it" : "Yes, send it"}
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={go}
        />
      ) : (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (when === "later" && !at) setError("Pick the date and time to send it.");
            else {
              setError(null);
              setStep("confirm");
            }
          }}
        >
          {error && <p className={field.error} role="alert">{error}</p>}
          <fieldset className="flex flex-col gap-3">
            <legend className={`${field.label} mb-2`}>When<Tip id="email.when" /></legend>
            {[["now", "Now"], ["later", "At a date and time (Lagos)"]].map(([v, label]) => (
              <label key={v} className="flex items-center gap-3 text-xl cursor-pointer">
                <input type="radio" name="send-when" checked={when === v} onChange={() => setWhen(v)} className="w-5 h-5 cursor-pointer" />
                {label}
              </label>
            ))}
          </fieldset>
          {when === "later" && <input id="send-at" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={field.input} aria-label="Send at" />}
          <button type="submit" className={`${btn.primary} self-start`}>Review</button>
        </form>
      )}
    </Modal>
  );
}

function RecipientsDialog({ campaign, onClose }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    fetchEmailCampaignRecipients(campaign.id).then(setRows).catch((err) => setError(errorText(err)));
  }, [campaign.id]);
  const outcome = (r) =>
    r.unsubscribed_at ? "Unsubscribed" : r.complained_at ? "Marked as spam" : r.bounced_at ? "Bounced" : r.clicked_at ? "Clicked" : r.opened_at ? "Opened" : r.delivered_at ? "Delivered" : r.status === "sent" ? "Sent" : r.status === "queued" ? "Waiting" : r.status === "skipped" ? `Skipped${r.error ? ` (${r.error})` : ""}` : `Failed${r.error ? ` (${r.error})` : ""}`;
  return (
    <Modal title={`Recipients — ${campaign.name}`} onClose={onClose} size="lg" loading={!rows && !error}>
      {error && <p className={field.error} role="alert">{error}</p>}
      {rows && (
        <div className={table.card}>
          <TableScroll>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={table.th}>Guest</th>
                  <th className={table.th}>Hotel</th>
                  <th className={table.th}>Sent</th>
                  <th className={table.th}>What Happened</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={4} className={table.empty}>No one yet.</td></tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className={table.row}>
                      <td className={table.td}>{r.name}<span className="block text-lg text-(--text-color)/68">{r.email}</span></td>
                      <td className={table.td}>{r.hotel || "—"}</td>
                      <td className={table.td}>{r.sent_at ? formatDateTime(r.sent_at) : "—"}</td>
                      <td className={`${table.td} whitespace-normal`}>{outcome(r)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
    </Modal>
  );
}

function CampaignsView({ onNotice }) {
  const [rows, setRows] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [audiences, setAudiences] = useState([]);
  const [error, setError] = useState(null);
  // Kept, so leaving the page and coming back lands on it again (owner, 2026-12-02).
  const [dialog, setDialog] = useDraft("dialog:EmailMarketingSection:CampaignsView", null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    Promise.all([fetchEmailCampaigns(), fetchEmailTemplates(), fetchEmailAudiences()])
      .then(([c, t, a]) => {
        setRows(c);
        setTemplates(t);
        setAudiences(a);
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
  const simple = (kind, c) => {
    const spec = {
      stop: {
        title: `Stop — ${c.name}`,
        question: c.status === "scheduled" ? `Unschedule "${c.name}"?` : `Stop "${c.name}"?`,
        details: c.status === "scheduled" ? ["It goes back to a draft; nothing has been sent."] : [`${n(c.queued)} emails not yet sent will not go. Those already sent stay sent.`],
        label: c.status === "scheduled" ? "Yes, unschedule" : "Yes, stop it",
        run: () => cancelEmailCampaign(c.id),
        done: c.status === "scheduled" ? `"${c.name}" is a draft again.` : `Stopped "${c.name}".`,
      },
      delete: {
        title: `Delete — ${c.name}`,
        question: `Delete the draft "${c.name}"?`,
        details: ["Nothing was sent; this cannot be undone."],
        label: "Yes, delete it",
        run: () => deleteEmailCampaign(c.id),
        done: `Deleted the draft "${c.name}".`,
      },
    }[kind];
    return (
      <Modal title={spec.title} onClose={busy ? undefined : () => setDialog(null)} size="sm">
        <ConfirmPanel
          question={spec.question}
          details={spec.details}
          confirmLabel={spec.label}
          busyLabel="Saving..."
          danger
          busy={busy}
          error={dialog.error}
          backLabel="Cancel"
          onBack={() => setDialog(null)}
          onConfirm={async () => {
            try {
              setBusy(true);
              await spec.run();
              saved(spec.done);
            } catch (err) {
              setBusy(false);
              setDialog({ ...dialog, error: errorText(err) });
            }
          }}
        />
      </Modal>
    );
  };
  // Never null while drawing (null = no dialog open): the React Compiler
  // reads a dialog's fields before checking one is open, which crashed
  // the Campaigns tab (2026-12-03), even with ?. in the source.
  const openDialog = dialog || {};
  return (
    <div className="w-full flex flex-col gap-4">
      <div className="w-full flex flex-wrap items-end justify-between gap-3">
        <h2 className={page.sectionTitle}>Campaigns<Tip id="email.campaigns" /></h2>
        <button type="button" className={btn.primary} disabled={!templates.length} title={templates.length ? "" : "Add a template first"} onClick={() => setDialog({ kind: "edit", campaign: null })}>
          + New Campaign
        </button>
      </div>
      {error && <p className={`${field.error} w-full`} role="alert">{error}</p>}
      {!rows ? (
        !error && <Spinner />
      ) : (
        <div className={table.card}>
          <TableScroll>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={`${table.th} ${table.stickyTh}`}>Campaign<Tip id="email.col.campaign" /></th>
                  <th className={table.th}>Status<Tip id="email.col.status" /></th>
                  <th className={table.th}>To<Tip id="email.col.to" /></th>
                  <th className={table.th}>Sent<Tip id="email.col.sent" /></th>
                  <th className={table.th}>Opened<Tip id="email.col.opened" /></th>
                  <th className={table.th}>Clicked<Tip id="email.col.clicked" /></th>
                  <th className={table.th}>Bookings<Tip id="email.col.bookings" /></th>
                  <th className={table.th}>Unsubscribed<Tip id="email.col.unsubscribed" /></th>
                  <th className={table.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={9} className={table.empty}>No campaigns yet.</td></tr>
                ) : (
                  rows.map((c) => (
                    <tr key={c.id} className={table.row}>
                      <td className={`${table.td} ${table.stickyTd}`}>
                        <span className="font-semibold">{c.name}</span>
                        <span className="block text-lg text-(--text-color)/68">{c.subject}</span>
                      </td>
                      <td className={table.td}>
                        <StatusTag status={c.status} />
                        {c.status === "scheduled" && c.scheduled_at && <span className="block text-lg mt-1">{formatDateTime(c.scheduled_at)}</span>}
                        {c.status === "sending" && <span className="block text-lg mt-1">{n(c.queued)} still to go</span>}
                      </td>
                      <td className={table.td}>{c.audience_name || "Everyone who said yes"}</td>
                      <td className={table.td}>{n(c.sent)}{c.failed ? <span className="block text-lg text-red-700">{n(c.failed)} failed</span> : null}</td>
                      <td className={table.td}>{n(c.opened)} <span className="text-(--text-color)/68">({pctOf(c.opened, c.sent)})</span></td>
                      <td className={table.td}>{n(c.clicked)} <span className="text-(--text-color)/68">({pctOf(c.clicked, c.sent)})</span></td>
                      <td className={table.td}>{n(c.bookings)}{c.booking_value ? <span className="block text-lg text-(--text-color)/68">{money(c.booking_value)}</span> : null}</td>
                      <td className={table.td}>{n(c.unsubscribed)}</td>
                      <td className={table.td}>
                        <div className={table.actions}>
                          {c.status === "draft" && (
                            <>
                              <button type="button" className={btn.rowPrimary} onClick={() => setDialog({ kind: "send", campaign: c })}>Send</button>
                              <button type="button" className={btn.rowSecondary} onClick={() => setDialog({ kind: "edit", campaign: c })}>Edit</button>
                              <button type="button" className={btn.rowDanger} onClick={() => setDialog({ kind: "delete", campaign: c })}>Delete</button>
                            </>
                          )}
                          {(c.status === "scheduled" || c.status === "sending") && (
                            <button type="button" className={btn.rowDanger} onClick={() => setDialog({ kind: "stop", campaign: c })}>{c.status === "scheduled" ? "Unschedule" : "Stop"}</button>
                          )}
                          {["sending", "sent", "cancelled"].includes(c.status) && (
                            <button type="button" className={btn.rowSecondary} onClick={() => setDialog({ kind: "recipients", campaign: c })}>Recipients</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
      {openDialog.kind === "edit" && <CampaignDialog campaign={openDialog.campaign} templates={templates} audiences={audiences} onClose={() => setDialog(null)} onSaved={saved} />}
      {openDialog.kind === "send" && <SendDialog campaign={openDialog.campaign} audiences={audiences} onClose={() => setDialog(null)} onSaved={saved} />}
      {openDialog.kind === "recipients" && <RecipientsDialog campaign={openDialog.campaign} onClose={() => setDialog(null)} />}
      {(openDialog.kind === "stop" || openDialog.kind === "delete") && simple(openDialog.kind, openDialog.campaign)}
    </div>
  );
}

// --------------------------------------------------------------- automations

function AutomationDialog({ auto, templates, onClose, onSaved }) {
  const meta = AUTOMATIONS[auto.kind];
  const [form, setForm] = useState({ enabled: auto.enabled, template_id: auto.template_id || "", days: auto.days });
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const tName = templates.find((t) => Number(t.id) === Number(form.template_id))?.name;
  const save = async () => {
    try {
      setBusy(true);
      setError(null);
      await saveEmailAutomation(auto.kind, { enabled: form.enabled, template_id: form.template_id ? Number(form.template_id) : null, days: Number(form.days) });
      onSaved(form.enabled ? `"${meta.name}" is on.` : `"${meta.name}" is off.`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <Modal title={meta.name} onClose={busy ? undefined : onClose} size="sm">
      {step === "confirm" ? (
        <ConfirmPanel
          question={form.enabled ? `Switch on "${meta.name}"?` : `Switch off "${meta.name}"?`}
          details={form.enabled ? [`Sends "${tName}".`, meta.days ? `${meta.days}: ${form.days}.` : "", "Only to guests who said yes to offers; each guest gets it once per occasion."].filter(Boolean) : ["No more of these are sent."]}
          confirmLabel="Yes, save"
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={save}
        />
      ) : (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const p = form.enabled && !form.template_id ? "Pick the template it sends." : meta.days && !(Number(form.days) >= meta.min) ? `${meta.days} must be at least ${meta.min}.` : null;
            setError(p);
            if (!p) setStep("confirm");
          }}
        >
          {error && <p className={field.error} role="alert">{error}</p>}
          <p className="text-xl">{meta.what}</p>
          <label className="flex items-center gap-3 text-xl font-semibold cursor-pointer w-fit">
            <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} className="w-5 h-5 cursor-pointer" />
            On
            <Tip id="email.autoOn" />
          </label>
          <div className="flex flex-col gap-2">
            <label htmlFor="auto-template" className={field.label}>Template<Tip id="email.autoTemplate" /></label>
            <Select id="auto-template" value={form.template_id} onChange={(e) => setForm({ ...form, template_id: e.target.value })} className={`${field.select} w-full`}>
              <option value="">-- Pick a template --</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </div>
          {meta.days && (
            <div className="flex flex-col gap-2">
              <label htmlFor="auto-days" className={field.label}>{meta.days}<Tip id="email.autoDays" /></label>
              <input id="auto-days" type="number" min={meta.min} step="1" value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} className={field.input} />
            </div>
          )}
          <button type="submit" className={`${btn.primary} self-start`}>Review</button>
        </form>
      )}
    </Modal>
  );
}

function AutomationsView({ onNotice }) {
  const [rows, setRows] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [error, setError] = useState(null);
  // Kept, so leaving the page and coming back lands on it again (owner, 2026-12-02).
  const [dialog, setDialog] = useDraft("dialog:EmailMarketingSection:AutomationsView", null);
  const load = useCallback(() => {
    Promise.all([fetchEmailAutomations(), fetchEmailTemplates()])
      .then(([a, t]) => {
        setRows(a);
        setTemplates(t);
      })
      .catch((err) => setError(errorText(err)));
  }, []);
  useEffect(load, [load]);
  return (
    <div className="w-full flex flex-col gap-4">
      <h2 className={page.sectionTitle}>Automatic Emails<Tip id="email.automations" /></h2>
      <p className={page.sectionIntro}>Checked every morning at 10:00. Each goes only to guests who said yes, once per stay, birthday or date.</p>
      {error && <p className={`${field.error} w-full`} role="alert">{error}</p>}
      {!rows ? (
        !error && <Spinner />
      ) : (
        <div className={table.card}>
          <TableScroll>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={table.th}>Email<Tip id="email.col.auto" /></th>
                  <th className={table.th}>Status</th>
                  <th className={table.th}>Template</th>
                  <th className={table.th}>When</th>
                  <th className={table.th}>Sent So Far</th>
                  <th className={table.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const meta = AUTOMATIONS[a.kind] || { name: a.kind, what: "" };
                  return (
                    <tr key={a.kind} className={table.row}>
                      <td className={`${table.td} whitespace-normal min-w-[18rem]`}>
                        <span className="font-semibold">{meta.name}</span>
                        <span className="block text-lg text-(--text-color)/68">{meta.what}</span>
                      </td>
                      <td className={table.td}>{a.enabled ? <span className="text-sm font-bold uppercase px-2.5 py-1 rounded-full bg-green-100 text-green-700">On</span> : <span className="text-sm font-bold uppercase px-2.5 py-1 rounded-full bg-gray-100 text-gray-700">Off</span>}</td>
                      <td className={table.td}>{a.template_name || "—"}</td>
                      <td className={table.td}>{meta.days ? `${meta.days}: ${a.days}` : "On the day"}</td>
                      <td className={table.td}>{n(a.sent)}</td>
                      <td className={table.td}>
                        <button type="button" className={btn.rowPrimary} onClick={() => setDialog(a)}>Edit</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
      {dialog && (
        <AutomationDialog
          auto={dialog}
          templates={templates}
          onClose={() => setDialog(null)}
          onSaved={(m) => {
            setDialog(null);
            onNotice(m);
            load();
          }}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ settings

const hourLabel = (h) => `${String(h).padStart(2, "0")}:00`;

function SettingsView({ onNotice }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(false);
  const load = useCallback(() => {
    fetchEmailSettings().then(setData).catch((err) => setError(errorText(err)));
  }, []);
  useEffect(load, [load]);
  if (error) return <p className={`${field.error} w-full`} role="alert">{error}</p>;
  if (!data) return <Spinner />;
  const { settings: s, setup } = data;
  const rows = [
    ["Sent from", `${s.from_name || "Each brand's own name"} <${setup.from_email}>`],
    ["Replies go to", s.reply_to || "Nowhere (the sending address is not read)"],
    ["Footer", s.footer_text],
    ["Most emails a day", `${n(s.daily_limit)} (Lagos day)`],
    ["Quiet hours", s.quiet_start === s.quiet_end ? "None" : `${hourLabel(s.quiet_start)} to ${hourLabel(s.quiet_end)}, Lagos time`],
    ["A booking counts for an email", `Within ${s.attribution_days} days of a click`],
  ];
  return (
    <div className="w-full flex flex-col gap-4">
      <div className="w-full flex flex-wrap items-end justify-between gap-3">
        <h2 className={page.sectionTitle}>Sending<Tip id="email.settings" /></h2>
        <button type="button" className={btn.primary} onClick={() => setEditing(true)}>Edit Settings</button>
      </div>
      {!setup.configured && <p className={`${field.error} w-full`} role="status">Email is not set up on the server (RESEND_API_KEY is missing), so nothing is sent yet.</p>}
      <dl className={`${card.surface} w-full grid grid-cols-1 md:grid-cols-[18rem_1fr] gap-x-6 gap-y-3 p-6 text-xl`}>
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="font-semibold text-(--text-color)/68">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <p className={page.sectionIntro}>
        Resend&apos;s free plan sends 100 emails a day in all, booking confirmations included, so keep the daily limit at about 50 until the plan is upgraded.
      </p>
      {editing && (
        <EmailSettingsDialog
          settings={s}
          onClose={() => setEditing(false)}
          onSaved={(m) => {
            setEditing(false);
            onNotice(m);
            load();
          }}
        />
      )}
    </div>
  );
}

function EmailSettingsDialog({ settings, onClose, onSaved }) {
  const [form, setForm] = useState({ ...settings, from_name: settings.from_name || "", reply_to: settings.reply_to || "" });
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const payload = () => ({
    from_name: form.from_name.trim() || null,
    reply_to: form.reply_to.trim() || null,
    footer_text: form.footer_text.trim(),
    daily_limit: Number(form.daily_limit),
    quiet_start: Number(form.quiet_start),
    quiet_end: Number(form.quiet_end),
    attribution_days: Number(form.attribution_days),
  });
  const save = async () => {
    try {
      setBusy(true);
      setError(null);
      await updateEmailSettings(payload());
      onSaved("The Email Marketing settings were saved.");
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  const hours = Array.from({ length: 24 }, (_, h) => h);
  return (
    <Modal title="Email Settings" onClose={busy ? undefined : onClose} size="lg">
      {step === "confirm" ? (
        <ConfirmPanel
          question="Save these email settings?"
          details={[
            `From name: ${payload().from_name || "each brand's own name"}`,
            `Replies to: ${payload().reply_to || "nowhere"}`,
            `At most ${n(payload().daily_limit)} a day; quiet ${hourLabel(payload().quiet_start)} to ${hourLabel(payload().quiet_end)}.`,
          ]}
          confirmLabel="Yes, save"
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={save}
        />
      ) : (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const p = payload();
            const problem =
              p.footer_text.length < 5 ? "The footer needs the business address." : p.reply_to && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.reply_to) ? "The reply-to address is not valid." : !(p.daily_limit >= 0) ? "Type the most emails a day." : null;
            setError(problem);
            if (!problem) setStep("confirm");
          }}
        >
          {error && <p className={field.error} role="alert">{error}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="flex flex-col gap-2">
              <label htmlFor="es-from" className={field.label}>From name<Tip id="email.fromName" /></label>
              <input id="es-from" type="text" maxLength={80} value={form.from_name} onChange={set("from_name")} className={field.input} placeholder="Each brand's own name" />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="es-reply" className={field.label}>Replies go to<Tip id="email.replyTo" /></label>
              <input id="es-reply" type="email" maxLength={200} value={form.reply_to} onChange={set("reply_to")} className={field.input} placeholder="e.g. marketing@fivecloverhotels.com" />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="es-footer" className={field.label}>Footer (business address)<Tip id="email.footer" /></label>
            <textarea id="es-footer" rows={2} maxLength={500} value={form.footer_text} onChange={set("footer_text")} className={field.textarea} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="flex flex-col gap-2">
              <label htmlFor="es-limit" className={field.label}>Most emails a day<Tip id="email.dailyLimit" /></label>
              <input id="es-limit" type="number" min="0" step="1" value={form.daily_limit} onChange={set("daily_limit")} className={field.input} />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="es-attr" className={field.label}>Bookings count within (days)<Tip id="email.attribution" /></label>
              <input id="es-attr" type="number" min="1" max="90" step="1" value={form.attribution_days} onChange={set("attribution_days")} className={field.input} />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="es-qs" className={field.label}>Quiet from<Tip id="email.quiet" /></label>
              <Select id="es-qs" value={form.quiet_start} onChange={set("quiet_start")} className={`${field.select} w-full`}>
                {hours.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="es-qe" className={field.label}>Quiet until<Tip id="email.quiet" /></label>
              <Select id="es-qe" value={form.quiet_end} onChange={set("quiet_end")} className={`${field.select} w-full`}>
                {hours.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
              </Select>
            </div>
          </div>
          <button type="submit" className={`${btn.primary} self-start`}>Review</button>
        </form>
      )}
    </Modal>
  );
}

// --------------------------------------------------------------------- the tab

export default function EmailMarketingSection() {
  const [view, setView] = useState("overview");
  const [notice, setNotice] = useState(null);
  const [branches, setBranches] = useState([]);
  const [tiers, setTiers] = useState([]);
  const [enabled, setEnabled] = useState(null);
  const loadSwitch = useCallback(() => {
    fetchEmailSettings()
      .then((d) => setEnabled(d.settings.enabled !== false))
      .catch(() => {});
  }, []);
  useEffect(() => {
    fetchBranches().then((b) => setBranches(b || [])).catch(() => {});
    fetchLoyaltySettings().then((s) => setTiers(s.tiers || [])).catch(() => {});
    loadSwitch();
  }, [loadSwitch]);
  const showNotice = (m) => setNotice(m);
  return (
    <section className="w-full flex flex-col gap-8">
      <Notice message={notice} onDismiss={() => setNotice(null)} />
      <ModuleSwitch
        name="Email Marketing"
        tip="email.switch"
        on={enabled}
        onText="Campaigns go out when scheduled and automatic emails are sent, within the daily limit and outside quiet hours."
        offText="No campaign or automatic email is queued or sent; scheduled campaigns wait until it is on again. Test emails still go."
        onToggle={(on) => updateEmailSettings({ enabled: on })}
        onDone={(m) => {
          showNotice(m);
          loadSwitch();
        }}
      />
      <PageTabs
        tabs={[
          { key: "overview", label: "Overview" },
          { key: "campaigns", label: "Campaigns" },
          { key: "templates", label: "Templates" },
          { key: "audiences", label: "Audiences" },
          { key: "automations", label: "Automatic Emails" },
          { key: "settings", label: "Settings" },
        ]}
        active={view}
        onChange={setView}
      />
      {view === "overview" && <OverviewView />}
      {view === "campaigns" && <CampaignsView onNotice={showNotice} />}
      {view === "templates" && <TemplatesView branches={branches} onNotice={showNotice} />}
      {view === "audiences" && <AudiencesView branches={branches} tiers={tiers} onNotice={showNotice} />}
      {view === "automations" && <AutomationsView onNotice={showNotice} />}
      {view === "settings" && <SettingsView onNotice={showNotice} />}
    </section>
  );
}
