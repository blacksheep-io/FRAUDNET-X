import { useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  CircleUserRound,
  Fingerprint,
  GitFork,
  LockKeyhole,
  Network,
  ScanLine,
  Workflow,
} from "lucide-react";
import Brand from "./Brand";
import { appOrigin } from "./paths";
import "./landing.css";

// Six actual transfers from the public, deterministic Meridian synthetic fixture.
const transfers = [
  {
    peer: "AC-2165",
    ref: "TX-041-00001",
    amount: 856.77,
    hour: 0,
    incoming: true,
    x: 93,
    y: 112,
  },
  {
    peer: "AC-2168",
    ref: "TX-041-00012",
    amount: 323.23,
    hour: 3,
    incoming: true,
    x: 263,
    y: 54,
  },
  {
    peer: "AC-3281",
    ref: "TX-041-00018",
    amount: 9760.29,
    hour: 5,
    incoming: false,
    x: 406,
    y: 145,
  },
  {
    peer: "AC-2161",
    ref: "TX-041-00019",
    amount: 149.09,
    hour: 5,
    incoming: true,
    x: 377,
    y: 273,
  },
  {
    peer: "AC-2167",
    ref: "TX-041-00027",
    amount: 2709.81,
    hour: 7,
    incoming: false,
    x: 182,
    y: 289,
  },
  {
    peer: "AC-2164",
    ref: "TX-041-00031",
    amount: 1191.04,
    hour: 9,
    incoming: false,
    x: 69,
    y: 237,
  },
];
function SampleNetwork() {
  const [selected, setSelected] = useState(2);
  const tx = transfers[selected],
    cx = 233,
    cy = 174;
  return (
    <figure className="sample-view">
      <figcaption>
        <span>
          <Network size={16} /> Relationship explorer
        </span>
        <span className="sample-label">
          <i />
          Synthetic sample
        </span>
      </figcaption>
      <svg
        className="sample-map"
        viewBox="0 0 476 343"
        aria-label="Six synthetic transfers linked to account AC-2160"
      >
        <defs>
          <pattern
            id="map-points"
            width="15"
            height="15"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2" cy="2" r=".8" fill="#466061" />
          </pattern>
          {["ordinary", "selected"].map((id, i) => (
            <marker
              key={id}
              id={"arrow-" + id}
              viewBox="0 0 6 6"
              refX="5"
              refY="3"
              markerWidth="5"
              markerHeight="5"
              orient="auto"
            >
              <path d="M0 0 6 3 0 6" fill={i ? "#aaffdc" : "#52746f"} />
            </marker>
          ))}
        </defs>
        <rect width="476" height="343" fill="url(#map-points)" />
        <circle
          cx={cx}
          cy={cy}
          r="110"
          fill="none"
          stroke="#263a40"
          strokeDasharray="2 7"
        />
        {transfers.map((t, i) => {
          const dx = t.x - cx,
            dy = t.y - cy,
            dist = Math.hypot(dx, dy),
            ux = dx / dist,
            uy = dy / dist;
          const from = [cx + ux * 31, cy + uy * 31],
            to = [t.x - ux * 18, t.y - uy * 18];
          const [a, b] = t.incoming ? [to, from] : [from, to];
          return (
            <line
              key={t.ref}
              x1={a[0]}
              y1={a[1]}
              x2={b[0]}
              y2={b[1]}
              stroke={i === selected ? "#aaffdc" : "#52746f"}
              strokeWidth={i === selected ? 2 : 1.2}
              markerEnd={
                "url(#arrow-" + (i === selected ? "selected" : "ordinary") + ")"
              }
            />
          );
        })}
        <g>
          <circle cx={cx} cy={cy} r="30" fill="#1e3834" stroke="#81b5a7" />
          <Fingerprint
            x={cx - 14}
            y={cy - 14}
            width="28"
            height="28"
            color="#b1f4d9"
          />
          <text x={cx} y={cy + 47}>
            AC-2160
          </text>
        </g>
        {transfers.map((t, i) => (
          <g
            key={t.ref}
            className={"sample-node " + (selected === i ? "selected" : "")}
            role="button"
            tabIndex={0}
            aria-label={"Inspect sample transfer " + t.ref}
            aria-pressed={i === selected}
            onClick={() => setSelected(i)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelected(i);
              }
            }}
          >
            <circle cx={t.x} cy={t.y} r="17" />
            <CircleUserRound x={t.x - 8} y={t.y - 8} width="16" height="16" />
            <text x={t.x} y={t.y + 32}>
              {t.peer}
            </text>
          </g>
        ))}
      </svg>
      <div className="sample-evidence" aria-live="polite">
        <span>
          <small>Selected transfer</small>
          <b>{tx.ref}</b>
        </span>
        <span>
          <small>Amount</small>
          <b>
            {tx.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </b>
        </span>
        <span>
          <small>Observed</small>
          <b>Hour {tx.hour}</b>
        </span>
      </div>
    </figure>
  );
}
const modules = [
  {
    Icon: Network,
    title: "Account relationships",
    body: "Select an account, filter by time and follow directed transfers through its neighborhood.",
  },
  {
    Icon: ChartNoAxesCombined,
    title: "Explainable detection",
    body: "Inspect the ensemble score, component probabilities and the recorded cues behind a transfer.",
  },
  {
    Icon: BriefcaseBusiness,
    title: "Case investigation",
    body: "Attach a transfer to a case, record observations, submit it for review and export a report.",
  },
];
export default function Landing() {
  const demo = appOrigin + "/signin?mode=demo",
    login = appOrigin + "/signin";
  return (
    <div className="public-site">
      <header className="site-bar">
        <a className="wordmark-link" href="/" aria-label="Fraudnet X home">
          <Brand />
        </a>
        <nav aria-label="Public navigation">
          <a href="#capabilities">Capabilities</a>
          <a href="#workflow">Workflow</a>
          <a href="#research">Research</a>
        </nav>
        <a href={login} className="site-login">
          <LockKeyhole size={14} /> Sign in <ArrowUpRight size={14} />
        </a>
      </header>
      <main>
        <section className="public-hero">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="status-dot" /> FINANCIAL INTELLIGENCE RESEARCH
            </div>
            <h1>
              Trace a transfer.
              <br />
              <em>Build a case.</em>
            </h1>
            <p>
              FRAUDNET-X connects explainable transaction scoring with account
              networks, so investigators can follow the evidence from a model
              signal to a reviewed case.
            </p>
            <div className="hero-actions">
              <a className="button primary" href={demo}>
                Launch synthetic demo <ArrowUpRight size={16} />
              </a>
              <a href="#workflow" className="text-link">
                How it works <ArrowDown size={15} />
              </a>
            </div>
          </div>
          <SampleNetwork />
        </section>
        <section className="public-section" id="capabilities">
          <div className="section-rule">
            <ScanLine size={17} /> Capabilities
          </div>
          <h2>From signal to evidence</h2>
          <div className="module-grid">
            {modules.map(({ Icon, title, body }) => (
              <article key={title}>
                <Icon size={23} />
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="public-section public-workflow" id="workflow">
          <div>
            <div className="section-rule">
              <Workflow size={17} /> Investigation workflow
            </div>
            <h2>
              Follow the money,
              <br />
              one transfer at a time.
            </h2>
            <p>
              Explore the synthetic Meridian dataset, or sign in to a
              provisioned workspace and import a supported CSV.
            </p>
          </div>
          <ol>
            {[
              [
                "Inspect the ledger",
                "Validate the transaction schema, run detection on compatible transfers and sort the results by score.",
              ],
              [
                "Trace related accounts",
                "Open an account and explore observed transfers, directions, amounts and timestamps.",
              ],
              [
                "Record your findings",
                "Create a case, add evidence notes and send it to a supervisor for review.",
              ],
            ].map(([a, b], i) => (
              <li key={a}>
                <span className="step-number">0{i + 1}</span>
                <div>
                  <h3>{a}</h3>
                  <p>{b}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section className="public-section research-section" id="research">
          <div className="section-rule">
            <BookOpen size={17} /> Research
          </div>
          <h2>Test the model. Inspect the context.</h2>
          <p>
            FRAUDNET-X is an independent academic software engineering and AI
            project. Its research question asks whether temporal and relational
            information can improve how investigators identify and prioritize
            suspicious financial activity.
          </p>
          <div className="research-columns">
            <article>
              <Activity size={20} />
              <h3>Measured experiments</h3>
              <p>
                The research lab compares saved model runs using chronological
                held-out data, precision–recall curves and confusion matrices.
                The included results describe synthetic experiments.
              </p>
            </article>
            <article>
              <GitFork size={20} />
              <h3>System architecture</h3>
              <p>
                A React workspace presents evidence from a session-protected
                Python API. Hosted investigations use PostgreSQL. The portable
                Windows edition keeps its database locally with SQLite.
              </p>
            </article>
          </div>
        </section>
        <section className="demo-invite">
          <div>
            <div className="eyebrow">SYNTHETIC DEMONSTRATION</div>
            <h2>Investigate the Meridian network.</h2>
          </div>
          <a className="button primary" href={demo}>
            Launch synthetic demo <ArrowRight size={16} />
          </a>
        </section>
      </main>
      <footer>
        <Brand />
        <span>Independent financial fraud research</span>
        <a href={login}>
          Investigator sign-in <ArrowUpRight size={14} />
        </a>
      </footer>
    </div>
  );
}
