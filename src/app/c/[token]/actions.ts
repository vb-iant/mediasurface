"use server";

/**
 * Client viewer sign-in / sign-out. Public (no admin session), so each
 * action re-reads the client record and only ever touches the Blob store —
 * never GitHub, never admin routes.
 */

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getClient, isToken, verifyPasscode } from "@/lib/client-reports/records";
import {
  createViewerSession,
  VIEWER_COOKIE_NAME,
  VIEWER_MAX_AGE_SECONDS,
  viewerCookiePath,
} from "@/lib/client-reports/viewer-session";

export interface UnlockState {
  error: string | null;
}

export async function unlock(token: string, _prev: UnlockState, form: FormData): Promise<UnlockState> {
  if (!isToken(token)) return { error: "This link isn't active." };
  const passcode = String(form.get("passcode") ?? "").slice(0, 200);
  if (!passcode.trim()) return { error: "Enter the passcode you were sent." };

  const rec = await getClient(token);
  if (!rec || rec.revokedAt) return { error: "This link isn't active." };
  if (!(await verifyPasscode(passcode, rec.passcode))) {
    return { error: "That passcode isn't right. Check it and try again." };
  }

  const jar = await cookies();
  jar.set(VIEWER_COOKIE_NAME, await createViewerSession(rec), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: viewerCookiePath(token),
    maxAge: VIEWER_MAX_AGE_SECONDS,
  });
  redirect(viewerCookiePath(token));
}

export async function signOut(token: string): Promise<void> {
  if (!isToken(token)) return;
  const jar = await cookies();
  jar.set(VIEWER_COOKIE_NAME, "", { path: viewerCookiePath(token), maxAge: 0 });
  redirect(viewerCookiePath(token));
}
