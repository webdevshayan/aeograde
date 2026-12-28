"use client";
import { useState } from "react";
import type { Report } from "@/lib/analyze";

const SAMPLES = ["zenfreshcleanerske.vercel.app", "webdevshayan.vercel.app", "sparkleclean-template.vercel.app"];

export default function Home() {
  const [url, setUrl] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const grade = async (target: string) => {
    if (!target.trim()) return;
    setLoading(true); setError(""); setReport(null);
    try {
      const res = await fetch(`/api/grade?url=${encodeURIComponent(target.trim())}`);
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Grading failed");
      else setReport(data as Report);
    } catch { setError("Network error — try again."); }
    setLoading(false);
  };

  return (
    <main>
      <h1>aeograde</h1>
      <p className="tagline">Free AI-search visibility grader — is your site readable and citable by ChatGPT, Perplexity and friends?</p>
      <form onSubmit={(e) => { e.preventDefault(); void grade(url); }}>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="your-site.com" inputMode="url" aria-label="URL to grade" />
        <button type="submit" disabled={loading}>{loading ? "Grading..." : "Grade my site"}</button>
      </form>
      <p className="samples">Try: {SAMPLES.map(s => <button key={s} className="sample" onClick={() => { setUrl(s); void grade(s); }}>{s}</button>)}</p>
      {error && <p className="error">{error}</p>}
      {report && (
        <section className="report">
          <div className="scoreline">
            <span className="grade">{report.grade}</span>
            <span className="score">{report.score}/100</span>
            <span className="url">{report.url}</span>
            <span className="meta">fetched in {report.fetched.ms} ms</span>
          </div>
          <ul>
            {report.checks.map(c => (
              <li key={c.key} className={c.status}>
                <span className="mark">{c.status === "pass" ? "PASS" : "FAIL"}</span>
                <span className="label">{c.label} <em>{c.points}/{c.max}</em></span>
                {c.hint && <span className="hint">{c.hint}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <footer>What it checks: llms.txt · AI-crawler robots rules · sitemap · JSON-LD · title/description/canonical/OG · h1 · tel:/mailto: · visible prices · server-rendered content. Nothing is stored.</footer>
    </main>
  );
}
