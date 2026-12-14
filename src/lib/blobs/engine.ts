/**
 * The agents' animated bodies ("blobs"): a picture of the body, deformed row
 * by row, with the face, the glasses and the light drawn on top in code.
 *
 * A faithful port of the approved prototype. Nothing here knows about React or
 * the DOM beyond a 2D canvas context: `update(dt)` moves the blob on by `dt`
 * seconds and `draw()` paints it. Randomness comes in through `random`, so a
 * test can make a blob deterministic.
 */

export type BlobState = 'idle' | 'thinking' | 'working' | 'happy';

/** The temperament that drives every movement of one agent. */
export interface Temper {
  /** Seconds per breath. */
  breath: number;
  breathAmp: number;
  sway: number;
  swayPeriod: number;
  jelly: number;
  /** Average seconds between blinks. */
  blinkEvery: number;
  lookEvery: number;
  gaze: number;
  lean: number;
  /** Chance of a little hop every few seconds, 0–0.33. */
  hop: number;
  smile: number;
}

/** How an agent works: glasses put on with a slow blink, or a screen's glow. */
export interface WorkStyle {
  glasses: boolean;
  desk: boolean;
  /** Typing speed, 0–1. */
  type: number;
}

/** Glasses an agent always wears. */
export interface OwnGlasses {
  colour: string;
  size: number;
  line: number;
  arms: number;
}

export interface FaceEye {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** Where the face sits on a picture, as fractions of its width and height. */
export interface Face {
  width: number;
  height: number;
  eyes: [FaceEye, FaceEye];
  mouth?: { cx: number; cy: number; w: number; h: number };
  eyeColour: string;
  mouthColour: string;
}

export interface BlobLook {
  face: Face;
  temper: Temper;
  work: WorkStyle;
  blush?: string;
  glasses?: OwnGlasses;
}

/** Anything `drawImage` takes, with its size. */
export interface Sprite {
  source: CanvasImageSource;
  width: number;
  height: number;
}

/** A value that follows its target like a soft spring: no robotic easing. */
export class Spring {
  v: number;
  t: number;
  vel = 0;
  k: number;
  d: number;

  constructor(v = 0, stiffness = 40, damping = 11) {
    this.v = v;
    this.t = v;
    this.k = stiffness;
    this.d = damping;
  }

  step(dt: number): number {
    const a = this.k * (this.t - this.v) - this.d * this.vel;
    this.vel += a * dt;
    this.v += this.vel * dt;
    return this.v;
  }
}

/** Three sines at unrelated rates: wanders without ever repeating visibly. */
export const smoothNoise = (t: number, seed: number): number =>
  Math.sin(t * 0.9 + seed) * 0.6 + Math.sin(t * 2.17 + seed * 3.1) * 0.3 + Math.sin(t * 3.73 + seed * 1.7) * 0.1;

/** The top of the body moves and the base stays put. */
export const bend = (v: number): number => (1 - v) ** 1.6;

export interface BodyPose {
  /** Centre line and the ground the body stands on, in canvas pixels. */
  cx: number;
  base: number;
  /** The body's size on screen at rest. */
  bw: number;
  bh: number;
  /** Stretch from breathing and squash; `sq` > 0 stretched, < 0 squashed. */
  sx: number;
  sy: number;
  sq: number;
  sway: number;
  nod: number;
  /** How far off the ground a hop has taken it, in pixels. */
  lift: number;
  /** The jelly wobble at height `v`. */
  jelly: (v: number) => number;
}

/** Where a point of the picture (u, v in 0..1) ends up on screen, for a pose. */
export function bodyMap(p: BodyPose): (u: number, v: number) => [number, number] {
  return (u, v) => {
    const yFromBase = (1 - v) * p.bh * p.sy * (1 - p.nod * (1 - v));
    const widen = p.sx * (1 + (v - 0.5) * p.sq * -0.25);
    const x = p.cx + (u - 0.5) * p.bw * widen + (p.sway + p.jelly(v)) * bend(v) * p.bw;
    return [x, p.base - p.lift - yFromBase];
  };
}

/** The body's size and place in a W×H canvas: fitted, standing on a baseline. */
export function fitBody(W: number, H: number, imgW: number, imgH: number) {
  const scale = Math.min((W * 0.78) / imgW, (H * 0.74) / imgH);
  return { bw: imgW * scale, bh: imgH * scale, base: H * 0.88, cx: W / 2 };
}

export interface BlobOptions {
  random?: () => number;
  seed?: number;
}

export class BlobEngine {
  look: BlobLook;
  state: BlobState = 'idle';
  shadow = true;
  /** Reduced motion: it blinks and breathes, very slowly, and nothing else. */
  calm = false;
  seed: number;
  t = 0;

