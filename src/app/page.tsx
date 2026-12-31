"use client";
import { useEffect, useRef, useState } from "react";
import type { Report } from "@/lib/report";
import ThemeToggle from "@/components/ThemeToggle";
import ScorePoster from "@/components/ScorePoster";
import CategoryBars from "@/components/CategoryBars";
import StatRail from "@/components/StatRail";
import SiteFiles from "@/components/SiteFiles";
import PageTable from "@/components/PageTable";
import ChecksCard from "@/components/ChecksCard";
import RecsCard from "@/components/RecsCard";
import HistoryCard, { type HistoryEntry } from "@/components/HistoryCard";

const SAMPLES = ["zenfreshcleanerske.vercel.app", "webdevshayan.vercel.app", "sparkleclean-template.vercel.app"];
const HISTORY_KEY = "aeo-history-v1";

function loadHistory(): HistoryEntry[] {
  try {
    const arr = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
    return Array.isArray(arr) ? arr.slice(0, 10) : [];
  } catch { return []; }
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [pages, setPages] = useState(15);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [delta, setDelta] = useState<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { setHistory(loadHistory()); }, []);

  useEffect(() => {
    if (loading) {
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed(e => e + 1), 1000);
      return () => { if (timerRef.current) clearInterval(timerRef.current); };
    }
    if (timerRef.current) clearInterval(timerRef.current);
  }, [loading]);

  const grade = async (target: string, pageCount = pages) => {
    const t = target.trim();
    if (!t) return;
    setLoading(true); setError(""); setReport(null); setDelta(null);
    try {
      const res = await fetch(`/api/grade?url=${encodeURIComponent(t)}&pages=${pageCount}`);
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Grading failed");
      else {
        const r = data as Report;
        let host = t;
        try { host = new URL(r.finalUrl).host; } catch { /* keep raw */ }
        const prev = loadHistory().find(h => h.host === host);
        setDelta(prev ? r.score - prev.score : null);
        const next: HistoryEntry[] = [{ url: r.finalUrl, host, score: r.score, grade: r.grade, at: Date.now() }, ...loadHistory()].slice(0, 10);
        try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
        setHistory(next);
        setReport(r);
      }
    } catch { setError("Network error — try again."); }
    setLoading(false);
  };

  const clearHistory = () => {
    try { localStorage.removeItem(HISTORY_KEY); } catch { /* storage unavailable */ }
    setHistory([]); setDelta(null);
  };

  const download = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    let host = "site";
    try { host = new URL(report.finalUrl).host; } catch { /* keep default */ }
    a.download = `aeograde-${host}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <main>
      <header className="masthead no-print">
        <span className="wordmark">aeograde</span>
        <ThemeToggle />
      </header>

      <section className="hero no-print">
        <h1 className="display">Is your site<br />citable?</h1>
        <p className="tagline">
          Enterprise AEO + SEO report for any public URL — a bounded same-host crawl, structured-data audit,
          AI-crawler access, performance heuristics and prioritized fixes. Weights shown, nothing stored.
        </p>
        <form onSubmit={(e) => { e.preventDefault(); void grade(url); }}>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="your-site.com" inputMode="url" aria-label="URL to grade" />
          <label className="pages-pick mono-label" aria-label="Pages to crawl">
            <select value={pages} onChange={(e) => setPages(Number(e.target.value))}>
              <option value={5}>5 pages</option>
              <option value={15}>15 pages</option>
              <option value={25}>25 pages</option>
            </select>
            pages
          </label>
          <button type="submit" disabled={loading}>{loading ? `Scanning… ${elapsed}s` : "Grade my site"}</button>
        </form>
        <p className="samples">
          Try: {SAMPLES.map(s => (
            <button key={s} className="sample" onClick={() => { setUrl(s); void grade(s); }}>{s}</button>
          ))}
        </p>
      </section>

      {error && (
        <section className="card error-card no-print" role="alert">
          <h2 className="section-label">Scan failed</h2>
          <p>{error}</p>
          <p className="footnote">Check the URL and try again — unreachable and invalid URLs get a friendly error, never a crash.</p>
        </section>
      )}

      {loading && (
        <section className="card loading-card no-print" role="status">
          <h2 className="section-label">Scanning — {elapsed}s elapsed</h2>
          <div className="scanline"><span /><span /><span /><span /></div>
          <p>
            Fetching the entered page, robots.txt, sitemap and llms.txt, then crawling up to {pages} same-host
            pages (depth ≤ 3) with a 150 ms politeness delay. Budget: 45 s — partial results are labeled.
          </p>
        </section>
      )}

      {report && (
        <>
          <ScorePoster report={report} delta={delta} />
          <div className="actions no-print">
            <button type="button" className="mini-btn" onClick={download}>download JSON report</button>
            <button type="button" className="mini-btn" onClick={() => window.print()}>print report</button>
            <button type="button" className="mini-btn" onClick={() => { void grade(report.finalUrl); }}>re-scan</button>
          </div>
          <CategoryBars report={report} />
          <StatRail report={report} />
          <SiteFiles report={report} />
          <PageTable report={report} />
          <ChecksCard report={report} />
          <RecsCard report={report} />
        </>
      )}

      <HistoryCard history={history} onClear={clearHistory} onRescan={(u) => { setUrl(u); void grade(u); }} />

      <footer>
        <p>
          aeograde crawls politely (sequential, 150 ms delay, ≤ 25 pages, ≤ 3 deep, 2 MB/page, 45 s budget) and
          never stores a thing — every scan is computed on request; scan history lives only in your browser.
        </p>
        <p>
          Performance figures are measured heuristics (fetch wall-time, bytes, tag counts) — not a Lighthouse lab.
          Private and internal hosts are blocked. Nothing is stored. MIT licensed.
        </p>
      </footer>
    </main>
  );
}
