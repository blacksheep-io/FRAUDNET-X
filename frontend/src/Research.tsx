import type { Experiment } from "./api";
import { useState } from "react";
type Report = {
  name: string;
  dataset: string;
  version: string;
  test_count: number;
  positives: number;
  k: number;
  ap: number | null;
  roc_auc: number | null;
  f1: number | null;
  brier: number | null;
  precision_at_k: number | null;
  recall_at_k: number | null;
  false_positives_per_10k: number | null;
  confusion: Record<string, number>;
  pr_curve: { precision: number; recall: number }[];
};
const colors = ["#70d8c5", "#9b9cf3", "#fbb77b", "#78b9f3"];
const format = (n: unknown) =>
  typeof n === "number" && Number.isFinite(n) ? n.toFixed(3) : "—";
export function Research({ rows }: { rows: Experiment[] }) {
  const reports = rows as unknown as Report[];
  const [selected, setSelected] = useState<number>(0);
  const r = reports[selected] || reports[0];
  if (!r)
    return (
      <section className="panel empty">
        <h2>No recorded experiments</h2>
        <p>Train and register a model to inspect its held-out evaluation.</p>
      </section>
    );
  return (
    <>
      <section className="panel">
        <div className="panel-title">
          <h2>Held-out model comparison</h2>
          <span className="chip">Synthetic evaluation</span>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Model",
                  "Average precision",
                  "ROC AUC",
                  "F1",
                  "Brier score",
                  "Precision @ K",
                  "Recall @ K",
                ].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reports.map((m, i) => (
                <tr className={selected === i ? "highlight" : ""} key={i}>
                  <td>
                    <button onClick={() => setSelected(i)}>{m.name}</button>
                  </td>
                  {[
                    m.ap,
                    m.roc_auc,
                    m.f1,
                    m.brier,
                    m.precision_at_k,
                    m.recall_at_k,
                  ].map((n, j) => (
                    <td className="mono" key={j}>
                      {format(n)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel padded">
        <div className="eyebrow">{r.dataset}</div>
        <h2>{r.name}</h2>
        <p>
          {r.test_count} held-out transactions · {r.positives} positives · K ={" "}
          {r.k}
        </p>
        <h3>Precision–recall curve</h3>
        <svg
          viewBox="0 0 550 170"
          className="pr-chart"
          role="img"
          aria-label={"Measured precision–recall curve for " + r.name}
        >
          <path d="M40 10V140H535" fill="none" stroke="#546278" />
          {[0, 0.5, 1].map((n) => (
            <g key={n}>
              <text x={32} y={143 - n * 125} textAnchor="end">
                {n}
              </text>
              <text x={40 + n * 490} y={158} textAnchor="middle">
                {n}
              </text>
            </g>
          ))}
          <polyline
            points={(r.pr_curve || [])
              .map((p) => 40 + 490 * p.recall + "," + (140 - 125 * p.precision))
              .join(" ")}
            stroke={colors[selected % 4]}
            strokeWidth="2.5"
            fill="none"
          />
        </svg>
        <small>Horizontal axis · Recall　/　Vertical axis · Precision</small>
        <h3>Operating point</h3>
        <p>
          False positives per 10,000 transactions ·{" "}
          {format(r.false_positives_per_10k)}
        </p>
        <div className="ribbon">
          {Object.entries(r.confusion || {}).map(([k, v]) => (
            <div key={k}>
              <small>{k.toUpperCase()}</small>
              <b>{v}</b>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