  private random: () => number;
  private gx = new Spring(0, 30, 9);
  private gy = new Spring(0, 30, 9);
  private leanS = new Spring(0, 12, 6);
  private smileS = new Spring(0.5, 18, 7);
  private openS = new Spring(0, 25, 8);
  private squintS = new Spring(0, 25, 8);
  hopY = 0;
  private hopV = 0;
  private squash = new Spring(0, 160, 9);
  private pendingHop = 0;
  // Glasses: 0 = up and out of sight, 1 = on the face. A loose spring, so
  // they land with a small bounce.
  private glassesOn = false;
  private gAlpha = new Spring(0, 260, 30);
  private gPop = new Spring(1, 140, 9);
  private nudge = new Spring(0, 90, 10);
  private swapAt = 0;
  private swapTo = false;
  // The screen's light on the body while it works at a desk.
  private desk = new Spring(0, 26, 8.5);
  private glow = new Spring(0, 8, 5);
  private blinkDur = 0.16;
  private blinkStart: number | null = null;
  private doubleBlink = 0;
  private nextNudge = 0;
  private nextPeek = 0;
  private workSince = 0;
  blink = 0;
  private nextBlink = 1;
  private nextLook = 0.5;
  private nextHop: number;
  /** When a passing state ("happy" for a moment) gives way to idle. */
  private settleAt = 0;

  constructor(look: BlobLook, options: BlobOptions = {}) {
    this.random = options.random ?? Math.random;
    this.look = look;
    this.seed = options.seed ?? this.random() * 100;
    this.nextHop = this.rand(4, 9);
  }

  private rand(a: number, b: number): number {
    return a + this.random() * (b - a);
  }

  /** `settleAfter`: seconds after which the state gives way to idle. */
  setState(s: BlobState, settleAfter?: number): void {
    this.settleAt = settleAfter ? this.t + settleAfter : 0;
    const was = this.state;
    if (s === was) return;
    this.state = s;
    if (s === 'working') {
      this.workSince = this.t;
      this.nextNudge = this.t + 1.1;
      this.nextPeek = this.t + this.rand(4, 7);
    }
    if (s === 'happy') this.jump(1.0);
    this.nextLook = 0;
  }

  jump(power: number): void {
    if (this.calm) return;
    if (this.hopY === 0) {
      this.squash.vel -= 3.5 * power;
      this.pendingHop = 0.12 * power;
    }
  }

