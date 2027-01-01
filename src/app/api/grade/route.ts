import { NextRequest, NextResponse } from "next/server";
import { blockPrivateHost } from "@/lib/analyze";
import { crawlSite } from "@/lib/crawler";
import { buildReport } from "@/lib/report";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const limit = checkRateLimit(clientIp(req));
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Rate limit exceeded: max 10 grades per 10 minutes. Please retry later." },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSec) } },
    );
  }
  const raw = req.nextUrl.searchParams.get("url")?.trim();
  if (!raw) return NextResponse.json({ error: "Missing ?url=" }, { status: 400 });
  let base: URL;
  try { base = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }
  if (base.protocol !== "https:") base.protocol = "https:";
  if (blockPrivateHost(base.hostname)) return NextResponse.json({ error: "Private or internal hosts are not graded." }, { status: 400 });

  const pagesParam = Number(req.nextUrl.searchParams.get("pages"));
  const maxPages = Number.isFinite(pagesParam) && pagesParam >= 1 ? Math.min(25, Math.floor(pagesParam)) : 15;

  try {
    const crawl = await crawlSite(base.toString(), { maxPages });
    if (crawl.fatal) return NextResponse.json({ error: crawl.fatal.message }, { status: crawl.fatal.status });
    if (crawl.pages.length === 0) {
      return NextResponse.json({ error: `Could not fetch ${base.host} — check the URL.` }, { status: 502 });
    }
    return NextResponse.json(buildReport(crawl));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Grading failed" }, { status: 500 });
  }
}
