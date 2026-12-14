import type { BlobLook, Face } from './engine';

/**
 * The agents' looks, keyed by the ids NOVA's agents have in the API
 * (`nova_a2a/agents`), plus `nova`, the coordinator. Face positions were
 * measured on each picture; the temperaments are the prototype's, unchanged.
 * Names and roles are not here: the UI around a blob says who it is.
 */

export const BLOB_AGENT_IDS = ['nova', 'research', 'advisor', 'mail', 'calendar', 'docs', 'github'] as const;
export type BlobAgentId = (typeof BLOB_AGENT_IDS)[number];

export interface BlobAgent extends BlobLook {
  /** A known id, or `agent` for the neutral stand-in. */
  id: BlobAgentId | 'agent';
  /** The body picture, `public/agents/<sprite>.webp`. */
  sprite: BlobAgentId;
  /** Drawn in greys: the stand-in for an agent NOVA has no picture of. */
  desaturate?: boolean;
}

const FACES: Record<BlobAgentId, Face> = {
  nova: { width: 558, height: 640, eyes: [{ cx: 0.3626, cy: 0.266, rx: 0.0493, ry: 0.0453 }, { cx: 0.6896, cy: 0.3046, rx: 0.0349, ry: 0.0391 }], mouth: { cx: 0.5295, cy: 0.3363, w: 0.1057, h: 0.0359 }, eyeColour: '#280d06', mouthColour: '#b9340c' },
  research: { width: 626, height: 640, eyes: [{ cx: 0.3304, cy: 0.4205, rx: 0.0391, ry: 0.0414 }, { cx: 0.6695, cy: 0.4199, rx: 0.0399, ry: 0.0414 }], mouth: { cx: 0.4986, cy: 0.4763, w: 0.1486, h: 0.0375 }, eyeColour: '#0b1112', mouthColour: '#07433c' },
  calendar: { width: 444, height: 640, eyes: [{ cx: 0.3124, cy: 0.434, rx: 0.0405, ry: 0.0312 }, { cx: 0.6503, cy: 0.393, rx: 0.0417, ry: 0.0312 }], mouth: { cx: 0.5167, cy: 0.465, w: 0.1306, h: 0.0469 }, eyeColour: '#220c0b', mouthColour: '#630c08' },
  docs: { width: 753, height: 640, eyes: [{ cx: 0.3267, cy: 0.4622, rx: 0.0365, ry: 0.0453 }, { cx: 0.6733, cy: 0.4615, rx: 0.0372, ry: 0.0453 }], mouth: { cx: 0.4991, cy: 0.5123, w: 0.1169, h: 0.0547 }, eyeColour: '#271428', mouthColour: '#5c2e61' },
  advisor: { width: 441, height: 640, eyes: [{ cx: 0.3377, cy: 0.2804, rx: 0.0465, ry: 0.0453 }, { cx: 0.6667, cy: 0.2814, rx: 0.0454, ry: 0.0469 }], mouth: { cx: 0.5054, cy: 0.3464, w: 0.1451, h: 0.0297 }, eyeColour: '#030c1a', mouthColour: '#0c365c' },
  mail: { width: 758, height: 640, eyes: [{ cx: 0.3181, cy: 0.5609, rx: 0.0561, ry: 0.0695 }, { cx: 0.6831, cy: 0.5593, rx: 0.0561, ry: 0.0703 }], mouth: { cx: 0.4986, cy: 0.6274, w: 0.1069, h: 0.0625 }, eyeColour: '#1e1813', mouthColour: '#8d4033' },
  github: { width: 623, height: 640, eyes: [{ cx: 0.3245, cy: 0.402, rx: 0.0441, ry: 0.0445 }, { cx: 0.6762, cy: 0.4011, rx: 0.0449, ry: 0.0445 }], mouth: { cx: 0.5072, cy: 0.5143, w: 0.1188, h: 0.0328 }, eyeColour: '#15140d', mouthColour: '#281b06' },
};

