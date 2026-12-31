# aeograde

Enterprise-grade AEO + SEO checker. Paste a URL, get a full report: a bounded same-host crawl, a structured-data audit, AI-crawler access rules, performance heuristics and a prioritized fix list — one weighted score with the weights shown.

Answer engines do not rank pages the way search engines do. They read. If your answers are not machine-readable — no FAQPage schema, AI crawlers blocked in robots.txt, question-shaped headings with no direct answer after them — you do not get cited, and you never know it happened. aeograde checks the things that actually move that needle.

## What it checks

**Technical SEO** — robots.txt (existence + explicit AI-crawler rules for GPTBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot, Applebot-Extended, Bytespider — allow vs disallow), sitemap.xml (present, valid XML, URL count, robots.txt reference, index fan-out), llms.txt (presence + size), HTTPS enforcement (http→https redirect probe), redirect chain and loop detection on the entered URL, security headers on the homepage (HSTS, CSP, X-Content-Type-Options, X-Frame-Options / frame-ancestors, Referrer-Policy), duplicate content across crawled pages (title / description / canonical collisions), noindex misuse, URL hygiene (mixed case, underscores, tracking query params, deep paths), canonical coverage, viewport meta.

**AEO Readiness** — FAQPage / QAPage / HowTo / Article schema, llms.txt, AI-crawler access, direct-answer formatting (question-shaped h2/h3 count, answer-first paragraph heuristic: first paragraph after a question heading of 40–320 chars, list/table presence), entity clarity (Organization schema + sameAs count, author bylines, tel:/mailto: links).

**Structured Data** — every JSON-LD block parsed including `@graph` arrays; malformed JSON is reported as its own finding; inventory of @types; per-type required-property validation for common types (Organization, LocalBusiness, MedicalClinic/Dentist, WebSite, WebPage, BreadcrumbList, FAQPage, QAPage, HowTo, Article/BlogPosting, Product, Service, Person) with specific missing-prop evidence (e.g. "FAQPage present but 2 of 5 Questions have no acceptedAnswer", "Organization missing sameAs").

**Performance (measured heuristics — not Lighthouse)** — per-page fetch time, page weight, DOM node estimate (tag count), image count, render-blocking resources (sync `<script>` in head, external stylesheets), inline script/style counts, total crawl bytes.

**Content & Snippets** — title length band (30–60), meta description band (120–160), exactly one h1, server-rendered word count (JS-only shells score thin), image alt coverage, OpenGraph + Twitter card tags.

Per page it also collects: final URL + redirect chain, status, fetch ms, byte size, title, meta description, canonical, robots meta, hreflang links, OG/Twitter tags, heading outline (h1–h4), image count + missing-alt count, internal links, external link hosts, viewport, icons (favicon / apple-touch-icon / manifest), and list/table presence — all viewable in a collapsible per-page breakdown.

## Scoring model

Five weighted categories; each is 0–100 from its checks, the overall score is the weighted sum, and a letter grade (A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60, F below) is assigned. The weights are fixed and visible in the UI.

| Category | Weight |
| --- | --- |
| AEO Readiness | 30% |
| Technical SEO | 25% |
| Structured Data | 20% |
| Performance (heuristics) | 15% |
| Content & Snippets | 10% |

Every check carries: id, label, category, status (pass/partial/fail), points/max, evidence (the observed value), impact (high/med/low), effort (low/med/high) and a recommendation. Recommendations are sorted quick-wins first (high impact × low effort).

## Limits

- The crawl is bounded and polite: same-host pages only, 15 pages by default (up to 25 via `?pages=N`), depth ≤ 3, text/html only, 10 s per request, 2 MB per page, sequential fetches with a ~150 ms delay, 45 s global deadline. If the deadline hits, you get partial results flagged `partial: true` with the reason.
- Performance figures are measured heuristics — single-fetch wall times and byte counts from our probe, explicitly not a Lighthouse lab.
- The parser is hand-rolled (zero npm dependencies beyond the Next.js/React runtime), so exotic HTML edge cases can occasionally be miscounted.

## Privacy

Nothing is stored. Every report is computed on request — no database, no server-side persistence, no logging of scanned URLs. Your scan history (last 10 scans with score deltas per host) lives only in your browser's localStorage, and you can clear it with one click. Private and internal hosts are blocked (including redirects to them).

## Run it

```shell
npm ci
npm run build
npm start
```

Or deploy to Vercel — it is a plain Next.js app with one API route and no database.

## API

`GET /api/grade?url=example.com[&pages=N]` — returns the full report JSON. `pages` is capped at 25. Unreachable or invalid URLs return a friendly JSON error (400/415/502), never a crash.

MIT licensed. Built by Shayan Ali.
