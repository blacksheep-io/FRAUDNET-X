import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import "./network.css";

export interface NetworkTransaction {
  id: string;
  source: string | null;
  target: string | null;
  amount: number;
  time: number;
  risk: number | null;
  type?: string;
}

interface NetworkProps {
  transactions: NetworkTransaction[];
  onOpenCase: (transactionId: string) => void;
  datasetName?: string;
  initialAccount?: string;
}
type Transfer = NetworkTransaction & { source: string; target: string };
type Account = {
  id: string;
  incoming: number;
  outgoing: number;
  sent: number;
  received: number;
  peers: Set<string>;
  next: Set<string>;
  peak: number | null;
};
type Link = { source: string; target: string; count: number; amount: number };
type Point = { x: number; y: number };
type Mode = "map" | "neighbors" | "path";
const WIDTH = 780,
  HEIGHT = 450,
  MAX_NODES = 50,
  MAX_LINKS = 140;
const identityTransform = { x: 0, y: 0, k: 1 };
const compactNumber = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const preciseNumber = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const shortId = (id: string) =>
  id.length > 15 ? id.slice(0, 7) + "…" + id.slice(-5) : id;
const degree = (node: Account) => node.incoming + node.outgoing;
function isTransfer(t: NetworkTransaction): t is Transfer {
  return (
    !!t.source &&
    !!t.target &&
    Number.isFinite(t.amount) &&
    Number.isFinite(t.time)
  );
}
function buildGraph(transfers: Transfer[]) {
  const accounts = new Map<string, Account>(),
    pairs = new Map<string, Link>();
  function account(id: string) {
    let node = accounts.get(id);
    if (!node) {
      node = {
        id,
        incoming: 0,
        outgoing: 0,
        sent: 0,
        received: 0,
        peak: null,
        peers: new Set(),
        next: new Set(),
      };
      accounts.set(id, node);
    }
    return node;
  }
  for (const t of transfers) {
    const from = account(t.source),
      to = account(t.target);
    from.outgoing++;
    to.incoming++;
    from.sent += t.amount;
    to.received += t.amount;
    if (from.id !== to.id) {
      from.peers.add(to.id);
      to.peers.add(from.id);
    }
    from.next.add(to.id);
    if (t.risk != null && Number.isFinite(t.risk)) {
      from.peak = Math.max(from.peak ?? 0, t.risk);
      to.peak = Math.max(to.peak ?? 0, t.risk);
    }
    const key = JSON.stringify([from.id, to.id]);
    const edge = pairs.get(key) ?? {
      source: from.id,
      target: to.id,
      amount: 0,
      count: 0,
    };
    edge.count++;
    edge.amount += t.amount;
    pairs.set(key, edge);
  }
  const ranked = [...accounts.values()].sort(
    (a, b) =>
      b.peers.size - a.peers.size ||
      degree(b) - degree(a) ||
      a.id.localeCompare(b.id),
  );
  const links = [...pairs.values()].sort(
    (a, b) => b.count - a.count || b.amount - a.amount,
  );
  return { accounts, ranked, links };
}

/** Shortest directed account path within the filtered observations. */
function findPath(accounts: Map<string, Account>, start: string, end: string) {
  if (!accounts.has(start) || !accounts.has(end)) return [];
  const previous = new Map<string, string | null>([[start, null]]),
    queue = [start];
  for (let i = 0; i < queue.length && !previous.has(end); i++) {
    for (const next of accounts.get(queue[i])!.next) {
      if (previous.has(next)) continue;
      previous.set(next, queue[i]);
      queue.push(next);
    }
  }
  if (!previous.has(end)) return [];
  const path: string[] = [];
  for (let id: string | null = end; id !== null; id = previous.get(id)!)
    path.push(id);
  return path.reverse();
}

