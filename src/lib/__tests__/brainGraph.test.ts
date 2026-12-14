import { describe, expect, it } from 'vitest';
import {
  MAX_TICKS,
  MAX_ZOOM,
  MIN_ZOOM,
  createSimulation,
  fitTransform,
  isSettled,
  layoutGraph,
  linkShape,
  nodeAt,
  nodeRadius,
  reheat,
  seededRandom,
  stepFor,
  stepSimulation,
  toWorld,
  zoomAround,
  type GraphInput,
} from '../brainGraph';

/** A hub linked to `n` leaves, plus one note linked to nothing. */
function star(n: number): GraphInput {
  const leaves = Array.from({ length: n }, (_, i) => ({ id: `leaf-${i}` }));
  return {
    nodes: [{ id: 'hub' }, ...leaves, { id: 'alone' }],
    edges: leaves.map((leaf) => ({ source: 'hub', target: leaf.id })),
  };
}

function randomGraph(n: number, seed = 3): GraphInput {
  const random = seededRandom(seed);
  const nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}` }));
  const edges = Array.from({ length: n * 2 }, () => ({
    source: `n${Math.floor(random() * n)}`,
    target: `n${Math.floor(random() * random() * n)}`,
  }));
  return { nodes, edges };
}

describe('seededRandom', () => {
  it('gives the same sequence for the same seed, within [0, 1)', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const values = Array.from({ length: 50 }, () => a());
    expect(values).toEqual(Array.from({ length: 50 }, () => b()));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(seededRandom(43)()).not.toBe(values[0]);
  });
});

describe('createSimulation', () => {
  it('counts links per node and sizes nodes by them', () => {
    const sim = createSimulation(star(5));
    const hub = sim.index.get('hub')!;
    const leaf = sim.index.get('leaf-0')!;
    const alone = sim.index.get('alone')!;
    expect(sim.degree[hub]).toBe(5);
    expect(sim.degree[leaf]).toBe(1);
    expect(sim.degree[alone]).toBe(0);
    expect(sim.radius[hub]).toBeGreaterThan(sim.radius[leaf]);
    expect(sim.radius[leaf]).toBeGreaterThan(sim.radius[alone]);
    expect(sim.neighbours[leaf]).toEqual([hub]);
  });

  it('drops links to missing notes, self-links and duplicates', () => {
    const sim = createSimulation({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'a' }],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'a' },
        { source: 'a', target: 'a' },
        { source: 'a', target: 'ghost' },
      ],
    });
    expect(sim.ids).toEqual(['a', 'b']);
    expect(Array.from(sim.links)).toEqual([0, 1]);
    expect(Array.from(sim.degree)).toEqual([1, 1]);
  });

  it('starts notes where a previous layout left them', () => {
    const sim = createSimulation(star(2), { initial: (id) => (id === 'hub' ? { x: 500, y: -20 } : undefined) });
    const hub = sim.index.get('hub')!;
    expect([sim.x[hub], sim.y[hub]]).toEqual([500, -20]);
  });

  it('copes with an empty graph', () => {
    const sim = createSimulation({ nodes: [], edges: [] });
    expect(isSettled(sim)).toBe(true);
    expect(stepSimulation(sim)).toBe(false);
  });
});

describe('nodeRadius', () => {
  it('grows with the number of links, up to a cap', () => {
    expect(nodeRadius(0)).toBe(4);
    expect(nodeRadius(9)).toBeGreaterThan(nodeRadius(1));
    expect(nodeRadius(10_000)).toBe(16);
  });
});

describe('layout', () => {
  it('is deterministic for the same input and seed', () => {
    const a = layoutGraph(randomGraph(60), { seed: 7 });
    const b = layoutGraph(randomGraph(60), { seed: 7 });
    expect(Array.from(a.x)).toEqual(Array.from(b.x));
    expect(Array.from(a.y)).toEqual(Array.from(b.y));
  });

  it('settles within the cap and then stops', () => {
    const sim = createSimulation(randomGraph(120));
    let steps = 0;
    while (stepSimulation(sim)) steps += 1;
    expect(steps).toBeLessThanOrEqual(MAX_TICKS);
    expect(isSettled(sim)).toBe(true);
    const before = Array.from(sim.x);
    expect(stepSimulation(sim)).toBe(false);
    expect(Array.from(sim.x)).toEqual(before);
  });

  it('keeps every position finite and no two notes on the same spot', () => {
    const sim = layoutGraph(randomGraph(200));
    const seen = new Set<string>();
    for (let i = 0; i < sim.x.length; i++) {
      expect(Number.isFinite(sim.x[i]) && Number.isFinite(sim.y[i])).toBe(true);
      seen.add(`${sim.x[i].toFixed(2)},${sim.y[i].toFixed(2)}`);
    }
    expect(seen.size).toBe(sim.x.length);
  });

  it('separates notes that start on top of each other', () => {
    const sim = layoutGraph(
      { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], edges: [] },
      { initial: () => ({ x: 0, y: 0 }) },
    );
    const d = (i: number, j: number) => Math.hypot(sim.x[i] - sim.x[j], sim.y[i] - sim.y[j]);
    expect(d(0, 1)).toBeGreaterThan(5);
    expect(d(1, 2)).toBeGreaterThan(5);
  });

  it('puts linked notes closer together than unlinked ones', () => {
    const sim = layoutGraph(star(8));
    const hub = sim.index.get('hub')!;
    const alone = sim.index.get('alone')!;
    const toHub = (i: number) => Math.hypot(sim.x[i] - sim.x[hub], sim.y[i] - sim.y[hub]);
    const leaves = sim.neighbours[hub].map(toHub);
    expect(Math.max(...leaves)).toBeLessThan(toHub(alone));
  });

  it('leaves a pinned note where it is', () => {
    const sim = createSimulation(star(4));
    const hub = sim.index.get('hub')!;
    sim.pinned = hub;
    sim.x[hub] = 300;
    sim.y[hub] = 300;
    for (let i = 0; i < 20; i++) stepSimulation(sim);
    expect([sim.x[hub], sim.y[hub]]).toEqual([300, 300]);
  });

  it('can be reheated after it has settled', () => {
    const sim = layoutGraph(star(4));
    expect(stepSimulation(sim)).toBe(false);
    reheat(sim);
    expect(isSettled(sim)).toBe(false);
    expect(stepSimulation(sim)).toBe(true);
  });

  it('lays out 1,000 notes within the cap', () => {
    const sim = createSimulation(randomGraph(1000));
    let steps = 0;
    while (stepSimulation(sim)) steps += 1;
    expect(steps).toBeLessThanOrEqual(MAX_TICKS);
    expect(Number.isFinite(sim.x[999])).toBe(true);
  });
});

describe('stepFor', () => {
  it('always takes one step and stops when the time is used up', () => {
    const sim = createSimulation(star(6));
    let clock = 0;
    const active = stepFor(sim, 5, () => (clock += 2));
    expect(active).toBe(true);
    expect(sim.ticks).toBeGreaterThanOrEqual(1);
    expect(sim.ticks).toBeLessThanOrEqual(3);
  });

  it('takes no more steps than it is allowed', () => {
    const sim = createSimulation(star(6));
    expect(stepFor(sim, Infinity, () => 0, 3)).toBe(true);
    expect(sim.ticks).toBe(3);
  });

  it('reports false once the layout has settled', () => {
    const sim = createSimulation(star(3));
    expect(stepFor(sim, Infinity, () => 0)).toBe(false);
    expect(isSettled(sim)).toBe(true);
  });
});

describe('view', () => {
  it('zooms around a point, keeping what is under it in place', () => {
    const before = { x: 40, y: -10, k: 1 };
    const after = zoomAround(before, 200, 120, 2);
    expect(after.k).toBe(2);
    expect(toWorld(after, 200, 120)).toEqual(toWorld(before, 200, 120));
  });

  it('keeps the zoom within its limits', () => {
    expect(zoomAround({ x: 0, y: 0, k: 1 }, 0, 0, 1000).k).toBe(MAX_ZOOM);
    expect(zoomAround({ x: 0, y: 0, k: 1 }, 0, 0, 0.0001).k).toBe(MIN_ZOOM);
  });

  it('fits every note inside the box', () => {
    const sim = layoutGraph(randomGraph(80));
    const t = fitTransform(sim, 400, 300, 20);
    for (let i = 0; i < sim.x.length; i++) {
      const sx = sim.x[i] * t.k + t.x;
      const sy = sim.y[i] * t.k + t.y;
      expect(sx).toBeGreaterThanOrEqual(19);
      expect(sx).toBeLessThanOrEqual(381);
      expect(sy).toBeGreaterThanOrEqual(19);
      expect(sy).toBeLessThanOrEqual(281);
    }
  });

  it('centres an empty graph', () => {
    expect(fitTransform(createSimulation({ nodes: [], edges: [] }), 400, 300)).toEqual({ x: 200, y: 150, k: 1 });
  });

  it('finds the note under a point, and nothing in empty space', () => {
    const sim = layoutGraph(star(5));
    const leaf = sim.index.get('leaf-2')!;
    expect(nodeAt(sim, sim.x[leaf] + 1, sim.y[leaf] - 1)).toBe(leaf);
    expect(nodeAt(sim, 9999, 9999)).toBe(-1);
    expect(nodeAt(sim, sim.x[leaf], sim.y[leaf], 0, (i) => i !== leaf)).toBe(-1);
    // Slack makes a small dot easier to hit.
    const justOutside = sim.x[leaf] + sim.radius[leaf] + 3;
    expect(nodeAt(sim, justOutside, sim.y[leaf])).toBe(-1);
    expect(nodeAt(sim, justOutside, sim.y[leaf], 5)).toBe(leaf);
  });
});

describe('notes hanging off one hub', () => {
  it('fill a disc around it instead of a ring', () => {
    const leaves = Array.from({ length: 22 }, (_, i) => `projects/p/documents/doc-${i}.md`);
    const graph = {
      nodes: [{ id: 'projects/p/project.md' }, ...leaves.map((id) => ({ id }))],
      edges: leaves.map((id) => ({ source: id, target: 'projects/p/project.md' })),
    };
    const sim = layoutGraph(graph);
    const hub = sim.index.get('projects/p/project.md')!;
    const d = leaves.map((id) => {
      const i = sim.index.get(id)!;
      return Math.hypot(sim.x[i] - sim.x[hub], sim.y[i] - sim.y[hub]);
    });
    const mean = d.reduce((a, b) => a + b, 0) / d.length;
    const spread = Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / d.length);
    // A ring has every note at the same distance (spread close to 0).
    expect(spread / mean).toBeGreaterThan(0.2);
  });

  it('keep ordinary links at the usual length', () => {
    expect(linkShape('a', 'b', 2, 3)).toEqual({ length: 46, strength: 1 });
    expect(linkShape('a', 'b', 1, 3)).toEqual({ length: 46, strength: 1 });
    const leaf = linkShape('doc', 'hub', 1, 20);
    expect(leaf.strength).toBe(0.5);
    expect(linkShape('doc', 'hub', 1, 20)).toEqual(leaf);
  });
});
