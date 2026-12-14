import { describe, expect, it } from 'vitest';
import {
  BLOB_AGENT_IDS,
  FALLBACK_AGENT,
  blobAgentForSkill,
  resolveBlobAgent,
  spriteUrl,
} from '../blobs/agents';
import { BlobEngine, Spring, bend, bodyMap, fitBody, smoothNoise, type BodyPose } from '../blobs/engine';
import { backingSize, initialBlobState } from '../blobs/runtime';
import { blobAgentForTask, blobStateForReply, blobStateForRun, blobStateForTask } from '../blobs/tasks';

/** A repeatable stand-in for Math.random. */
function seeded(seed = 1) {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

describe('Spring', () => {
  it('takes one semi-implicit Euler step towards its target', () => {
    const spring = new Spring(0, 40, 11);
    spring.t = 1;
    // a = 40·(1 − 0) − 11·0 = 40; vel = 40·0.01 = 0.4; v = 0.4·0.01
    expect(spring.step(0.01)).toBeCloseTo(0.004, 10);
    expect(spring.vel).toBeCloseTo(0.4, 10);
  });

  it('settles on its target', () => {
    const spring = new Spring(0, 30, 9);
    spring.t = 0.75;
    for (let i = 0; i < 600; i++) spring.step(1 / 60);
    expect(spring.v).toBeCloseTo(0.75, 4);
  });

  it('stays put at rest', () => {
    const spring = new Spring(0.5);
    expect(spring.step(0.016)).toBe(0.5);
  });
});

describe('smoothNoise', () => {
  it('stays within ±1 and depends only on its inputs', () => {
    for (let t = 0; t < 50; t += 0.37) {
      const n = smoothNoise(t, 12.3);
      expect(Math.abs(n)).toBeLessThanOrEqual(1);
      expect(smoothNoise(t, 12.3)).toBe(n);
    }
  });
});

describe('body mapping', () => {
  const rest: BodyPose = { cx: 100, base: 176, bw: 120, bh: 140, sx: 1, sy: 1, sq: 0, sway: 0, nod: 0, lift: 0, jelly: () => 0 };

  it('fits the body in the canvas and stands it on a baseline', () => {
    const fit = fitBody(200, 200, 558, 640);
    expect(fit.base).toBe(176);
    expect(fit.cx).toBe(100);
    // Height-limited: 74 % of the canvas.
    expect(fit.bh).toBeCloseTo(148, 6);
    expect(fit.bw / fit.bh).toBeCloseTo(558 / 640, 6);
  });

  it('maps the picture onto the body at rest', () => {
    const map = bodyMap(rest);
    expect(map(0.5, 1)).toEqual([100, 176]); // the middle of the base
    expect(map(0, 0)).toEqual([40, 36]); // the top-left corner
    expect(map(1, 0.5)).toEqual([160, 106]);
  });

  it('sways the top and keeps the base on the ground', () => {
    const map = bodyMap({ ...rest, sway: 0.1 });
    expect(map(0.5, 1)[0]).toBe(100);
    expect(map(0.5, 0)[0]).toBeCloseTo(100 + 0.1 * 120, 6);
    expect(bend(1)).toBe(0);
    expect(bend(0)).toBe(1);
  });

  it('lifts the whole body on a hop', () => {
    const map = bodyMap({ ...rest, lift: 10 });
    expect(map(0.5, 1)[1]).toBe(166);
  });

  it('places the face where it was measured', () => {
    const nova = resolveBlobAgent('nova');
    const map = bodyMap(rest);
    const [x, y] = map(nova.face.eyes[0].cx, nova.face.eyes[0].cy);
    expect(x).toBeCloseTo(40 + 0.3626 * 120, 6);
    expect(y).toBeCloseTo(36 + 0.266 * 140, 6);
  });
});

describe('BlobEngine', () => {
  const run = (engine: BlobEngine, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) engine.update(1 / 60);
  };

  it('is deterministic for a given random source', () => {
    const a = new BlobEngine(resolveBlobAgent('calendar'), { random: seeded(7) });
    const b = new BlobEngine(resolveBlobAgent('calendar'), { random: seeded(7) });
    run(a, 12);
    run(b, 12);
    expect(a.hopY).toBe(b.hopY);
    expect(a.blink).toBe(b.blink);
    expect(a.seed).toBe(b.seed);
  });

  it('hops when it is happy, and not when calm', () => {
    const lively = new BlobEngine(resolveBlobAgent('research'), { random: seeded(3) });
    lively.setState('happy');
    let peak = 0;
    for (let i = 0; i < 60; i++) {
      lively.update(1 / 60);
      peak = Math.max(peak, lively.hopY);
    }
    expect(peak).toBeGreaterThan(0.02);

    const calm = new BlobEngine(resolveBlobAgent('research'), { random: seeded(3) });
    calm.calm = true;
    calm.setState('happy');
    for (let i = 0; i < 600; i++) {
      calm.update(1 / 60);
      expect(calm.hopY).toBe(0);
    }
  });

  it('settles from a passing happy to idle', () => {
    const engine = new BlobEngine(resolveBlobAgent('mail'), { random: seeded(5) });
    engine.setState('happy', 2.5);
    run(engine, 2);
    expect(engine.state).toBe('happy');
    run(engine, 1);
    expect(engine.state).toBe('idle');
  });

  it('still blinks when calm', () => {
    const engine = new BlobEngine(resolveBlobAgent('advisor'), { random: seeded(11) });
    engine.calm = true;
    let blinked = false;
    for (let i = 0; i < 60 * 15; i++) {
      engine.update(1 / 60);
      if (engine.blink > 0.5) blinked = true;
    }
    expect(blinked).toBe(true);
  });
});

