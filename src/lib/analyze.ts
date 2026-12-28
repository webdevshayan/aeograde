export type CheckStatus = "pass" | "fail";
export interface Check { key: string; label: string; status: CheckStatus; points: number; max: number; hint?: string }
export interface Report { url: string; score: number; grade: string; checks: Check[]; fetched: { status: number; ms: number } }

const AI_BOTS = /(GPTBot|ClaudeBot|Claude-Web|anthropic-ai|PerplexityBot|Google-Extended|CCBot|Applebot-Extended|Bytespider)/i;

export function blockPrivateHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")) return true;
  if (/^\[?[0-9a-f:]+\]?$/i.test(h) && (h.includes("::1") || h.startsWith("[::1") || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80"))) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 127 || a === 10 || a === 0 || a === 169 || a === 192) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a >= 224) return true;
  }
  return false;
}

export function parseHtml(html: string) {
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? "";
  const metaRe = /<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i;
  const metaRe2 = /<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i;
  const description = (html.match(metaRe)?.[1] ?? html.match(metaRe2)?.[1] ?? "").trim();
  const canonical = /<link[^>]+rel=["']canonical["']/i.test(html);
  const og = /<meta[^>]+property=["']og:(title|description)["']/i.test(html);
  const h1 = /<h1[\s>]/i.test(html);
  const tel = /href=["']tel:/i.test(html);
  const mailto = /href=["']mailto:/i.test(html);
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const textLen = body.trim().length;
  const prices = (body.match(/[$£€]\s?\d[\d,.]*/g) ?? []).length;
  const ldTypes: string[] = [];
  const ldRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(ldRe)) {
    try {
      const parsed: unknown = JSON.parse(m[1]);
      const collect = (node: unknown): void => {
        if (Array.isArray(node)) { node.forEach(collect); return; }
        if (node && typeof node === "object") {
          const t = (node as Record<string, unknown>)["@type"];
          if (typeof t === "string") ldTypes.push(t);
          else if (Array.isArray(t)) ldTypes.push(...(t as string[]));
          const g = (node as Record<string, unknown>)["@graph"];
          if (g) collect(g);
        }
      };
      collect(parsed);
    } catch { /* ignore malformed */ }
  }
  return { title, description, canonical, og, h1, tel, mailto, textLen, prices, ldTypes };
}

export function score(url: string, httpStatus: number, ms: number, homepage: string, robots: string, llms: string, sitemap: string): Report {
  const p = parseHtml(homepage);
  const checks: Check[] = [];
  const add = (key: string, label: string, ok: boolean, max: number, hint: string, points?: number) =>
    checks.push({ key, label, status: ok ? "pass" : "fail", points: ok ? (points ?? max) : 0, max, hint: ok ? undefined : hint });
  add("llms", "llms.txt exists and is non-empty", llms.trim().length > 0, 15, "Serve an /llms.txt describing your business, prices, hours and citation policy.");
  add("robots_ai", "robots.txt allows AI crawlers", robots.length > 0 && AI_BOTS.test(robots) && !/(GPTBot|ClaudeBot|PerplexityBot|CCBot):\s*Disallow:\s*\/\s*$/im.test(robots), 10, "Add explicit Allow (or remove Disallow) rules for GPTBot, ClaudeBot, PerplexityBot and friends.");
  add("sitemap", "sitemap.xml present", sitemap.includes("<urlset") || sitemap.includes("<sitemapindex"), 5, "Publish a /sitemap.xml and reference it from robots.txt.");
  const usefulTypes = p.ldTypes.filter(t => /Organization|LocalBusiness|Dentist|MedicalClinic|FAQPage|BreadcrumbList|Service|Product|WebSite/i.test(t));
  add("jsonld", "JSON-LD structured data present", p.ldTypes.length > 0, 10, "Add a JSON-LD @graph (Organization, FAQPage, BreadcrumbList).");
  add("jsonld_types", "Useful schema types found", usefulTypes.length > 0, 5, "Include Organization/LocalBusiness, FAQPage and BreadcrumbList for citation-worthy answers.", usefulTypes.length > 0 ? 5 : 0);
  add("title", "<title> present", p.title.length > 0, 5, "Every page needs a unique, descriptive title.");
  add("description", "meta description present", p.description.length > 0, 5, "Write a 120-160 char description that directly answers what you do.");
  add("canonical", "canonical URL declared", p.canonical, 5, "Add <link rel=\"canonical\"> to prevent duplicate-version confusion.");
  add("og", "OpenGraph tags present", p.og, 5, "Add og:title / og:description so link previews carry your answer.");
  add("h1", "h1 heading present", p.h1, 5, "One clear h1 that states the core answer.");
  add("contact", "machine-readable contact (tel:/mailto:)", p.tel || p.mailto, 5, "Use tel: and mailto: links so contact info is extractable.");
  add("prices", "visible prices in content", p.prices > 0, 5, "Show real prices in text — answer engines cite pages with concrete numbers.");
  add("ssr", "server-rendered content", p.textLen > 500, 10, "Content must be in the HTML. A JS-only shell is invisible to many crawlers.");
  add("reachable", "page reachable over HTTPS", httpStatus >= 200 && httpStatus < 400, 15, "The URL must return 200 over HTTPS.");
  const max = checks.reduce((s, c) => s + c.max, 0);
  const score = Math.round((checks.reduce((s, c) => s + c.points, 0) / max) * 100);
  const grade = score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F";
  return { url, score, grade, checks, fetched: { status: httpStatus, ms } };
}

export async function fetchText(url: string, timeoutMs = 10000, maxBytes = 2_000_000): Promise<{ status: number; text: string; ms: number }> {
  const started = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ac.signal, redirect: "follow", headers: { "user-agent": "aeograde/0.1 (+https://github.com/webdevshayan/aeograde)" } });
    let text = "";
    if (res.body) {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let total = 0, done = false;
      while (!done && total < maxBytes) {
        const chunk = await reader.read();
        done = chunk.done;
        if (chunk.value) { total += chunk.value.length; text += dec.decode(chunk.value, { stream: true }); }
      }
      await reader.cancel().catch(() => {});
    }
    return { status: res.status, text: text.slice(0, maxBytes), ms: Date.now() - started };
  } finally { clearTimeout(timer); }
}
