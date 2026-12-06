import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { storePmsSession, getPmsRefreshToken, currentBranchId } from "../session";
import { renewSession, pmsSwitchBranch } from "../client";

// 5 Dec 2026: a switch from Ilasan to Ringruby Sangotedo crossed a token
// renewal. The switch's retry sent the OLD refresh token, so the server
// closed a token already used, and a late renewal stored an Ilasan session
// over the Ringruby one. The screen said Ringruby; requests went to Ilasan.
const ILASAN = { token: "ilasan-access", refresh_token: "rt-ilasan-1", user: { staff_account_id: 4, staff_role: "developer" }, branch: { id: 4 } };
const json = (status, data) => ({ ok: status < 300, status, json: async () => data });

describe("switching branch", () => {
  beforeEach(() => {
    localStorage.clear();
    storePmsSession(ILASAN);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends the refresh token the session holds when the request goes, after a renewal", async () => {
    const sent = [];
    vi.stubGlobal("fetch", vi.fn(async (url, init) => {
      const body = init?.body ? JSON.parse(init.body) : {};
      if (url.endsWith("/api/users/pms-switch-branch")) {
        sent.push(body.refresh_token);
        // The access token had lapsed: refused once, then accepted.
        return sent.length === 1 ? json(401, {}) : json(200, { token: "ringruby-access", refresh_token: "rt-ringruby", user: ILASAN.user, branch: { id: 7 } });
      }
      if (url.endsWith("/api/users/refresh")) return json(200, { ...ILASAN, token: "ilasan-access-2", refresh_token: "rt-ilasan-2" });
      throw new Error(url);
    }));
    await pmsSwitchBranch(7);
    expect(sent).toEqual(["rt-ilasan-1", "rt-ilasan-2"]);
    expect(currentBranchId()).toBe(7);
  });

  it("throws away a renewal that comes back after the session moved branch", async () => {
    let answer;
    vi.stubGlobal("fetch", vi.fn(() => new Promise((resolve) => { answer = resolve; })));
    const renewal = renewSession();
    // Meanwhile the switch lands.
    storePmsSession({ token: "ringruby-access", refresh_token: "rt-ringruby", user: ILASAN.user, branch: { id: 7 } });
    answer(json(200, { ...ILASAN, token: "ilasan-access-2", refresh_token: "rt-ilasan-2" }));
    expect(await renewal).toBe("renewed");
    expect(currentBranchId()).toBe(7);
    expect(getPmsRefreshToken()).toBe("rt-ringruby");
  });

  it("doesn't end the session when the old token is refused after a switch replaced it", async () => {
    let answer;
    vi.stubGlobal("fetch", vi.fn(() => new Promise((resolve) => { answer = resolve; })));
    const renewal = renewSession();
    storePmsSession({ token: "ringruby-access", refresh_token: "rt-ringruby", user: ILASAN.user, branch: { id: 7 } });
    answer(json(401, {}));
    expect(await renewal).toBe("renewed");
    expect(currentBranchId()).toBe(7);
  });

  it("still stores an ordinary renewal", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(200, { ...ILASAN, token: "ilasan-access-2", refresh_token: "rt-ilasan-2" })));
    expect(await renewSession()).toBe("renewed");
    expect(getPmsRefreshToken()).toBe("rt-ilasan-2");
  });

  it("still says refused when nothing replaced the session", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(401, {})));
    expect(await renewSession()).toBe("refused");
  });
});