  update(dt: number): void {
    const T = this.look.temper;
    this.t += dt;
    if (this.settleAt && this.t >= this.settleAt) this.setState('idle');
    const s = this.state;
    // Blinking: irregular, sometimes twice in a row.
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blinkStart = this.t;
      this.nextBlink = this.rand(0.6, 1.4) * T.blinkEvery * (s === 'working' ? 1.4 : 1);
      if (this.random() < 0.18) this.doubleBlink = this.t + 0.32;
    }
    if (this.doubleBlink && this.t >= this.doubleBlink) {
      this.blinkStart = this.t;
      this.doubleBlink = 0;
    }
    const bt = this.blinkStart === null ? 1 : (this.t - this.blinkStart) / this.blinkDur;
    if (bt >= 1) this.blinkDur = 0.16;
    // A slow, deliberate blink puts the glasses on or takes them off: they
    // are there (or gone) when the eyes open again.
    if (this.swapAt && bt >= 0.5) {
      this.glassesOn = this.swapTo;
      this.gPop.v = this.swapTo ? 1.12 : 1;
      this.swapAt = 0;
    }
    this.blink = bt < 1 ? Math.sin(Math.PI * bt) : 0;
    // Where it looks. Calm, it looks once when its state changes and then
    // holds still.
    this.nextLook -= dt;
    if (this.nextLook <= 0) {
      const g = T.gaze;
      if (s === 'thinking') {
        this.gx.t = this.rand(0.45, 0.8) * (this.random() < 0.5 ? -1 : 1);
        this.gy.t = -0.75;
      } else if (s === 'working') {
        this.gx.t = this.calm ? 0 : this.rand(-0.35, 0.35);
        this.gy.t = this.look.work.glasses ? 0.5 : 0.3;
      } else if (s === 'happy' || this.calm) {
        this.gx.t = 0;
        this.gy.t = 0;
      } else {
        const away = this.random() < 0.6;
        this.gx.t = away ? this.rand(-1, 1) * g : 0;
        this.gy.t = away ? this.rand(-0.4, 0.35) * g : 0;
      }
      this.leanS.t = this.calm ? 0 : this.gx.t * T.lean * 6;
      this.nextLook = this.calm ? Infinity : this.rand(0.6, 1.5) * T.lookEvery * (s === 'thinking' ? 1.8 : 1);
    }
    // Expression.
    this.smileS.t =
      s === 'happy' ? 1 : s === 'thinking' ? 0.12 : s === 'working' ? 0.3 : T.smile + 0.12 * Math.sin(this.t * 0.4 + this.seed);
    this.openS.t = s === 'happy' ? 1 : s === 'thinking' ? 0.35 : 0;
    this.squintS.t = s === 'working' ? (this.look.work.glasses ? 0.15 : 0.35) : s === 'happy' ? 0.45 : 0;
    // Work props. Glasses: a slow blink a moment after it starts working,
    // and they are on; another when it stops, and they are off.
    const W8 = this.look.work;
    const working = s === 'working';
    const wantGlasses = W8.glasses && working && this.t - this.workSince > 0.7;
    if (wantGlasses !== this.glassesOn && !this.swapAt && (wantGlasses || !working)) {
      this.swapAt = this.t;
      this.swapTo = wantGlasses;
      this.blinkStart = this.t;
      this.blinkDur = 0.42;
      if (wantGlasses) this.nextNudge = this.t + 1.3;
    }
    this.gAlpha.t = this.glassesOn ? 1 : 0;
    this.gPop.t = 1;
    if (working && this.glassesOn && this.nextNudge && this.t >= this.nextNudge && !this.calm) {
      this.nudge.vel += 2.2;
      this.nextNudge = 0;
    }
    // Now and then it looks up from its work.
    if (working && this.t >= this.nextPeek && !this.calm) {
      this.gy.t = -0.45;
      this.gx.t = this.rand(-0.3, 0.3);
      this.nextLook = this.rand(0.9, 1.4);
      this.nextPeek = this.t + this.rand(5, 9);
    }
    this.desk.t = W8.desk && working ? 1 : 0;
    this.glow.t = W8.desk && working ? 1 : 0;
    for (const sp of [this.gAlpha, this.gPop, this.nudge, this.desk, this.glow]) sp.step(dt);
    // Little hops for lively agents.
    this.nextHop -= dt;
    if (this.nextHop <= 0) {
      if (s !== 'thinking' && this.random() < T.hop * 3) this.jump(0.55);
      this.nextHop = this.rand(4, 9);
    }
    if (s === 'happy' && this.hopY === 0 && this.random() < dt * 0.5) this.jump(0.8);
    if (this.pendingHop && this.squash.v < -0.05) {
      this.hopV = this.pendingHop * 9;
      this.pendingHop = 0;
    }
    if (this.hopV !== 0 || this.hopY > 0) {
      this.hopY += this.hopV * dt;
      this.hopV -= 9.8 * dt * 0.9;
      if (this.hopY <= 0) {
        this.hopY = 0;
        this.squash.vel += this.hopV * 2.2;
        this.hopV = 0;
      }
    }
    this.squash.t = 0;
    for (const sp of [this.gx, this.gy, this.leanS, this.smileS, this.openS, this.squintS, this.squash]) sp.step(dt);
  }

