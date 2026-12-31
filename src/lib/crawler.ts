// aeograde crawler: bounded, polite, same-host crawl + site-level discovery files.
// Bounds: max 15 pages by default (25 via API), depth <= 3, 10 s per request,
// 2 MB per page, ~150 ms between requests, 45 s global deadline (partial results on overrun).

import { fetchText, extractPage, normUrl, decodeEntities, type PageData } from "./analyze";

export const AI_BOTS = ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "CCBot", "Applebot-Extended", "Bytespider"] as const;

export interface RobotsAiRule { bot: string; state: "allowed" | "blocked" | "partial" | "implicit"; detail: string }
export interface RobotsInfo { exists: boolean; status: number; bytes: number; aiRules: RobotsAiRule[]; sitemapRefs: string[] }
export interface SitemapInfo {
  present: boolean; valid: boolean; isIndex: boolean; urlCount: number; files: number;
  robotsRef: boolean; sample: string[]; error?: string;
}
export interface LlmsInfo { present: boolean; status: number; bytes: number }
export interface SecurityHeaders {
  hsts: string | null; csp: string | null; xcto: string | null;
  xfo: string | null; frameAncestors: string | null; referrer: string | null;
}
export interface CrawlFatal { message: string; status: number }

export interface CrawlResult {
  entryUrl: string;
  finalUrl: string;
  pages: PageData[];
  attempts: number;
  fetchErrors: string[];
  partial: boolean;
  partialReason: string | null;
  stopReason: "done" | "page-cap" | "deadline" | "errors";
  elapsedMs: number;
  totalBytes: number;
  maxPages: number;
  maxDepth: number;
  robots: RobotsInfo;
  sitemap: SitemapInfo;
  llms: LlmsInfo;
  security: SecurityHeaders;
  httpsEnforced: boolean | null;
  httpsNote: string;
  fatal: CrawlFatal | null;
}

interface RobotsGroup { agents: string[]; rules: { type: "allow" | "disallow"; path: string }[] }

export function parseRobots(txt: string): { groups: RobotsGroup[]; sitemaps: string[] } {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let g: RobotsGroup | null = null;
  let sawRule = false;
  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key === "sitemap") { if (val) sitemaps.push(val); continue; }
    if (key === "user-agent") {
      if (g && sawRule) { g = null; sawRule = false; } // UA after rules starts a new group
      if (!g) { g = { agents: [], rules: [] }; groups.push(g); }
      if (val) g.agents.push(val.toLowerCase());
    } else if (key === "allow" || key === "disallow") {
      if (!g) { g = { agents: ["*"], rules: [] }; groups.push(g); } // orphan rule → default group
      g.rules.push({ type: key, path: val });
      sawRule = true;
    }
  }
  return { groups, sitemaps: sitemaps.slice(0, 5) };
}

function botRule(groups: RobotsGroup[], bot: string): RobotsAiRule {
  const b = bot.toLowerCase();
  const specific = groups.filter(g => g.agents.includes(b));
  const star = groups.find(g => g.agents.includes("*"));
  const group = specific[0] ?? star ?? null;
  const via = specific.length > 0 ? "" : star ? " (via *)" : "";
  if (!group) return { bot, state: "implicit", detail: "not mentioned — allowed by default" };
  const disallowAll = group.rules.some(r => r.type === "disallow" && r.path === "/");
  const allowAll = group.rules.some(r => r.type === "allow" && r.path === "/");
  if (disallowAll && !allowAll) return { bot, state: "blocked", detail: `Disallow: /${via}` };
  if (allowAll) return { bot, state: "allowed", detail: `Allow: /${via}` };
  if (group.rules.length === 0) return { bot, state: "allowed", detail: `mentioned, no rules${via}` };
  return { bot, state: "partial", detail: `${group.rules.length} rule(s), no full block${via}` };
}

export function parseSitemapXml(xml: string): { valid: boolean; isIndex: boolean; locs: string[] } {
  const trimmed = xml.trim();
  if (!trimmed) return { valid: false, isIndex: false, locs: [] };
  const isIndex = /<sitemapindex[\s>]/i.test(trimmed);
  const isUrlset = /<urlset[\s>]/i.test(trimmed);
  if (!isIndex && !isUrlset) return { valid: false, isIndex: false, locs: [] };
  const locs = [...trimmed.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)]
    .map(m => decodeEntities(m[1]).trim())
    .filter(Boolean)
    .slice(0, 5000);
  return { valid: true, isIndex, locs };
}

const ASSET_RE = /\.(pdf|jpe?g|png|gif|svg|webp|avif|ico|bmp|css|js|mjs|cjs|map|zip|gz|tgz|tar|rar|7z|mp4|webm|mov|avi|mp3|wav|ogg|flac|xml|json|txt|csv|tsv|doc|docx|xls|xlsx|ppt|pptx|woff|woff2?|ttf|otf|eot)(\?|$)/i;

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

