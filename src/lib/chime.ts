/**
 * A short, soft chime, synthesised: no audio file to ship or load.
 *
 * Browsers refuse to play sound before the page has had a user gesture, so the
 * audio context is created on the first pointer or key press, and the chime
 * stays silent until then.
 */

let ctx: AudioContext | null = null;
let installed = false;

function unlock(): void {
  try {
    const Ctor =
      globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  } catch {
    ctx = null;
  }
}

/** Get ready to play once the user first touches the page. Safe to call more than once. */
export function installAudioUnlock(target: Pick<Window, 'addEventListener'> = window): void {
  if (installed) return;
  installed = true;
  const opts = { capture: true, passive: true } as const;
  target.addEventListener('pointerdown', unlock, opts);
  target.addEventListener('keydown', unlock, opts);
}

/** Two soft sine notes, rising. Does nothing (and never throws) before the audio is unlocked. */
export function playChime(): void {
  try {
    if (!ctx || ctx.state !== 'running') return;
    const start = ctx.currentTime + 0.01;
    const notes: [number, number][] = [
      [659.25, 0], // E5
      [987.77, 0.12], // B5
    ];
    for (const [freq, offset] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t0 = start + offset;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(0.07, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.65);
    }
  } catch {
    /* no sound is fine */
  }
}
