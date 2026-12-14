/**
 * Layout and geometry for the brain graph: a small force-directed simulation
 * and the view maths around it (zoom, fit, hit-testing).
 *
 * Everything here is plain data and pure arithmetic — no DOM, no React — so
 * the canvas can step it from an animation frame and tests can run it to the
 * end. The same input and seed always give the same layout.
 */

export interface GraphInput {
  nodes: { id: string }[];
  edges: { source: string; target: string }[];
}

export interface Point {
  x: number;
  y: number;
}

export interface Simulation {
  ids: string[];
  index: Map<string, number>;
  /** Positions and velocities, one entry per node, in world units. */
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  /** Number of links touching each node. */
  degree: Int32Array;
  /** Drawn radius of each node, from its degree. */
  radius: Float64Array;
  /** Flattened pairs of node indices: `[s0, t0, s1, t1, …]`. */
  links: Int32Array;
  /** Resting length of each link (one entry per pair in `links`). */
  linkLength: Float64Array;
  /** How firmly each link holds its length, before the degree scaling. */
  linkStrength: Float64Array;
  /** For each node, the indices of the nodes it is linked to. */
  neighbours: number[][];
  /** How much energy is left: forces scale with it, and it decays to zero. */
  alpha: number;
  /** Steps taken since the simulation was last (re)heated. */
  ticks: number;
  /** A node held in place (being dragged), or -1. */
  pinned: number;
}

/** A heat is never simulated for longer than this, whatever the graph. */
export const MAX_TICKS = 300;
const ALPHA_MIN = 0.001;
const ALPHA_DECAY = 1 - Math.pow(ALPHA_MIN, 1 / MAX_TICKS);
const VELOCITY_KEEP = 0.6;
const LINK_DISTANCE = 46;
const CHARGE = 70;
/** Beyond this distance two nodes stop pushing each other: it keeps far clusters from drifting apart for ever. */
const CHARGE_REACH = 420;
const GRAVITY = 0.06;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** A hub with at least this many single-link notes spreads them into a cloud. */
const HUB_DEGREE = 5;

/** A stable number in [0, 1) for a string (FNV-1a), so a link keeps its length across reloads. */
export function stableUnit(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 4294967296;
}

/**
 * Resting length and firmness of a link.
 *
 * Notes linked only to a hub (every document of a project hangs off the
 * project) would all settle at the same distance from it: a perfect ring.
 * Giving each one its own length, and a softer spring so the notes can push
 * each other about, fills a disc instead, as in Obsidian.
 */
export function linkShape(
  sourceId: string,
  targetId: string,
  sourceDegree: number,
  targetDegree: number,
): { length: number; strength: number } {
  const hub = Math.max(sourceDegree, targetDegree);
  if (Math.min(sourceDegree, targetDegree) !== 1 || hub < HUB_DEGREE) {
    return { length: LINK_DISTANCE, strength: 1 };
  }
  const leaf = sourceDegree === 1 ? sourceId : targetId;
  // sqrt: an even spread over the disc's area, not crowded at its centre.
  const spread = Math.sqrt(stableUnit(leaf));
  return { length: LINK_DISTANCE * (0.6 + spread * (0.6 + 0.35 * Math.sqrt(hub))), strength: 0.5 };
}

/** Small deterministic random generator (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Radius a node is drawn with: more links, bigger dot — gently, and capped. */
export function nodeRadius(degree: number): number {
  return Math.min(16, 4 + 2.2 * Math.sqrt(Math.max(0, degree)));
}

interface SimulationOptions {
  seed?: number;
  /** Where a node already was (a previous layout), so a filter change does not reshuffle it. */
  initial?: (id: string) => Point | undefined;
}

/**
 * Prepare a simulation. Edges that point at a missing node, self-links and
 * duplicates are dropped; nodes start on a sunflower spiral so nothing begins
 * on top of anything else.
 */
