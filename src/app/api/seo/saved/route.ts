import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/seo/route-auth";
import { listSaved } from "@/lib/seo/saved/store";
import { noStore, savedError } from "@/lib/seo/saved/http";

export const maxDuration = 30;

/** GET → every saved audit and content scan (meta only), newest first. */
export async function GET(request: NextRequest) {
  const unauthorized = await requireSession(request);
  if (unauthorized) return unauthorized;
  try {
    return Response.json({ audits: await listSaved() }, { headers: noStore });
  } catch (err) {
    return savedError(err);
  }
}
