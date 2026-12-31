"use client";
import { useState } from "react";
import type { Report } from "@/lib/report";

export default function PageTable({ report }: { report: Report }) {
  const [open, setOpen] = useState<string | null>(report.crawl.pages[0]?.url ?? null);
  return (
    <section className="card" aria-label="Per-page breakdown">
      <h2 className="section-label">Per-page breakdown — {report.crawl.count} page(s)</h2>
      <div className="pgtable">
        <div className="pghead pgcols">
          <span>page</span><span>status</span><span>ms*</span><span>KB*</span><span>words</span><span>h1</span><span>imgs</span><span>links</span><span></span>
        </div>
        {report.crawl.pages.map(p => {
          const expanded = open === p.url;
          return (
            <div key={p.url} className={`pgrowwrap ${p.noindex ? "noindex-row" : ""}`}>
              <button type="button" className="pgrow pgcols" onClick={() => setOpen(expanded ? null : p.url)} aria-expanded={expanded}>
                <span className="pgpath" title={p.url}>{p.path || "/"}{p.redirectCount > 0 ? ` (${p.redirectCount}↷)` : ""}{p.loop ? " ↻" : ""}</span>
                <span className={p.status >= 400 ? "bad" : ""}>{p.status}</span>
                <span>{p.ms}</span>
                <span>{p.kb}{p.truncated ? "+" : ""}</span>
                <span>{p.wordCount}</span>
                <span className={p.h1Count === 1 ? "" : "warn"}>{p.h1Count}</span>
                <span className={p.images > 0 && p.missingAlt === p.images ? "warn" : ""}>{p.images}</span>
                <span>{p.internalLinks}</span>
                <span className="chev" aria-hidden>{expanded ? "–" : "+"}</span>
              </button>
              {expanded && (
                <div className="pgdetail">
                  <div className="pgdetail-grid">
                    <div><b>{p.title || "(no title)"}</b><span className="mono-label"> title · {p.titleLen} chars</span></div>
                    <div><span className="mono-label">description</span> {p.description ? `${p.descLen} chars` : "missing"}</div>
                    <div><span className="mono-label">canonical</span> {p.canonicalSelf === true ? "self ✓" : p.canonicalSelf === false ? "points elsewhere" : "none"}</div>
                    <div><span className="mono-label">noindex</span> {p.noindex ? "YES" : "no"}</div>
                    <div><span className="mono-label">og/twitter</span> {p.og ? "og ✓" : "og ✗"} · {p.twitterCard ? "card ✓" : "card ✗"}</div>
                    <div><span className="mono-label">hreflang</span> {p.hreflangCount} link(s)</div>
                    <div><span className="mono-label">icons</span> {p.icons.favicon ? "favicon" : "–"} · {p.icons.appleTouch ? "apple" : "–"} · {p.icons.manifest ? "manifest" : "–"}</div>
                    <div><span className="mono-label">alt coverage</span> {p.images ? `${p.images - p.missingAlt}/${p.images}` : "n/a"}</div>
                    <div><span className="mono-label">DOM nodes*</span> {p.domNodes.toLocaleString("en-US")}</div>
                    <div><span className="mono-label">render-blocking*</span> {p.renderBlocking}</div>
                    <div><span className="mono-label">inline script/style*</span> {p.inline}</div>
                    <div><span className="mono-label">lists / tables</span> {p.hasList ? "yes" : "no"} / {p.hasTable ? "yes" : "no"}</div>
                    <div><span className="mono-label">answer-first paras</span> {p.answerFirst}</div>
                    {p.externalSample.length > 0 && <div><span className="mono-label">external hosts</span> {p.externalSample.join(", ")}</div>}
                  </div>
                  {p.questionHeadings.length > 0 && (
                    <div className="pg-qheads">
                      <span className="mono-label">question-shaped headings</span>
                      <ul>{p.questionHeadings.map((q, i) => <li key={i}>{q}</li>)}</ul>
                    </div>
                  )}
                  {p.headings.length > 0 && (
                    <div className="pg-outline">
                      <span className="mono-label">heading outline (h1–h4)</span>
                      <ul>
                        {p.headings.map((h, i) => (
                          <li key={i} style={{ paddingLeft: `${(h.level - 1) * 14}px` }}>
                            <span className="htag">h{h.level}</span> {h.text || "(empty)"}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {report.crawl.fetchErrors.length > 0 && (
        <p className="callout">skipped: {report.crawl.fetchErrors.join(" · ")}</p>
      )}
      <p className="footnote">* measured heuristics. Rows sorted in crawl order (BFS from the entered URL).</p>
    </section>
  );
}
