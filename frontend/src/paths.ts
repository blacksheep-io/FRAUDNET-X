export const pagePaths = {
  Overview: "/app/overview",
  "Network explorer": "/app/network",
  Transactions: "/app/transactions",
  "Case files": "/app/cases",
  "Research lab": "/app/research",
  "Audit trail": "/app/audit",
  Profile: "/app/profile",
  Settings: "/app/settings",
} as const;
export type Page = keyof typeof pagePaths;
const here = window.location.origin;
const configuredApp = import.meta.env.VITE_APP_ORIGIN?.replace(/\/$/, "");
const configuredPublic = import.meta.env.VITE_PUBLIC_ORIGIN?.replace(/\/$/, "");
const onDeploymentDomain = here === configuredApp || here === configuredPublic;
export const appOrigin = (onDeploymentDomain && configuredApp) || here;
export const publicOrigin = (onDeploymentDomain && configuredPublic) || here;

export function currentPage(path = window.location.pathname): Page {
  return (
    (Object.keys(pagePaths) as Page[]).find(
      (p) => pagePaths[p] === path.replace(/\/$/, ""),
    ) ?? "Network explorer"
  );
}
export function signInUrl(next = pagePaths["Network explorer"] as string) {
  return (
    appOrigin +
    "/signin?next=" +
    encodeURIComponent(pagePaths[currentPage(next)])
  );
}
export function destinationAfterSignIn() {
  const next = new URLSearchParams(window.location.search).get("next");
  return pagePaths[currentPage(next || "")];
}
