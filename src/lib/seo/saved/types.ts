/**
 * Saved audits (CTRL tm-1791737761281, scope agreed with Ian 2026-11-29).
 * Shared by the browser (audit-store.ts) and the server (store.ts).
 *
 * Every finished, stopped or failed audit and content scan is saved
 * automatically to the private Blob store, gzipped, so it reopens exactly
 * as it was. Kept until deleted. See CLAUDE.md "Saved audits".
 */

import type { AuditOptions, AuditPhase, AuditSummary } from "@/app/admin/(protected)/seo/audit-store";

/** One part of the gzipped record. Under Vercel's 4.5 MB request/response limit. */
export const SAVED_PART_BYTES = 3_500_000;
/** A 5,000-page audit is ~18 MB of JSON, a few MB gzipped; this leaves plenty of room. */
export const MAX_SAVED_PARTS = 20;

/** What the saved-audits list shows, without downloading the audit itself. */
export interface SavedAuditMeta {
  id: string;
  kind: "audit" | "content";
  /** Host of the audited site (after redirects, e.g. www.velocity-b.com) — the list groups by this. */
  host: string;
  requestedUrl: string;
  createdAt: string;
  savedAt: string;
  phase: AuditPhase;
  /** Stopped, failed, capped, or link checks / speed tests cut short. */
  partial: boolean;
  /** Short reason, shown next to the "Partial" badge. */
  partialNote: string | null;
  options: AuditOptions;
  summary: AuditSummary | null;
  /** Upload revision: parts live at data/<id>/<rev>-<n>.gz. */
  rev: string;
  parts: number;
  bytes: number;
}

export const SAVED_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const SAVED_REV_RE = /^[a-z0-9]{6,32}$/;