describe('the agent registry', () => {
  it('has a look for each of NOVA’s agents and the coordinator', () => {
    expect([...BLOB_AGENT_IDS].sort()).toEqual(['advisor', 'calendar', 'docs', 'github', 'mail', 'nova', 'research']);
    for (const id of BLOB_AGENT_IDS) {
      const agent = resolveBlobAgent(id);
      expect(agent.id).toBe(id);
      expect(agent.desaturate).toBeFalsy();
      expect(spriteUrl(agent)).toBe(`/agents/${id}.webp`);
    }
  });

  it('keeps each one’s quirks', () => {
    expect(resolveBlobAgent('mail').blush).toBe('#f3a0a4');
    expect(resolveBlobAgent('github').glasses).toBeDefined();
    expect(resolveBlobAgent('docs').work).toEqual({ glasses: true, desk: false, type: 0.2 });
    expect(resolveBlobAgent('advisor').temper.hop).toBe(0);
  });

  it('gives an unknown agent the neutral stand-in', () => {
    expect(resolveBlobAgent('weather')).toBe(FALLBACK_AGENT);
    expect(resolveBlobAgent('')).toBe(FALLBACK_AGENT);
    expect(FALLBACK_AGENT.desaturate).toBe(true);
    expect(FALLBACK_AGENT.sprite).toBe('nova');
  });

  it('finds the agent from a skill', () => {
    expect(blobAgentForSkill('calendar.create_event')).toBe('calendar');
    expect(blobAgentForSkill('web.search')).toBe('research');
    expect(blobAgentForSkill('documents.write')).toBe('docs');
    expect(blobAgentForSkill('advice')).toBe('advisor');
    expect(blobAgentForSkill('remote.thing')).toBe('agent');
  });

  it('prefers the agent a run names', () => {
    expect(blobAgentForTask('web.search', 'github')).toBe('github');
    expect(blobAgentForTask('web.search', 'someone-else')).toBe('research');
    expect(blobAgentForTask('web.search', null)).toBe('research');
  });
});

describe('blob states', () => {
  it('follow the task', () => {
    expect(blobStateForTask('pending')).toBe('idle');
    expect(blobStateForTask('working')).toBe('working');
    expect(blobStateForTask('completed')).toBe('happy');
    expect(blobStateForTask('failed')).toBe('thinking');
    expect(blobStateForTask('canceled')).toBe('idle');
    expect(blobStateForTask('skipped')).toBe('idle');
  });

  it('follow the run for the coordinator', () => {
    expect(blobStateForRun(true, false)).toBe('working');
    expect(blobStateForRun(false, true)).toBe('happy');
    expect(blobStateForRun(false, false)).toBe('thinking');
  });

  it('follow a reply on its way', () => {
    expect(blobStateForReply([])).toBe('thinking');
    expect(blobStateForReply([{ name: 'web_search', result: '' }])).toBe('working');
    expect(blobStateForReply([{ name: 'web_search', result: 'found it' }])).toBe('thinking');
    // A call that returned nothing has still finished.
    expect(blobStateForReply([{ name: 'remember', result: '', done: true }])).toBe('thinking');
  });

  it('do not celebrate what finished before the blob appeared', () => {
    expect(initialBlobState('happy', 2.5)).toBe('idle');
    expect(initialBlobState('happy')).toBe('happy');
    expect(initialBlobState('working', 2.5)).toBe('working');
  });
});

describe('backingSize', () => {
  it('caps the pixel ratio at 2', () => {
    expect(backingSize(56, 56, 3, 1)).toEqual({ width: 112, height: 112 });
    expect(backingSize(56, 56, 1, 1)).toEqual({ width: 56, height: 56 });
  });

  it('follows a zoom, within bounds', () => {
    expect(backingSize(56, 56, 2, 2)).toEqual({ width: 224, height: 224 });
    expect(backingSize(56, 56, 2, 10)).toEqual({ width: 336, height: 336 });
    expect(backingSize(400, 400, 2, 3).width).toBe(1200);
  });
});
