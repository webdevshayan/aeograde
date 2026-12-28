import { NextRequest, NextResponse } from "next/server";
import { blockPrivateHost, fetchText, score } from "@/lib/analyze";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("url")?.trim();
  if (!raw) return NextResponse.json({ error: "Missing ?url=" }, { status: 400 });
  let base: URL;
  try { base = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }
  if (base.protocol !== "https:") base.protocol = "https:";
  if (blockPrivateHost(base.hostname)) return NextResponse.json({ error: "Private or internal hosts are not graded." }, { status: 400 });

  const root = `${base.protocol}//${base.host}`;
  const paths = [base.toString(), `${root}/robots.txt`, `${root}/llms.txt`, `${root}/sitemap.xml`];
  try {
    const [page, robots, llms, sitemap] = await Promise.all(paths.map(p => fetchText(p).catch(() => ({ status: 0, text: "", ms: 0 }))));
    if (page.status === 0) return NextResponse.json({ error: `Could not fetch ${base.host} — check the URL.` }, { status: 502 });
    return NextResponse.json(score(base.toString(), page.status, page.ms, page.text, robots.text, llms.text, sitemap.text));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Grading failed" }, { status: 500 });
  }
}
