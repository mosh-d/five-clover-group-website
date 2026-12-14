import { getPmsToken, getPmsRefreshToken, storePmsSession, startIdleClock, clearPmsSession, hasBeenIdleTooLong, currentBranchId } from "./session";

// The PMS's one way to reach the backend - plain fetch; this repo has no
// axios.
// Also where the live socket connects (see PmsLive).
export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "");

// Fired when a session has ended for good mid-work - idle too long, or the
// server refused to renew it. The shell answers with the "session has ended"
// prompt rather than yanking the page away (see SessionEndedModal).
export const SESSION_ENDED_EVENT = "pms:session-ended";
const endSession = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
};

// Fired when the server couldn't be reached to check or renew the session
// (owner, 2026-12-04; backend docs/SESSION-UNREACHABLE-PLAN.md). The session
// is kept - only the server saying no ends it - and the shell shows the
// "Can't reach the server" bar until it answers again.
export const SERVER_UNREACHABLE_EVENT = "pms:server-unreachable";
const serverUnreachable = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SERVER_UNREACHABLE_EVENT));
};

// What the server said about a session: "yes", "no" (it is over: refused,
// expired or signed out) or "unreachable" (no connection, a timeout, a
// server error such as a 502 during a deploy, or too many requests). Only
// "no" ends a session.
const REFUSED = new Set([400, 401, 403]);
const UNREACHABLE_MESSAGE = "Couldn't reach the server. You're still signed in - check the connection and try again.";

// Also shaped like an axios error (err.response.status / .data), which is
// how every page moved over from the branch PMS reads a refusal:
// err.response?.data?.message.
export class PmsApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
    this.response = { status, data };
  }
}

const withQuery = (path, query) => {
  if (!query) return path;
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") params.append(key, String(value));
  });
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
};

