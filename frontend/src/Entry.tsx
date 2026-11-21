import { useState } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  FlaskConical,
  LockKeyhole,
} from "lucide-react";
import Brand from "./Brand";
import { publicOrigin } from "./paths";

export function Entry({
  busy,
  error,
  ready,
  demoEnabled,
  run,
  retry,
}: {
  busy: boolean;
  error: string;
  ready: boolean;
  demoEnabled: boolean;
  run: (path: string, body: unknown, msg: string) => Promise<boolean>;
  retry: () => void;
}) {
  const [demo, setDemo] = useState(
    new URLSearchParams(location.search).get("mode") === "demo",
  );
  const showDemo = demo && demoEnabled;
  return (
    <main className="welcome">
      <div className="welcome-box">
        <a className="home-link" href={publicOrigin + "/"}>
          <ChevronLeft size={15} /> Public website
        </a>
        <Brand />
        <div className="eyebrow">
          {showDemo ? "SYNTHETIC DEMONSTRATION" : "PRIVATE WORKSPACE"}
        </div>
        <h1>
          {showDemo ? "Explore the Meridian dataset" : "Investigator sign-in"}
        </h1>
        <p>
          {showDemo
            ? "Start an isolated session with fictional accounts, scored transfers and an empty case file."
            : "Use your provisioned account to access your team's investigations."}
        </p>
        {error && (
          <div role="alert" className="notice fail">
            {error}
          </div>
        )}
        {ready ? (
          <>
            {showDemo ? (
              <button
                className="wide primary"
                disabled={busy}
                onClick={() =>
                  run("/demo-session", {}, "Synthetic workspace ready.")
                }
              >
                Open synthetic demo <ArrowUpRight size={16} />
              </button>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  void run(
                    "/login",
                    {
                      username: data.get("username"),
                      password: data.get("password"),
                    },
                    "Signed in.",
                  );
                }}
              >
                <label>
                  Username
                  <input
                    name="username"
                    autoComplete="username"
                    required
                    maxLength={80}
                  />
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    maxLength={256}
                  />
                </label>
                <button className="primary wide" disabled={busy}>
                  <LockKeyhole size={15} />
                  Sign in
                </button>
                <p className="help-text">
                  For an account or a password reset, contact the workspace
                  administrator.
                </p>
              </form>
            )}
            {demoEnabled && (
              <button
                className="entry-switch"
                disabled={busy}
                onClick={() => setDemo(!showDemo)}
              >
                {showDemo ? (
                  <LockKeyhole size={14} />
                ) : (
                  <FlaskConical size={14} />
                )}{" "}
                {showDemo ? "Investigator sign-in" : "Try the synthetic demo"}
              </button>
            )}
          </>
        ) : error ? (
          <button onClick={retry}>Retry connection</button>
        ) : (
          <p role="status">Checking session…</p>
        )}
      </div>
    </main>
  );
}
