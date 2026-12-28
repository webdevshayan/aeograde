# aeograde

Free AI-search visibility grader. Paste a URL, get a score: is your site readable and citable by ChatGPT, Perplexity, Claude and the other answer engines?

Answer engines do not rank pages the way search engines do. They read. If your prices, hours and answers are not machine-readable — no llms.txt, no JSON-LD, AI crawlers blocked in robots.txt — you do not get cited, and you never know it happened. aeograde checks the things that actually move that needle and gives you one score with fix hints next to every failed check.

## What it checks

llms.txt, robots.txt rules for AI crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot), sitemap.xml, JSON-LD structured data (Organization / LocalBusiness, FAQPage, BreadcrumbList, Service / Product), title, meta description, canonical, OpenGraph tags, h1, machine-readable contact (tel:/mailto:), visible prices, and whether the page is server-rendered (content in the HTML, not a JS shell).

## Run it

```shell
npm install
npm run build
npm start
```

Or deploy to Vercel — it is a plain Next.js app with one API route and no database.

## Notes

- Stateless: every report is computed on request, nothing is stored.
- Fetches are capped at 10 seconds and 2 MB, and private/internal hosts are blocked.
- v0.1 checks one page plus the discovery files. Roadmap: whole-site crawl, per-page JSON-LD audit, llms.txt generator.

MIT licensed. Built by Shayan Ali.