export function createSimulation(graph: GraphInput, options: SimulationOptions = {}): Simulation {
  const ids: string[] = [];
  const index = new Map<string, number>();
  for (const node of graph.nodes) {
    if (index.has(node.id)) continue;
    index.set(node.id, ids.length);
    ids.push(node.id);
  }
  const n = ids.length;

  const pairs: number[] = [];
  const seen = new Set<number>();
  const neighbours: number[][] = Array.from({ length: n }, () => []);
  const degree = new Int32Array(n);
  for (const edge of graph.edges) {
    const s = index.get(edge.source);
    const t = index.get(edge.target);
    if (s === undefined || t === undefined || s === t) continue;
    const key = s < t ? s * n + t : t * n + s;
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push(s, t);
    neighbours[s].push(t);
    neighbours[t].push(s);
    degree[s] += 1;
    degree[t] += 1;
  }

  const random = seededRandom(options.seed ?? 1);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const radius = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const known = options.initial?.(ids[i]);
    if (known && Number.isFinite(known.x) && Number.isFinite(known.y)) {
      x[i] = known.x;
      y[i] = known.y;
    } else {
      const r = 12 * Math.sqrt(i + 0.5);
      const angle = i * GOLDEN_ANGLE;
      x[i] = r * Math.cos(angle) + (random() - 0.5);
      y[i] = r * Math.sin(angle) + (random() - 0.5);
    }
    radius[i] = nodeRadius(degree[i]);
  }

  const linkLength = new Float64Array(pairs.length / 2);
  const linkStrength = new Float64Array(pairs.length / 2);
  for (let l = 0; l < pairs.length; l += 2) {
    const s = pairs[l];
    const t = pairs[l + 1];
    const shape = linkShape(ids[s], ids[t], degree[s], degree[t]);
    linkLength[l / 2] = shape.length;
    linkStrength[l / 2] = shape.strength;
  }

  return {
    ids,
    index,
    x,
    y,
    vx: new Float64Array(n),
    vy: new Float64Array(n),
    degree,
    radius,
    links: Int32Array.from(pairs),
    linkLength,
    linkStrength,
    neighbours,
    alpha: n > 0 ? 1 : 0,
    ticks: 0,
    pinned: -1,
  };
}

/** Whether there is nothing left to simulate. */
export function isSettled(sim: Simulation): boolean {
  return sim.alpha < ALPHA_MIN || sim.ticks >= MAX_TICKS;
}

/** Give the simulation some energy back, e.g. while a node is dragged. */
export function reheat(sim: Simulation, alpha = 0.3): void {
  if (sim.ids.length === 0) return;
  sim.alpha = Math.max(sim.alpha, alpha);
  sim.ticks = 0;
}

/** Advance one step. Returns false once the layout has settled. */
export function stepSimulation(sim: Simulation): boolean {
  if (isSettled(sim)) return false;
  const { x, y, vx, vy, degree, links, linkLength, linkStrength, pinned } = sim;
  const n = x.length;
  const alpha = sim.alpha;

  // Links pull their two ends towards a comfortable distance.
  for (let l = 0; l < links.length; l += 2) {
    const s = links[l];
    const t = links[l + 1];
    let dx = x[t] + vx[t] - x[s] - vx[s];
    let dy = y[t] + vy[t] - y[s] - vy[s];
    if (dx === 0 && dy === 0) {
      dx = 0.01;
      dy = 0.01;
    }
    const dist = Math.sqrt(dx * dx + dy * dy);
    const strength = linkStrength[l / 2] / Math.min(degree[s], degree[t]);
    const f = ((dist - linkLength[l / 2]) / dist) * alpha * strength;
    const bias = degree[s] / (degree[s] + degree[t]);
    vx[t] -= dx * f * bias;
    vy[t] -= dy * f * bias;
    vx[s] += dx * f * (1 - bias);
    vy[s] += dy * f * (1 - bias);
  }

  // Every node pushes the ones near it away.
  const reach2 = CHARGE_REACH * CHARGE_REACH;
  const push = CHARGE * alpha;
  for (let i = 0; i < n; i++) {
    const xi = x[i];
    const yi = y[i];
    let fx = 0;
    let fy = 0;
    for (let j = i + 1; j < n; j++) {
      let dx = x[j] - xi;
      let dy = y[j] - yi;
      let d2 = dx * dx + dy * dy;
      if (d2 > reach2) continue;
      if (d2 < 1) {
        // Two nodes on the same spot: nudge them apart in a fixed direction.
        if (d2 === 0) {
          dx = ((i + j) % 2 === 0 ? 0.1 : -0.1);
          dy = 0.1;
        }
        d2 = 1;
      }
      const f = push / d2;
      dx *= f;
      dy *= f;
      fx -= dx;
      fy -= dy;
      vx[j] += dx;
      vy[j] += dy;
    }
    vx[i] += fx;
    vy[i] += fy;
  }

  // A light pull to the centre keeps unlinked notes from wandering off.
  const pull = GRAVITY * alpha;
  for (let i = 0; i < n; i++) {
    vx[i] -= x[i] * pull;
    vy[i] -= y[i] * pull;
  }

  for (let i = 0; i < n; i++) {
    if (i === pinned) {
      vx[i] = 0;
      vy[i] = 0;
      continue;
    }
    vx[i] *= VELOCITY_KEEP;
    vy[i] *= VELOCITY_KEEP;
    x[i] += vx[i];
    y[i] += vy[i];
  }

  sim.alpha += -alpha * ALPHA_DECAY;
  sim.ticks += 1;
  return !isSettled(sim);
}

