"use client";

import CountBadge from "@/components/pms/CountBadge";
import { useState, useEffect, useCallback } from "react";
import { IoPeopleOutline } from "react-icons/io5";
import PageHeader from "@/components/pms/PageHeader";
import StatusBadge from "@/components/pms/StatusBadge";
import Modal from "@/components/pms/Modal";
import PasswordField from "@/components/pms/PasswordField";
import ConfirmPanel from "@/components/pms/ConfirmPanel";
import Notice from "@/components/pms/Notice";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import { btn, field, filter, page, table } from "@/components/pms/ui";
import {
  fetchBranches,
  fetchHqStaff,
  createHqStaff,
  updateHqStaff,
  deactivateHqStaff,
  reactivateHqStaff,
  checkHqStaffName,
} from "@/lib/pms/api/hq-api";
import BranchTicks from "@/components/pms/hq/BranchTicks";
import { PmsApiError } from "@/lib/pms/client";
import { Tip } from "@/components/pms/Tip";
import FilterBar, { FilterField } from "@/components/pms/FilterBar";
import { usePmsSession } from "@/components/pms/PmsSessionContext";
import { useDraft } from "@/lib/pms/drafts";
import Select from "@/components/pms/Select";
import TableScroll from "@/components/pms/TableScroll";

// Staff Accounts (Head Office): every branch's staff, and Head Office's own.
//
// Every change goes the same way (owner, 2026-10-01: double confirmation,
// then feedback either way): fill in the form, review what will happen in
// words, confirm - then a message at the top of the page says what was done,
// or the dialog says why it wasn't.

const BRANCH_ASSIGNABLE_ROLES = ["manager", "receptionist", "accountant", "waitron", "storekeeper", "housekeeping_supervisor", "housekeeper", "maintenance"];
// The roles creatable/assignable at Head Office - developer/head_hr stay
// CLI-only (see manage-staff-account.ts), never offered here. The Head
// Digital Marketer is a Head Office account too (phase-96).
const HEAD_OFFICE_ASSIGNABLE_ROLES = ["hr", "head_marketer", "auditor"];
// developer/head_hr accounts are listed at Head Office and only a developer
// session may change them (reset password, deactivate, reactivate, rename);
// HR keeps managing every other account. Their ROLE stays fixed (the backend
// refuses a change), so they get no Change Role action.
const CLI_ONLY_ROLES = ["developer", "head_hr"];

const ROLE_LABELS = {
  manager: "Manager",
  receptionist: "Receptionist",
  accountant: "Accountant",
  waitron: "Waitron",
  storekeeper: "Store Keeper",
  housekeeping_supervisor: "Housekeeping Supervisor",
  housekeeper: "Housekeeper",
  maintenance: "Maintenance",
  hr: "HR",
  head_hr: "Head HR",
  head_marketer: "Head Digital Marketer",
  auditor: "Auditor",
  developer: "Developer",
};
const roleLabel = (role) => ROLE_LABELS[role] || role;

const HEAD_OFFICE = "head_office";
const MIN_PASSWORD = 8;

const SERVER_UNREACHABLE = "Could not reach the server. Check your connection and try again.";
const errorText = (err) => (err instanceof PmsApiError ? err.message : SERVER_UNREACHABLE);

