import { useEffect, useState, type FormEvent } from "react";
import { LockKeyhole, ShieldCheck, Users } from "lucide-react";
import { api, type User, type Workspace } from "./api";

type Member = User & { id: number };
const isDemo = (ws: Workspace) => ws.user.username.startsWith("demo-");

function AdminUsers() {
  const [users, setUsers] = useState<Member[]>([]);
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function load() {
    const result = await api<{ users: Member[] }>("/admin/users");
    setUsers(result.users);
  }
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, []);
  async function save(event: FormEvent<HTMLFormElement>, reset: boolean) {
    event.preventDefault();
    const form = event.currentTarget,
      data = new FormData(form);
    setError("");
    setMessage("");
    setBusy(true);
    try {
      if (reset)
        await api("/admin/users/" + data.get("member") + "/reset", {
          password: data.get("password"),
        });
      else
        await api("/admin/users", {
          username: data.get("username"),
          password: data.get("password"),
          role: data.get("role"),
        });
      form.reset();
      await load();
      setMessage(
        reset
          ? "Password reset. All sessions for that account have ended."
          : "Account created.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel padded settings-box">
      <div className="eyebrow">
        <Users size={14} /> ADMINISTRATION
      </div>
      <h2>Workspace accounts</h2>
      {error && (
        <p role="alert" className="notice fail">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      <div className="admin-grid">
        <form onSubmit={(e) => save(e, false)}>
          <h3>Create account</h3>
          <label>
            New username
            <input name="username" required autoComplete="off" />
          </label>
          <label>
            Role
            <select name="role">
              <option value="analyst">Fraud analyst</option>
              <option value="supervisor">Investigation supervisor</option>
              <option value="administrator">Administrator</option>
            </select>
          </label>
          <label>
            Initial password
            <input
              name="password"
              autoComplete="new-password"
              type="password"
              required
              minLength={12}
            />
          </label>
          <button disabled={busy}>Create account</button>
        </form>
        <form onSubmit={(e) => save(e, true)}>
          <h3>Reset a password</h3>
          <label>
            Account
            <select required name="member" defaultValue="">
              <option value="" disabled>
                Choose an account
              </option>
              {users.map((u) => (
                <option value={u.id} key={u.id}>
                  {u.username} · {u.role}
                </option>
              ))}
            </select>
          </label>
          <label>
            Replacement password
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
            />
          </label>
          <button disabled={busy || !users.length}>
            Reset account password
          </button>
        </form>
      </div>
    </section>
  );
}
export function Profile({ ws }: { ws: Workspace }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError("");
    setBusy(true);
    try {
      await api("/account/password", {
        current_password: data.get("current"),
        password: data.get("password"),
      });
      location.replace("/signin");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="account-panels">
      <section className="panel padded settings-box">
        <div className="eyebrow">
          <ShieldCheck size={14} /> ACCOUNT
        </div>
        <h2>{ws.user.username}</h2>
        <dl>
          <dt>Role</dt>
          <dd>{ws.user.role}</dd>
          <dt>Workspace</dt>
          <dd>
            {isDemo(ws)
              ? "Isolated synthetic demo"
              : ws.hosted
                ? "Hosted investigations"
                : "Local investigations"}
          </dd>
        </dl>
      </section>
      <section className="panel padded settings-box">
        <div className="eyebrow">
          <LockKeyhole size={14} /> ACCESS
        </div>
        <h2>Sign-in credentials</h2>
        {isDemo(ws) ? (
          <p>
            This synthetic session is temporary. Sign in with a provisioned
            account to work on team investigations.
          </p>
        ) : ws.hosted ? (
          <form onSubmit={changePassword}>
            <p>
              Changing your password ends all active sessions for this account.
            </p>
            <label>
              Current password
              <input
                type="password"
                name="current"
                autoComplete="current-password"
                required
              />
            </label>
            <label>
              New password
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                minLength={12}
                required
              />
            </label>
            {error && (
              <p role="alert" className="notice fail">
                {error}
              </p>
            )}
            <button disabled={busy}>Change password</button>
          </form>
        ) : (
          <p>
            Ask the operator of this Windows edition to manage your local
            account through its account administration tool.
          </p>
        )}
      </section>
    </div>
  );
}
export function Settings({
  ws,
  compact,
  setCompact,
}: {
  ws: Workspace;
  compact: boolean;
  setCompact: (x: boolean) => void;
}) {
  return (
    <>
      <section className="panel padded settings-box">
        <h2>Display preferences</h2>
        <label className="preference">
          <input
            type="checkbox"
            checked={compact}
            onChange={(e) => setCompact(e.target.checked)}
          />
          Use compact ledger rows
        </label>
        <p>This preference is saved in this browser.</p>
      </section>
      {ws.hosted && ws.user.role === "administrator" && <AdminUsers />}
    </>
  );
}
