// aeograde scoring + report assembly.
// Categories: Technical SEO 25% · AEO Readiness 30% · Structured Data 20% ·
// Performance (heuristics) 15% · Content & Snippets 10%. Overall = weighted sum.

import type { CrawlResult, RobotsAiRule } from "./crawler";
import { analyzeSchema, type SchemaReport } from "./schema";
import type { HeadingInfo, PageData } from "./analyze";

export type CheckStatus = "pass" | "partial" | "fail";
export type Impact = "high" | "med" | "low";
export type Effort = "low" | "med" | "high";
export type CategoryKey = "technical" | "aeo" | "schema" | "performance" | "content";

export interface Check {
  id: string;
  label: string;
  category: CategoryKey;
  status: CheckStatus;
  points: number;
  max: number;
  evidence: string;
  impact: Impact;
  effort: Effort;
  recommendation: string;
}

export interface CategoryScore {
  key: CategoryKey;
  label: string;
  weight: number;
  score: number;
  passCount: number;
  totalCount: number;
}

export interface Recommendation {
  id: string;
  label: string;
  recommendation: string;
  impact: Impact;
  effort: Effort;
  status: CheckStatus;
}

export interface PageRow {
  url: string;
  path: string;
  status: number;
  ms: number;
  kb: number;
  truncated: boolean;
  redirectCount: number;
  loop: boolean;
  title: string;
  titleLen: number;
  description: string;
  descLen: number;
  wordCount: number;
  h1Count: number;
  images: number;
  missingAlt: number;
  internalLinks: number;
  externalSample: string[];
  canonicalSelf: boolean | null;
  noindex: boolean;
  nofollow: boolean;
  og: boolean;
  twitterCard: boolean;
  hreflangCount: number;
  icons: { favicon: boolean; appleTouch: boolean; manifest: boolean };
  domNodes: number;
  renderBlocking: number;
  inline: number;
  questionHeadings: string[];
  answerFirst: number;
  hasList: boolean;
  hasTable: boolean;
  headings: HeadingInfo[];
}

export interface Report {
  url: string;
  finalUrl: string;
  scannedAt: string;
  score: number;
  grade: string;
  categories: CategoryScore[];
  checks: Check[];
  recommendations: Recommendation[];
  crawl: {
    pages: PageRow[];
    count: number;
    attempted: number;
    maxPages: number;
    maxDepth: number;
    partial: boolean;
    partialReason: string | null;
    stopReason: string;
    elapsedMs: number;
    totalBytes: number;
    fetchErrors: string[];
  };
  site: {
    robots: { exists: boolean; status: number; bytes: number; aiRules: RobotsAiRule[]; sitemapRefs: string[] };
    sitemap: { present: boolean; valid: boolean; isIndex: boolean; urlCount: number; files: number; robotsRef: boolean; sample: string[]; error?: string };
    llms: { present: boolean; bytes: number; status: number };
    httpsEnforced: boolean | null;
    httpsNote: string;
    security: { name: string; present: boolean; value: string | null }[];
    duplicates: { titles: string[]; descriptions: string[]; canonicals: string[] };
    urlHygiene: { mixedCase: number; underscores: number; tracking: number; deepPaths: number; examples: string[] };
  };
  schema: SchemaReport;
  stats: {
    pages: number;
    uniqueInternalLinks: number;
    externalHosts: number;
    totalBytes: number;
    medianMs: number;
    medianKb: number;
    medianWords: number;
    medianDomNodes: number;
    totalWords: number;
    totalImages: number;
    missingAlt: number;
    questionHeadings: number;
    answerFirst: number;
    jsonLdBlocks: number;
    jsonLdParsed: number;
    jsonLdMalformed: number;
    schemaTypes: number;
    sitemapUrls: number;
    securityPresent: number;
    noindexPages: number;
    truncatedPages: number;
  };
}

// ------------------------------------------------------------------ helpers

const cap = (s: string, n = 220): string => (s.length > n ? s.slice(0, n - 1) + "\u2026" : s);

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function pathOf(url: string): string {
  try { const p = new URL(url).pathname || "/"; return p.length > 48 ? p.slice(0, 47) + "\u2026" : p; } catch { return url.slice(0, 48); }
}

function mk(id: string, label: string, category: CategoryKey, pointsRaw: number, max: number, evidence: string, impact: Impact, effort: Effort, recommendation: string): Check {
  const points = Math.max(0, Math.min(max, Math.round(pointsRaw * 2) / 2));
  return {
    id, label, category,
    status: points >= max ? "pass" : points > 0 ? "partial" : "fail",
    points, max,
    evidence: cap(evidence),
    impact, effort,
    recommendation,
  };
}