// A new password, typed twice: the same checks the server makes, said in
// plain words before anything is sent.
function passwordProblem(password, confirm) {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters for the password.`;
  if (password !== confirm) return "The two passwords don't match. Type the same password in both boxes.";
  return null;
}

/** "A", "A and B", "A, B and C". */
const listInWords = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

// What ticking and unticking would change for this person.
const currentBranches = (account) => (account.branch_ids?.length ? account.branch_ids : account.branch_id ? [account.branch_id] : []).map(Number);
function branchChanges(account, ticked) {
  const now = currentBranches(account);
  const next = ticked.map(Number);
  return { added: next.filter((id) => !now.includes(id)), removed: now.filter((id) => !next.includes(id)) };
}

const formatDate = (d) =>
  d ? new Date(d).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Never";

const TITLES = {
  create: "Add Staff Account",
  rename: "Rename",
  role: "Change Role",
  password: "Reset Password",
  branches: "Branches",
  deactivate: "Deactivate Account",
  reactivate: "Reactivate Account",
};

export default function StaffAccountsPage() {
  const actorRole = usePmsSession()?.role;
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useDraft("filters:staff-accounts:branch", "");
  const [loadingBranches, setLoadingBranches] = useState(true);

  const [staff, setStaff] = useState([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [showDeactivated, setShowDeactivated] = useDraft("filters:staff-accounts:show-deactivated", false);

  // { kind: 'create' | 'rename' | 'role' | 'password' | 'branches' | 'deactivate' | 'reactivate', account?, step: 'form' | 'confirm' }
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  // The server's answer for the username typed: { name, free, message, suggestion }.
  const [nameCheck, setNameCheck] = useState(null);

  useEffect(() => {
    fetchBranches()
      .then((data) => setBranches(data || []))
      .catch(() => setError("Could not reach the server to load branches. Check your connection and try again."))
      .finally(() => setLoadingBranches(false));
  }, []);

  const loadStaff = useCallback(async (branchId) => {
    if (!branchId) return;
    try {
      setLoadingStaff(true);
      setError(null);
      setStaff((await fetchHqStaff(branchId)) || []);
    } catch (err) {
      // A branch with no staff is an empty list, not an error: reaching here
      // means the request itself failed.
      setError(err instanceof PmsApiError ? err.message : "Could not reach the server to load staff. Check your connection and try again.");
      setStaff([]);
    } finally {
      setLoadingStaff(false);
    }
  }, []);

  useEffect(() => {
    setShowDeactivated(false);
    if (selectedBranchId) loadStaff(selectedBranchId);
    else setStaff([]);
  }, [selectedBranchId, loadStaff]);

  const isHeadOffice = selectedBranchId === HEAD_OFFICE;
  const assignableRoles = isHeadOffice ? HEAD_OFFICE_ASSIGNABLE_ROLES : BRANCH_ASSIGNABLE_ROLES;
  const branchName = (id) => {
    if (id === HEAD_OFFICE || id === null || id === undefined || id === "") return "Head Office";
    const branch = branches.find((b) => String(b.id) === String(id));
    return branch ? branch.name : `branch ${id}`;
  };
  const here = branchName(selectedBranchId);
  const namesOf = (ids) => listInWords(ids.map((id) => branchName(id)));

  // One name, one account (owner, 2026-12-01): asked as they leave the
  // field, so a taken name is said before Save, with a free one offered.
  const checkName = async (raw, excludeId) => {
    const name = (raw || "").trim();
    if (!name) {
      setNameCheck(null);
      return null;
    }
    try {
      const result = { name, ...(await checkHqStaffName(name, excludeId)) };
      setNameCheck(result);
      return result;
    } catch {
      // The server checks again on Save; nothing to say here.
      return null;
    }
  };
  const nameProblem = (raw) => {
    const name = (raw || "").trim();
    return nameCheck && nameCheck.name === name && !nameCheck.free ? nameCheck : null;
  };

  const open = (kind, account = null, initialForm = {}) => {
    setDialog({ kind, account, step: kind === "deactivate" || kind === "reactivate" ? "confirm" : "form" });
    setForm(initialForm);
    setFormError(null);
    setNameCheck(null);
  };
  const close = () => {
    if (busy) return;
    setDialog(null);
  };
  const back = () => {
    setFormError(null);
    if (dialog.kind === "deactivate" || dialog.kind === "reactivate") close();
    else setDialog({ ...dialog, step: "form" });
  };

  // Step 1 -> 2: check the form in plain words before showing the review.
  const review = async (e) => {
    e.preventDefault();
    let problem = null;
    // The name check, if it hasn't run for this exact name yet.
    const takenName = async (raw, excludeId) => {
      const name = (raw || "").trim();
      const check = nameCheck && nameCheck.name === name ? nameCheck : await checkName(name, excludeId);
      return check && !check.free ? check.message : null;
    };
    if (dialog.kind === "create") {
      if (!form.username?.trim()) problem = "Type the person's name as their username.";
      else if (form.username.trim().length > 50) problem = "A username can be at most 50 characters.";
      else if (!isHeadOffice && !(form.branchIds || []).length) problem = "Tick at least one branch they work at.";
      else problem = passwordProblem(form.password || "", form.confirm || "") || (await takenName(form.username));
    } else if (dialog.kind === "rename") {
      const name = (form.username || "").trim();
      if (!name) problem = "Type the new username.";
      else if (name.length > 50) problem = "A username can be at most 50 characters.";
      else if (name === dialog.account.username) problem = "That's already their username. Type the new one.";
      else if (name.toLowerCase() !== dialog.account.username.toLowerCase()) problem = await takenName(name, dialog.account.id);
    } else if (dialog.kind === "branches") {
      const { added, removed } = branchChanges(dialog.account, form.branchIds);
      if (!form.branchIds.length) problem = "Tick at least one branch. To stop them signing in, use Deactivate instead.";
      else if (!added.length && !removed.length) problem = "Nothing has changed. Tick or untick a branch first.";
    } else if (dialog.kind === "role") {
      if (form.role === dialog.account.role) problem = `"${dialog.account.username}" is already ${roleLabel(form.role)}. Pick a different role to change it.`;
    } else if (dialog.kind === "password") {
      problem = passwordProblem(form.password || "", form.confirm || "");
    }
    setFormError(problem);
    if (!problem) setDialog({ ...dialog, step: "confirm" });
  };

  // Step 2: do it, then say what happened.
  const confirm = async () => {
    const { kind, account } = dialog;
    try {
      setBusy(true);
      setFormError(null);
      let message;
      if (kind === "create") {
        const username = form.username.trim();
        await createHqStaff({
          username,
          role: form.role,
          // A Head Office role (hr) has no branch: branch_id is left off,
          // never the "head_office" sentinel, which the server never sees.
          ...(isHeadOffice ? {} : { branch_ids: form.branchIds }),
          password: form.password,
        });
        message = `Created a ${roleLabel(form.role)} account for "${username}" at ${isHeadOffice ? here : namesOf(form.branchIds)}. They can sign in now with that username and password.`;
      } else if (kind === "rename") {
        const name = form.username.trim();
        await updateHqStaff(account.id, { username: name });
        message = `Renamed "${account.username}" to "${name}". They sign in as "${name}" from now on; their password hasn't changed.`;
      } else if (kind === "role") {
        await updateHqStaff(account.id, { role: form.role });
        message = `"${account.username}" is now ${roleLabel(form.role)} (was ${roleLabel(account.role)}).`;
      } else if (kind === "password") {
        await updateHqStaff(account.id, { password: form.password });
        message = `"${account.username}"'s password was reset. Any session they had open ends within 30 minutes, and from now on only the new password signs them in.`;
      } else if (kind === "branches") {
        const { added, removed } = branchChanges(account, form.branchIds);
        await updateHqStaff(account.id, { branch_ids: form.branchIds });
        const parts = [];
        if (added.length) parts.push(`now works at ${namesOf(added)} too`);
        if (removed.length) parts.push(`no longer works at ${namesOf(removed)}`);
        const gone = removed.map(String).includes(String(selectedBranchId)) ? ` They no longer appear in ${here}'s list.` : "";
        message = `"${account.username}" ${parts.join(", and ")}.${gone}`;
      } else if (kind === "deactivate") {
        await deactivateHqStaff(account.id);
        message = `Deactivated "${account.username}". They've been signed out everywhere and can't sign in until the account is reactivated.`;
      } else if (kind === "reactivate") {
        await reactivateHqStaff(account.id);
        message = `Reactivated "${account.username}". They can sign in again with their existing password.`;
      }
      setDialog(null);
      setNotice(message);
      loadStaff(selectedBranchId);
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const deactivatedCount = staff.filter((a) => !a.is_active).length;
  const visibleStaff = showDeactivated ? staff : staff.filter((a) => a.is_active);

  // What the review step says, per change.
  const confirmation = () => {
    const { kind, account } = dialog;
    if (kind === "create") {
      return {
        question: `Create a ${roleLabel(form.role)} account for "${form.username.trim()}" at ${isHeadOffice ? here : namesOf(form.branchIds)}?`,
        details: ["They'll sign in with this username and the password you typed.", "You can change the role or reset the password later."],
        confirmLabel: "Yes, create the account",
        busyLabel: "Creating...",
      };
    }
    if (kind === "rename") {
      return {
        question: `Rename "${account.username}" to "${form.username.trim()}"?`,
        details: [
          "They'll sign in with the new username from now on; their password stays the same.",
          "Shifts and reports show the new name. Earlier audit trail entries keep the name they were made under.",
        ],
        confirmLabel: "Yes, rename",
        busyLabel: "Renaming...",
      };
    }
    if (kind === "role") {
      return {
        question: `Change "${account.username}" from ${roleLabel(account.role)} to ${roleLabel(form.role)}?`,
        details: ["What they can open in the PMS changes the next time their session renews (within 30 minutes)."],
        confirmLabel: "Yes, change the role",
        busyLabel: "Saving...",
      };
    }
    if (kind === "password") {
      return {
        question: `Reset "${account.username}"'s password?`,
        details: [
          "Their old password stops working straight away.",
          "Any session they have open ends within 30 minutes; they then sign in with the new password.",
          "Give them the new password yourself - it isn't sent anywhere.",
        ],
        confirmLabel: "Yes, reset the password",
        busyLabel: "Resetting...",
        danger: true,
      };
    }
    if (kind === "branches") {
      const { added, removed } = branchChanges(account, form.branchIds);
      return {
        question: `Change the branches "${account.username}" works at?`,
        details: [
          ...(added.length ? [`Add: ${namesOf(added)}.`] : []),
          ...(removed.length ? [`Take off: ${namesOf(removed)}. Any session they have open there ends.`] : []),
          `They will work at: ${namesOf(form.branchIds)}.`,
          "Their role, username and password stay the same.",
        ],
        confirmLabel: "Yes, save the branches",
        busyLabel: "Saving...",
      };
    }
    if (kind === "deactivate") {
      return {
        question: `Deactivate "${account.username}"?`,
        details: ["This signs them out everywhere and blocks further sign-ins.", "Nothing is deleted - you can reactivate the account later."],
        confirmLabel: "Yes, deactivate",
        busyLabel: "Deactivating...",
        danger: true,
        backLabel: "Cancel",
      };
    }
    return {
      question: `Reactivate "${account.username}"?`,
      details: ["They'll be able to sign in again with their existing password."],
      confirmLabel: "Yes, reactivate",
      busyLabel: "Reactivating...",
      backLabel: "Cancel",
    };
  };

  return (
    <div className={page.wrap}>
      <PageHeader
        icon={IoPeopleOutline}
        tipId="staffAccounts.page"
        title="Staff Accounts"
        description={<>Manage staff across every branch, and Head Office&apos;s own accounts.</>}
        actions={
          <button
            type="button"
            onClick={() =>
              open("create", null, { username: "", role: assignableRoles[0], password: "", confirm: "", branchIds: isHeadOffice ? [] : [Number(selectedBranchId)] })
            }
            disabled={!selectedBranchId}
            className={btn.primary}
          >
            + Add Staff
          </button>
        }
      >
        <FilterBar>
          <FilterField label="Branch" tip="staffAccounts.branch" htmlFor="staff-branch">
            {loadingBranches ? (
              <LoadingSpinner />
            ) : (
              <Select id="staff-branch" value={selectedBranchId} onChange={(e) => setSelectedBranchId(e.target.value)} className={filter.select}>
                <option value="">-- Select a branch --</option>
                <option value={HEAD_OFFICE}>Head Office</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            )}
          </FilterField>
        </FilterBar>
      </PageHeader>

      <Notice message={notice} onDismiss={() => setNotice(null)} />
      {error && <p className={`${field.error} w-full`} role="alert">{error}</p>}

      <div className="w-full flex flex-col gap-4">
        {selectedBranchId && !loadingStaff && staff.length > 0 && (
          <label className={`text-xl flex items-center gap-2 cursor-pointer w-fit ${page.muted}`}>
            <input type="checkbox" checked={showDeactivated} onChange={(e) => setShowDeactivated(e.target.checked)} className="cursor-pointer" />
            View deactivated accounts
            <Tip id="staffAccounts.showDeactivated" />
            <CountBadge count={deactivatedCount} label="deactivated" tone="neutral" />
          </label>
        )}

        {!selectedBranchId ? (
          <p className={`text-2xl ${page.muted}`}>Select a branch to see its staff accounts.</p>
        ) : loadingStaff ? (
          <div className="flex justify-center py-10">
            <LoadingSpinner size="lg" />
          </div>
        ) : staff.length === 0 ? (
          <p className={`text-2xl ${page.muted}`}>No staff accounts {isHeadOffice ? "at Head Office" : "at this branch"} yet.</p>
        ) : visibleStaff.length === 0 ? (
          <p className={`text-2xl ${page.muted}`}>
            All staff accounts here are deactivated. Tick &quot;View deactivated accounts&quot; above to see them.
          </p>
        ) : (
          <div className={table.card}>
            <TableScroll>
              <table className={table.el}>
                <thead>
                  <tr className={table.headRow}>
                    <th className={`${table.th} ${table.stickyTh}`}>Username<Tip id="staffAccounts.col.username" /></th>
                    <th className={table.th}>Role<Tip id="staffAccounts.col.role" /></th>
                    {!isHeadOffice && <th className={table.th}>Branches<Tip id="staffAccounts.col.branches" /></th>}
                    <th className={table.th}>Status<Tip id="staffAccounts.col.status" /></th>
                    <th className={table.th}>Last Login<Tip id="staffAccounts.col.lastLogin" /></th>
                    <th className={table.th}>Actions<Tip id="staffAccounts.col.actions" /></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleStaff.map((account) => {
                    const protectedAccount = CLI_ONLY_ROLES.includes(account.role) && actorRole !== "developer";
                    return (
                    <tr key={account.id} className={table.row}>
                      <td className={`${table.td} ${table.stickyTd} font-semibold`}>{account.username}</td>
                      <td className={table.td}>{roleLabel(account.role)}</td>
                      {!isHeadOffice && <td className={table.td}>{currentBranches(account).map((id) => branchName(id)).join(", ")}</td>}
                      <td className={table.td}>
                        <StatusBadge status={account.is_active ? "active" : "inactive"} />
                      </td>
                      <td className={table.td}>{formatDate(account.last_login_at)}</td>
                      <td className={table.td}>
                        <div className={table.actions}>
                          {!protectedAccount && (
                            <button type="button" onClick={() => open("rename", account, { username: account.username })} className={btn.rowSecondary}>
                              Rename
                            </button>
                          )}
                          {!protectedAccount && !CLI_ONLY_ROLES.includes(account.role) && (
                            <button type="button" onClick={() => open("role", account, { role: account.role })} className={btn.rowPrimary}>
                              Change Role
                            </button>
                          )}
                          {!protectedAccount && (
                            <button type="button" onClick={() => open("password", account, { password: "", confirm: "" })} className={btn.rowSecondary}>
                              Reset Password
                            </button>
                          )}
                          {account.branch_id && (
                            <button type="button" onClick={() => open("branches", account, { branchIds: currentBranches(account) })} className={btn.rowSecondary}>
                              Branches
                            </button>
                          )}
                          {!protectedAccount && (
                            <button
                              type="button"
                              onClick={() => open(account.is_active ? "deactivate" : "reactivate", account)}
                              className={account.is_active ? btn.rowDanger : btn.rowSuccess}
                            >
                              {account.is_active ? "Deactivate" : "Reactivate"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>
          </div>
        )}
      </div>

      {dialog && (
        <Modal title={dialog.account ? `${TITLES[dialog.kind]} — ${dialog.account.username}` : TITLES[dialog.kind]} onClose={close} size="sm">
          {dialog.step === "confirm" ? (
            <ConfirmPanel {...confirmation()} busy={busy} error={formError} onBack={back} onConfirm={confirm} />
          ) : (
            <form onSubmit={review} className="flex flex-col gap-5">
              {formError && <p className={field.error} role="alert">{formError}</p>}

              {dialog.kind === "create" && (
                <>
                  <div className="flex flex-col gap-2">
                    <label htmlFor="staff-username" className={field.label}>Username<Tip id="staffAccounts.username" /></label>
                    <input
                      id="staff-username"
                      type="text"
                      maxLength={50}
                      value={form.username}
                      onChange={(e) => setForm({ ...form, username: e.target.value })}
                      onBlur={(e) => checkName(e.target.value)}
                      className={field.input}
                      placeholder="e.g. Ada Okafor"
                      aria-describedby="staff-username-taken"
                    />
                    <NameTaken id="staff-username-taken" check={nameProblem(form.username)} onUse={(name) => { setForm({ ...form, username: name }); checkName(name); }} />
                    {/* One naming pattern for every account (owner, 2026-09-28):
                        the username is the only name the system shows for a staff
                        member - on shifts, reports and the audit trail. */}
                    <p className={field.hint}>
                      Use the person&apos;s first name, then last name, e.g. &quot;Ada Okafor&quot;. It&apos;s the name shown on shifts, reports and the audit trail.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <label htmlFor="staff-role" className={field.label}>Role<Tip id="staffAccounts.role" /></label>
                    <Select id="staff-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={`${field.select} w-full`}>
                      {assignableRoles.map((r) => (
                        <option key={r} value={r}>{roleLabel(r)}</option>
                      ))}
                    </Select>
                  </div>
                  {!isHeadOffice && (
                    <BranchTicks id="staff-branches" branches={branches} value={form.branchIds || []} onChange={(ids) => setForm({ ...form, branchIds: ids })} />
                  )}
                  <PasswordField id="staff-password" label="Password" tip="staffAccounts.password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                  <PasswordField id="staff-password-confirm" label="Type the password again" tip="staffAccounts.passwordAgain" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
                  <p className={field.hint}>At least {MIN_PASSWORD} characters.</p>
                </>
              )}

              {dialog.kind === "rename" && (
                <div className="flex flex-col gap-2">
                  <label htmlFor="staff-new-username" className={field.label}>New username<Tip id="staffAccounts.newUsername" /></label>
                  <input
                    id="staff-new-username"
                    type="text"
                    maxLength={50}
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    onBlur={(e) => {
                      const name = e.target.value.trim();
                      if (name && name.toLowerCase() !== dialog.account.username.toLowerCase()) checkName(name, dialog.account.id);
                    }}
                    className={field.input}
                    placeholder="e.g. Ada Okafor"
                    aria-describedby="staff-new-username-taken"
                  />
                  <NameTaken
                    id="staff-new-username-taken"
                    check={nameProblem(form.username)}
                    onUse={(name) => {
                      setForm({ ...form, username: name });
                      checkName(name, dialog.account.id);
                    }}
                  />
                  <p className={field.hint}>
                    Use the person&apos;s first name, then last name, e.g. &quot;Ada Okafor&quot;. It&apos;s the name they sign in with and the name shown on shifts and reports.
                  </p>
                </div>
              )}

              {dialog.kind === "role" && (
                <div className="flex flex-col gap-2">
                  <label htmlFor="staff-new-role" className={field.label}>New role<Tip id="staffAccounts.newRole" /></label>
                  <Select id="staff-new-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={`${field.select} w-full`}>
                    {assignableRoles.map((r) => (
                      <option key={r} value={r}>
                        {roleLabel(r)}
                        {r === dialog.account.role ? " (current)" : ""}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              {dialog.kind === "password" && (
                <>
                  <PasswordField id="reset-password" label="New password" tip="staffAccounts.newPassword" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                  <PasswordField id="reset-password-confirm" label="Type the new password again" tip="staffAccounts.passwordAgain" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
                  <p className={field.hint}>At least {MIN_PASSWORD} characters. You&apos;ll be asked to confirm before anything changes.</p>
                </>
              )}

              {dialog.kind === "branches" && (
                <BranchTicks id="staff-edit-branches" branches={branches} value={form.branchIds} onChange={(ids) => setForm({ ...form, branchIds: ids })} />
              )}

              <button type="submit" className={`${btn.primary} self-start`}>
                Review
              </button>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}

// A username someone else already has (owner, 2026-12-01): who has it, and
// a free name to use with one tap.
function NameTaken({ id, check, onUse }) {
  if (!check) return null;
  return (
    <div id={id} className={`${field.error} flex flex-col gap-3`} role="alert">
      <span>{check.message}</span>
      {check.suggestion && (
        <button type="button" onClick={() => onUse(check.suggestion)} className={`${btn.rowSecondary} self-start`}>
          Use &quot;{check.suggestion}&quot;
        </button>
      )}
    </div>
  );
}
