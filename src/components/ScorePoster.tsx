import type { Report } from "@/lib/report";

export default function ScorePoster({ report, delta }: { report: Report; delta: number | null }) {
  const scanned = new Date(report.scannedAt);
  return (
    <section className="card poster" aria-label="Overall score">
      <div className="poster-main">
        <div className="poster-grade" aria-label={`Grade ${report.grade}`}>{report.grade}</div>
        <div className="poster-score">
          <span className="score-num">{report.score}</span>
          <span className="score-denom">/100</span>
          {delta !== null && (
            <span className={`delta ${delta >= 0 ? "up" : "down"}`}>
              {delta >= 0 ? "▲" : "▼"} {delta >= 0 ? "+" : ""}{delta} vs last scan of this host
            </span>
          )}
        </div>
      </div>
      <div className="poster-meta">
        <span className="mono-label url">{report.finalUrl}</span>
        <span className="mono-label">
          {scanned.toLocaleDateString()} · {scanned.toLocaleTimeString()} · {report.crawl.count} of {report.crawl.maxPages} pages · {Math.round(report.crawl.elapsedMs / 100) / 10}s crawl
        </span>
      </div>
      {report.crawl.partial && (
        <p className="partial-banner" role="note">Partial scan — {report.crawl.partialReason}</p>
      )}
    </section>
  );
}
