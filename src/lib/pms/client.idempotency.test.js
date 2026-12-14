import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./session", () => ({
  getPmsToken: () => "token",
  getPmsRefreshToken: () => null,
  storePmsSession: vi.fn(),
  startIdleClock: vi.fn(),
  clearPmsSession: vi.fn(),
  hasBeenIdleTooLong: () => false,
  currentBranchId: () => 4,
}));

import { pmsRequest } from "./client";

describe("pmsRequest idempotency keys", () => {
  beforeEach(() => {
    global.fetch = vi.fn().mockResolvedValue({ status: 200, ok: true, json: async () => ({ ok: true }) });
  });

  it("sends an Idempotency-Key on a change, so a retry cannot charge twice", async () => {
    await pmsRequest("/api/payments", { method: "POST", body: { amount: 5000 } });
    const [, init] = global.fetch.mock.calls[0];
    expect(init.headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("does not send one on a read", async () => {
    await pmsRequest("/api/payments", { method: "GET" });
    const [, init] = global.fetch.mock.calls[0];
    expect(init.headers["Idempotency-Key"]).toBeUndefined();
  });

  it("does not send one on sign-in, so tokens are never stored as a replay", async () => {
    await pmsRequest("/api/users/pms-login", { method: "POST", body: { username: "a", password: "b" }, auth: false });
    const [, init] = global.fetch.mock.calls[0];
    expect(init.headers["Idempotency-Key"]).toBeUndefined();
  });

  it("uses a fresh key for each new click", async () => {
    await pmsRequest("/api/payments", { method: "POST", body: { amount: 5000 } });
    await pmsRequest("/api/payments", { method: "POST", body: { amount: 5000 } });
    expect(global.fetch.mock.calls[0][1].headers["Idempotency-Key"]).not.toBe(global.fetch.mock.calls[1][1].headers["Idempotency-Key"]);
  });
});
