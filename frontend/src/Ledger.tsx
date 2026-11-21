import { useState } from "react";
import {
  Search,
  SlidersHorizontal,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import { score, type Tx } from "./api";

export function Ledger({
  rows,
  inspect,
}: {
  rows: Tx[];
  inspect: (t: Tx) => void;
}) {
  const [query, setQuery] = useState(""),
    [risk, setRisk] = useState("all"),
    [sort, setSort] = useState("score"),
    [page, setPage] = useState(0);
  const filtered = rows
    .filter(
      (t) =>
        (risk === "all" || (t.score ?? -1) >= 0.5) &&
        [t.ref, t.source, t.target, t.type].some((s) =>
          s?.toLowerCase().includes(query.toLowerCase()),
        ),
    )
    .sort((a, b) =>
      sort === "score"
        ? (b.score ?? -1) - (a.score ?? -1)
        : sort === "amount"
          ? b.amount - a.amount
          : b.time - a.time,
    );
  const last = Math.max(0, Math.ceil(filtered.length / 12) - 1),
    current = Math.min(page, last);
  return (
    <section className="panel">
      <div className="panel-title">
        <h2>Transfer ledger</h2>
        <span className="chip">{filtered.length} records</span>
      </div>
      <div className="filters">
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Search transfers"
            placeholder="Search reference or account…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <SlidersHorizontal size={15} />
        <select
          aria-label="Score filter"
          value={risk}
          onChange={(e) => {
            setRisk(e.target.value);
            setPage(0);
          }}
        >
          <option value="all">All scores</option>
          <option value="high">Score ≥ 0.50</option>
        </select>
        <select
          aria-label="Sort transfers"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="score">Highest score</option>
          <option value="time">Most recent</option>
          <option value="amount">Largest amount</option>
        </select>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {["Reference", "Hour", "From", "To", "Amount", "Score", ""].map(
                (s, i) => (
                  <th key={i}>{s}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(current * 12, current * 12 + 12).map((t) => (
              <tr key={t.id}>
                <td className="mono">{t.ref}</td>
                <td>{Number(t.time).toFixed(1)}</td>
                <td>{t.source ?? "—"}</td>
                <td>{t.target ?? "—"}</td>
                <td className="mono">
                  {t.amount.toLocaleString(undefined, {
                    maximumFractionDigits: 2,
                  })}
                </td>
                <td>
                  <span
                    className={
                      (t.score ?? 0) >= 0.5 ? "value-warm" : "value-cool"
                    }
                  >
                    {score(t.score)}
                  </span>
                </td>
                <td>
                  <button
                    className="icon"
                    aria-label={"Inspect " + t.ref}
                    onClick={() => inspect(t)}
                  >
                    <ChevronRight size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filtered.length && (
        <p className="empty">No transfers match this view.</p>
      )}
      <div className="pager">
        <span>
          Page {current + 1} of {last + 1}
        </span>
        <button
          aria-label="Previous page"
          disabled={!current}
          onClick={() => setPage(current - 1)}
        >
          <ChevronLeft size={15} />
        </button>
        <button
          aria-label="Next page"
          disabled={current >= last}
          onClick={() => setPage(current + 1)}
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </section>
  );
}
