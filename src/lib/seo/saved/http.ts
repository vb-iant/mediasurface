import "server-only";
import { jsonError } from "@/lib/seo/route-auth";
import { StorageNotConfiguredError } from "@/lib/client-reports/storage";
import { SavedAuditError } from "./store";

export const noStore = { "cache-control": "no-store" };

export function savedError(err: unknown): Response {
  if (err instanceof SavedAuditError) return jsonError(err.message, err.status);
  if (err instanceof StorageNotConfiguredError) return jsonError(err.message, 503);
  console.error("saved-audits storage error:", err);
  return jsonError(err instanceof Error ? err.message : "Storage error.", 500);
}