function isHtml(res: { contentType: string; text: string }): boolean {
  const ct = res.contentType.toLowerCase();
  if (ct.includes("text/html") || ct.includes("application/xhtml")) return true;
  if (ct.includes("json") || ct.includes("xml") || ct.includes("image/") || ct.includes("pdf")) return false;
  return /^\s*(<!doctype html|<html\b)/i.test(res.text.slice(0, 600)); // content-type sniff fallback
}

export async function crawlSite(entry: string, opts: { maxPages?: number } = {}): Promise<CrawlResult> {
  const maxPages = Math.max(1, Math.min(25, Math.floor(opts.maxPages ?? 15)));
  const maxDepth = 3;
  const start = Date.now();
  const deadline = start + 45_000;
  let lastFetchEnd = 0;

  const result: CrawlResult = {
    entryUrl: entry,
    finalUrl: entry,
    pages: [], attempts: 0, fetchErrors: [],
    partial: false, partialReason: null, stopReason: "done",
    elapsedMs: 0, totalBytes: 0, maxPages, maxDepth,
    robots: { exists: false, status: 0, bytes: 0, aiRules: [], sitemapRefs: [] },
    sitemap: { present: false, valid: false, isIndex: false, urlCount: 0, files: 0, robotsRef: false, sample: [] },
    llms: { present: false, status: 0, bytes: 0 },
    security: { hsts: null, csp: null, xcto: null, xfo: null, frameAncestors: null, referrer: null },
    httpsEnforced: null, httpsNote: "not probed",
    fatal: null,
  };

  const timeLeft = () => deadline - Date.now();
  const polite = async () => {
    const gap = 150 - (Date.now() - lastFetchEnd);
    if (gap > 0 && timeLeft() > gap) await sleep(gap);
  };

  try {
    // 1) entry page ------------------------------------------------------
    const entryRes = await fetchText(entry);
    lastFetchEnd = Date.now();
    if (!entryRes.ok) {
      result.fatal = {
        message: entryRes.error === "Private or internal hosts are not graded."
          ? entryRes.error
          : `Could not fetch ${new URL(entry).host} — check the URL.`,
        status: entryRes.error === "Private or internal hosts are not graded." ? 400 : 502,
      };
      return result;
    }
    if (entryRes.status >= 400) {
      result.fatal = { message: `${new URL(entry).host} returned HTTP ${entryRes.status} — nothing to grade.`, status: 502 };
      return result;
    }
    if (!isHtml(entryRes)) {
      result.fatal = {
        message: `That URL returned "${entryRes.contentType || "non-HTML content"}" — enter a page URL, not a file.`,
        status: 415,
      };
      return result;
    }
    const entryPage = extractPage(entryRes.text, entryRes);
    result.pages.push(entryPage);
    result.finalUrl = entryRes.finalUrl;
    result.attempts = 1;

    const origin = new URL(entryRes.finalUrl).origin;
    const entryHost = new URL(entryRes.finalUrl).hostname.toLowerCase();

    // security headers come from the (final) entry response
    const h = entryRes.headers;
    const csp = h["content-security-policy"] ?? null;
    result.security = {
      hsts: h["strict-transport-security"] ?? null,
      csp,
      xcto: h["x-content-type-options"] ?? null,
      xfo: h["x-frame-options"] ?? null,
      frameAncestors: csp?.match(/frame-ancestors[^;]*/i)?.[0] ?? null,
      referrer: h["referrer-policy"] ?? null,
    };

    // 2) robots.txt ------------------------------------------------------
    if (timeLeft() > 2_000) {
      await polite();
      const rr = await fetchText(`${origin}/robots.txt`, { timeoutMs: 8_000, maxBytes: 512_000 }).catch(() => null);
      lastFetchEnd = Date.now();
      if (rr && rr.ok && rr.status === 200 && rr.text.trim()) {
        const { groups, sitemaps } = parseRobots(rr.text);
        result.robots = { exists: true, status: rr.status, bytes: rr.text.length, sitemapRefs: sitemaps, aiRules: AI_BOTS.map(b => botRule(groups, b)) };
      } else if (rr) {
        result.robots.status = rr.status;
      }
    }

    // 3) llms.txt --------------------------------------------------------
    if (timeLeft() > 2_000) {
      await polite();
      const lr = await fetchText(`${origin}/llms.txt`, { timeoutMs: 8_000, maxBytes: 512_000 }).catch(() => null);
      lastFetchEnd = Date.now();
      if (lr && lr.ok && lr.status === 200 && lr.text.trim().length > 0) {
        result.llms = { present: true, status: 200, bytes: lr.text.length };
      } else if (lr) {
        result.llms.status = lr.status;
      }
    }

    // 4) sitemap.xml (+ up to 4 child sitemaps when it is an index) --------
    if (timeLeft() > 3_000) {
      await polite();
      const sr = await fetchText(`${origin}/sitemap.xml`, { timeoutMs: 8_000, maxBytes: 2_000_000 }).catch(() => null);
      lastFetchEnd = Date.now();
      if (sr && sr.ok && sr.status === 200 && sr.text.trim()) {
        const parsed = parseSitemapXml(sr.text);
        let urlCount = parsed.isIndex ? 0 : parsed.locs.length;
        let files = 1;
        if (parsed.isIndex) {
          for (const child of parsed.locs.slice(0, 4)) {
            if (timeLeft() < 4_000) break;
            await polite();
            const cr = await fetchText(child, { timeoutMs: 8_000, maxBytes: 2_000_000 }).catch(() => null);
            lastFetchEnd = Date.now();
            if (cr && cr.ok && cr.status === 200) {
              const cp = parseSitemapXml(cr.text);
              urlCount += cp.locs.length;
              files++;
            }
          }
        }
        result.sitemap = {
          present: true, valid: parsed.valid, isIndex: parsed.isIndex,
          urlCount, files, robotsRef: result.robots.sitemapRefs.some(s => /sitemap/i.test(s)),
          sample: parsed.isIndex ? [] : parsed.locs.slice(0, 3),
          error: parsed.valid ? undefined : "responded 200 but is not a valid sitemap XML document",
        };
      }
    }

    // 5) HTTPS enforcement probe (one hop, no body) ------------------------
    if (timeLeft() > 2_000) {
      const httpUrl = (() => {
        try { const u = new URL(entryRes.finalUrl); u.protocol = "http:"; return u.toString(); } catch { return null; }
      })();
      if (httpUrl) {
        await polite();
        const probe = await fetchText(httpUrl, { maxRedirects: 0, readBody: false, timeoutMs: 8_000 }).catch(() => null);
        lastFetchEnd = Date.now();
        if (probe && probe.ok) {
          const loc = probe.headers["location"] ?? "";
          if (probe.status >= 300 && probe.status < 400 && /^https:/i.test(loc)) {
            result.httpsEnforced = true;
            result.httpsNote = `http:// redirects to https (${probe.status})`;
          } else if (probe.status >= 300 && probe.status < 400) {
            result.httpsEnforced = false;
            result.httpsNote = `http:// redirects to ${loc || "another non-HTTPS URL"}`;
          } else if (probe.status === 200) {
            result.httpsEnforced = false;
            result.httpsNote = "http:// serves content directly (no HTTPS redirect)";
          } else {
            result.httpsEnforced = null;
            result.httpsNote = `http:// responded with status ${probe.status}`;
          }
        } else {
          result.httpsEnforced = null;
          result.httpsNote = "http:// probe failed — could not verify redirect";
        }
      }
    }

    // 6) bounded crawl -----------------------------------------------------
    const queue: { url: string; depth: number }[] = [];
    const enqueued = new Set<string>([normUrl(entryRes.finalUrl)]);
    const enqueue = (page: PageData, depth: number) => {
      if (depth > maxDepth) return;
      for (const link of page.internalLinks) {
        let u: URL;
        try { u = new URL(link); } catch { continue; }
        if (u.hostname.toLowerCase() !== entryHost) continue; // same-host only
        if (ASSET_RE.test(u.pathname)) continue;
        const n = normUrl(link);
        if (enqueued.has(n)) continue;
        enqueued.add(n);
        queue.push({ url: link, depth });
      }
    };
    enqueue(entryPage, 1);

    const maxAttempts = maxPages * 3 + 10;
    while (queue.length > 0 && result.pages.length < maxPages && result.attempts < maxAttempts) {
      if (timeLeft() <= 0) {
        result.partial = true;
        result.partialReason = `45 s crawl deadline reached after ${result.pages.length} page(s) — results are partial`;
        result.stopReason = "deadline";
        break;
      }
      const next = queue.shift();
      if (!next) break;
      await polite();
      result.attempts++;
      const r = await fetchText(next.url);
      lastFetchEnd = Date.now();
      if (!r.ok) {
        if (result.fetchErrors.length < 12) result.fetchErrors.push(`${new URL(next.url).pathname}: ${r.error ?? "fetch failed"}`);
        continue;
      }
      if (r.status >= 400) {
        if (result.fetchErrors.length < 12) result.fetchErrors.push(`${new URL(next.url).pathname}: HTTP ${r.status}`);
        continue;
      }
      if (!isHtml(r)) continue; // only text/html
      const page = extractPage(r.text, r);
      result.pages.push(page);
      enqueue(page, next.depth + 1);
    }

    if (result.stopReason !== "deadline") {
      if (result.pages.length >= maxPages) result.stopReason = "page-cap";
      else if (result.attempts >= maxAttempts && result.pages.length > 0) {
        result.partial = true;
        result.partialReason = "too many unreachable or non-HTML URLs — crawl stopped early, results are partial";
        result.stopReason = "errors";
      }
    }

    result.totalBytes = result.pages.reduce((s, p) => s + p.bytes, 0);
    result.elapsedMs = Date.now() - start;
    return result;
  } catch (e) {
    result.fatal = { message: e instanceof Error ? e.message : "Grading failed", status: 500 };
    result.elapsedMs = Date.now() - start;
    return result;
  }
}
