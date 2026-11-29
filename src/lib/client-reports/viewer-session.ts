/**
 * Client viewer sessions (mediasurface.app/c/<token>). After a client types
 * their passcode once, a cookie remembers it so every tab and reload
 * doesn't ask again. Decided with Ian 2026-11-29 (CTRL tm-1792146826843).
 *
 * The cookie is signed with the client's own stored passcode hash, not
 * with AUTH_SECRET or any env var:
 * - the hash and salt never leave the server, so they work as a per-client
 *   signing key;
 * - "New passcode" in the admin replaces the hash, so every cookie signed
 *   with the old one stops verifying — every device is signed out;
 * - the viewer never shares a secret with the admin login.
 *
 * Cookie is HttpOnly, path-scoped to the client's link, and carries the
 * token, so one client's cookie can't open another client's link.
 */

import "server-only";
import { fromB64, type ClientRecord } from "./records";

export const VIEWER_COOKIE_NAME = "ms_viewer";
/** How long a client stays signed in on a device. */
export const VIEWER_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

const KEY_LABEL = new TextEncoder().encode("mediasurface-client-viewer-v1");

export function viewerCookiePath(token: string): string {
  return `/c/${token}`;
}

function toB64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(s: string): Uint8Array {
  return new Uint8Array(Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64"));
}

async function signingKey(rec: ClientRecord): Promise<CryptoKey> {
  const hash = fromB64(rec.passcode.hash);
  const salt = fromB64(rec.passcode.salt);
  const material = new Uint8Array(KEY_LABEL.length + salt.length + hash.length);
  material.set(KEY_LABEL, 0);
  material.set(salt, KEY_LABEL.length);
  material.set(hash, KEY_LABEL.length + salt.length);
  return crypto.subtle.importKey("raw", material, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** base64url({ t: token, exp }) + "." + base64url(HMAC). */
export async function createViewerSession(rec: ClientRecord): Promise<string> {
  const payload = toB64Url(new TextEncoder().encode(JSON.stringify({ t: rec.token, exp: Date.now() + VIEWER_MAX_AGE_SECONDS * 1000 })));
  const sig = await crypto.subtle.sign("HMAC", await signingKey(rec), new TextEncoder().encode(payload));
  return `${payload}.${toB64Url(new Uint8Array(sig))}`;
}

/** True when the cookie was signed with this client's current passcode and hasn't expired. Never throws. */
export async function verifyViewerSession(rec: ClientRecord, value: string | undefined | null): Promise<boolean> {
  if (!value) return false;
  const [payload, sig] = value.split(".");
  if (!payload || !sig) return false;
  try {
    const ok = await crypto.subtle.verify("HMAC", await signingKey(rec), fromB64Url(sig) as BufferSource, new TextEncoder().encode(payload));
    if (!ok) return false;
    const data = JSON.parse(new TextDecoder().decode(fromB64Url(payload))) as { t?: unknown; exp?: unknown };
    return data.t === rec.token && typeof data.exp === "number" && Date.now() <= data.exp;
  } catch {
    return false;
  }
}
