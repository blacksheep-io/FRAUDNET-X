// Keep investigation traffic on the app origin and credentials out of the static build.
const methods = {
  GET: /^(session|workspace|team|admin\/users|cases\/\d{1,18}\/report)$/,
  POST: /^(login|logout|demo-session|datasets(?:\/demo|\/\d{1,18}\/analyze)?|cases(?:\/\d{1,18}\/(?:notes|status|assignment))?|account\/password|admin\/users(?:\/\d{1,18}\/reset)?)$/,
};
const cookieName = "__Host-fraudnet_session";

export default async function relay(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  const fail = (status, error) => res.status(status).json({error});
  const route = req.query?.__route;
  if (typeof route !== "string" || !methods[req.method]?.test(route)) {
    return fail(404, "Unknown API route.");
  }
  const post = req.method === "POST";
  if (post && req.headers.origin !== "https://" + req.headers.host) {
    return fail(403, "Open this action from the investigation workspace.");
  }
  const params = new URLSearchParams();
  if (req.query.dataset_id !== undefined) {
    if (route !== "workspace" || typeof req.query.dataset_id !== "string" ||
        !/^\d{1,18}$/.test(req.query.dataset_id)) return fail(400, "Invalid dataset identifier.");
    params.set("dataset_id", req.query.dataset_id);
  }
  const headers = new Headers({accept: "application/json, text/plain"});
  const session = (req.headers.cookie || "").split(/;\s*/).find(c => c.startsWith(cookieName + "="));
  if (session && /^__Host-fraudnet_session=[A-Za-z0-9_-]+$/.test(session)) headers.set("cookie", session);
  if (post) {
    if (req.headers.origin) headers.set("origin", req.headers.origin);
    if (req.headers["content-type"]?.split(";")[0] !== "application/json") return fail(415, "Expected JSON.");
    headers.set("content-type", "application/json");
  }
  let upstream;
  try {
    upstream = new URL(process.env.FRAUDNET_API_ORIGIN);
    if (upstream.protocol !== "https:" || upstream.username || upstream.password ||
        upstream.pathname !== "/" || upstream.search || upstream.hash) throw new Error();
  } catch {
    return fail(503, "The investigation service is awaiting configuration.");
  }
  upstream.pathname = "/api/" + route;
  upstream.search = params.toString();
  try {
    const body = post ? (typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {})) : undefined;
    if (body && Buffer.byteLength(body) > 4_000_000) return fail(413, "JSON payload exceeds the 4 MB hosted limit.");
    const response = await fetch(upstream, {method:req.method, headers, body, redirect:"manual",
      signal:AbortSignal.timeout(110_000)});
    if (response.status >= 300 && response.status < 400) return fail(502, "Unexpected response from investigation service.");
    const type = response.headers.get("content-type") || "";
    if (!/^(application\/json|text\/plain)\b/.test(type)) return fail(502, "Investigation service is unavailable. Try again shortly.");
    res.setHeader("Content-Type", type);
    const cookie = response.headers.get("set-cookie");
    if (cookie?.startsWith(cookieName + "=")) res.setHeader("Set-Cookie", cookie);
    if (/^cases\/\d+\/report$/.test(route) && response.ok)
      res.setHeader("Content-Disposition", 'attachment; filename="fraudnet-case-' + route.split("/")[1] + '.txt"');
    return res.status(response.status).send(Buffer.from(await response.arrayBuffer()));
  } catch {
    return fail(502, "Investigation service is unavailable. Try again shortly.");
  }
}
