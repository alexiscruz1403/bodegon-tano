'use client';

/**
 * Aviso sonoro de pedido nuevo (RF-KIT-06) con Web Audio: dos tonos cortos, sin archivos.
 * Los navegadores solo dejan sonar después de una interacción; `unlockSound` se llama desde el
 * toggle de sonido o el primer toque en la pantalla.
 */

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  return ctx;
}

export function unlockSound(): void {
  const c = context();
  if (c?.state === 'suspended') void c.resume();
}

export function playChime(): void {
  const c = context();
  if (!c || c.state !== 'running') return;
  const now = c.currentTime;
  [880, 1320].forEach((freq, i) => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const start = now + i * 0.18;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
    osc.connect(gain).connect(c.destination);
    osc.start(start);
    osc.stop(start + 0.34);
  });
}
