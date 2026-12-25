export const VERIFICATION_LIMIT = 10;
export const VERIFICATION_WINDOW_MS = 60_000;
export const VERIFICATION_STORAGE_KEY = "nutriscan.open-food-facts-attempts.v1";

type VerificationStorage = Pick<Storage, "getItem" | "setItem">;

export interface VerificationLimitStatus {
  remaining: number;
  retryAfterMs: number;
}

export class VerificationLimitReachedError extends Error {
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super("The Open Food Facts verification limit has been reached.");
    this.name = "VerificationLimitReachedError";
    this.retryAfterMs = retryAfterMs;
  }
}

function readRecentAttempts(storage: VerificationStorage, now: number): number[] {
  let saved: string | null;
  try {
    saved = storage.getItem(VERIFICATION_STORAGE_KEY);
  } catch {
    throw new Error("Browser storage is unavailable, so verification limits cannot be enforced.");
  }
  if (saved === null) return [];

  let timestamps: unknown;
  try {
    timestamps = JSON.parse(saved);
  } catch {
    throw new Error("Saved verification-limit data is invalid. Clear NutriScan site data to restore verification.");
  }
  if (!Array.isArray(timestamps) || timestamps.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
    throw new Error("Saved verification-limit data is invalid. Clear NutriScan site data to restore verification.");
  }
  return timestamps
    .filter((timestamp: number) => now - timestamp < VERIFICATION_WINDOW_MS)
    .sort((left: number, right: number) => left - right);
}

function statusFor(timestamps: number[], now: number): VerificationLimitStatus {
  const remaining = Math.max(0, VERIFICATION_LIMIT - timestamps.length);
  const retryAfterMs = remaining > 0
    ? 0
    : Math.max(0, timestamps[0] + VERIFICATION_WINDOW_MS - now);
  return { remaining, retryAfterMs };
}

export function getVerificationLimitStatus(
  storage: VerificationStorage = window.localStorage,
  now = Date.now(),
): VerificationLimitStatus {
  return statusFor(readRecentAttempts(storage, now), now);
}

export function reserveVerificationAttempt(
  storage: VerificationStorage = window.localStorage,
  now = Date.now(),
): { allowed: boolean; status: VerificationLimitStatus } {
  const attempts = readRecentAttempts(storage, now);
  const status = statusFor(attempts, now);
  if (status.remaining === 0) return { allowed: false, status };

  attempts.push(now);
  attempts.sort((left, right) => left - right);
  try {
    storage.setItem(VERIFICATION_STORAGE_KEY, JSON.stringify(attempts));
  } catch {
    throw new Error("Browser storage is unavailable, so verification limits cannot be enforced.");
  }
  return { allowed: true, status: statusFor(attempts, now) };
}
