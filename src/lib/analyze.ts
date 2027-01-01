// aeograde core: fetching + per-page HTML extraction.
// Hand-rolled on the platform fetch — zero npm dependencies.
// (node:dns is a builtin, not a dependency: it resolves SSRF targets.)
import { promises as dns } from "node:dns";

const UA = "aeograde/0.1 (+https://github.com/webdevshayan/aeograde)";

/** Normalize non-standard IPv4 literals (octal/hex/mixed/decimal) to a dotted quad. */
export function normalizeIpv4Literal(host: string): string | null {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h.includes(":")) return null;
  const fromU32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
  const parts = h.split(".");
  if (parts.length === 1) {
    let n: number | null = null;
    if (/^0x[0-9a-f]+$/.test(h)) n = parseInt(h, 16);
    else if (/^\d+$/.test(h)) n = parseInt(h, 10);
    if (n === null || Number.isNaN(n) || n > 0xffffffff) return null;
    return fromU32(n);
  }
  if (parts.length > 4) return null;
  const nums: number[] = [];
  for (const p of parts) {
    if (p === "") return null;
    let n: number;
    if (/^0x[0-9a-f]+$/.test(p)) n = parseInt(p, 16);
    else if (/^0[0-7]+$/.test(p)) n = parseInt(p, 8);
    else if (/^\d+$/.test(p)) n = parseInt(p, 10);
    else return null;
    if (Number.isNaN(n) || n > 255) return null;
    nums.push(n);
  }
  while (nums.length < 4) nums.splice(nums.length - 1, 0, 0);
  return nums.join(".");
}

/** SSRF guard for a resolved IPv4 address. */
export function isPrivateIpv4(ip: string): boolean {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local incl. cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast + reserved
  if (a === 192 && b === 0 && c === 0) return true;
  return false;
}

function isBlockedIp(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase().replace(/^\[|\]$/g, "");
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.");
  }
  const norm = normalizeIpv4Literal(ip);
  return norm !== null && isPrivateIpv4(norm);
}

/** Kept from v0.1 — SSRF guard against private/internal hosts, now covering
 *  octal/hex/decimal IPv4 literals as well as plain dotted quads. */
export function blockPrivateHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")) return true;
  if (h.endsWith(".local") || h.endsWith(".home.arpa")) return true;
  const norm = normalizeIpv4Literal(h);
  if (norm !== null && isPrivateIpv4(norm)) return true;
  if (h.includes(":")) return isBlockedIp(h);
  return false;
}

/** Resolve DNS and block when any address is private/link-local. Re-checked
 *  on every redirect hop because fetchText re-enters this per hop. */
export async function resolvesToPrivateIp(hostname: string): Promise<boolean> {
  try {
    const addrs = await dns.lookup(hostname, { all: true, verbatim: true });
    return addrs.some((a) => isBlockedIp(a.address));
  } catch {
    return false; // unresolvable hosts fail the fetch itself
  }
}

export interface RedirectHop { url: string; status: number }

export interface FetchResult {
  ok: boolean;
  error?: string;
  requestedUrl: string;
  finalUrl: string;
  status: number;
  /** total wall time including redirect hops — labeled a heuristic */
  ms: number;
  /** received bytes (>= maxBytes when truncated) */
  bytes: number;
  truncated: boolean;
  contentType: string;
  headers: Record<string, string>;
  redirects: RedirectHop[];
  loop: boolean;
  text: string;
}

export interface FetchOptions {
  /** per-request timeout, default 10 s */
  timeoutMs?: number;
  /** per-response byte cap, default 2 MB */
  maxBytes?: number;
  /** redirects followed; 0 = probe (return the 3xx itself), default 10 */
  maxRedirects?: number;
  /** false = status/headers only, body is discarded */
  readBody?: boolean;
}

/** Fetch a URL, following redirects manually so every hop is visible and
 *  blockPrivateHost is enforced on each redirect target (SSRF guard). */
