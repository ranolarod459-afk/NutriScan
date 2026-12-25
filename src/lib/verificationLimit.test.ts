import { describe, expect, it } from "vitest";
import {
  getVerificationLimitStatus, reserveVerificationAttempt, VERIFICATION_LIMIT,
  VERIFICATION_STORAGE_KEY, VERIFICATION_WINDOW_MS,
} from "./verificationLimit";

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
  };
}

describe("Open Food Facts verification limit", () => {
  it("allows ten attempts in a rolling minute and rejects the next one", () => {
    const storage = memoryStorage();
    const now = 1_000_000;

    for (let attempt = 0; attempt < VERIFICATION_LIMIT; attempt += 1) {
      expect(reserveVerificationAttempt(storage, now).allowed).toBe(true);
    }

    const blocked = reserveVerificationAttempt(storage, now);
    expect(blocked.allowed).toBe(false);
    expect(blocked.status.remaining).toBe(0);
    expect(blocked.status.retryAfterMs).toBe(VERIFICATION_WINDOW_MS);
    expect(JSON.parse(storage.getItem(VERIFICATION_STORAGE_KEY) ?? "[]")).toHaveLength(VERIFICATION_LIMIT);
  });

  it("shares the limit through storage and allows a request when the oldest one expires", () => {
    const storage = memoryStorage();
    const start = 2_000_000;
    for (let attempt = 0; attempt < VERIFICATION_LIMIT; attempt += 1) {
      reserveVerificationAttempt(storage, start);
    }

    expect(getVerificationLimitStatus(storage, start + VERIFICATION_WINDOW_MS - 1).remaining).toBe(0);
    const next = reserveVerificationAttempt(storage, start + VERIFICATION_WINDOW_MS);
    expect(next.allowed).toBe(true);
    expect(next.status.remaining).toBe(9);
  });
});
