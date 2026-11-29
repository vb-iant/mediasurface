/**
 * Server side of saved audits. Same private Vercel Blob store as client
 * publishing (src/lib/client-reports/storage.ts — local folder in dev).
 * Never GitHub: every repo write triggers a deploy.
 *
 *   saved-audits/meta/<id>.json            what the list shows (SavedAuditMeta)
 *   saved-audits/data/<id>/<rev>-<n>.gz    the gzipped AuditRecord, split into parts
 *
 * Why parts: Vercel caps function requests and responses at 4.5 MB, and a
 * big audit gzips to more than that. The browser uploads parts one request
 * at a time, then commits the meta; reading works the same way in reverse.
 * The meta is written last, so a half-finished upload never shows in the
 * list; each save uses a new rev, and older revs' parts are deleted after
 * the commit.
 */

import "server-only";
import { storage } from "@/lib/client-reports/storage";
import { MAX_SAVED_PARTS, SAVED_ID_RE, SAVED_PART_BYTES, SAVED_REV_RE, type SavedAuditMeta } from "./types";

const ROOT = "saved-audits";
const metaPath = (id: string) => `${ROOT}/meta/${id}.json`;
const dataPrefix = (id: string) => `${ROOT}/data/${id}/`;
const partPath = (id: string, rev: string, n: number) => `${dataPrefix(id)}${rev}-${n}.gz`;

export class SavedAuditError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function checkId(id: string) {
  if (!SAVED_ID_RE.test(id)) throw new SavedAuditError("Bad audit id.", 400);
}

function checkPart(rev: string, n: number) {
  if (!SAVED_REV_RE.test(rev)) throw new SavedAuditError("Bad revision.", 400);
  if (!Number.isInteger(n) || n < 0 || n >= MAX_SAVED_PARTS) throw new SavedAuditError("Bad part number.", 400);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}

/** Every saved audit's meta, newest first. One small read per audit. */
export async function listSaved(): Promise<SavedAuditMeta[]> {
  const objects = await storage.list(`${ROOT}/meta/`);
  const metas = await mapLimit(objects, 10, async (o) => {
    const buf = await storage.get(o.pathname);
    if (!buf) return null;
    try {
      return JSON.parse(buf.toString("utf8")) as SavedAuditMeta;
    } catch {
      return null;
    }
  });
  return metas.filter((m): m is SavedAuditMeta => !!m).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getMeta(id: string): Promise<SavedAuditMeta | null> {
  checkId(id);
  const buf = await storage.get(metaPath(id));
  return buf ? (JSON.parse(buf.toString("utf8")) as SavedAuditMeta) : null;
}

export async function putPart(id: string, rev: string, n: number, body: Buffer) {
  checkId(id);
  checkPart(rev, n);
  if (!body.length) throw new SavedAuditError("Empty part.");
  if (body.length > SAVED_PART_BYTES) throw new SavedAuditError("Part too large.", 413);
  // Part 0 starts the gzip stream.
  if (n === 0 && !(body[0] === 0x1f && body[1] === 0x8b)) throw new SavedAuditError("Expected gzip data.");
  await storage.put(partPath(id, rev, n), body, "application/octet-stream");
}

export async function getPart(id: string, rev: string, n: number): Promise<Buffer | null> {
  checkId(id);
  checkPart(rev, n);
  return storage.get(partPath(id, rev, n));
}

const KINDS = new Set(["audit", "content"]);
const PHASES = new Set(["done", "stopped", "error"]);

/** Write the meta once every part of `rev` is uploaded, then drop older revs. */
export async function commit(id: string, input: unknown): Promise<SavedAuditMeta> {
  checkId(id);
  const m = input as Partial<SavedAuditMeta> | null;
  if (!m || typeof m !== "object") throw new SavedAuditError("Expected a JSON body.");
  if (m.id !== id) throw new SavedAuditError("Id mismatch.");
  if (!KINDS.has(m.kind as string)) throw new SavedAuditError("Bad kind.");
  if (!PHASES.has(m.phase as string)) throw new SavedAuditError("Only finished, stopped or failed audits are saved.");
  if (typeof m.host !== "string" || !m.host || m.host.length > 300) throw new SavedAuditError("Bad host.");
  if (typeof m.requestedUrl !== "string" || m.requestedUrl.length > 2000) throw new SavedAuditError("Bad URL.");
  if (typeof m.createdAt !== "string" || Number.isNaN(Date.parse(m.createdAt))) throw new SavedAuditError("Bad date.");
  if (typeof m.rev !== "string" || !SAVED_REV_RE.test(m.rev)) throw new SavedAuditError("Bad revision.");
  if (!Number.isInteger(m.parts) || m.parts! < 1 || m.parts! > MAX_SAVED_PARTS) throw new SavedAuditError("Bad part count.");
  if (!m.options || typeof m.options !== "object") throw new SavedAuditError("Missing options.");

  const existing = await storage.list(dataPrefix(id));
  const mine = existing.filter((o) => o.pathname.startsWith(`${dataPrefix(id)}${m.rev}-`));
  for (let n = 0; n < m.parts!; n++) {
    if (!mine.some((o) => o.pathname === partPath(id, m.rev!, n))) throw new SavedAuditError(`Part ${n + 1} of ${m.parts} wasn't uploaded.`);
  }
  const bytes = mine.reduce((sum, o) => sum + o.size, 0);
  const meta: SavedAuditMeta = {
    id,
    kind: m.kind as SavedAuditMeta["kind"],
    host: m.host,
    requestedUrl: m.requestedUrl,
    createdAt: m.createdAt,
    savedAt: new Date().toISOString(),
    phase: m.phase as SavedAuditMeta["phase"],
    partial: !!m.partial,
    partialNote: typeof m.partialNote === "string" ? m.partialNote.slice(0, 300) : null,
    options: m.options,
    summary: m.summary ?? null,
    rev: m.rev,
    parts: m.parts!,
    bytes,
  };
  await storage.put(metaPath(id), Buffer.from(JSON.stringify(meta)), "application/json");
  const stale = existing.filter((o) => !o.pathname.startsWith(`${dataPrefix(id)}${m.rev}-`)).map((o) => o.pathname);
  await storage.del(stale);
  return meta;
}

/** Delete an audit (meta first, so it leaves the list even if part cleanup fails). Published snapshots are separate and stay. */
export async function deleteSaved(id: string): Promise<boolean> {
  checkId(id);
  const had = !!(await storage.get(metaPath(id)));
  await storage.del([metaPath(id)]);
  const parts = await storage.list(dataPrefix(id));
  await storage.del(parts.map((o) => o.pathname));
  return had || parts.length > 0;
}
