import type { Report } from "@/lib/report";

function Pill({ ok, warn, children }: { ok: boolean; warn?: boolean; children: React.ReactNode }) {
  return <span className={`pill ${ok ? "pass" : warn ? "partial" : "fail"}`}>{children}</span>;
}

export default function SiteFiles({ report }: { report: Report }) {
  const site = report.site;
  const secCount = site.security.filter(s => s.present).length;
  return (
    <section className="card" aria-label="Site-level files">
      <h2 className="section-label">Site files &amp; headers</h2>

      <div className="sitegrid">
        <div className="siteblock">
          <h3 className="mono-label">robots.txt</h3>
          <p className="sitedesc">
            <Pill ok={site.robots.exists}>{site.robots.exists ? `present · ${(site.robots.bytes / 1024).toFixed(1)} KB` : "absent"}</Pill>{" "}
            {site.robots.sitemapRefs.length > 0 ? "declares sitemap" : "no sitemap declaration"}
          </p>
          <table className="botmatrix">
            <tbody>
              {site.robots.aiRules.map(r => (
                <tr key={r.bot}>
                  <td className="botname">{r.bot}</td>
                  <td><span className={`pill ${r.state === "blocked" ? "fail" : r.state === "implicit" ? "partial" : "pass"}`}>{r.state}</span></td>
                  <td className="botdetail">{r.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="siteblock">
          <h3 className="mono-label">sitemap.xml</h3>
          <p className="sitedesc">
            <Pill ok={site.sitemap.valid} warn={site.sitemap.present && !site.sitemap.valid}>
              {site.sitemap.present ? (site.sitemap.valid ? "valid" : "invalid") : "absent"}
            </Pill>{" "}
            {site.sitemap.present && site.sitemap.valid
              ? `${site.sitemap.urlCount} URL(s)${site.sitemap.isIndex ? ` across ${site.sitemap.files} file(s)` : ""}`
              : site.sitemap.error ?? "not found at /sitemap.xml"}
          </p>
          {site.sitemap.sample.length > 0 && (
            <p className="callout">e.g. {site.sitemap.sample.join(" · ")}</p>
          )}

          <h3 className="mono-label">llms.txt</h3>
          <p className="sitedesc">
            <Pill ok={site.llms.present} warn={site.llms.present && site.llms.bytes < 300}>
              {site.llms.present ? `${site.llms.bytes} bytes` : "absent"}
            </Pill>{" "}
            {site.llms.present ? "published for LLM crawlers" : "not served at /llms.txt"}
          </p>

          <h3 className="mono-label">HTTPS</h3>
          <p className="sitedesc">
            <Pill ok={site.httpsEnforced === true} warn={site.httpsEnforced === null}>
              {site.httpsEnforced === true ? "enforced" : site.httpsEnforced === false ? "not enforced" : "unknown"}
            </Pill>{" "}
            {site.httpsNote}
          </p>
        </div>

        <div className="siteblock">
          <h3 className="mono-label">Security headers — {secCount}/5</h3>
          <ul className="sec-list">
            {site.security.map(s => (
              <li key={s.name}>
                <Pill ok={s.present}>{s.present ? "set" : "missing"}</Pill>
                <span className="sec-name">{s.name}</span>
                {s.value && <code className="sec-value">{s.value.slice(0, 70)}</code>}
              </li>
            ))}
          </ul>
        </div>

        <div className="siteblock">
          <h3 className="mono-label">Duplicates &amp; URL hygiene</h3>
          <ul className="dupe-list">
            {site.duplicates.titles.map((d, i) => <li key={`t${i}`}>title collision: {d}</li>)}
            {site.duplicates.descriptions.map((d, i) => <li key={`d${i}`}>description collision: {d}</li>)}
            {site.duplicates.canonicals.map((d, i) => <li key={`c${i}`}>canonical collision: {d}</li>)}
            {site.duplicates.titles.length + site.duplicates.descriptions.length + site.duplicates.canonicals.length === 0 && <li>no title / description / canonical collisions across crawled pages</li>}
            {site.urlHygiene.mixedCase + site.urlHygiene.underscores + site.urlHygiene.tracking + site.urlHygiene.deepPaths > 0 && (
              <li>URL hygiene: {site.urlHygiene.mixedCase} mixed-case · {site.urlHygiene.underscores} underscore · {site.urlHygiene.tracking} tracking-param · {site.urlHygiene.deepPaths} deep URL(s)</li>
            )}
            {site.urlHygiene.examples.length > 0 && <li className="callout">{site.urlHygiene.examples.join(" · ")}</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}
