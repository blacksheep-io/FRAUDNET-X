import { useEffect, useState } from "react";
import { BriefcaseBusiness, Download, FileText } from "lucide-react";
import { api, type User, type Workspace } from "./api";
export type Run = (
  path: string,
  body: unknown,
  message: string,
) => Promise<boolean>;
export function Cases({
  ws,
  run,
  busy,
}: {
  ws: Workspace;
  run: Run;
  busy: boolean;
}) {
  const [id, setId] = useState<number | null>(null),
    [note, setNote] = useState("");
  const c = ws.cases.find((c) => c.id === id) || ws.cases[0];
  const supervisor = ["supervisor", "administrator"].includes(ws.user.role);
  const [team, setTeam] = useState<User[]>([]),
    [teamError, setTeamError] = useState("");
  useEffect(() => {
    if (!ws.hosted || !supervisor) return;
    let active = true;
    api<{ users: User[] }>("/team")
      .then((result) => {
        if (active) setTeam(result.users);
      })
      .catch((e) => {
        if (active) setTeamError(e.message);
      });
    return () => {
      active = false;
    };
  }, [ws.hosted, supervisor]);
  const canEdit = c && (c.assignee === ws.user.username || supervisor);
  if (!c)
    return (
      <div className="panel empty">
        <BriefcaseBusiness />
        <h2>No open case files</h2>
        <p>
          Inspect a transfer in the network or ledger to create a case with its
          evidence.
        </p>
      </div>
    );
  return (
    <div className="case-grid">
      <section className="panel">
        <div className="panel-title">
          <h2>Case files</h2>
          <span>{ws.cases.length}</span>
        </div>
        {ws.cases.map((item) => (
          <button
            className={"case-row " + (item.id === c.id ? "chosen" : "")}
            key={item.id}
            onClick={() => {
              setId(item.id);
              setNote("");
            }}
          >
            <FileText size={18} />
            <span>
              <b>{item.title}</b>
              <small>
                Case {item.id} · {item.status}
              </small>
            </span>
          </button>
        ))}
      </section>
      <section className="panel padded">
        <div className="eyebrow">CASE {c.id}</div>
        <h2>{c.title}</h2>
        <p>
          {c.status} · Assigned to {c.assignee}
        </p>
        <p className="mono">Evidence transaction #{c.transaction_id}</p>
        <a className="button" href={"/api/cases/" + c.id + "/report"} download>
          <Download size={16} /> Export case report
        </a>
        {ws.hosted && supervisor && (
          <form
            key={c.id + "-" + c.assignee}
            onSubmit={(e) => {
              e.preventDefault();
              const assignee = new FormData(e.currentTarget).get("assignee");
              if (assignee !== c.assignee)
                void run(
                  "/cases/" + c.id + "/assignment",
                  { assignee },
                  "Case assignment updated.",
                );
            }}
          >
            <label>
              Assigned investigator
              <select name="assignee" defaultValue={c.assignee}>
                {team.map((u) => (
                  <option key={u.username} value={u.username}>
                    {u.username}
                  </option>
                ))}
              </select>
            </label>
            {teamError && <p role="alert">{teamError}</p>}
            <button disabled={busy || !team.length}>Save assignment</button>
          </form>
        )}
        <h3>Evidence notes</h3>
        {!c.notes.length && <p className="muted">No notes recorded.</p>}
        {c.notes.map((n, i) => (
          <div className="entry" key={i}>
            <strong>{n.actor}</strong>
            <small>{n.at}</small>
            <p>{n.text}</p>
          </div>
        ))}
        {c.status === "Open" && canEdit && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await run(
                  "/cases/" + c.id + "/notes",
                  { text: note.trim() },
                  "Evidence note saved.",
                )
              )
                setNote("");
            }}
          >
            <label>
              Add an observation
              <textarea
                required
                maxLength={4000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <button disabled={busy || !note.trim()}>Save note</button>
          </form>
        )}
        <h3>Case history</h3>
        {c.history.map((n, i) => (
          <div key={i} className="entry">
            <b>{n.text}</b>
            <small>
              {n.actor} · {n.at}
            </small>
          </div>
        ))}
        {canEdit && (c.status === "Open" || supervisor) && (
          <button
            disabled={busy}
            onClick={() =>
              run(
                "/cases/" + c.id + "/status",
                {
                  status:
                    c.status === "Open"
                      ? "In review"
                      : c.status === "In review"
                        ? "Closed"
                        : "Open",
                },
                "Case status updated.",
              )
            }
          >
            {c.status === "Open"
              ? "Submit for review"
              : c.status === "In review"
                ? "Close reviewed case"
                : "Reopen case"}
          </button>
        )}
        {supervisor && c.status === "In review" && (
          <button
            disabled={busy}
            onClick={() =>
              run(
                "/cases/" + c.id + "/status",
                { status: "Open" },
                "Case returned to investigator.",
              )
            }
          >
            Return for more evidence
          </button>
        )}
      </section>
    </div>
  );
}