// A new access token from the refresh token (a week's life). One refresh at
// a time, however many requests hit a 401 together. "renewed", "refused"
// (the server said no) or "unreachable" (no answer - the session is kept).
//
// A renewal that comes back after the session was replaced - a branch switch
// or a sign-in, here or in another tab - is thrown away, never stored over the
// newer one (2026-12-06: on 5 Dec a late renewal put an Ilasan session back
// a moment after a switch to Ringruby Sangotedo; the screen said Ringruby and
// every request went to Ilasan, which is how Ilasan's breakfast became N0).
// A refusal of the old token in that case isn't the end of the session
// either: the newer one stands, so the request is retried with it.
let refreshing = null;
export function renewSession() {
  const refreshToken = getPmsRefreshToken();
  if (!refreshToken) return Promise.resolve("refused");
  if (!refreshing) {
    const replaced = () => getPmsRefreshToken() !== refreshToken && Boolean(getPmsRefreshToken());
    refreshing = fetch(`${API_BASE_URL}/api/users/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    })
      .then(async (res) => {
        if (replaced()) return "renewed";
        if (REFUSED.has(res.status)) return "refused";
        if (!res.ok) return "unreachable";
        const data = await res.json();
        if (replaced()) return "renewed";
        storePmsSession(data);
        return "renewed";
      })
      .catch(() => "unreachable")
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

// Attaches the session's token and throws PmsApiError - with the server's
// own message - on anything but a 2xx. On a 401 the access token has lapsed
// (it lasts half an hour): someone still working gets it renewed and the
// request retried; a session left untouched for six hours ends instead
// (IDLE_LIMIT_MS).
const newIdempotencyKey = () => {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
};

export async function pmsRequest(
  path,
  { method = "GET", body, query, auth = true, _retried = false, idempotencyKey } = {},
) {
  const headers = { "Content-Type": "application/json" };
  const token = auth ? getPmsToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  // One key for this logical change, reused by the automatic 401 retry below
  // (and by the browser's own transport retry), so a repeat cannot charge or
  // pay the front desk twice. A fresh key is made for every new click.
  const signingIn = String(path).startsWith("/api/users");
  const key = idempotencyKey || (["GET", "HEAD", "OPTIONS"].includes(String(method).toUpperCase()) || signingIn ? undefined : newIdempotencyKey());
  if (key) headers["Idempotency-Key"] = key;

  // A body can be a function, read at each attempt - for one that carries the
  // session's own refresh token, which a renewal before the retry replaces.
  const payload = typeof body === "function" ? body() : body;
  const res = await fetch(`${API_BASE_URL}${withQuery(path, query)}`, {
    method,
    headers,
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });

  // A 401 after a successful renewal is about the request itself, not the
  // session - "Current password is incorrect." on Account, say - so it is
  // shown as an ordinary error rather than ending the session.
  if (res.status === 401 && auth && !_retried) {
    const renewed = hasBeenIdleTooLong() ? "refused" : await renewSession();
    if (renewed === "renewed") return pmsRequest(path, { method, body, query, auth, _retried: true, idempotencyKey: key });
    if (renewed === "unreachable") {
      serverUnreachable();
      throw new PmsApiError(UNREACHABLE_MESSAGE, 0, null);
    }
    endSession();
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new PmsApiError(data?.message || `Request failed (${res.status})`, res.status, data);
  }
  return data;
}

// Downloads a file from a signed-in endpoint (the Excel and CSV exports).
// Through fetch with the session's token, not a link: a plain browser
// navigation can't send the Authorization header. A lapsed token is renewed
// once, the same as pmsRequest; a refusal comes back as a PmsApiError with
// the server's own reason.
export async function pmsDownload(path, params, filename) {
  const attempt = () =>
    fetch(`${API_BASE_URL}${withQuery(path, params)}`, { headers: { Authorization: `Bearer ${getPmsToken() || ""}` } });
  let res = await attempt();
  if (res.status === 401) {
    const renewed = hasBeenIdleTooLong() ? "refused" : await renewSession();
    if (renewed === "renewed") res = await attempt();
    else if (renewed === "unreachable") {
      serverUnreachable();
      throw new PmsApiError(UNREACHABLE_MESSAGE, 0, null);
    }
  }
  if (res.status === 401) endSession();
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new PmsApiError(data?.message || `Download failed (${res.status})`, res.status, data);
  }
  const url = window.URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

// --- signing in and out ---

// Where a session opens: a branch's id, or HEAD_OFFICE.
export const HEAD_OFFICE = "head_office";
const placeBody = (place) => (place === HEAD_OFFICE ? { head_office: true } : place ? { branch_id: Number(place) } : {});

// Either signs in (the session is stored) or, for someone who may open more
// than one place, returns { choose_branch: true, branches, head_office } to
// ask which - `place` is then the choice (a branch id, or HEAD_OFFICE).
export async function pmsSignIn(username, password, place) {
  const data = await pmsRequest("/api/users/pms-login", {
    method: "POST",
    body: { username, password, ...placeBody(place) },
    auth: false,
  });
  if (!data.choose_branch) {
    storePmsSession(data);
    startIdleClock();
  }
  return data;
}

// A session moved to another branch (the developer's, or another of the
// person's own), or the developer's to Head Office.
// The refresh token is read when the request goes, not when it was built: if
// the access token had lapsed, pmsRequest renews first (a new refresh token)
// and retries, and the server must close THAT one - closing the old, already
// used one left the new one alive to bring the old branch back (5 Dec 2026).
export async function pmsSwitchBranch(place) {
  const data = await pmsRequest("/api/users/pms-switch-branch", {
    method: "POST",
    body: () => ({ ...placeBody(place), refresh_token: getPmsRefreshToken() || undefined }),
  });
  storePmsSession(data);
  return data;
}

export async function pmsSignOut() {
  const refreshToken = getPmsRefreshToken();
  try {
    if (refreshToken) await pmsRequest("/api/users/logout", { method: "POST", body: { refresh_token: refreshToken }, auth: false });
  } finally {
    clearPmsSession();
  }
}

// Whether the stored session is still good, checked on arrival: "yes",
// "no" or "unreachable" (see REFUSED). A lapsed access token is renewed only
// for someone who was working within the idle limit (IDLE_LIMIT_MS); a tab
// reopened after a longer absence is asked to sign in again, not quietly
// extended for another week - the branch PMS's rule. No answer keeps the
// session (owner, 2026-12-04): a dropped connection or a deploy used to sign
// people out.
export async function verifyPmsSession() {
  const check = async () => {
    const token = getPmsToken();
    if (!token) return 401;
    // A Head Office session has no branch, which the branch check refuses.
    const path = currentBranchId() ? "/api/users/verify" : "/api/users/hq-verify";
    const res = await fetch(`${API_BASE_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    return res.status;
  };
  try {
    let status = await check();
    if (status === 401) {
      if (hasBeenIdleTooLong()) return "no";
      const renewed = await renewSession();
      if (renewed !== "renewed") return renewed === "refused" ? "no" : "unreachable";
      status = await check();
    }
    if (status >= 200 && status < 300) return "yes";
    return REFUSED.has(status) ? "no" : "unreachable";
  } catch {
    return "unreachable";
  }
}
