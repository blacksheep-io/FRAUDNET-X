import { lazy, Suspense } from "react";
import Landing from "./Landing";
import { appOrigin, publicOrigin } from "./paths";
const Workspace = lazy(() => import("./App"));
export default function Site() {
  const path = location.pathname.replace(/\/$/, "") || "/";
  const appPage =
    path === "/signin" || path === "/app" || path.startsWith("/app/");
  if (appPage && location.origin !== appOrigin) {
    location.replace(appOrigin + path + location.search);
    return null;
  }
  if (
    path === "/" &&
    location.origin === appOrigin &&
    appOrigin !== publicOrigin
  ) {
    location.replace("/app/network");
    return null;
  }
  if (appPage)
    return (
      <Suspense
        fallback={
          <main className="welcome">
            <p role="status">Opening workspace…</p>
          </main>
        }
      >
        <Workspace />
      </Suspense>
    );
  if (path !== "/")
    return (
      <main className="welcome">
        <div className="welcome-box">
          <h1>Page not found</h1>
          <a href={publicOrigin + "/"}>Return to FRAUDNET-X</a>
        </div>
      </main>
    );
  return <Landing />;
}