/**
 * Step for at most `budgetMs` and at most `maxSteps` (always at least once).
 * Returns false once the layout has settled — the caller stops asking for
 * frames then.
 */
export function stepFor(sim: Simulation, budgetMs: number, now: () => number, maxSteps = Infinity): boolean {
  const start = now();
  let active = stepSimulation(sim);
  let steps = 1;
  while (active && steps < maxSteps && now() - start < budgetMs) {
    active = stepSimulation(sim);
    steps += 1;
  }
  return active;
}

/** Run a graph to its settled layout in one go. For tests and small graphs. */
export function layoutGraph(graph: GraphInput, options: SimulationOptions = {}): Simulation {
  const sim = createSimulation(graph, options);
  while (stepSimulation(sim)) {
    /* until settled */
  }
  return sim;
}

/* ── View ─────────────────────────────────────────────────── */

/** screen = world × k + (x, y) */
export interface Transform {
  x: number;
  y: number;
  k: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 6;

/** Zoom by `factor`, keeping the world point under screen point (sx, sy) where it is. */
export function zoomAround(t: Transform, sx: number, sy: number, factor: number): Transform {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, t.k * factor));
  const ratio = k / t.k;
  return { k, x: sx - (sx - t.x) * ratio, y: sy - (sy - t.y) * ratio };
}

export function toWorld(t: Transform, sx: number, sy: number): Point {
  return { x: (sx - t.x) / t.k, y: (sy - t.y) / t.k };
}

/** The transform that shows every (visible) node inside a `width` × `height` box. */
export function fitTransform(
  sim: Simulation,
  width: number,
  height: number,
  padding = 32,
  visible?: (index: number) => boolean,
): Transform {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < sim.x.length; i++) {
    if (visible && !visible(i)) continue;
    const r = sim.radius[i];
    minX = Math.min(minX, sim.x[i] - r);
    maxX = Math.max(maxX, sim.x[i] + r);
    minY = Math.min(minY, sim.y[i] - r);
    maxY = Math.max(maxY, sim.y[i] + r);
  }
  if (minX === Infinity || width <= 0 || height <= 0) return { x: width / 2, y: height / 2, k: 1 };
  const w = Math.max(maxX - minX, 1);
  const h = Math.max(maxY - minY, 1);
  const k = Math.min(
    1.6,
    Math.max(MIN_ZOOM, Math.min((width - 2 * padding) / w, (height - 2 * padding) / h)),
  );
  return {
    k,
    x: width / 2 - ((minX + maxX) / 2) * k,
    y: height / 2 - ((minY + maxY) / 2) * k,
  };
}

/**
 * The node under a world point, or -1. `slack` widens every node a little (in
 * world units) so small dots are still easy to hit; the nearest centre wins.
 */
export function nodeAt(
  sim: Simulation,
  wx: number,
  wy: number,
  slack = 0,
  visible?: (index: number) => boolean,
): number {
  let best = -1;
  let bestD2 = Infinity;
  for (let i = 0; i < sim.x.length; i++) {
    if (visible && !visible(i)) continue;
    const dx = sim.x[i] - wx;
    const dy = sim.y[i] - wy;
    const d2 = dx * dx + dy * dy;
    const r = sim.radius[i] + slack;
    if (d2 <= r * r && d2 < bestD2) {
      best = i;
      bestD2 = d2;
    }
  }
  return best;
}
