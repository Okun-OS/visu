/**
 * Kurzer, leiser „Klick“ (Messlatte rastet ein) – synthetisch über Web Audio, ohne Audiodatei. Nur auf Wunsch
 * (Schalter „Klick-Ton“), Fehler werden still ignoriert.
 */
let ctx: AudioContext | null = null;

export function playClick(): void {
  try {
    const AC = typeof window !== 'undefined' ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
    if (!AC) return;
    ctx ??= new AC();
    const c = ctx;
    if (c.state === 'suspended') void c.resume();
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1900, t);
    osc.frequency.exponentialRampToValueAtTime(700, t + 0.03);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  } catch {
    // ohne Ton weiter
  }
}