  draw(ctx: CanvasRenderingContext2D, W: number, H: number, img: Sprite): void {
    const { face, temper: T, work } = this.look;
    const s = this.state;
    ctx.clearRect(0, 0, W, H);
    // Fit the body in the canvas, standing on a baseline.
    const { bw, bh, base, cx } = fitBody(W, H, img.width, img.height);
    const speed = (s === 'thinking' ? 0.75 : s === 'working' ? 1.25 : 1) * (this.calm ? 0.4 : 1);
    const ph = (this.t * speed * 2 * Math.PI) / T.breath;
    const breath = Math.sin(ph) * T.breathAmp * (s === 'working' ? 1.2 : 1);
    const sq = this.squash.v; // >0 stretched, <0 squashed
    const sy = 1 + breath + sq * 0.5;
    const sx = 1 - breath * 0.7 - sq * 0.35;
    const sway = this.calm ? 0 : smoothNoise((this.t / T.swayPeriod) * 2, this.seed) * T.sway + this.leanS.v;
    const typing = work.type;
    const nod =
      s === 'working' && !this.calm
        ? Math.max(0, Math.sin(this.t * (2.4 + typing * 9))) ** 3 * (0.008 + 0.012 * (1 - typing)) +
          Math.max(0, Math.sin(this.t * 2.4)) ** 3 * 0.012
        : 0;
    const lift = this.hopY * bh;
    const t = this.t;
    const seed = this.seed;
    const calm = this.calm;
    const jellyLag = (v: number) => (calm ? 0 : Math.sin(t * 2.1 + seed - v * 1.3) * 0.006 * T.jelly * (1 - v));
    const map = bodyMap({ cx, base, bw, bh, sx, sy, sq, sway, nod, lift, jelly: jellyLag });
    // Contact shadow: tighter and darker when the blob is close to the ground.
    if (this.shadow) {
      const k = 1 / (1 + this.hopY * 6);
      const g = ctx.createRadialGradient(cx, base, 0, cx, base, bw * 0.42 * sx);
      g.addColorStop(0, `rgba(0,0,0,${0.22 * k})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.translate(cx, base);
      ctx.scale(1, 0.13);
      ctx.translate(-cx, -base);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, base, bw * 0.42 * sx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Body, one screen row at a time, each taken from the matching row of
    // the picture: the top sways and wobbles while the base stays on the
    // ground, and no two rows overlap (overlaps showed as a dotted rim).
    const samples = 240;
    const ys = new Float64Array(samples + 1);
    for (let i = 0; i <= samples; i++) ys[i] = map(0, i / samples)[1];
    const yTop = Math.ceil(ys[0]);
    const yBottom = Math.floor(ys[samples]);
    let k = 0;
    for (let y = yTop; y < yBottom; y++) {
      while (k < samples - 1 && ys[k + 1] <= y) k++;
      const f = (y - ys[k]) / (ys[k + 1] - ys[k] || 1);
      const v0 = (k + f) / samples;
      const f1 = (y + 1 - ys[k]) / (ys[k + 1] - ys[k] || 1);
      const v1 = Math.min(1, (k + f1) / samples);
      const [xl] = map(0, (v0 + v1) / 2);
      const [xr] = map(1, (v0 + v1) / 2);
      ctx.drawImage(img.source, 0, v0 * img.height, img.width, Math.max(0.5, (v1 - v0) * img.height), xl, y, xr - xl, 1);
    }
    // Screen light: a cool glow on the front of the body, flickering a
    // little as if the screen changed. source-atop keeps it on the body.
    if (this.glow.v > 0.01) {
      const flicker = calm
        ? 0.75
        : 0.75 + 0.15 * smoothNoise(t * 3, seed + 7) + (Math.sin(t * 0.9) > 0.97 ? 0.25 : 0);
      const [gx, gy] = map(0.5, 0.55);
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, bw * 1.1);
      const a = Math.max(0, this.glow.v) * 0.42 * flicker;
      g.addColorStop(0, `rgba(255,244,215,${a})`);
      g.addColorStop(0.5, `rgba(255,236,200,${a * 0.5})`);
      g.addColorStop(1, 'rgba(255,236,200,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    // Face: drawn on top, carried by the same deformation, and shifted a
    // little with the gaze so the head seems to turn in 3D.
    const turn = this.gx.v * 0.018;
    const tilt = this.gy.v * 0.012;
    const fy = (v: number) => v + tilt;
    const eyes = face.eyes.map((e) => {
      const [x, y] = map(e.cx + turn, fy(e.cy));
      return { x, y, rx: e.rx * bw * sx, ry: e.ry * bh * sy };
    });
    // Rosy cheeks, a little warmer when it is happy.
    if (this.look.blush) {
      const blush = this.look.blush;
      const warm = 0.32 + 0.22 * Math.max(0, this.smileS.v - 0.6);
      for (const e of eyes) {
        const side = e.x < cx ? -1 : 1;
        const bx = e.x + side * e.rx * 0.5;
        const by = e.y + e.ry * 2.0;
        const br = e.rx * 1.9;
        const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        g.addColorStop(0, blush + Math.round(warm * 255).toString(16).padStart(2, '0'));
        g.addColorStop(1, blush + '00');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(bx, by, br, br * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const open = 1 - this.blink;
    const squint = this.squintS.v;
    for (const e of eyes) {
      const ry = Math.max(e.ry * 0.08, e.ry * open * (1 - squint * 0.45));
      const px = this.gx.v * e.rx * 0.22;
      const py = this.gy.v * e.ry * 0.18;
      ctx.save();
      ctx.fillStyle = face.eyeColour;
      ctx.beginPath();
      ctx.ellipse(e.x + px, e.y + py, e.rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      if (open > 0.5) {
        // the little light in each eye
        ctx.globalAlpha = (open - 0.5) * 2 * 0.95;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(e.x + px - e.rx * 0.32, e.y + py - ry * 0.38, e.rx * 0.27, Math.min(e.rx * 0.27, ry * 0.3), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha *= 0.5;
        ctx.beginPath();
        ctx.arc(e.x + px + e.rx * 0.3, e.y + py + ry * 0.35, e.rx * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // Mouth: a soft curve whose smile and opening follow the mood.
    const m = face.mouth;
    if (m) {
      const [mx, my] = map(m.cx + turn * 1.1, fy(m.cy));
      const mw = m.w * bw * sx * (0.85 + this.smileS.v * 0.3);
      const depth = (0.15 + this.smileS.v * 0.85) * m.h * bh * 1.1;
      const opening = this.openS.v;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = face.mouthColour;
      ctx.fillStyle = face.mouthColour;
      ctx.lineWidth = Math.max(1.5, m.h * bh * 0.32);
      if (s === 'thinking') {
        ctx.beginPath();
        ctx.ellipse(mx + this.gx.v * 3, my, mw * 0.14, mw * 0.11 * (0.6 + opening * 0.4), 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(mx - mw / 2, my - depth * 0.35);
        ctx.quadraticCurveTo(mx, my + depth * (1 + opening * 0.9), mx + mw / 2, my - depth * 0.35);
        if (opening > 0.05) {
          ctx.quadraticCurveTo(mx, my + depth * 0.15, mx - mw / 2, my - depth * 0.35);
          ctx.fill();
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    // Glasses: round thin frames with a glint, carried by the face. Some
    // agents put them on to work (with a slow blink); one always wears its own.
    const own = this.look.glasses;
    const gp = own ? 1 : Math.max(0, Math.min(1, this.gAlpha.v));
    if (gp > 0.01) {
      const raise = own ? 0 : this.nudge.v * bh * 0.012;
      const r = own ? own.size * bw * sx : Math.max(...eyes.map((e) => Math.max(e.rx, e.ry))) * 2.05 * this.gPop.v;
      const lens = eyes.map((e) => ({ x: e.x, y: e.y - raise - r * 0.05 }));
      ctx.save();
      ctx.globalAlpha = gp;
      ctx.lineWidth = own ? Math.max(1.5, own.line * bw) : Math.max(1.5, r * 0.16);
      ctx.strokeStyle = own ? own.colour : 'rgba(28,28,30,0.92)';
      for (const l of lens) {
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.beginPath();
        ctx.arc(l.x, l.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // glint
        ctx.save();
        ctx.globalAlpha *= 0.55;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, r * 0.1);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(l.x, l.y, r * 0.68, Math.PI * 1.08, Math.PI * 1.38);
        ctx.stroke();
        ctx.restore();
      }
      // bridge
      const [a, b] = lens[0].x < lens[1].x ? lens : [lens[1], lens[0]];
      ctx.beginPath();
      ctx.moveTo(a.x + r, a.y - r * 0.15);
      ctx.quadraticCurveTo((a.x + b.x) / 2, a.y - r * 0.55, b.x - r, b.y - r * 0.15);
      ctx.stroke();
      ctx.beginPath();
      if (own) {
        // arms reach the sides of the body, where the picture's own end
        const ey = (face.eyes[0].cy + face.eyes[1].cy) / 2 + tilt;
        const [lx, ly] = map(own.arms, ey - 0.01);
        const [rx, ry] = map(1 - own.arms, ey - 0.01);
        ctx.moveTo(a.x - r, a.y - r * 0.15);
        ctx.lineTo(lx, ly);
        ctx.moveTo(b.x + r, b.y - r * 0.15);
        ctx.lineTo(rx, ry);
      } else {
        // a short stub on each side
        ctx.moveTo(a.x - r, a.y - r * 0.2);
        ctx.lineTo(a.x - r * 1.45, a.y - r * 0.35);
        ctx.moveTo(b.x + r, b.y - r * 0.2);
        ctx.lineTo(b.x + r * 1.45, b.y - r * 0.35);
      }
      ctx.stroke();
      ctx.restore();
    }
  }
}
