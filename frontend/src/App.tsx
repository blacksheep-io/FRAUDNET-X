import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Activity,
  ArrowLeftRight,
  BriefcaseBusiness,
  ChevronRight,
  Database,
  FileSearch,
  Settings2,
  UserRound,
  FlaskConical,
  FolderOpen,
  Layers3,
  LayoutDashboard,
  LogOut,
  Menu,
  Network as NetworkIcon,
  Play,
  Search,
  ShieldCheck,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import Network from "./Network";
import Mark from "./Brand";
import { Entry } from "./Entry";
import { Profile, Settings } from "./Account";
import {
  currentPage,
  destinationAfterSignIn,
  pagePaths,
  signInUrl,
  type Page,
} from "./paths";
import { api, compact, score, type Tx, type User, type Workspace } from "./api";
import { Ledger } from "./Ledger";
import { Cases } from "./Cases";
import { Research } from "./Research";

const pages = [
  ["Overview", LayoutDashboard],
  ["Network explorer", NetworkIcon],
  ["Transactions", ArrowLeftRight],
  ["Case files", BriefcaseBusiness],
  ["Research lab", FlaskConical],
  ["Audit trail", Activity],
  ["Profile", UserRound],
  ["Settings", Settings2],
] as const;
const descriptions: Record<Page, string> = {
  Profile: "View your identity, access and sign-in credentials.",
  Settings: "Configure this workspace and your display preferences.",
  Overview: "Review activity and prioritize scored transactions.",
  "Network explorer": "Trace transfers and inspect the accounts behind them.",
  Transactions: "Search the ledger and inspect transaction-level evidence.",
  "Case files": "Document observations and review investigation decisions.",
  "Research lab": "Compare measured results from held-out model evaluations.",
  "Audit trail": "Review recorded changes to this workspace.",
};
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="panel-title">
        <h2>{title}</h2>
        <button className="icon" onClick={close} aria-label="Close dialog">
          <X size={18} />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}