export async function fetchText(url: string, opts: FetchOptions = {}): Promise<FetchResult> {
  const { timeoutMs = 10_000, maxBytes = 2_000_000, maxRedirects = 10, readBody = true } = opts;
  const started = Date.now();
  const redirects: RedirectHop[] = [];
  const seen = new Set<string>();
  let current = url;

  const base = (error: string): FetchResult => ({
    ok: false, error, requestedUrl: url, finalUrl: current, status: 0, ms: Date.now() - started,
    bytes: 0, truncated: false, contentType: "", headers: {}, redirects, loop: false, text: "",
  });

  while (true) {
    if (Date.now() - started > 30_000) return base("Fetch exceeded its total 30 s budget (redirect chain too slow)");
    let u: URL;
    try { u = new URL(current); } catch { return base("Invalid URL"); }
    if (u.protocol !== "https:" && u.protocol !== "http:") return base("Unsupported protocol");
    if (blockPrivateHost(u.hostname) || (await resolvesToPrivateIp(u.hostname))) {
      const initial = redirects.length === 0;
      return base(initial ? "Private or internal hosts are not graded." : "Redirect to a private or internal host was blocked.");
    }

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(u, {
        redirect: "manual",
        signal: ac.signal,
        headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
      });
    } catch (e) {
      clearTimeout(timer);
      const msg = e instanceof Error && e.name === "AbortError" ? `timed out after ${Math.round(timeoutMs / 1000)}s` : "could not connect";
      return base(msg);
    }
    clearTimeout(timer);

    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    const location = res.headers.get("location");

    if (res.status >= 300 && res.status < 400 && location) {
      // redirect budget exhausted or probe mode → hand back the 3xx itself
      if (redirects.length >= maxRedirects) {
        return { ok: true, error: "Stopped after following the redirect budget", requestedUrl: url, finalUrl: current,
          status: res.status, ms: Date.now() - started, bytes: 0, truncated: false,
          contentType: res.headers.get("content-type") ?? "", headers, redirects, loop: false, text: "" };
      }
      let next: URL;
      try { next = new URL(location, u); } catch { return base("Bad redirect target"); }
      if (next.protocol !== "https:" && next.protocol !== "http:") return base("Redirect to a non-HTTP protocol was blocked");
      if (seen.has(next.toString())) {
        return { ok: true, requestedUrl: url, finalUrl: current, status: res.status, ms: Date.now() - started,
          bytes: 0, truncated: false, contentType: res.headers.get("content-type") ?? "", headers, redirects, loop: true, text: "" };
      }
      redirects.push({ url: current, status: res.status });
      seen.add(current);
      current = next.toString();
      continue;
    }

    // final response — read the body up to the byte cap
    let text = "";
    let bytes = 0;
    let truncated = false;
    if (readBody && res.body) {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      try {
        while (bytes < maxBytes) {
          const chunk = await reader.read();
          if (chunk.done) break;
          if (chunk.value) {
            bytes += chunk.value.length;
            text += dec.decode(chunk.value, { stream: true });
            if (bytes >= maxBytes) { truncated = true; break; }
          }
        }
      } catch { /* body read error — keep what we have */ }
      await reader.cancel().catch(() => {});
    }
    return {
      ok: true, requestedUrl: url, finalUrl: current, status: res.status, ms: Date.now() - started,
      bytes, truncated, contentType: res.headers.get("content-type") ?? "", headers, redirects, loop: false,
      text: text.slice(0, maxBytes),
    };
  }
}

// ---------------------------------------------------------------- parsing

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return " "; } })
    .replace(/&#(\d+);/g, (_, d: string) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch { return " "; } })
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&mdash;/gi, "\u2014").replace(/&ndash;/gi, "\u2013")
    .replace(/&hellip;/gi, "\u2026").replace(/&rsquo;/gi, "\u2019").replace(/&lsquo;/gi, "\u2018")
    .replace(/&ldquo;/gi, "\u201c").replace(/&rdquo;/gi, "\u201d")
    .replace(/&amp;/gi, "&");
}

/** read one attribute off a raw tag string, e.g. attrOf('<link rel="canonical">', "rel") */
function attrOf(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i"));
  if (!m) return null;
  return (m[1] ?? m[2] ?? m[3] ?? "").trim();
}

export function normUrl(u: string): string {
  try {
    const x = new URL(u);
    x.hash = "";
    x.hostname = x.hostname.toLowerCase();
    if (x.port === "80" || x.port === "443") x.port = "";
    if (x.pathname !== "/") x.pathname = x.pathname.replace(/\/+$/, "") || "/";
    return x.toString();
  } catch { return u; }
}

export interface HeadingInfo { level: number; text: string }
export interface HreflangLink { lang: string; href: string }

export interface PageData {
  url: string;
  requestedUrl: string;
  redirects: RedirectHop[];
  redirectCount: number;
  loop: boolean;
  status: number;
  /** fetch ms — a heuristic, not a lab measurement */
  ms: number;
  bytes: number;
  truncated: boolean;
  contentType: string;
  title: string;
  description: string;
  canonical: string | null;
  canonicalSelf: boolean | null;
  noindex: boolean;
  nofollow: boolean;
  headerNoindex: boolean;
  hreflang: HreflangLink[];
  og: Record<string, string>;
  twitter: Record<string, string>;
  headings: HeadingInfo[];
  h1Count: number;
  images: number;
  imagesMissingAlt: number;
  internalLinks: string[];
  internalLinkCount: number;
  externalHosts: string[];
  jsonLdBlocks: string[];
  viewport: boolean;
  icons: { favicon: boolean; appleTouch: boolean; manifest: boolean };
  wordCount: number;
  questionHeadings: string[];
  questionHeadingCount: number;
  answerFirstParagraphs: number;
  hasList: boolean;
  hasTable: boolean;
  domNodes: number;
  syncHeadScripts: number;
  headStylesheets: number;
  inlineScripts: number;
  inlineStyles: number;
  authorByline: boolean;
  hasTel: boolean;
  hasMailto: boolean;
}

