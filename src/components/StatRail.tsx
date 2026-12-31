import type { Report } from "@/lib/report";

const nfmt = (x: number) => x.toLocaleString("en-US");

export default function StatRail({ report }: { report: Report }) {
  const s = report.stats;
  const stats: { value: string; label: string }[] = [
    { value: `${s.pages}`, label: `pages crawled of ${report.crawl.maxPages} cap` },
    { value: `${nfmt(s.uniqueInternalLinks)}`, label: "internal links seen" },
    { value: `${nfmt(s.externalHosts)}`, label: "external hosts linked" },
    { value: `${s.medianMs} ms`, label: "median fetch*" },
    { value: `${nfmt(s.medianKb)} KB`, label: "median page weight*" },
    { value: `${(s.totalBytes / 1024 / 1024).toFixed(1)} MB`, label: "total crawl bytes*" },
    { value: `${nfmt(s.medianDomNodes)}`, label: "median DOM nodes*" },
    { value: `${nfmt(s.medianWords)}`, label: "median words / page" },
    { value: `${nfmt(s.totalWords)}`, label: "total words crawled" },
    { value: `${nfmt(s.totalImages)}`, label: "images" },
    { value: `${nfmt(s.missingAlt)}`, label: "images missing alt" },
    { value: `${nfmt(s.questionHeadings)}`, label: "question-shaped headings" },
    { value: `${nfmt(s.answerFirst)}`, label: "answer-first paragraphs" },
    { value: `${nfmt(s.jsonLdParsed)}/${nfmt(s.jsonLdBlocks)}`, label: "JSON-LD blocks parsed" },
    { value: `${nfmt(s.schemaTypes)}`, label: "distinct schema @types" },
    { value: `${nfmt(s.sitemapUrls)}`, label: "sitemap URLs" },
    { value: `${s.securityPresent}/5`, label: "security headers" },
    { value: `${nfmt(s.noindexPages)}`, label: "noindex pages" },
  ];
  return (
    <section className="card" aria-label="Crawl statistics">
      <h2 className="section-label">Scan statistics</h2>
      <div className="stat-rail">
        {stats.map(st => (
          <div className="stat" key={st.label}>
            <b>{st.value}</b>
            <span>{st.label}</span>
          </div>
        ))}
      </div>
      <p className="footnote">* measured heuristics — single-fetch wall times and byte counts from our probe, not a Lighthouse lab.</p>
    </section>
  );
}