const AGENTS: Record<BlobAgentId, BlobAgent> = {
  // Self-assured: a steady stance, small and deliberate movements.
  nova: {
    id: 'nova',
    sprite: 'nova',
    face: FACES.nova,
    temper: { breath: 4.2, breathAmp: 0.018, sway: 0.025, swayPeriod: 7, jelly: 0.6, blinkEvery: 4.2, lookEvery: 3.2, gaze: 0.6, lean: 0.015, hop: 0.03, smile: 0.6 },
    work: { glasses: false, desk: true, type: 0.3 },
  },
  // Curious: looks around often and leans towards what interests it.
  research: {
    id: 'research',
    sprite: 'research',
    face: FACES.research,
    temper: { breath: 3.4, breathAmp: 0.022, sway: 0.05, swayPeriod: 5.5, jelly: 0.9, blinkEvery: 3.2, lookEvery: 1.6, gaze: 1.0, lean: 0.04, hop: 0.12, smile: 0.55 },
    work: { glasses: false, desk: true, type: 0.6 },
  },
  // Analytical: almost still, blinks little, a serene expression.
  advisor: {
    id: 'advisor',
    sprite: 'advisor',
    face: FACES.advisor,
    temper: { breath: 5.4, breathAmp: 0.014, sway: 0.015, swayPeriod: 9, jelly: 0.4, blinkEvery: 5.5, lookEvery: 5.0, gaze: 0.4, lean: 0.008, hop: 0, smile: 0.35 },
    work: { glasses: true, desk: true, type: 0.25 },
  },
  // Warm: soft, smiling, with rosy cheeks.
  mail: {
    id: 'mail',
    sprite: 'mail',
    face: FACES.mail,
    temper: { breath: 3.8, breathAmp: 0.022, sway: 0.04, swayPeriod: 6, jelly: 1.3, blinkEvery: 3.8, lookEvery: 2.4, gaze: 0.8, lean: 0.03, hop: 0.08, smile: 0.75 },
    work: { glasses: false, desk: true, type: 0.6 },
    blush: '#f3a0a4',
  },
  // Energetic and punctual: breathes fast, sways, hops now and then.
  calendar: {
    id: 'calendar',
    sprite: 'calendar',
    face: FACES.calendar,
    temper: { breath: 2.6, breathAmp: 0.028, sway: 0.07, swayPeriod: 4, jelly: 1.2, blinkEvery: 3.6, lookEvery: 2.0, gaze: 0.8, lean: 0.05, hop: 0.22, smile: 0.7 },
    work: { glasses: false, desk: true, type: 1.0 },
  },
  // Calm: moves like a slow jelly; puts its glasses on to work.
  docs: {
    id: 'docs',
    sprite: 'docs',
    face: FACES.docs,
    temper: { breath: 5.0, breathAmp: 0.02, sway: 0.03, swayPeriod: 8, jelly: 1.5, blinkEvery: 5.0, lookEvery: 4.5, gaze: 0.5, lean: 0.01, hop: 0.02, smile: 0.75 },
    work: { glasses: true, desk: false, type: 0.2 },
  },
  // Methodical: always wears its glasses, moves little, types steadily.
  github: {
    id: 'github',
    sprite: 'github',
    face: FACES.github,
    temper: { breath: 4.8, breathAmp: 0.016, sway: 0.02, swayPeriod: 8, jelly: 0.5, blinkEvery: 4.6, lookEvery: 3.8, gaze: 0.5, lean: 0.01, hop: 0.02, smile: 0.45 },
    work: { glasses: false, desk: true, type: 0.8 },
    glasses: { colour: 'rgba(228,221,200,0.97)', size: 0.165, line: 0.012, arms: 0.055 },
  },
};

/** An agent NOVA has no picture of (a remote one, say): the coordinator's
 *  body in greys, with a neutral face, so it reads as "an agent" and not as
 *  NOVA itself. */
export const FALLBACK_AGENT: BlobAgent = {
  ...AGENTS.nova,
  id: 'agent',
  desaturate: true,
  face: { ...FACES.nova, eyeColour: '#232321', mouthColour: '#5a5a55' },
};

export function isBlobAgentId(id: string): id is BlobAgentId {
  return (BLOB_AGENT_IDS as readonly string[]).includes(id);
}

export function resolveBlobAgent(id: string): BlobAgent {
  return isBlobAgentId(id) ? AGENTS[id] : FALLBACK_AGENT;
}

/** Which agent runs a plan task, from its skill's namespace (`calendar.create`). */
export function blobAgentForSkill(skill: string): BlobAgentId | 'agent' {
  switch (skill.split('.', 1)[0]) {
    case 'web':
    case 'research':
      return 'research';
    case 'docs':
    case 'documents':
      return 'docs';
    case 'advice':
    case 'advisor':
      return 'advisor';
    case 'calendar':
      return 'calendar';
    case 'github':
      return 'github';
    case 'mail':
      return 'mail';
    default:
      return 'agent';
  }
}

/** Where a body picture is served from; relative to the app's base path. */
export function spriteUrl(agent: BlobAgent): string {
  return `${import.meta.env.BASE_URL}agents/${agent.sprite}.webp`;
}