function textOf(htmlFragment: string): string {
  return decodeEntities(htmlFragment.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/** Extract every per-page signal the grader needs from one HTML document. */
export function extractPage(html: string, f: FetchResult): PageData {
  const doc = html.replace(/<!--[\s\S]*?-->/g, "");
  const head = doc.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? "";

  // ---- metas (whole document — metas legally live in body too)
  let description = "";
  let robotsMetaContent = "";
  let viewport = false;
  let authorByline = false;
  const og: Record<string, string> = {};
  const twitter: Record<string, string> = {};
  for (const m of doc.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const name = attrOf(tag, "name")?.toLowerCase() ?? null;
    const property = attrOf(tag, "property")?.toLowerCase() ?? null;
    const content = attrOf(tag, "content") ?? "";
    if (name === "description") description = content;
    else if (name === "robots") robotsMetaContent = content;
    else if (name === "viewport") viewport = true;
    else if (name === "author" && content) authorByline = true;
    else if (name && name.startsWith("twitter:") && Object.keys(twitter).length < 16) twitter[name] = content.slice(0, 200);
    else if (property && property.startsWith("og:") && Object.keys(og).length < 16) og[property] = content.slice(0, 200);
  }

  // ---- links: canonical / hreflang / icons / manifest / stylesheets
  let canonical: string | null = null;
  const hreflang: HreflangLink[] = [];
  let favicon = false, appleTouch = false, manifest = false;
  for (const m of doc.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    const rel = (attrOf(tag, "rel") ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const href = attrOf(tag, "href");
    if (rel.includes("canonical") && href) canonical = href;
    else if (rel.includes("alternate")) {
      const lang = attrOf(tag, "hreflang");
      if (lang && href && hreflang.length < 15) hreflang.push({ lang, href });
    }
    if (rel.includes("apple-touch-icon")) appleTouch = true;
    else if (rel.some(r => r.includes("icon"))) favicon = true;
    if (rel.includes("manifest")) manifest = true;
  }

  // ---- headings (with positions, for the answer-first heuristic)
  const headings: HeadingInfo[] = [];
  let h1s = 0;
  const headingMatches = [...doc.matchAll(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi)];
  let questionHeadings: string[] = [];
  let questionHeadingCount = 0;
  let answerFirstParagraphs = 0;
  for (let i = 0; i < headingMatches.length && headings.length < 60; i++) {
    const m = headingMatches[i];
    const level = Number(m[1]);
    const text = textOf(m[2]);
    if (!text && headings.length >= 30) continue; // keep outline lean but don't lose count precision below
    headings.push({ level, text: text.slice(0, 140) });
    if (level === 1) h1s++;
    if ((level === 2 || level === 3) && text.endsWith("?")) {
      questionHeadingCount++;
      if (questionHeadings.length < 10) questionHeadings.push(text.slice(0, 120));
      const start = (m.index ?? 0) + m[0].length;
      const nextStart = headingMatches.slice(i + 1).find(x => (x.index ?? 0) > start)?.index;
      const section = doc.slice(start, Math.min(start + 6000, nextStart ?? start + 6000));
      const p = section.match(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/i);
      if (p) {
        const len = textOf(p[1]).length;
        if (len >= 40 && len <= 320) answerFirstParagraphs++;
      }
    }
  }

  // ---- images
  let images = 0, missingAlt = 0;
  for (const m of doc.matchAll(/<img\b[^>]*>/gi)) {
    images++;
    const alt = attrOf(m[0], "alt");
    if (alt === null || alt.trim() === "") missingAlt++;
  }

  // ---- anchors: internal/external links, tel:/mailto:
  const pageHost = (() => { try { return new URL(f.finalUrl).hostname.toLowerCase(); } catch { return ""; } })();
  const internalSeen = new Set<string>();
  const internalLinks: string[] = [];
  const externalSet = new Set<string>();
  let hasTel = false, hasMailto = false;
  for (const m of doc.matchAll(/<a\b[^>]*>/gi)) {
    const href = attrOf(m[0], "href");
    if (!href) continue;
    const trimmed = href.trim();
    if (/^tel:/i.test(trimmed)) { hasTel = true; continue; }
    if (/^mailto:/i.test(trimmed)) { hasMailto = true; continue; }
    if (/^(javascript|data|sms|ftp|file):/i.test(trimmed)) continue;
    let abs: URL;
    try { abs = new URL(trimmed, f.finalUrl); } catch { continue; }
    if (abs.protocol !== "https:" && abs.protocol !== "http:") continue;
    abs.hash = "";
    const host = abs.hostname.toLowerCase();
    if (host === pageHost) {
      const n = abs.toString();
      if (!internalSeen.has(n)) { internalSeen.add(n); if (internalLinks.length < 400) internalLinks.push(n); }
    } else if (externalSet.size < 40) externalSet.add(host);
  }

  // ---- scripts: JSON-LD blocks, sync head scripts, inline counts
  const jsonLdBlocks: string[] = [];
  let inlineScripts = 0, inlineStyles = 0, syncHeadScripts = 0;
  for (const m of doc.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const attrs = ` ${m[1]}`;
    if (/type\s*=\s*["']application\/ld\+json["']/i.test(attrs) && jsonLdBlocks.length < 50) {
      jsonLdBlocks.push(m[2].trim().slice(0, 200_000));
      continue;
    }
    if (!attrOf(attrs, "src")) inlineScripts++;
  }
  for (const m of head.matchAll(/<script\b([^>]*)>/gi)) {
    const attrs = ` ${m[1]}`;
    const type = (attrOf(attrs, "type") ?? "").toLowerCase();
    // render-blocking = classic external script in <head> without async/defer;
    // inline scripts and inert ld+json blocks are counted separately
    if (attrOf(attrs, "src") !== null &&
      attrOf(attrs, "async") === null && attrOf(attrs, "defer") === null &&
      type !== "module" && !type.includes("ld+json")) syncHeadScripts++;
  }
  for (const m of doc.matchAll(/<style\b[^>]*>/gi)) inlineStyles++;

  // ---- stylesheets in <head> (render-blocking)
  let headStylesheets = 0;
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    const rel = (attrOf(tag, "rel") ?? "").toLowerCase();
    if (rel.includes("stylesheet") && !/print/i.test(attrOf(tag, "media") ?? "")) headStylesheets++;
  }

  // ---- DOM node estimate + list/table presence
  const stripped = doc.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, "");
  const domNodes = stripped.match(/<[a-zA-Z][^>]*>/g)?.length ?? 0;
  const hasList = /<(ul|ol|dl)\b/i.test(stripped);
  const hasTable = /<table\b/i.test(stripped);

  // ---- word count (body text only)
  const bodyOnly = stripped
    .replace(/<head[\s\S]*?<\/head>/i, " ")
    .replace(/<[^>]+>/g, " ");
  const bodyText = decodeEntities(bodyOnly).replace(/\s+/g, " ").trim();
  const wordCount = bodyText ? bodyText.split(" ").length : 0;

  // ---- robots meta + X-Robots-Tag header
  const robotsTokens = robotsMetaContent.toLowerCase().split(/[,\s]+/).filter(Boolean);
  const headerRobots = (f.headers["x-robots-tag"] ?? "").toLowerCase();
  const canonicalSelf = canonical ? normUrl(canonical) === normUrl(f.finalUrl) : null;

  const title = textOf(doc.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const descriptionClean = decodeEntities(description).replace(/\s+/g, " ").trim();

  return {
    url: f.finalUrl,
    requestedUrl: f.requestedUrl,
    redirects: f.redirects.slice(0, 10),
    redirectCount: f.redirects.length,
    loop: f.loop,
    status: f.status,
    ms: f.ms,
    bytes: f.bytes,
    truncated: f.truncated,
    contentType: f.contentType,
    title: title.slice(0, 200),
    description: descriptionClean.slice(0, 400),
    canonical: canonical ? canonical.slice(0, 300) : null,
    canonicalSelf,
    noindex: robotsTokens.includes("noindex") || headerRobots.includes("noindex"),
    nofollow: robotsTokens.includes("nofollow") || headerRobots.includes("nofollow"),
    headerNoindex: headerRobots.includes("noindex"),
    hreflang,
    og, twitter,
    headings: headings.slice(0, 40),
    h1Count: h1s,
    images,
    imagesMissingAlt: missingAlt,
    internalLinks,
    internalLinkCount: internalSeen.size,
    externalHosts: [...externalSet].slice(0, 12),
    jsonLdBlocks,
    viewport,
    icons: { favicon, appleTouch, manifest },
    wordCount,
    questionHeadings,
    questionHeadingCount,
    answerFirstParagraphs,
    hasList, hasTable,
    domNodes,
    syncHeadScripts,
    headStylesheets,
    inlineScripts, inlineStyles,
    authorByline,
    hasTel, hasMailto,
  };
}