function layout(nodes: Account[], edges: Link[]) {
  const count = nodes.length,
    points = new Map<string, Point>();
  if (!count) return points;
  const indices = new Map(nodes.map((n, i) => [n.id, i]));
  const links = edges
    .filter((e) => e.source !== e.target)
    .map((e) => [indices.get(e.source)!, indices.get(e.target)!, e.count]);
  // Weighted communities guide placement only. Risk comes from scored transactions.
  const adjacency = nodes.map(() => new Map<number, number>());
  for (const [a, b, weight] of links) {
    adjacency[a].set(b, (adjacency[a].get(b) ?? 0) + weight);
    adjacency[b].set(a, (adjacency[b].get(a) ?? 0) + weight);
  }
  const weights = adjacency.map((neighbors) => [...neighbors.values()].reduce((sum, w) => sum + w, 0));
  const volume = weights.reduce((sum, w) => sum + w, 0) || 1;
  const group = nodes.map((_, i) => i), groupWeight = [...weights];
  for (let pass = 0; pass < 15; pass++) {
    let moved = false;
    for (let i = 0; i < count; i++) {
      const prior = group[i], totals = new Map<number, number>([[prior, 0]]);
      groupWeight[prior] -= weights[i];
      for (const [other, weight] of adjacency[i]) {
        const neighbor = group[other];
        totals.set(neighbor, (totals.get(neighbor) ?? 0) + weight);
      }
      let best = prior;
      let bestGain = totals.get(prior)! - weights[i] * groupWeight[prior] / volume;
      for (const [candidate, total] of totals) {
        const gain = total - weights[i] * groupWeight[candidate] / volume;
        if (gain > bestGain + 1e-9) {
          bestGain = gain;
          best = candidate;
        }
      }
      group[i] = best;
      groupWeight[best] += weights[i];
      if (best !== prior) moved = true;
    }
    if (!moved) break;
  }
  const communities = [...new Set(group)];
  const anchors = group.map((id) => {
    const angle = (communities.indexOf(id) / communities.length) * Math.PI * 2 + Math.PI;
    if (communities.length === 1) return { x: WIDTH / 2, y: HEIGHT / 2 };
    return { x: WIDTH / 2 + 205 * Math.cos(angle), y: HEIGHT / 2 + 105 * Math.sin(angle) };
  });
  const pos = nodes.map((_, i) => ({
    x: anchors[i].x + 95 * Math.sqrt((i + 0.4) / count) * Math.cos(i * 2.39996),
    y: anchors[i].y + 76 * Math.sqrt((i + 0.4) / count) * Math.sin(i * 2.39996),
  }));
  const rest = Math.max(53, Math.min(130, 420 / Math.sqrt(count)));
  for (let iteration = 0; iteration < 150; iteration++) {
    const force = pos.map((p, i) => ({
      x: (anchors[i].x - p.x) * 0.052,
      y: (anchors[i].y - p.y) * 0.052,
    }));
    for (let a = 0; a < count; a++)
      for (let b = a + 1; b < count; b++) {
        const dx = pos[a].x - pos[b].x,
          dy = pos[a].y - pos[b].y;
        const d2 = Math.max(dx * dx + dy * dy, 0.2);
        const repulsion = 2150 / (d2 * Math.sqrt(d2));
        force[a].x += dx * repulsion;
        force[a].y += dy * repulsion;
        force[b].x -= dx * repulsion;
        force[b].y -= dy * repulsion;
      }
    for (const [a, b, weight] of links) {
      const dx = pos[b].x - pos[a].x,
        dy = pos[b].y - pos[a].y;
      const distance = Math.max(Math.hypot(dx, dy), 0.1);
      const stiffness = group[a] === group[b] ? Math.min(.05, .023 + .004 * weight) : .0035;
      const attraction = ((distance - rest) * stiffness) / distance;
      force[a].x += dx * attraction;
      force[a].y += dy * attraction;
      force[b].x -= dx * attraction;
      force[b].y -= dy * attraction;
    }
    const speed = 1.6 - iteration / 140;
    pos.forEach((p, i) => {
      p.x += Math.max(-7, Math.min(7, force[i].x)) * speed;
      p.y += Math.max(-7, Math.min(7, force[i].y)) * speed;
    });
  }
  // Reserve margins for labels and use the viewport for denser networks.
  const xs = pos.map((p) => p.x),
    ys = pos.map((p) => p.y);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const sx = (WIDTH - 145) / Math.max(1, x1 - x0);
  const sy = (HEIGHT - 100) / Math.max(1, y1 - y0);
  const smallScale = Math.min(sx, sy, 1.75);
  const scaleX = count >= 10 ? Math.min(sx, sy * 2.1) : smallScale;
  const scaleY = count >= 10 ? Math.min(sy, sx * 2.1) : smallScale;
  nodes.forEach((n, i) =>
    points.set(n.id, {
      x: WIDTH / 2 + (pos[i].x - (x0 + x1) / 2) * scaleX,
      y: HEIGHT / 2 + (pos[i].y - (y0 + y1) / 2) * scaleY,
    }),
  );
  return points;
}

