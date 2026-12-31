import type { Report } from "@/lib/report";

export default function CategoryBars({ report }: { report: Report }) {
  return (
    <section className="card" aria-label="Category scores">
      <h2 className="section-label">Category scores</h2>
      <p className="section-note">Overall = weighted sum — weights are fixed and shown.</p>
      <div className="cats">
        {report.categories.map(c => (
          <div className="cat-row" key={c.key}>
            <div className="cat-head">
              <span className="cat-name">{c.label}</span>
              <span className="mono-label">×{c.weight}% · {c.score}/100 · {c.passCount}/{c.totalCount} pass</span>
            </div>
            <div className="bar" role="img" aria-label={`${c.label}: ${c.score} of 100`}>
              <div className={`bar-fill ${c.score >= 80 ? "good" : c.score >= 50 ? "mid" : "bad"}`} style={{ width: `${c.score}%` }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
