import { createHmac, timingSafeEqual } from "node:crypto";

export const YEAR_END_COOKIE = "bingground_year_end";
const SESSION_SECONDS = 60 * 60 * 12;

function getSecret() {
  return process.env.YEAR_END_AUTH_SECRET || process.env.YEAR_END_PASSWORD || "67813";
}

function signature(expiresAt: string) {
  return createHmac("sha256", getSecret())
    .update(`year-end:${expiresAt}`)
    .digest("hex");
}

export function createYearEndSession() {
  const expiresAt = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
  return `${expiresAt}.${signature(expiresAt)}`;
}

export function isValidYearEndSession(value?: string) {
  if (!value) return false;

  const [expiresAt, receivedSignature] = value.split(".");
  if (!expiresAt || !receivedSignature || Number(expiresAt) <= Date.now() / 1000) {
    return false;
  }

  const expectedSignature = signature(expiresAt);
  const expected = Buffer.from(expectedSignature);
  const received = Buffer.from(receivedSignature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export const yearEndSessionMaxAge = SESSION_SECONDS;