const paths: Record<string, ReactNode> = {
  search: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="m15 15 5 5" />
    </>
  ),
  fit: <path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4" />,
  plus: <path d="M5 12h14m-7-7v14" />,
  minus: <path d="M5 12h14" />,
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20v-2c0-5 14-5 14 0v2" />
    </>
  ),
  branch: (
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <path d="m8.3 10.9 7.4-3.7m-7.4 6 7.4 3.7" />
    </>
  ),
  in: <path d="m17 6-10 11m0-7v7h7" />,
  out: <path d="M7 17 17 6m-7 0h7v7" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  chevron: <path d="m9 5 7 7-7 7" />,
  left: <path d="m15 5-7 7 7 7" />,
  folder: (
    <>
      <path d="M3 6h6l2 2h10v11H3z" />
      <path d="M12 10v6m-3-3h6" />
    </>
  ),
};
function Icon({ name, size = 17 }: { name: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}
function radius(n: Account) {
  return Math.min(16, 6.2 + Math.sqrt(n.peers.size) * 1.6);
}

export function Network({
  transactions,
  onOpenCase,
  datasetName,
  initialAccount,
}: NetworkProps) {
  const [windowHours, setWindowHours] = useState(0),
    [mode, setMode] = useState<Mode>("map");
  const [picked, setPicked] = useState(initialAccount ?? ""),
    [destination, setDestination] = useState("");
  const [query, setQuery] = useState(""),
    [searchOpen, setSearchOpen] = useState(false);
  const [page, setPage] = useState(0),
    [detailId, setDetailId] = useState("");
  const [transform, setTransform] = useState(identityTransform);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: number; point: Point; original: Point } | null>(
    null,
  );
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  useEffect(() => {
    setPicked(initialAccount ?? "");
    setDestination("");
    setDetailId("");
    setPage(0);
    setQuery("");
    setTransform(identityTransform);
    setMode("map");
    setWindowHours(0);
  }, [initialAccount, datasetName]);
  const rows = useMemo(() => transactions.filter(isTransfer), [transactions]);
  const transfers = useMemo(() => {
    if (!windowHours) return rows;
    const latest = rows.reduce((max, t) => Math.max(max, t.time), -Infinity);
    return rows.filter((t) => t.time > latest - windowHours);
  }, [rows, windowHours]);
  const graph = useMemo(() => buildGraph(transfers), [transfers]);
  const active = graph.accounts.get(picked) ?? graph.ranked[0];
  const start = active?.id ?? "";
  const path = useMemo(
    () =>
      mode === "path" && destination
        ? findPath(graph.accounts, start, destination)
        : [],
    [graph, start, destination, mode],
  );
  const pathSet = useMemo(() => new Set(path), [path]);
  const visible = useMemo(() => {
    const candidates =
      mode === "neighbors" && active
        ? graph.ranked.filter(
            (n) => n.id === active.id || active.peers.has(n.id),
          )
        : graph.ranked;
    const chosen = new Set<string>([start]);
    if (mode === "path") {
      if (destination) chosen.add(destination);
      for (const id of path.slice(0, MAX_NODES - 2)) chosen.add(id);
    }
    for (const n of candidates) {
      if (chosen.size >= MAX_NODES) break;
      chosen.add(n.id);
    }
    const nodes = graph.ranked.filter((n) => chosen.has(n.id));
    const steps = new Set(
      path.slice(1).map((id, i) => JSON.stringify([path[i], id])),
    );
    const allLinks = graph.links.filter(
      (e) => chosen.has(e.source) && chosen.has(e.target),
    );
    const priority = (e: Link) =>
      steps.has(JSON.stringify([e.source, e.target]))
        ? 2
        : e.source === start || e.target === start
          ? 1
          : 0;
    const links = allLinks
      .slice()
      .sort((a, b) => priority(b) - priority(a))
      .slice(0, MAX_LINKS);
    return { nodes, links, steps, eligibleLinks: allLinks.length };
  }, [graph, start, active, destination, path, mode]);
  const coords = useMemo(() => layout(visible.nodes, visible.links), [visible]);
  const ledger = useMemo(
    () =>
      transfers
        .filter((t) => t.source === start || t.target === start)
        .sort((a, b) => b.time - a.time || a.id.localeCompare(b.id)),
    [transfers, start],
  );
  const selectedTransfer = ledger.find((t) => t.id === detailId);
  const totalPages = Math.max(1, Math.ceil(ledger.length / 5));
  const currentPage = Math.min(page, totalPages - 1);
  const shown = ledger.slice(currentPage * 5, currentPage * 5 + 5);
  const matches = useMemo(
    () =>
      graph.ranked
        .filter((n) => n.id.toLowerCase().includes(query.trim().toLowerCase()))
        .slice(0, 6),
    [graph, query],
  );
  function choose(id: string) {
    if (mode === "path" && id !== start) setDestination(id);
    else {
      setPicked(id);
      setDestination("");
      setDetailId("");
      setPage(0);
    }
    setSearchOpen(false);
    setQuery("");
  }
  function changeMode(next: Mode) {
    setMode(next);
    setDestination("");
    setQuery("");
    setTransform(identityTransform);
  }
  function zoom(factor: number) {
    setTransform((old) => {
      const k = Math.min(3.5, Math.max(0.45, old.k * factor)),
        ratio = k / old.k;
      return {
        k,
        x: WIDTH / 2 + (old.x - WIDTH / 2) * ratio,
        y: HEIGHT / 2 + (old.y - HEIGHT / 2) * ratio,
      };
    });
  }
  function worldPoint(event: PointerEvent<SVGSVGElement>) {
    const matrix = svg.current?.getScreenCTM();
    return matrix
      ? new DOMPoint(event.clientX, event.clientY).matrixTransform(
          matrix.inverse(),
        )
      : null;
  }
  function startDrag(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0 || (e.target as Element).closest("[data-node]")) return;
    const point = worldPoint(e);
    if (!point) return;
    drag.current = { id: e.pointerId, point, original: transform };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function dragTo(e: PointerEvent<SVGSVGElement>) {
    const session = drag.current;
    if (!session || session.id !== e.pointerId) return;
    const p = worldPoint(e);
    if (p)
      setTransform((old) => ({
        ...old,
        x: session.original.x + p.x - session.point.x,
        y: session.original.y + p.y - session.point.y,
      }));
  }
  function keys(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === "Home") setTransform(identityTransform);
    else if (e.key === "+" || e.key === "=") zoom(1.25);
    else if (e.key === "-") zoom(0.8);
    else if (e.key.startsWith("Arrow")) {
      const dx = e.key === "ArrowLeft" ? 28 : e.key === "ArrowRight" ? -28 : 0;
      const dy = e.key === "ArrowUp" ? 28 : e.key === "ArrowDown" ? -28 : 0;
      setTransform((old) => ({ ...old, x: old.x + dx, y: old.y + dy }));
    } else return;
    e.preventDefault();
  }
  const labelIds = useMemo(() => {
    const keep = new Set<string>(),
      boxes: { x: number; y: number; w: number }[] = [];
    const ranked = [...visible.nodes].sort(
      (a, b) =>
        Number(b.id === start) - Number(a.id === start) ||
        Number(pathSet.has(b.id)) - Number(pathSet.has(a.id)),
    );
    for (const n of ranked) {
      const pt = coords.get(n.id)!;
      const box = {
        x: pt.x,
        y: pt.y + radius(n) + 13,
        w: shortId(n.id).length * 6.2 + 5,
      };
      if (
        boxes.some(
          (other) =>
            Math.abs(other.x - box.x) < (other.w + box.w) / 2 &&
            Math.abs(other.y - box.y) < 15,
        )
      )
        continue;
      if (
        visible.nodes.some(
          (other) =>
            other.id !== n.id &&
            Math.abs(coords.get(other.id)!.x - box.x) < box.w / 2 &&
            Math.abs(coords.get(other.id)!.y - box.y) < radius(other) + 4,
        )
      )
        continue;
      keep.add(n.id);
      boxes.push(box);
      if (keep.size >= 16) break;
    }
    return keep;
  }, [visible, coords, start, pathSet]);

  return (
    <section className="fnx-network" aria-label="Financial network explorer">
      <div className="nx-main">
        <div className="nx-heading">
          <div className="nx-title">
            <Icon name="branch" size={20} />
            <h2>Account relationships</h2>
          </div>
          <label className="nx-time">
            <Icon name="clock" size={14} />
            <select
              aria-label="Transfer time window"
              value={windowHours}
              onChange={(e) => {
                setWindowHours(Number(e.target.value));
                setDestination("");
                setDetailId("");
                setPage(0);
                setTransform(identityTransform);
              }}
            >
              <option value={0}>All history</option>
              <option value={24}>Last 24 hours</option>
              <option value={6}>Last 6 hours</option>
              <option value={1}>Last hour</option>
            </select>
          </label>
        </div>
        <div className="nx-tools">
          <div className="nx-modes" role="group" aria-label="Graph view">
            {(
              [
                ["map", "Network"],
                ["neighbors", "1 hop"],
                ["path", "Trace path"],
              ] as const
            ).map(([value, title]) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => changeMode(value)}
              >
                {title}
              </button>
            ))}
          </div>
          <div
            className="nx-query"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget))
                setSearchOpen(false);
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (matches[0]) {
                  choose(matches[0].id);
                  setTransform(identityTransform);
                }
              }}
            >
              <Icon name="search" size={15} />
              <input
                aria-label={
                  mode === "path"
                    ? "Search destination account"
                    : "Search accounts"
                }
                placeholder={
                  mode === "path" ? "Find destination…" : "Find account…"
                }
                value={query}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setSearchOpen(false);
                }}
              />
            </form>
            {searchOpen && query.trim() && (
              <div className="nx-results">
                {matches.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      choose(n.id);
                      setTransform(identityTransform);
                    }}
                  >
                    <span>{n.id}</span>
                    <small>{n.peers.size} peers</small>
                  </button>
                ))}
                {!matches.length && <p>No matching accounts</p>}
              </div>
            )}
          </div>
        </div>
        <div className="nx-map">
          {active ? (
            <svg
              ref={svg}
              className="nx-map-svg"
              role="group"
              aria-label="Directed transfer graph. Select an account to inspect it. Use arrow keys to pan and plus or minus to zoom."
              tabIndex={0}
              viewBox={"0 0 " + WIDTH + " " + HEIGHT}
              onPointerDown={startDrag}
              onPointerMove={dragTo}
              onPointerUp={() => {
                drag.current = null;
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
              onPointerCancel={() => {
                drag.current = null;
              }}
              onKeyDown={keys}
            >
              <defs>
                {["normal", "active", "path"].map((state) => (
                  <marker
                    key={state}
                    id={uid + state}
                    viewBox="0 0 8 8"
                    refX="6.5"
                    refY="4"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto"
                  >
                    <path
                      d="M0 1 7 4 0 7Z"
                      fill={
                        state === "normal"
                          ? "#617b91"
                          : state === "path"
                            ? "#edbc68"
                            : "#65c6bd"
                      }
                    />
                  </marker>
                ))}
              </defs>
              <g
                transform={
                  "translate(" +
                  transform.x +
                  " " +
                  transform.y +
                  ") scale(" +
                  transform.k +
                  ")"
                }
              >
                {visible.links.map((edge) => {
                  const a = coords.get(edge.source)!,
                    b = coords.get(edge.target)!,
                    key = JSON.stringify([edge.source, edge.target]);
                  const focus = edge.source === start || edge.target === start,
                    onPath = visible.steps.has(key);
                  const state = onPath ? "path" : focus ? "active" : "normal";
                  const dx = b.x - a.x,
                    dy = b.y - a.y,
                    d = Math.max(1, Math.hypot(dx, dy));
                  const startR = radius(graph.accounts.get(edge.source)!) + 2,
                    endR = radius(graph.accounts.get(edge.target)!) + 4;
                  const curve =
                    edge.source === edge.target
                      ? "M " +
                        (a.x - 3) +
                        " " +
                        (a.y - startR) +
                        " c -34 -35 36 -35 8 -1"
                      : "M " +
                        (a.x + (dx / d) * startR) +
                        " " +
                        (a.y + (dy / d) * startR) +
                        " Q " +
                        ((a.x + b.x) / 2 - (dy / d) * 9) +
                        " " +
                        ((a.y + b.y) / 2 + (dx / d) * 9) +
                        " " +
                        (b.x - (dx / d) * endR) +
                        " " +
                        (b.y - (dy / d) * endR);
                  return (
                    <path
                      key={key}
                      className={"nx-edge nx-edge-" + state}
                      d={curve}
                      markerEnd={"url(#" + uid + state + ")"}
                    >
                      <title>
                        {edge.source} → {edge.target} · {edge.count} transfers
                      </title>
                    </path>
                  );
                })}
                {visible.nodes.map((node) => {
                  const pt = coords.get(node.id)!,
                    isActive = node.id === start,
                    isPath = pathSet.has(node.id) && !isActive;
                  const high = (node.peak ?? 0) >= 0.8,
                    r = radius(node);
                  const labels = isActive || labelIds.has(node.id);
                  return (
                    <g
                      key={node.id}
                      className={
                        "nx-node" +
                        (isActive ? " is-selected" : "") +
                        (isPath ? " is-path" : "") +
                        (high ? " is-high" : "")
                      }
                      transform={"translate(" + pt.x + " " + pt.y + ")"}
                      role="button"
                      tabIndex={0}
                      data-node={node.id}
                      aria-label={"Inspect account " + node.id}
                      onClick={() => choose(node.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          e.stopPropagation();
                          choose(node.id);
                        }
                      }}
                    >
                      <title>
                        {node.id} · {node.peers.size} counterparties
                      </title>
                      <circle className="nx-hit" r={Math.max(16, r + 5)} />
                      {isActive && (
                        <>
                          <circle className="nx-halo" r={r + 9} />
                          <circle className="nx-ring" r={r + 4} />
                        </>
                      )}
                      <circle className="nx-dot" r={r} />
                      {node.peers.size > 2 || isActive ? (
                        <g
                          className="nx-user-glyph"
                          transform={"scale(" + Math.min(0.81, r / 17) + ")"}
                        >
                          <circle cy="-4" r="3" />
                          <path d="M-6 6v-1c0-5.5 12-5.5 12 0v1z" />
                        </g>
                      ) : (
                        <circle className="nx-innerdot" r="2" />
                      )}
                      {labels && (
                        <text textAnchor="middle" y={r + (isActive ? 21 : 15)}>
                          {shortId(node.id)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
          ) : (
            <div className="nx-empty">
              <Icon name="branch" size={32} />
              <strong>No account relationships</strong>
              <p>
                Choose a dataset with source and destination account identifiers
                to explore transfers.
              </p>
            </div>
          )}
          {active && (
            <div className="nx-zoom">
              <button
                aria-label="Zoom in"
                onClick={() => zoom(1.25)}
                disabled={transform.k >= 3.5}
              >
                <Icon name="plus" />
              </button>
              <button
                aria-label="Zoom out"
                onClick={() => zoom(0.8)}
                disabled={transform.k <= 0.45}
              >
                <Icon name="minus" />
              </button>
              <button
                aria-label="Fit graph"
                onClick={() => setTransform(identityTransform)}
              >
                <Icon name="fit" />
              </button>
            </div>
          )}
        </div>
        <div className="nx-caption">
          <div>
            <span className="nx-key ordinary" />
            Account
            <span title="Highest scored transfer touching this account in the selected window">
              <span className="nx-key high" />
              Peak score ≥ 0.80
            </span>
            <span className="nx-key selected" />
            Selected
          </div>
          <span>
            {visible.nodes.length}
            {visible.nodes.length < graph.accounts.size
              ? " / " + graph.accounts.size
              : ""}{" "}
            nodes
            {" · "}
            {visible.links.length}
            {visible.links.length < visible.eligibleLinks
              ? " / " + visible.eligibleLinks
              : ""}{" "}
            links
          </span>
        </div>
      </div>
      <aside className="nx-inspector" aria-label="Selected account evidence">
        <div className="nx-inspector-head">
          <span className="nx-title">
            <Icon name="user" size={17} />
            Entity inspector
          </span>
        </div>
        {active ? (
          <>
            <div className="nx-identity">
              <small>ACCOUNT</small>
              <h3 title={active.id}>{active.id}</h3>
              <span>
                {active.peers.size} counterparties · {ledger.length} transfers
              </span>
            </div>
            <div className="nx-stats">
              <div>
                <small>
                  <Icon name="in" size={14} />
                  Received
                </small>
                <strong title={preciseNumber.format(active.received)}>
                  {compactNumber.format(active.received)}
                </strong>
              </div>
              <div>
                <small>
                  <Icon name="out" size={14} />
                  Sent
                </small>
                <strong title={preciseNumber.format(active.sent)}>
                  {compactNumber.format(active.sent)}
                </strong>
              </div>
            </div>
            {mode === "path" && (
              <div className="nx-path" aria-live="polite">
                <h4>Directed path</h4>
                {destination ? (
                  path.length ? (
                    <>
                      <p>
                        {path.length - 1}{" "}
                        {path.length === 2 ? "transfer link" : "transfer links"}
                      </p>
                      <ol>
                        {path.map((id) => (
                          <li key={id}>{id}</li>
                        ))}
                      </ol>
                      <small>
                        Connections within the selected time window. Transfer
                        order may vary.
                      </small>
                    </>
                  ) : (
                    <p>
                      No directed path from {shortId(start)} to{" "}
                      {shortId(destination)} in this window.
                    </p>
                  )
                ) : (
                  <p>
                    Select or search for a second account to trace from{" "}
                    {shortId(start)}.
                  </p>
                )}
              </div>
            )}
            {selectedTransfer ? (
              <div className="nx-detail">
                <button className="nx-back" onClick={() => setDetailId("")}>
                  <Icon name="left" size={13} />
                  Transfers
                </button>
                <h4>Transfer details</h4>
                <code>{selectedTransfer.id}</code>
                <dl>
                  {Object.entries({
                    From: selectedTransfer.source,
                    To: selectedTransfer.target,
                    Amount: preciseNumber.format(selectedTransfer.amount),
                    "Dataset hour": preciseNumber.format(selectedTransfer.time),
                    Type: selectedTransfer.type ?? "Transfer",
                    "Model score":
                      selectedTransfer.risk == null
                        ? "Unscored"
                        : selectedTransfer.risk.toFixed(3),
                  }).map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
                <button
                  className="nx-case"
                  onClick={() => onOpenCase(selectedTransfer.id)}
                >
                  <Icon name="folder" />
                  Open investigation
                </button>
              </div>
            ) : (
              <div className="nx-ledger">
                <h4>
                  Recent transfers <small>{ledger.length}</small>
                </h4>
                {shown.map((t) => {
                  const incoming = t.target === start;
                  return (
                    <button
                      type="button"
                      key={t.id}
                      className="nx-tx"
                      aria-label={"Inspect transfer " + t.id}
                      onClick={() => setDetailId(t.id)}
                    >
                      <span
                        className={
                          "nx-direction " + (incoming ? "incoming" : "outgoing")
                        }
                      >
                        <Icon name={incoming ? "in" : "out"} size={16} />
                      </span>
                      <span className="nx-tx-peer">
                        <b>{shortId(incoming ? t.source : t.target)}</b>
                        <small>Hour {preciseNumber.format(t.time)}</small>
                      </span>
                      <span className="nx-tx-amount">
                        {compactNumber.format(t.amount)}
                      </span>
                      <Icon name="chevron" size={12} />
                    </button>
                  );
                })}
                {totalPages > 1 && (
                  <div className="nx-pager">
                    <button
                      aria-label="Previous transfers"
                      disabled={!currentPage}
                      onClick={() => setPage(currentPage - 1)}
                    >
                      <Icon name="left" size={14} />
                    </button>
                    <span>
                      {currentPage + 1} / {totalPages}
                    </span>
                    <button
                      aria-label="Next transfers"
                      disabled={currentPage >= totalPages - 1}
                      onClick={() => setPage(currentPage + 1)}
                    >
                      <Icon name="chevron" size={14} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <p className="nx-no-selection">
            Account evidence appears here when a transfer graph is available.
          </p>
        )}
      </aside>
    </section>
  );
}

export default Network;