const IMPACT_RANK: Record<Impact, number> = { high: 0, med: 1, low: 2 };
const EFFORT_RANK: Record<Effort, number> = { low: 0, med: 1, high: 2 };

// ------------------------------------------------------------------ builder

export function buildReport(crawl: CrawlResult): Report {
  const pages = crawl.pages;
  const n = pages.length || 1;
  const schema = analyzeSchema(pages);
  const entry = pages[0];

  const checks: Check[] = [];
  const add = (...args: Parameters<typeof mk>) => checks.push(mk(...args));

  // ---------------------------------------------------------- Technical SEO
  const ai = crawl.robots.aiRules;
  const blockedBots = ai.filter(r => r.state === "blocked");
  const explicitBots = ai.filter(r => r.state === "allowed" || r.state === "partial");

  add("robots-txt", "robots.txt exists", "technical",
    crawl.robots.exists ? 8 : 0, 8,
    crawl.robots.exists
      ? `robots.txt HTTP 200 · ${(crawl.robots.bytes / 1024).toFixed(1)} KB · ${ai.length} AI-crawler rules parsed`
      : `no robots.txt found at /robots.txt${crawl.robots.status ? ` (HTTP ${crawl.robots.status})` : ""}`,
    "high", "low",
    "Publish a robots.txt that declares your sitemap and explicit rules for AI crawlers.");

  const sm = crawl.sitemap;
  add("sitemap", "sitemap.xml present and valid", "technical",
    sm.valid ? 8 : sm.present ? 3 : 0, 8,
    sm.present
      ? (sm.valid
        ? `sitemap.xml ${sm.isIndex ? "is an index of " + sm.files + " file(s)" : "OK"} · ${sm.urlCount} URL(s)`
        : (sm.error ?? "present but invalid"))
      : `no sitemap.xml found at /sitemap.xml`,
    "med", "low",
    "Publish a valid /sitemap.xml listing your canonical URLs, and reference it from robots.txt.");

  add("sitemap-robots-ref", "robots.txt references the sitemap", "technical",
    sm.robotsRef ? 4 : 0, 4,
    crawl.robots.sitemapRefs.length
      ? `declared: ${crawl.robots.sitemapRefs.slice(0, 2).join(" · ")}`
      : "no Sitemap: line in robots.txt",
    "low", "low",
    "Add a `Sitemap: https://your-site.com/sitemap.xml` line to robots.txt so crawlers find it.");

  add("https", "HTTPS enforced", "technical",
    crawl.httpsEnforced === true ? 8 : crawl.httpsEnforced === false ? 0 : 4, 8,
    crawl.httpsNote, "high", "low",
    "Redirect every http:// URL to its https:// equivalent (301) so crawlers and users land on the secure origin.");

  const chain = entry?.redirects.map(r => `${r.status}`).join(" → ") ?? "";
  add("redirects", "clean redirect chain on the entered URL", "technical",
    entry?.loop ? 0 : entry && entry.redirectCount === 0 ? 6 : entry && entry.redirectCount === 1 ? 5 : entry && entry.redirectCount <= 3 ? 3 : 0, 6,
    entry
      ? entry.loop
        ? `redirect loop detected: ${entry.requestedUrl.slice(0, 90)}`
        : entry.redirectCount === 0
          ? `direct 200 — no redirects`
          : `${entry.redirectCount} hop(s): ${chain || "301"} → final (${entry.url.slice(0, 90)})`
      : "unknown",
    "med", "low",
    "Point links at the final URL — every redirect hop wastes crawl budget and dilutes signals.");

  const sec = crawl.security;
  const secList: { name: string; present: boolean; value: string | null }[] = [
    { name: "strict-transport-security", present: sec.hsts !== null, value: sec.hsts },
    { name: "content-security-policy", present: sec.csp !== null, value: sec.csp ? cap(sec.csp, 120) : null },
    { name: "x-content-type-options", present: sec.xcto !== null, value: sec.xcto },
    { name: "x-frame-options / frame-ancestors", present: sec.xfo !== null || sec.frameAncestors !== null, value: sec.xfo ?? sec.frameAncestors },
    { name: "referrer-policy", present: sec.referrer !== null, value: sec.referrer },
  ];
  const secPresent = secList.filter(s => s.present);
  add("sec-headers", "security headers on the homepage", "technical",
    secPresent.length * 2, 10,
    `${secPresent.length}/5 present${secPresent.length ? ": " + secPresent.map(s => s.name.split(" /")[0]).join(", ") : ""}${secPresent.length < 5 ? " · missing: " + secList.filter(s => !s.present).map(s => s.name.split(" /")[0]).join(", ") : ""}`,
    "med", "med",
    "Send HSTS, CSP, X-Content-Type-Options, a frame policy and Referrer-Policy from your origin.");

  const canonicalOk = pages.filter(p => p.canonicalSelf === true).length;
  add("canonical", "self-referencing canonical on every page", "technical",
    (canonicalOk / n) * 8, 8,
    `${canonicalOk}/${pages.length} pages declare a canonical pointing at itself${canonicalOk < pages.length ? ` — missing/no-canonical: ${pages.filter(p => p.canonicalSelf !== true).slice(0, 3).map(p => pathOf(p.url)).join(", ")}` : ""}`,
    "med", "low",
    "Add a self-referencing <link rel=\"canonical\"> to every page so answer engines cite one stable URL.");

  const noindexPages = pages.filter(p => p.noindex);
  add("noindex", "no noindex misuse", "technical",
    entry?.noindex ? 0 : (1 - noindexPages.length / n) * 6, 6,
    entry?.noindex
      ? `the entered page is noindexed (${entry.headerNoindex ? "X-Robots-Tag header" : "robots meta"})`
      : noindexPages.length === 0
        ? `no noindex on ${pages.length} crawled pages`
        : `${noindexPages.length}/${pages.length} pages noindexed: ${noindexPages.slice(0, 3).map(p => pathOf(p.url)).join(", ")}`,
    "high", "low",
    "Remove noindex from pages you want crawled and cited — it hides them from search and answer engines.");

  const titleGroups = new Map<string, string[]>();
  const descGroups = new Map<string, string[]>();
  const canonGroups = new Map<string, string[]>();
  for (const p of pages) {
    if (p.title) {
      const k = p.title.toLowerCase().replace(/\s+/g, " ");
      titleGroups.set(k, [...(titleGroups.get(k) ?? []), pathOf(p.url)]);
    }
    if (p.description) {
      const k = p.description.toLowerCase().replace(/\s+/g, " ");
      descGroups.set(k, [...(descGroups.get(k) ?? []), pathOf(p.url)]);
    }
    if (p.canonical) {
      canonGroups.set(p.canonical, [...(canonGroups.get(p.canonical) ?? []), pathOf(p.url)]);
    }
  }
  const dupTitles = [...titleGroups.entries()].filter(([, v]) => v.length > 1);
  const dupDescs = [...descGroups.entries()].filter(([, v]) => v.length > 1);
  const dupCanon = [...canonGroups.entries()].filter(([, v]) => v.length > 1);
  const dupTotal = dupTitles.length + dupDescs.length + dupCanon.length;
  add("duplicates", "no duplicate titles/descriptions/canonicals", "technical",
    dupTotal === 0 ? 8 : dupTotal <= 2 ? 5 : dupTotal <= 5 ? 3 : 0, 8,
    dupTotal === 0
      ? `0 collisions across ${pages.length} pages`
      : `${dupTotal} collision group(s): ${dupTitles.length} title · ${dupDescs.length} description · ${dupCanon.length} canonical${dupTitles.length ? ` (e.g. "${dupTitles[0][0].slice(0, 40)}" on ${dupTitles[0][1].slice(0, 2).join(", ")})` : ""}`,
    "med", "med",
    "Write a unique title, description and canonical per page — duplicates force engines to guess which URL to cite.");

  const hygiene = { mixedCase: 0, underscores: 0, tracking: 0, deepPaths: 0 };
  const hygieneExamples: string[] = [];
  for (const p of pages) {
    let u: URL;
    try { u = new URL(p.url); } catch { continue; }
    if (/[A-Z]/.test(u.pathname)) { hygiene.mixedCase++; if (hygieneExamples.length < 4) hygieneExamples.push(`mixed case ${pathOf(p.url)}`); }
    if (u.pathname.includes("_")) { hygiene.underscores++; if (hygieneExamples.length < 4) hygieneExamples.push(`underscores ${pathOf(p.url)}`); }
    if (/(^|&)(utm_[a-z\d_]+|gclid|fbclid|msclkid|mc_[a-z]+|yclid|wbraid|gbraid|ref|source)=/i.test(u.search)) { hygiene.tracking++; if (hygieneExamples.length < 4) hygieneExamples.push(`tracking params ${pathOf(p.url)}`); }
    if (u.pathname.split("/").filter(Boolean).length > 4) { hygiene.deepPaths++; if (hygieneExamples.length < 4) hygieneExamples.push(`deep path ${pathOf(p.url)}`); }
  }
  const hygienePages = new Set<string>();
  for (const p of pages) {
    try {
      const u = new URL(p.url);
      if (/[A-Z]/.test(u.pathname) || u.pathname.includes("_") || u.pathname.split("/").filter(Boolean).length > 4 ||
        /(^|&)(utm_[a-z\d_]+|gclid|fbclid|msclkid|mc_[a-z]+|yclid|ref|source)=/i.test(u.search)) hygienePages.add(p.url);
    } catch { /* ignore */ }
  }
  add("url-hygiene", "clean URLs (case, separators, params, depth)", "technical",
    (1 - hygienePages.size / n) * 6, 6,
    hygienePages.size === 0
      ? `all ${pages.length} crawled URLs are lowercase, hyphenated, shallow and parameter-free`
      : `${hygienePages.size}/${pages.length} URLs flagged: ${hygiene.mixedCase} mixed-case · ${hygiene.underscores} underscore · ${hygiene.tracking} tracking-params · ${hygiene.deepPaths} deep${hygieneExamples.length ? ` (e.g. ${hygieneExamples.slice(0, 2).join("; ")})` : ""}`,
    "low", "med",
    "Keep URLs lowercase with hyphens, avoid tracking params and keep paths shallow — they get quoted verbatim in answers.");

  const viewportOk = pages.filter(p => p.viewport).length;
  add("viewport", "viewport meta declared", "technical",
    (viewportOk / n) * 4, 4,
    `${viewportOk}/${pages.length} pages declare <meta name=\"viewport\">`,
    "low", "low",
    "Declare the responsive viewport meta tag on every template.");

  // ---------------------------------------------------------- AEO Readiness
  const faqQ = schema.faq;
  add("aeo-faq", "FAQPage / QAPage schema present", "aeo",
    schema.has.faq && faqQ.missingAnswer === 0 && faqQ.questions > 0 ? 10
      : schema.has.faq ? 5
        : schema.has.qa ? 8
          : 0, 10,
    schema.has.faq
      ? `FAQPage on ${faqQ.pages} page(s) with ${faqQ.questions} Question(s)${faqQ.missingAnswer ? ` — ${faqQ.missingAnswer} have no acceptedAnswer` : ""}`
      : schema.has.qa ? "QAPage schema found" : "no FAQPage or QAPage JSON-LD found",
    "high", "med",
    "Mark up real FAQs with FAQPage JSON-LD — every Question needs an acceptedAnswer with the direct answer text.");

  add("aeo-howto", "HowTo schema present", "aeo",
    schema.has.howto ? 6 : 0, 6,
    schema.has.howto ? `HowTo schema found (${schema.typeCounts["HowTo"] ?? 1} block(s))` : "no HowTo JSON-LD found",
    "med", "med",
    "For instructions and processes, add HowTo schema with named steps — answer engines lift step lists verbatim.");

  const articleCount = Object.entries(schema.typeCounts).filter(([t]) => /^(article|blogposting|newsarticle|scholarlyarticle|techarticle)$/i.test(t)).reduce((s, [, c]) => s + c, 0);
  add("aeo-article", "Article / BlogPosting schema present", "aeo",
    articleCount > 0 ? 6 : 0, 6,
    articleCount > 0 ? `${articleCount} Article-type block(s) found` : "no Article or BlogPosting JSON-LD found",
    "med", "low",
    "Mark up editorial content with Article/BlogPosting schema (headline, author, datePublished) so it is citable.");

  add("aeo-llms", "llms.txt published", "aeo",
    crawl.llms.present ? (crawl.llms.bytes >= 300 ? 8 : 4) : 0, 8,
    crawl.llms.present ? `/llms.txt present · ${crawl.llms.bytes} bytes` : `/llms.txt not found${crawl.llms.status ? ` (HTTP ${crawl.llms.status})` : ""}`,
    "med", "low",
    "Publish a /llms.txt — a plain-English brief of what you do, prices, hours and citation policy — for LLM crawlers.");

  const aiScoreMap: Record<RobotsAiRule["state"], number> = { allowed: 1, partial: 0.75, implicit: 0.5, blocked: 0 };
  const aiPoints = ai.reduce((s, r) => s + aiScoreMap[r.state], 0);
  add("aeo-ai-access", "AI crawlers allowed in robots.txt", "aeo",
    (aiPoints / Math.max(1, ai.length)) * 10, 10,
    ai.length
      ? `${ai.filter(r => r.state !== "blocked").length}/${ai.length} allowed · ${blockedBots.length ? blockedBots.map(r => `${r.bot} ${r.detail}`).join(" · ") : "no full blocks"}${explicitBots.length ? "" : " — no explicit AI-crawler groups at all"}`
      : "robots.txt not readable",
    "high", "low",
    "Add explicit Allow rules for GPTBot, ClaudeBot, PerplexityBot and friends — a blanket Disallow: / erases you from AI answers.");

  const questionPages = pages.filter(p => p.questionHeadingCount > 0).length;
  const answerFirst = pages.reduce((s, p) => s + p.answerFirstParagraphs, 0);
  const listTablePages = pages.filter(p => p.hasList || p.hasTable).length;
  const qHeadings = pages.reduce((s, p) => s + p.questionHeadingCount, 0);
  add("aeo-answers", "direct-answer formatting (question headings + answer-first copy)", "aeo",
    (questionPages / n) * 5 + (answerFirst >= 3 ? 4 : answerFirst >= 1 ? 2 : 0) + (listTablePages / n) * 3, 12,
    `${qHeadings} question-shaped h2/h3 on ${questionPages}/${pages.length} pages · ${answerFirst} answer-first paragraph(s) (40–320 chars) · lists/tables on ${listTablePages}/${pages.length} pages`,
    "high", "med",
    "Write question-shaped headings (h2/h3 ending in \"?\") followed immediately by a 40–320-character direct answer, then lists/tables.");

  const bylinePages = pages.filter(p => p.authorByline).length;
  add("aeo-entity", "entity clarity (org schema, sameAs, bylines, contact)", "aeo",
    (schema.orgPresent ? 3 : 0) + (schema.sameAsCount >= 3 ? 2 : schema.sameAsCount >= 1 ? 1 : 0) + (bylinePages / n) * 1.5 + (entry && (entry.hasTel || entry.hasMailto) ? 1.5 : 0), 8,
    `${schema.orgPresent ? "Organization schema found" : "no Organization schema"} · ${schema.sameAsCount} sameAs link(s) · bylines on ${bylinePages}/${pages.length} · ${entry && (entry.hasTel || entry.hasMailto) ? "tel:/mailto: link present" : "no tel:/mailto: links"}`,
    "high", "med",
    "Declare an Organization with sameAs links to your profiles, show author bylines and use tel:/mailto: links — machines must know who you are.");

  // ---------------------------------------------------------- Structured Data
  add("jsonld-present", "JSON-LD structured data present", "schema",
    schema.blocks > 0 ? 6 : 0, 6,
    schema.blocks > 0
      ? `${schema.blocks} JSON-LD block(s) across ${schema.pagesWithJsonLd} page(s)`
      : "no JSON-LD found on any crawled page",
    "high", "med",
    "Add JSON-LD (a @graph with Organization, WebSite, BreadcrumbList and page-specific types) to every template.");

  add("jsonld-valid", "JSON-LD blocks parse as valid JSON", "schema",
    schema.malformed.length === 0 ? 6 : (schema.parsed / Math.max(1, schema.blocks)) * 6, 6,
    schema.blocks === 0
      ? "no JSON-LD to validate"
      : schema.malformed.length === 0
        ? `${schema.parsed}/${schema.blocks} block(s) parse cleanly`
        : `${schema.malformed.length} malformed block(s): ${schema.malformed.slice(0, 2).map(m => `${m.page} (${m.error})`).join(" · ")}`,
    "med", "low",
    "Fix the JSON syntax in your ld+json blocks — a malformed block is ignored wholesale by every parser.");

  const groups = [
    { label: "organization", ok: schema.has.org },
    { label: "site identity (WebSite/WebPage)", ok: schema.has.website || schema.has.webpage },
    { label: "BreadcrumbList", ok: schema.has.breadcrumb },
    { label: "answer types (FAQ/QAPage/HowTo)", ok: schema.has.faq || schema.has.qa || schema.has.howto },
    { label: "content types (Article/Product/Service/Person)", ok: schema.has.article || schema.has.product || schema.has.service || schema.has.person },
  ];
  add("jsonld-types", "key schema types covered", "schema",
    groups.filter(g => g.ok).length * 2, 10,
    `${groups.filter(g => g.ok).length}/5 groups found: ${groups.filter(g => g.ok).map(g => g.label).join(", ") || "none"}${groups.some(g => !g.ok) ? " · missing: " + groups.filter(g => !g.ok).map(g => g.label).join(", ") : ""}`,
    "med", "med",
    "Cover the five schema groups answer engines look for: Organization, WebSite/WebPage, BreadcrumbList, FAQ/HowTo and your content type.");

  add("schema-required", "required properties present per @type", "schema",
    schema.issues.length === 0 ? 8 : schema.issues.length <= 2 ? 5 : schema.issues.length <= 5 ? 3 : 0, 8,
    schema.issues.length === 0
      ? `${schema.parsed} block(s) validated · 0 missing required properties`
      : `${schema.issues.length} issue(s): ${schema.issues.slice(0, 3).map(i => `${i.message} (${i.page})`).join(" · ")}${schema.issues.length > 3 ? ` +${schema.issues.length - 3} more` : ""}`,
    "med", "med",
    "Fill the required properties for each type — e.g. Organization needs name/url/sameAs, every FAQ Question needs acceptedAnswer.");

  // ---------------------------------------------------------- Performance (heuristics)
  const mss = pages.map(p => p.ms);
  const medMs = Math.round(median(mss));
  const slowest = pages.reduce((a, b) => (b.ms > a.ms ? b : a), pages[0]);
  add("perf-fetch", "page fetch time (measured heuristic)", "performance",
    medMs < 700 ? 8 : medMs < 1500 ? 6 : medMs < 3000 ? 3 : 0, 8,
    `median ${medMs} ms · slowest ${slowest ? Math.round(slowest.ms) : 0} ms (${slowest ? pathOf(slowest.url) : "—"}) — single-fetch wall time from our probe, not a Lighthouse lab`,
    "med", "med",
    "Get server response under ~700 ms (median) — cache HTML, use a CDN edge, and trim redirect chains.");

  const kbs = pages.map(p => p.bytes / 1024);
  const medKb = Math.round(median(kbs));
  const truncatedCount = pages.filter(p => p.truncated).length;
  add("perf-weight", "page weight (measured heuristic)", "performance",
    medKb < 500 ? 8 : medKb < 1200 ? 6 : medKb < 2500 ? 3 : 0, 8,
    `median ${medKb} KB of HTML · total ${(crawl.totalBytes / 1024 / 1024).toFixed(1)} MB across ${pages.length} pages${truncatedCount ? ` · ${truncatedCount} page(s) hit the 2 MB cap` : ""}`,
    "med", "med",
    "Ship less HTML — median page weight under ~500 KB keeps crawlers inside their fetch budgets.");

  const doms = pages.map(p => p.domNodes);
  const medDom = Math.round(median(doms));
  add("perf-dom", "DOM node estimate (tag count)", "performance",
    medDom < 1200 ? 6 : medDom < 2500 ? 4 : medDom < 4000 ? 2 : 0, 6,
    `median ${medDom.toLocaleString("en-US")} DOM nodes (opening-tag count estimate, scripts/styles excluded)`,
    "low", "med",
    "Flatten the DOM — giant node trees slow parsing and hint at component bloat.");

  const imgs = pages.map(p => p.images);
  const medImgs = Math.round(median(imgs));
  add("perf-images", "image count per page", "performance",
    medImgs <= 25 ? 4 : medImgs <= 60 ? 2 : 0, 4,
    `median ${medImgs} <img> per page · ${pages.reduce((s, p) => s + p.images, 0)} total`,
    "low", "low",
    "Lazy-load below-the-fold images and prune decorative ones — every <img> costs parse and fetch time.");

  const blocking = pages.map(p => p.syncHeadScripts + p.headStylesheets);
  const medBlock = Math.round(median(blocking));
  add("perf-blocking", "render-blocking resources in <head>", "performance",
    medBlock <= 1 ? 8 : medBlock <= 3 ? 6 : medBlock <= 6 ? 3 : 0, 8,
    `median ${medBlock} render-blocking item(s)/page (sync <head> scripts + external stylesheets)`,
    "med", "med",
    "Add async/defer to head scripts and inline critical CSS — sync scripts in <head> block first render.");

  const inlines = pages.map(p => p.inlineScripts + p.inlineStyles);
  const medInline = Math.round(median(inlines));
  add("perf-inline", "inline script/style count", "performance",
    medInline <= 5 ? 4 : medInline <= 12 ? 2 : 0, 4,
    `median ${medInline} inline <script>/<style> block(s) per page`,
    "low", "low",
    "Move inline scripts/styles to cacheable files where possible — they re-travel with every page.");

  // ---------------------------------------------------------- Content & Snippets
  const titles = pages.map(p => p.title.length);
  const inBand = pages.filter(p => p.title.length >= 30 && p.title.length <= 60).length;
  const noTitle = pages.filter(p => p.title.length === 0).length;
  const tooLong = pages.filter(p => p.title.length > 60).length;
  add("content-title", "title lengths in the 30–60 band", "content",
    (inBand / n) * 8, 8,
    `${inBand}/${pages.length} titles in 30–60 chars · ${noTitle} missing · ${tooLong} too long`,
    "med", "low",
    "Write 30–60 character titles that front-load the answer — that is the band engines display.");

  const descs = pages.map(p => p.description.length);
  const descBand = pages.filter(p => p.description.length >= 120 && p.description.length <= 160).length;
  const noDesc = pages.filter(p => p.description.length === 0).length;
  add("content-desc", "meta descriptions in the 120–160 band", "content",
    (descBand / n) * 8, 8,
    `${descBand}/${pages.length} descriptions in 120–160 chars · ${noDesc} missing · median ${Math.round(median(descs))} chars`,
    "med", "low",
    "Write 120–160 character meta descriptions that state the answer directly — the snippet-eligible band.");

  const oneH1 = pages.filter(p => p.h1Count === 1).length;
  const zeroH1 = pages.filter(p => p.h1Count === 0).length;
  const multiH1 = pages.filter(p => p.h1Count > 1).length;
  add("content-h1", "exactly one h1 per page", "content",
    (oneH1 / n) * 8, 8,
    `${oneH1}/${pages.length} pages have exactly one h1 · ${zeroH1} have none · ${multiH1} have multiple`,
    "med", "low",
    "Use exactly one h1 that states the page's core answer; nest the rest as h2/h3.");

  const words = pages.map(p => p.wordCount);
  const medWords = Math.round(median(words));
  add("content-words", "substantive text per page (SSR check)", "content",
    medWords >= 300 ? 6 : medWords >= 120 ? 3 : medWords >= 40 ? 1 : 0, 6,
    `median ${medWords.toLocaleString("en-US")} words of server-rendered text · thinnest page ${Math.min(...words.map(w => w))} words`,
    "high", "med",
    "Ship real content in the HTML — answer engines cannot cite what a client-side script renders after load.");

  const totalImages = pages.reduce((s, p) => s + p.images, 0);
  const totalMissingAlt = pages.reduce((s, p) => s + p.imagesMissingAlt, 0);
  add("content-alt", "images have alt text", "content",
    totalImages === 0 ? 6 : (1 - totalMissingAlt / totalImages) * 6, 6,
    totalImages === 0 ? "no images found on crawled pages" : `${totalMissingAlt} of ${totalImages} images missing alt (${Math.round((totalMissingAlt / totalImages) * 100)}%)`,
    "med", "low",
    "Describe every meaningful image with alt text — it feeds multimodal answers and accessibility.");

  const ogOk = pages.filter(p => p.og["og:title"] && p.og["og:description"]).length;
  const twOk = pages.filter(p => p.twitter["twitter:card"]).length;
  add("content-social", "OpenGraph + Twitter card tags", "content",
    (ogOk / n) * 4 + (twOk / n) * 2, 6,
    `og:title+og:description on ${ogOk}/${pages.length} · twitter:card on ${twOk}/${pages.length}`,
    "low", "low",
    "Add og:title/og:description and twitter:card so your link previews carry the answer everywhere.");

  // ---------------------------------------------------------- roll-up
  const CATS: { key: CategoryKey; label: string; weight: number }[] = [
    { key: "technical", label: "Technical SEO", weight: 25 },
    { key: "aeo", label: "AEO Readiness", weight: 30 },
    { key: "schema", label: "Structured Data", weight: 20 },
    { key: "performance", label: "Performance (heuristics)", weight: 15 },
    { key: "content", label: "Content & Snippets", weight: 10 },
  ];
  const categories: CategoryScore[] = CATS.map(c => {
    const catChecks = checks.filter(x => x.category === c.key);
    const max = catChecks.reduce((s, x) => s + x.max, 0);
    const pts = catChecks.reduce((s, x) => s + x.points, 0);
    return {
      key: c.key, label: c.label, weight: c.weight,
      score: max > 0 ? Math.round((pts / max) * 100) : 0,
      passCount: catChecks.filter(x => x.status === "pass").length,
      totalCount: catChecks.length,
    };
  });
  const overall = Math.round(categories.reduce((s, c) => s + (c.score * c.weight) / 100, 0));
  const grade = overall >= 90 ? "A" : overall >= 80 ? "B" : overall >= 70 ? "C" : overall >= 60 ? "D" : "F";

  const recommendations: Recommendation[] = checks
    .filter(c => c.status !== "pass")
    .map(c => ({
      id: c.id, label: c.label, recommendation: c.recommendation, impact: c.impact, effort: c.effort, status: c.status,
      lost: c.max - c.points,
    }))
    .sort((a, b) =>
      (IMPACT_RANK[a.impact] * 3 + EFFORT_RANK[a.effort]) - (IMPACT_RANK[b.impact] * 3 + EFFORT_RANK[b.effort]) ||
      b.lost - a.lost
    );

  const pageRows: PageRow[] = pages.map(p => ({
    url: p.url,
    path: (pathOf(p.url) || "/") + (new URL(p.url).search || ""),
    status: p.status,
    ms: p.ms,
    kb: Math.round(p.bytes / 1024),
    truncated: p.truncated,
    redirectCount: p.redirectCount,
    loop: p.loop,
    title: p.title,
    titleLen: p.title.length,
    description: p.description.slice(0, 160),
    descLen: p.description.length,
    wordCount: p.wordCount,
    h1Count: p.h1Count,
    images: p.images,
    missingAlt: p.imagesMissingAlt,
    internalLinks: p.internalLinkCount,
    externalSample: p.externalHosts.slice(0, 5),
    canonicalSelf: p.canonicalSelf,
    noindex: p.noindex,
    nofollow: p.nofollow,
    og: Boolean(p.og["og:title"] && p.og["og:description"]),
    twitterCard: Boolean(p.twitter["twitter:card"]),
    hreflangCount: p.hreflang.length,
    icons: p.icons,
    domNodes: p.domNodes,
    renderBlocking: p.syncHeadScripts + p.headStylesheets,
    inline: p.inlineScripts + p.inlineStyles,
    questionHeadings: p.questionHeadings.slice(0, 5),
    answerFirst: p.answerFirstParagraphs,
    hasList: p.hasList,
    hasTable: p.hasTable,
    headings: p.headings.slice(0, 25),
  }));

  const externalHosts = new Set<string>();
  pages.forEach(p => p.externalHosts.forEach(hh => externalHosts.add(hh)));

  return {
    url: crawl.entryUrl,
    finalUrl: crawl.finalUrl,
    scannedAt: new Date().toISOString(),
    score: overall,
    grade,
    categories,
    checks,
    recommendations,
    crawl: {
      pages: pageRows,
      count: pages.length,
      attempted: crawl.attempts,
      maxPages: crawl.maxPages,
      maxDepth: crawl.maxDepth,
      partial: crawl.partial,
      partialReason: crawl.partialReason,
      stopReason: crawl.stopReason,
      elapsedMs: crawl.elapsedMs,
      totalBytes: crawl.totalBytes,
      fetchErrors: crawl.fetchErrors.slice(0, 8),
    },
    site: {
      robots: {
        exists: crawl.robots.exists,
        status: crawl.robots.status,
        bytes: crawl.robots.bytes,
        aiRules: crawl.robots.aiRules,
        sitemapRefs: crawl.robots.sitemapRefs,
      },
      sitemap: {
        present: sm.present, valid: sm.valid, isIndex: sm.isIndex, urlCount: sm.urlCount,
        files: sm.files, robotsRef: sm.robotsRef, sample: sm.sample.slice(0, 3), error: sm.error,
      },
      llms: { present: crawl.llms.present, bytes: crawl.llms.bytes, status: crawl.llms.status },
      httpsEnforced: crawl.httpsEnforced,
      httpsNote: crawl.httpsNote,
      security: secList,
      duplicates: {
        titles: dupTitles.slice(0, 3).map(([t, ps]) => `"${cap(t, 40)}" on ${ps.slice(0, 3).join(", ")}`),
        descriptions: dupDescs.slice(0, 3).map(([d, ps]) => `${ps.length} pages share one description (${ps.slice(0, 2).join(", ")}) — "${cap(d, 40)}"`),
        canonicals: dupCanon.slice(0, 3).map(([c, ps]) => `${ps.length} pages canonicalize to ${cap(c, 60)}`),
      },
      urlHygiene: { ...hygiene, examples: hygieneExamples.slice(0, 3) },
    },
    schema,
    stats: {
      pages: pages.length,
      uniqueInternalLinks: pages.reduce((s, p) => s + p.internalLinkCount, 0),
      externalHosts: externalHosts.size,
      totalBytes: crawl.totalBytes,
      medianMs: medMs,
      medianKb: medKb,
      medianWords: medWords,
      medianDomNodes: medDom,
      totalWords: words.reduce((s, w) => s + w, 0),
      totalImages,
      missingAlt: totalMissingAlt,
      questionHeadings: pages.reduce((s, p) => s + p.questionHeadingCount, 0),
      answerFirst,
      jsonLdBlocks: schema.blocks,
      jsonLdParsed: schema.parsed,
      jsonLdMalformed: schema.malformed.length,
      schemaTypes: Object.keys(schema.typeCounts).length,
      sitemapUrls: sm.urlCount,
      securityPresent: secPresent.length,
      noindexPages: noindexPages.length,
      truncatedPages: truncatedCount,
    },
  };
}
