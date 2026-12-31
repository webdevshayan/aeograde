import type { Report } from "@/lib/report";

export default function RecsCard({ report }: { report: Report }) {
  if (report.recommendations.length === 0) {
    return (
      <section className="card" aria-label="Recommendations">
        <h2 className="section-label">Prioritized fixes</h2>
        <p className="allclear">Nothing to fix — every check passed. Re-scan after deploys to keep it that way.</p>
      </section>
    );
  }
  return (
    <section className="card" aria-label="Recommendations">
      <h2 className="section-label">Prioritized fixes — {report.recommendations.length}</h2>
      <p className="section-note">Sorted quick-wins first: high impact × low effort.</p>
      <ol className="recs">
        {report.recommendations.map((r, i) => (
          <li key={r.id} className="rec">
            <div className="rec-head">
              <span className="rec-no">{String(i + 1).padStart(2, "0")}</span>
              <span className={`pill ${r.status}`}>{r.status}</span>
              <span className="rec-label">{r.label}</span>
              <span className="chip">{r.impact} impact</span>
              <span className="chip">{r.effort} effort</span>
              {r.impact === "high" && r.effort === "low" && <span className="chip quickwin">quick win</span>}
            </div>
            <p className="rec-body">{r.recommendation}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