function Overview({
  ws,
  onInspect,
}: {
  ws: Workspace;
  onInspect: (t: Tx) => void;
}) {
  const top = ws.transactions
    .filter((t) => t.score != null)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 6);
  const counts = Array<number>(16).fill(0),
    times = ws.transactions.map((t) => t.time),
    start = times.reduce((a, b) => Math.min(a, b), Infinity),
    end = times.reduce((a, b) => Math.max(a, b), -Infinity);
  for (const t of ws.transactions)
    counts[
      Math.min(
        15,
        Math.floor((16 * (t.time - start)) / Math.max(1, end - start)),
      )
    ]++;
  const scoreBins = [
    { name: "Below 0.25", count: 0 },
    { name: "0.25 to < 0.50", count: 0 },
    { name: "0.50 to < 0.75", count: 0 },
    { name: "0.75 and above", count: 0 },
    { name: "Unscored", count: 0 },
  ];
  for (const row of ws.transactions) {
    const i =
      row.score === null
        ? 4
        : Math.min(3, Math.max(0, Math.floor(row.score * 4)));
    scoreBins[i].count++;
  }
  return (
    <div className="overview-grid">
      <section className="panel padded">
        <div className="eyebrow">OBSERVED TRANSFERS</div>
        <h2>Volume over time</h2>
        <div
          className="bars"
          aria-label="Transfer volume in 16 chronological bins"
        >
          {counts.map((c, i) => (
            <div
              key={i}
              title={"Interval " + (i + 1) + ": " + c + " transfers"}
              style={{ height: 2 + (96 * c) / Math.max(1, ...counts) + "%" }}
            />
          ))}
        </div>
        <div className="axis">
          <span>First observed hour</span>
          <span>Latest hour</span>
        </div>
      </section>
      <section className="panel">
        <div className="panel-title">
          <h2>Highest scored transfers</h2>
        </div>
        {!top.length && (
          <p className="empty">
            Run detection on a compatible dataset to rank transfers.
          </p>
        )}
        {top.map((t) => (
          <button className="case-row" key={t.id} onClick={() => onInspect(t)}>
            <FileSearch size={17} />
            <span>
              <b>{t.ref}</b>
              <small>
                {t.source || "Transaction"} · {t.type}
              </small>
            </span>
            <em>{score(t.score)}</em>
          </button>
        ))}
      </section>
      <section className="panel padded">
        <div className="eyebrow">MODEL OUTPUT</div>
        <h2>Score distribution</h2>
        <div className="score-bins">
          {scoreBins.map((b) => (
            <div key={b.name}>
              <span>{b.name}</span>
              <progress
                aria-label={b.name + " score range"}
                value={b.count}
                max={Math.max(1, ws.transactions.length)}
              />
              <b>{b.count.toLocaleString()}</b>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
export default function App() {
  const [ws, setWs] = useState<Workspace | null>(null),
    [signedOut, setSignedOut] = useState(false),
    [busy, setBusy] = useState(false),
    [page, setPage] = useState<Page>(() => currentPage()),
    [demoEnabled, setDemoEnabled] = useState(false),
    [compactRows, setCompactRows] = useState(() => {
      try {
        return localStorage.getItem("fraudnet.compact") === "true";
      } catch {
        return false;
      }
    }),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [modal, setModal] = useState(""),
    [tx, setTx] = useState<Tx | null>(null),
    [account, setAccount] = useState(""),
    [search, setSearch] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [menu, setMenu] = useState(false);
  const refresh = useCallback(async (id?: number) => {
    const data = await api<Workspace>(
      "/workspace" + (id ? "?dataset_id=" + id : ""),
    );
    if (data.dataset?.kind === "card") {
      data.transactions = data.transactions.map((t) => ({
        ...t,
        time: t.time / 3600,
      }));
    }
    setWs(data);
  }, []);
  const initialize = useCallback(async () => {
    setError("");
    try {
      const { user, demo_enabled } = await api<{
        user: User | null;
        demo_enabled?: boolean;
      }>("/session");
      setDemoEnabled(demo_enabled ?? true);
      if (!user) {
        if (location.pathname !== "/signin")
          history.replaceState(null, "", signInUrl(location.pathname));
        setWs(null);
        setSignedOut(true);
        return;
      }
      await refresh();
      const destination =
        location.pathname === "/signin"
          ? destinationAfterSignIn()
          : pagePaths[currentPage()];
      history.replaceState(null, "", destination);
      setPage(currentPage());
    } catch (e) {
      setError((e as Error).message);
    }
  }, [refresh]);
  useEffect(() => {
    void initialize();
  }, [initialize]);
  useEffect(() => {
    function restorePage() {
      if (!location.pathname.startsWith("/app/")) {
        location.reload();
        return;
      }
      setPage(currentPage());
      setModal("");
      setError("");
      setMenu(false);
    }
    const expire = () => location.replace(signInUrl(location.pathname));
    function restoreBrowser(event: PageTransitionEvent) {
      if (event.persisted) location.reload();
    }
    window.addEventListener("popstate", restorePage);
    window.addEventListener("fraudnet:expired", expire);
    window.addEventListener("pageshow", restoreBrowser);
    return () => {
      window.removeEventListener("popstate", restorePage);
      window.removeEventListener("fraudnet:expired", expire);
      window.removeEventListener("pageshow", restoreBrowser);
    };
  }, []);
  useEffect(() => {
    document.title = (ws ? page : "Investigator sign-in") + " · FRAUDNET-X";
  }, [ws, page]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (ws && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setModal("search");
        setSearch("");
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [ws]);
  const username = ws?.user.username;
  useEffect(() => {
    if (!username) return;
    let active = true;
    async function verifySession() {
      if (document.visibilityState !== "visible") return;
      try {
        const { user } = await api<{ user: User | null }>("/session");
        if (active && user?.username !== username)
          location.replace(signInUrl(location.pathname));
      } catch {
        // The next private request reports service availability.
      }
    }
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel("fraudnet-session");
    if (channel)
      channel.onmessage = () => {
        void verifySession();
      };
    document.addEventListener("visibilitychange", verifySession);
    return () => {
      active = false;
      channel?.close();
      document.removeEventListener("visibilitychange", verifySession);
    };
  }, [username]);
  const navigate = (p: Page) => {
    if (location.pathname !== pagePaths[p])
      history.pushState(null, "", pagePaths[p]);
    setPage(p);
    setMenu(false);
    setModal("");
    setMessage("");
  };
  const run = async (path: string, body: unknown, msg: string) => {
    if (busy) return false;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await api<{ id?: number }>(path, body);
      if (
        ["/login", "/demo-session", "/logout"].includes(path) &&
        typeof BroadcastChannel !== "undefined"
      ) {
        const channel = new BroadcastChannel("fraudnet-session");
        channel.postMessage("changed");
        channel.close();
      }
      if (path === "/logout") {
        setWs(null);
        setSignedOut(true);
        setModal("");
        location.replace("/signin");
        return true;
      }
      await refresh(
        path === "/datasets" || path === "/datasets/demo"
          ? result.id
          : ws?.dataset?.id,
      );
      if (path === "/login" || path === "/demo-session") {
        const destination = destinationAfterSignIn();
        history.replaceState(null, "", destination);
        setPage(currentPage());
      }
      setSignedOut(false);
      setMessage(msg);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const graph = useMemo(
    () =>
      ws?.transactions.map((t) => ({
        id: String(t.id),
        source: t.source,
        target: t.target,
        amount: t.amount,
        time: t.time,
        risk: t.score,
        type: t.type,
      })) || [],
    [ws],
  );
  const accounts = useMemo(
    () =>
      Array.from(
        new Set(
          graph
            .flatMap((t) => [t.source, t.target])
            .filter((s): s is string => !!s),
        ),
      ),
    [graph],
  );
  const inspect = (t: Tx) => {
    setTx(t);
    setModal("inspect");
  };
  const close = () => {
    setModal("");
    setError("");
  };
  if (!ws)
    return (
      <Entry
        busy={busy}
        error={error}
        ready={signedOut}
        demoEnabled={demoEnabled}
        run={run}
        retry={initialize}
      />
    );
  const accountPage = page === "Profile" || page === "Settings";
  const demo = ws.user.username.startsWith("demo-");
  const selected = ws.dataset,
    flagged = ws.transactions.filter((t) => (t.score ?? 0) >= 0.5).length;
  return (
    <div
      className={[
        "shell",
        menu ? "mobile-open" : "",
        compactRows ? "compact-ledger" : "",
      ].join(" ")}
    >
      <aside className="rail">
        <Mark />
        <div className="rail-section">INVESTIGATION</div>
        <nav>
          {pages.map(([name, Icon], i) => (
            <div key={name}>
              {i === 4 && <div className="rail-section second">ANALYSIS</div>}
              {i === 6 && (
                <div className="rail-section account-section">ACCOUNT</div>
              )}
              <button
                className={page === name ? "active" : ""}
                aria-current={page === name ? "page" : undefined}
                onClick={() => navigate(name)}
              >
                <Icon size={17} />
                {name}
                {name === "Case files" && ws.cases.length > 0 && (
                  <span className="nav-count">{ws.cases.length}</span>
                )}
              </button>
            </div>
          ))}
        </nav>
        <div className="rail-bottom">
          <div className="rail-status">
            <i /> {ws.hosted ? "Hosted workspace" : "Local workspace"}
          </div>
          <div className="identity">
            <span className="avatar">
              <ShieldCheck size={18} />
            </span>
            <div>
              <b>{ws.user.username}</b>
              <small>{ws.user.role}</small>
            </div>
            <button
              className="icon"
              disabled={busy}
              onClick={() => run("/logout", {}, "")}
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      <div className="content">
        <header className="topbar">
          <button
            className="icon mobile-toggle"
            onClick={() => setMenu(!menu)}
            aria-label="Toggle navigation"
          >
            <Menu size={18} />
          </button>
          <span className="crumb">
            <Layers3 size={16} /> Workspace <ChevronRight size={14} />
            <b>{page}</b>
          </span>
          <button
            className="command"
            onClick={() => {
              setSearch("");
              setModal("search");
            }}
          >
            <Search size={15} /> Find evidence <kbd>Ctrl K</kbd>
          </button>
        </header>
        <main className="work">
          <div className="page-head">
            <div>
              <div className="eyebrow">
                <span className="status-dot" /> FINANCIAL INTELLIGENCE
              </div>
              <h1>{page}</h1>
              <p>{descriptions[page]}</p>
            </div>
            {!accountPage && !(ws.hosted && demo) && (
              <button
                className="button"
                onClick={() => {
                  setFile(null);
                  setModal("import");
                }}
              >
                <Upload size={15} /> Import dataset
              </button>
            )}
          </div>
          {!accountPage && (
            <div className="dataset-line">
              <Database size={15} />
              {ws.datasets.length ? (
                <select
                  aria-label="Active dataset"
                  value={selected?.id || ""}
                  disabled={busy}
                  onChange={async (e) => {
                    setBusy(true);
                    setAccount("");
                    try {
                      await refresh(Number(e.target.value));
                      setMessage("");
                      setError("");
                    } catch (err) {
                      setError((err as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {ws.datasets.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              ) : (
                <button
                  disabled={busy}
                  onClick={() =>
                    run("/datasets/demo", {}, "Demo dataset loaded.")
                  }
                >
                  Load demo dataset
                </button>
              )}
              {selected?.synthetic && (
                <span className="chip">Synthetic data</span>
              )}
              {selected?.kind === "card" && (
                <small>Card scoring requires a card-specific model.</small>
              )}
              {selected && selected.kind !== "card" && (
                <button
                  className="analyze"
                  disabled={busy}
                  onClick={() =>
                    run(
                      "/datasets/" + selected.id + "/analyze",
                      {},
                      "Scoring run complete.",
                    )
                  }
                >
                  <Play size={13} /> Run detection
                </button>
              )}
            </div>
          )}
          {(message || busy) && (
            <div className="notice" role="status">
              {busy ? "Working…" : message}
            </div>
          )}
          {error && !modal && (
            <div role="alert" className="notice fail">
              {error}
            </div>
          )}
          {!accountPage && (
            <div className="ribbon">
              {[
                [ArrowLeftRight, "Transfers", compact(ws.transactions.length)],
                [NetworkIcon, "Accounts", compact(accounts.length)],
                [TriangleAlert, "Scores ≥ 0.50", String(flagged)],
                [
                  FolderOpen,
                  "Active cases",
                  String(ws.cases.filter((c) => c.status !== "Closed").length),
                ],
              ].map(([Ic, label, value]) => {
                const I = Ic as typeof Activity;
                return (
                  <div key={String(label)}>
                    <small>
                      <I size={14} />
                      {String(label)}
                    </small>
                    <b>{String(value)}</b>
                  </div>
                );
              })}
            </div>
          )}
          {page === "Profile" && <Profile ws={ws} />}
          {page === "Settings" && (
            <Settings
              ws={ws}
              compact={compactRows}
              setCompact={(value) => {
                setCompactRows(value);
                try {
                  localStorage.setItem("fraudnet.compact", String(value));
                } catch {
                  /* Storage unavailable for this browser. */
                }
              }}
            />
          )}
          {page === "Network explorer" && (
            <Network
              key={String(selected?.id) + "|" + account}
              initialAccount={account || undefined}
              datasetName={selected?.name}
              transactions={graph}
              onOpenCase={(id) => {
                const t = ws.transactions.find((t) => String(t.id) === id);
                if (t) inspect(t);
              }}
            />
          )}
          {page === "Overview" && <Overview ws={ws} onInspect={inspect} />}
          {page === "Transactions" && (
            <Ledger
              key={selected?.id}
              rows={ws.transactions}
              inspect={inspect}
            />
          )}
          {page === "Case files" && <Cases ws={ws} run={run} busy={busy} />}
          {page === "Research lab" && <Research rows={ws.experiments} />}
          {page === "Audit trail" && (
            <section className="panel">
              <div className="panel-title">
                <h2>Workspace events</h2>
                <span className="chip">{ws.audit.length} records</span>
              </div>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Actor</th>
                      <th>Recorded at</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ws.audit.map((a, i) => (
                      <tr key={i}>
                        <td>{a.action}</td>
                        <td>{a.actor}</td>
                        <td>{a.at}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>
      {modal === "search" && (
        <Modal title="Find evidence" close={close}>
          <label>
            Search accounts and transfers
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Account ID or transfer reference"
            />
          </label>
          {accounts
            .filter((a) => a.toLowerCase().includes(search.toLowerCase()))
            .slice(0, 5)
            .map((a) => (
              <button
                key={a}
                className="result"
                onClick={() => {
                  setAccount(a);
                  navigate("Network explorer");
                }}
              >
                <NetworkIcon size={15} />
                {a}
                <small>Account</small>
              </button>
            ))}
          {ws.transactions
            .filter((t) => t.ref?.toLowerCase().includes(search.toLowerCase()))
            .slice(0, 5)
            .map((t) => (
              <button className="result" key={t.id} onClick={() => inspect(t)}>
                <ArrowLeftRight size={15} />
                {t.ref}
                <small>Transfer</small>
              </button>
            ))}
          {search &&
            !accounts.some((a) =>
              a.toLowerCase().includes(search.toLowerCase()),
            ) &&
            !ws.transactions.some((t) =>
              t.ref?.toLowerCase().includes(search.toLowerCase()),
            ) && <p>No matching evidence.</p>}
        </Modal>
      )}
      {modal === "import" && (
        <Modal title="Import transaction data" close={close}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!file) return;
              if (file.size > 3_000_000) {
                setError("Choose a CSV below 3 MB.");
                return;
              }
              try {
                if (
                  await run(
                    "/datasets",
                    { name: file.name, csv: await file.text() },
                    "Dataset imported.",
                  )
                )
                  close();
              } catch (err) {
                setError((err as Error).message);
              }
            }}
          >
            <p>
              Choose a supported transaction CSV. The importer validates its
              columns before adding records.
            </p>
            <label>
              Transaction file
              <input
                required
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={!file || busy}>
              Validate and import
            </button>
          </form>
        </Modal>
      )}
      {modal === "inspect" && tx && (
        <Modal title="Transfer evidence" close={close}>
          <div className="eyebrow">{tx.ref}</div>
          <h2>
            {tx.source || "Transaction"} {tx.target ? " → " + tx.target : ""}
          </h2>
          <div className="facts">
            <div>
              <small>Amount</small>
              <b>{tx.amount.toLocaleString()}</b>
            </div>
            <div>
              <small>Model score</small>
              <b>{score(tx.score)}</b>
            </div>
            <div>
              <small>Observed hour</small>
              <b>{Number(tx.time).toFixed(1)}</b>
            </div>
          </div>
          <h3>Scoring evidence</h3>
          <p className="mono">{tx.model_version || "No scoring run"}</p>
          {(tx.reasons || []).map((r, i) => (
            <p key={i} className="reason">
              {r}
            </p>
          ))}
          {Object.entries(tx.components || {}).map(([k, v]) => (
            <div key={k} className="metric-line">
              <span>{k}</span>
              <b>{score(v)}</b>
            </div>
          ))}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              if (
                await run(
                  "/cases",
                  {
                    transaction_id: tx.id,
                    title: d.get("title"),
                    assignee: d.get("assignee") || ws.user.username,
                  },
                  "Case created.",
                )
              ) {
                navigate("Case files");
                setMessage("Case created with transfer evidence.");
              }
            }}
          >
            <label>
              Case title
              <input
                required
                name="title"
                maxLength={140}
                defaultValue={"Review " + tx.ref}
              />
            </label>
            {["supervisor", "administrator"].includes(ws.user.role) && (
              <label>
                Assign to investigator
                <input
                  name="assignee"
                  defaultValue={ws.user.username}
                  required
                  maxLength={80}
                />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              <BriefcaseBusiness size={15} /> Create case
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
