import type { Report } from "@/lib/report";

export default function ChecksCard({ report }: { report: Report }) {
  return (
    <section className="card" aria-label="All checks">
      <h2 className="section-label">All checks — {report.checks.length}</h2>
      {report.categories.map(cat => {
        const catChecks = report.checks.filter(c => c.category === cat.key);
        return (
          <div className="checkgroup" key={cat.key}>
            <h3 className="mono-label group-label">
              {cat.label} <span className="group-weight">×{cat.weight}%</span>
            </h3>
            <ul className="checks">
              {catChecks.map(c => (
                <li key={c.id} className={`check ${c.status}`}>
                  <div className="check-top">
                    <span className={`pill ${c.status}`}>{c.status}</span>
                    <span className="check-label">{c.label}</span>
                    <span className="check-pts mono-label">{c.points}/{c.max}</span>
                  </div>
                  <p className="callout">{c.evidence}</p>
                  {c.status !== "pass" && (
                    <p className="check-rec">
                      <span className="mono-label">fix ({c.impact} impact · {c.effort} effort)</span> {c.recommendation}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
