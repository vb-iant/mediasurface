import type { NextRequest } from "next/server";
import { jsonError, requireSession } from "@/lib/seo/route-auth";
import { commit, deleteSaved, getMeta } from "@/lib/seo/saved/store";
import { noStore, savedError } from "@/lib/seo/saved/http";

export const maxDuration = 30;

/** GET → this audit's meta (rev + part count, to download the parts). */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/seo/saved/[id]">) {
  const unauthorized = await requireSession(request);
  if (unauthorized) return unauthorized;
  const { id } = await ctx.params;
  try {
    const meta = await getMeta(id);
    return meta ? Response.json({ meta }, { headers: noStore }) : jsonError("Not saved.", 404);
  } catch (err) {
    return savedError(err);
  }
}

/** POST <SavedAuditMeta> → commit an upload once all its parts are in. */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/seo/saved/[id]">) {
  const unauthorized = await requireSession(request);
  if (unauthorized) return unauthorized;
  const { id } = await ctx.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Expected a JSON body.", 400);
  }
  try {
    return Response.json({ meta: await commit(id, body) }, { headers: noStore });
  } catch (err) {
    return savedError(err);
  }
}

/** DELETE → remove the saved audit. Reports already published to clients are separate and stay. */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/seo/saved/[id]">) {
  const unauthorized = await requireSession(request);
  if (unauthorized) return unauthorized;
  const { id } = await ctx.params;
  try {
    return (await deleteSaved(id)) ? new Response(null, { status: 204 }) : jsonError("Not saved.", 404);
  } catch (err) {
    return savedError(err);
  }
}
