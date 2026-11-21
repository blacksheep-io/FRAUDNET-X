export type Tx = {
  id: number;
  ref: string;
  time: number;
  source: string | null;
  target: string | null;
  type: string;
  amount: number;
  score: number | null;
  reasons: string[];
  components: Record<string, number>;
  model_version: string | null;
};
export type Dataset = {
  id: number;
  name: string;
  kind: string;
  synthetic: boolean;
};
export type User = { username: string; role: string };
export type CaseFile = {
  id: number;
  title: string;
  status: string;
  assignee: string;
  transaction_id: number;
  notes: { text: string; actor: string; at: string }[];
  history: { text: string; actor: string; at: string }[];
};
export type Workspace = {
  hosted?: boolean;
  user: User;
  datasets: Dataset[];
  dataset: Dataset | null;
  transactions: Tx[];
  cases: CaseFile[];
  audit: { action: string; actor: string; at: string }[];
  experiments: Experiment[];
};
export type Experiment = {
  name?: string;
  model?: string;
  metrics?: Record<string, unknown>;
  [key: string]: unknown;
};
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch("/api" + path, {
    credentials: "same-origin",
    cache: "no-store",
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (
    response.status === 401 &&
    path !== "/login" &&
    path !== "/session" &&
    path !== "/account/password"
  ) {
    window.dispatchEvent(new Event("fraudnet:expired"));
  }
  if (!response.headers.get("Content-Type")?.includes("application/json"))
    throw new Error("The workspace service is unavailable. Please try again.");
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || data.detail || "Request failed.");
  return data as T;
}
export function compact(n: number) {
  return Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
}
export function score(n: number | null) {
  return n == null ? "Unscored" : n.toFixed(3);
}
