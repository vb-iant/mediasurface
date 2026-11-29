import type { NextRequest } from "next/server";
import { jsonError, requireSession } from "@/lib/seo/route-auth";
import { getPart, putPart } from "@/lib/seo/saved/store";
import { SAVED_PART_BYTES } from "@/lib/seo/saved/types";
import { noStore, savedError } from "@/lib/seo/saved/http";

export const maxDuration = 30;

/** PUT ?rev=<rev> with raw bytes → store one part of a gzipped saved audit. */
export async function PUT(request: NextRequest, ctx: RouteContext<"/api/seo/saved/[id]/parts/[n]">) {
  const unauthorized = await requireSession(request);
  if (unauthorized) return unauthorized;
  const { id, n } = await ctx.params;
  const rev = request.nextUrl.searchParams.get("rev") ?? "";
  if (Number(request.headers.get("content-length") || 0) > SAVED_PART_BYTES) return jsonError("Part too large.", 413);
  try {
    await putPart(id, rev, Number(n), Buffer.from(await request.arrayBuffer()));
    return new Response(null, { status: 204 });
  } catch (err) {
    return savedError(err);
  }
}

/** GET ?rev=<rev> → one part, raw bytes (the browser joins and unzips them). */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/seo/saved/[id]/parts/[n]">) {
  const unauthorized = await requireSession(request);
  if (unauthorized) return unauthorized;
  const { id, n } = await ctx.params;
  const rev = request.nextUrl.searchParams.get("rev") ?? "";
  try {
    const part = await getPart(id, rev, Number(n));
    if (!part) return jsonError("Part not found.", 404);
    return new Response(new Uint8Array(part), { headers: { ...noStore, "content-type": "application/octet-stream" } });
  } catch (err) {
    return savedError(err);
  }
}
