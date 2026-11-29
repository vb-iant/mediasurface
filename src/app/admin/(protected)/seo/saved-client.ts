"use client";

/**
 * Browser side of saved audits: gzip a finished AuditRecord, upload it in
 * parts, commit; download parts, join, unzip. Uses the browser's own
 * CompressionStream so a big audit doesn't freeze the page while it packs.
 * See src/lib/seo/saved/store.ts for the storage layout.
 */

import { MAX_SAVED_PARTS, SAVED_PART_BYTES, type SavedAuditMeta } from "@/lib/seo/saved/types";
import type { AuditRecord } from "./audit-store";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin", ...init });
  if (res.status === 401) throw new Error("Your admin session has expired. Log in again.");
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error ?? `Request failed (HTTP ${res.status}).`), { status: res.status });
  return data as T;
}

async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzip(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

function newRev(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** The audited site's host after redirects (www.velocity-b.com), else what was typed. */
export function auditHost(r: AuditRecord): string {
  try {
    return new URL(r.audit?.discovery.startUrl ?? r.requestedUrl).host;
  } catch {
    return r.requestedUrl;
  }
}

/** Why a saved audit is partial, or null if it's complete. */
export function partialNote(r: AuditRecord): string | null {
  const a = r.audit;
  if (r.phase === "error" || a?.status === "error") return "Ended with an error";
  if (r.phase === "stopped" || a?.status === "cancelled") return "Stopped before it finished";
  if (a?.capReached) return `Stopped at the ${a.pageLimit.toLocaleString("en-GB")}-page limit`;
  if (a?.linkCheck?.status === "cancelled") return "Link checks stopped early";
  if (a?.speed && (a.speed.status === "cancelled" || a.speed.status === "error")) return "Page speed tests stopped early";
  return null;
}

/** Upload one record (local-only fields stripped). Returns the committed meta. */
export async function uploadRecord(r: AuditRecord): Promise<SavedAuditMeta> {
  const { saved: _saved, ...plain } = r;
  void _saved;
  const gz = await gzip(JSON.stringify(plain));
  const parts = Math.ceil(gz.length / SAVED_PART_BYTES);
  if (parts > MAX_SAVED_PARTS) throw new Error("This audit is too large to save.");
  const rev = newRev();
  for (let n = 0; n < parts; n++) {
    const chunk = gz.subarray(n * SAVED_PART_BYTES, (n + 1) * SAVED_PART_BYTES);
    await call(`/api/seo/saved/${r.id}/parts/${n}?rev=${rev}`, {
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      body: chunk as BodyInit,
    });
  }
  const note = partialNote(r);
  const meta = {
    id: r.id,
    kind: r.options.kind === "content" ? "content" : "audit",
    host: auditHost(r),
    requestedUrl: r.requestedUrl,
    createdAt: r.createdAt,
    phase: r.phase,
    partial: !!note,
    partialNote: note,
    options: r.options,
    summary: r.summary,
    rev,
    parts,
  };
  const out = await call<{ meta: SavedAuditMeta }>(`/api/seo/saved/${r.id}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(meta),
  });
  return out.meta;
}

/** Download a saved record, or null if it isn't saved. */
export async function downloadRecord(id: string): Promise<AuditRecord | null> {
  let meta: SavedAuditMeta;
  try {
    meta = (await call<{ meta: SavedAuditMeta }>(`/api/seo/saved/${id}`)).meta;
  } catch (err) {
    if ((err as { status?: number }).status === 404) return null;
    throw err;
  }
  const chunks: Uint8Array[] = [];
  for (let n = 0; n < meta.parts; n++) {
    const res = await fetch(`/api/seo/saved/${id}/parts/${n}?rev=${meta.rev}`, { credentials: "same-origin" });
    if (!res.ok) throw new Error(`Couldn't download the saved audit (part ${n + 1}, HTTP ${res.status}).`);
    chunks.push(new Uint8Array(await res.arrayBuffer()));
  }
  const all = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return JSON.parse(await gunzip(all)) as AuditRecord;
}

export async function listSavedMetas(): Promise<SavedAuditMeta[]> {
  return (await call<{ audits: SavedAuditMeta[] }>("/api/seo/saved")).audits;
}

export async function deleteSavedRecord(id: string): Promise<void> {
  try {
    await call(`/api/seo/saved/${id}`, { method: "DELETE" });
  } catch (err) {
    if ((err as { status?: number }).status !== 404) throw err;
  }
}
