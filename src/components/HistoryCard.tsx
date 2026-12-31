"use client";

export interface HistoryEntry { url: string; host: string; score: number; grade: string; at: number }

export default function HistoryCard({ history, onClear, onRescan }: { history: HistoryEntry[]; onClear: () => void; onRescan: (url: string) => void }) {
  return (
    <section className="card no-print" aria-label="Scan history" id="history">
      <div className="card-headrow">
        <h2 className="section-label">Scan history — this browser only</h2>
        {history.length > 0 && (
          <button type="button" className="mini-btn" onClick={onClear}>clear history</button>
        )}
      </div>
      {history.length === 0 ? (
        <p className="section-note">No scans yet. Your last 10 scans are kept in this browser&apos;s localStorage — nothing leaves your machine.</p>
      ) : (
        <ul className="history">
          {history.map((h, i) => {
            const prev = history.slice(i + 1).find(x => x.host === h.host);
            const delta = prev ? h.score - prev.score : null;
            return (
              <li key={`${h.url}-${h.at}`} className="hrow">
                <button type="button" className="hlink" onClick={() => onRescan(h.url)} title={`Re-scan ${h.url}`}>
                  <span className="hgrade">{h.grade}</span>
                  <span className="hhost">{h.host}</span>
                  <span className="hscore">{h.score}</span>
                  {delta !== null && (
                    <span className={`delta small ${delta >= 0 ? "up" : "down"}`}>{delta >= 0 ? "+" : ""}{delta}</span>
                  )}
                  <span className="hdate">{new Date(h.at).toLocaleDateString()} {new Date(h.at).toLocaleTimeString()}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
