'use client';
/**
 * Kleine, schnelle Vorschaubilder für die Teaser (Kontomodus): reines SVG mit CSS-Animationen, keine Assets, keine 3D.
 * Neutral gezeichnete Personen (Kopf, Körper, Beine) – nichts Explizites. Dekorativ (`aria-hidden`); die Bedeutung
 * steht im Text daneben. Bei „Bewegung reduzieren“ stehen die Animationen still und zeigen ihren Endzustand.
 */
import { useId, type CSSProperties, type ReactNode } from 'react';

export type ArtKind = 'lineup' | 'backToBack' | 'feet' | 'statistics' | 'verified' | 'show' | 'studio' | 'library' | 'community' | 'competitions' | 'settings';

const BASE = 182;

/** Neutrale Figur mit Füßen auf `BASE`, Höhe `h` in px. */
function Figure({ x, h, tone, delay = 0, className = 'ta-grow' }: { x: number; h: number; tone: number; delay?: number; className?: string }) {
  const r = h * 0.075;
  const w = h * 0.25;
  const top = BASE - h;
  const torsoY = top + 2 * r + 3;
  const torsoH = h * 0.36;
  const legW = w * 0.38;
  const legY = torsoY + torsoH - 4;
  const armW = w * 0.2;
  const style = { animationDelay: `${delay}s` } as CSSProperties;
  return (
    <g className={`ta-figure ta-p${tone} ${className}`} style={style}>
      <circle cx={x} cy={top + r} r={r} />
      <rect x={x - w / 2} y={torsoY} width={w} height={torsoH} rx={w * 0.32} />
      <rect x={x - w / 2 - armW - 1.5} y={torsoY + 2} width={armW} height={h * 0.33} rx={armW / 2} />
      <rect x={x + w / 2 + 1.5} y={torsoY + 2} width={armW} height={h * 0.33} rx={armW / 2} />
      <rect x={x - legW - 1} y={legY} width={legW} height={BASE - legY} rx={legW / 2} />
      <rect x={x + 1} y={legY} width={legW} height={BASE - legY} rx={legW / 2} />
    </g>
  );
}

function Frame({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <svg className="teaser-svg" viewBox="0 0 320 200" aria-hidden focusable="false" data-art={label}>
      <rect className="ta-floor" x="12" y={BASE} width="296" height="2" rx="1" />
      {children}
    </svg>
  );
}

function Lineup() {
  const people: [number, number, number, string][] = [
    [58, 150, 1, '183'],
    [122, 128, 2, '165'],
    [190, 162, 3, '191'],
    [258, 118, 4, '158'],
  ];
  return (
    <Frame label="lineup">
      <line className="ta-guide ta-sweep" x1="18" x2="302" y1={BASE - 162} y2={BASE - 162} />
      {people.map(([x, h, tone, label], i) => (
        <g key={x}>
          <Figure x={x} h={h} tone={tone} delay={i * 0.25} />
          <g className="ta-fade" style={{ animationDelay: `${0.9 + i * 0.25}s` }}>
            <rect className="ta-pill" x={x - 17} y={BASE - h - 22} width="34" height="15" rx="7.5" />
            <text className="ta-label" x={x} y={BASE - h - 11.5} textAnchor="middle">
              {label}
            </text>
          </g>
        </g>
      ))}
    </Frame>
  );
}

function BackToBack() {
  return (
    <Frame label="backToBack">
      <g className="ta-slide-left">
        <Figure x={142} h={160} tone={1} className="" />
      </g>
      <g className="ta-slide-right">
        <Figure x={181} h={136} tone={2} className="" />
      </g>
      <g className="ta-fade" style={{ animationDelay: '1.1s' }}>
        <line className="ta-guide" x1="118" x2="236" y1={BASE - 160} y2={BASE - 160} />
        <line className="ta-guide" x1="160" x2="236" y1={BASE - 136} y2={BASE - 136} />
        <line className="ta-arrow" x1="228" x2="228" y1={BASE - 158} y2={BASE - 138} />
        <rect className="ta-pill" x="238" y={BASE - 156} width="58" height="16" rx="8" />
        <text className="ta-label" x="267" y={BASE - 144.5} textAnchor="middle">
          Δ 15 cm
        </text>
      </g>
    </Frame>
  );
}

function footPath(cx: number, base: number, len: number, w: number): string {
  const p = (dx: number, dy: number) => `${(cx + dx * w).toFixed(1)} ${(base - dy * len).toFixed(1)}`;
  return [
    `M ${p(0, 0)}`,
    `C ${p(-0.48, 0)}, ${p(-0.52, 0.28)}, ${p(-0.42, 0.5)}`,
    `C ${p(-0.34, 0.7)}, ${p(-0.58, 0.82)}, ${p(-0.44, 0.93)}`,
    `C ${p(-0.24, 1.02)}, ${p(0.34, 1.02)}, ${p(0.48, 0.86)}`,
    `C ${p(0.58, 0.68)}, ${p(0.5, 0.38)}, ${p(0.46, 0.18)}`,
    `C ${p(0.42, 0.03)}, ${p(0.3, 0)}, ${p(0, 0)} Z`,
  ].join(' ');
}

function Feet() {
  const feet: [number, number, number, string][] = [
    [120, 150, 1, 'EU 43'],
    [210, 128, 2, 'EU 40'],
  ];
  return (
    <Frame label="feet">
      <g className="ta-ruler">
        <rect x="34" y={BASE - 160} width="16" height="160" rx="3" />
        {Array.from({ length: 17 }, (_, i) => (
          <line key={i} x1="50" x2={i % 5 === 0 ? 40 : 45} y1={BASE - i * 10} y2={BASE - i * 10} />
        ))}
      </g>
      {feet.map(([cx, len, tone, label], i) => (
        <g key={cx}>
          <path className={`ta-figure ta-p${tone} ta-grow`} style={{ animationDelay: `${i * 0.3}s` }} d={footPath(cx, BASE - 2, len, 58)} />
          <line className="ta-guide" x1="56" x2={cx + 40} y1={BASE - 2 - len} y2={BASE - 2 - len} />
          <g className="ta-fade" style={{ animationDelay: `${0.9 + i * 0.3}s` }}>
            <rect className="ta-pill" x={cx + 34} y={BASE - len - 12} width="48" height="15" rx="7.5" />
            <text className="ta-label" x={cx + 58} y={BASE - len - 1.5} textAnchor="middle">
              {label}
            </text>
          </g>
        </g>
      ))}
    </Frame>
  );
}

/** Glockenkurve (statisch berechnet). */
function bellPoints(): string {
  const pts: string[] = [];
  for (let i = 0; i <= 60; i++) {
    const x = 20 + (i / 60) * 280;
    const z = (x - 160) / 52;
    pts.push(`${x.toFixed(1)},${(BASE - 2 - 140 * Math.exp(-0.5 * z * z)).toFixed(1)}`);
  }
  return pts.join(' ');
}
const BELL = bellPoints();

function Statistics({ you }: { you: string }) {
  const youX = 188;
  const clip = `ta-below${useId().replace(/:/g, '')}`;
  return (
    <Frame label="statistics">
      <defs>
        <clipPath id={clip}>
          <rect className="ta-wipe" x="20" y="0" width={youX - 20} height="200" />
        </clipPath>
      </defs>
      <polygon className="ta-area" points={`20,${BASE - 2} ${BELL} 300,${BASE - 2}`} clipPath={`url(#${clip})`} />
      <polyline className="ta-curve" points={BELL} />
      <g className="ta-marker">
        <line x1={youX} x2={youX} y1="28" y2={BASE - 2} />
        <circle cx={youX} cy="28" r="5" />
        <rect className="ta-pill ta-pill-accent" x={youX - 20} y="6" width="40" height="15" rx="7.5" />
        <text className="ta-label ta-label-accent" x={youX} y="16.5" textAnchor="middle">
          {you}
        </text>
      </g>
    </Frame>
  );
}

function Verified({ badge }: { badge: string }) {
  return (
    <svg className="teaser-svg" viewBox="0 0 320 200" aria-hidden focusable="false" data-art="verified">
      <rect className="ta-card" x="56" y="34" width="208" height="132" rx="14" />
      <Figure x={104} h={92} tone={1} className="" />
      <rect className="ta-line" x="140" y="62" width="96" height="9" rx="4.5" />
      <rect className="ta-line ta-line-faint" x="140" y="80" width="70" height="8" rx="4" />
      <rect className="ta-line ta-line-faint" x="140" y="96" width="82" height="8" rx="4" />
      <g className="ta-stamp">
        <rect className="ta-badge" x="140" y="120" width="96" height="26" rx="13" />
        <path className="ta-check" d="M152 133 l6 6 l11 -12" />
        <text className="ta-badge-text" x="203" y="137.5" textAnchor="middle">
          {badge}
        </text>
      </g>
    </svg>
  );
}

function Show() {
  const spot = `ta-spot${useId().replace(/:/g, '')}`;
  return (
    <Frame label="show">
      <defs>
        <radialGradient id={spot} cx="50%" cy="100%" r="70%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.45" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse className="ta-spot" cx="160" cy={BASE - 4} rx="70" ry="120" fill={`url(#${spot})`} />
      <Figure x={96} h={138} tone={2} className="ta-bob" delay={0.2} />
      <Figure x={160} h={156} tone={1} className="ta-bob" />
      <Figure x={224} h={126} tone={3} className="ta-bob" delay={0.4} />
      <g className="ta-player">
        <rect x="20" y="16" width="26" height="22" rx="6" />
        <path d="M30 22 l8 5 l-8 5 Z" className="ta-play" />
        <rect className="ta-track" x="54" y="25" width="244" height="4" rx="2" />
        <rect className="ta-progress" x="54" y="25" width="244" height="4" rx="2" />
      </g>
    </Frame>
  );
}

function Studio() {
  return (
    <Frame label="studio">
      <Figure x={92} h={160} tone={1} />
      <g className="ta-fade" style={{ animationDelay: '0.8s' }}>
        <line className="ta-arrow" x1="36" x2="36" y1={BASE - 160} y2={BASE} />
        <line className="ta-guide" x1="30" x2="70" y1={BASE - 160} y2={BASE - 160} />
        <rect className="ta-pill" x="14" y={BASE - 98} width="44" height="15" rx="7.5" />
        <text className="ta-label" x="36" y={BASE - 87.5} textAnchor="middle">
          180
        </text>
      </g>
      <g className="ta-panel">
        <rect className="ta-card" x="160" y="28" width="144" height="146" rx="12" />
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <rect className="ta-line ta-line-faint" x="174" y={46 + i * 32} width="64" height="6" rx="3" />
            <rect className="ta-track" x="174" y={60 + i * 32} width="116" height="4" rx="2" />
            <circle className={`ta-knob ta-knob-${i}`} cx={198 + i * 18} cy={62 + i * 32} r="6" />
          </g>
        ))}
      </g>
    </Frame>
  );
}

function Library() {
  return (
    <svg className="teaser-svg" viewBox="0 0 320 200" aria-hidden focusable="false" data-art="library">
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const x = 22 + (i % 3) * 96;
        const y = 22 + Math.floor(i / 3) * 86;
        return (
          <g key={i} className="ta-fade" style={{ animationDelay: `${i * 0.15}s` }}>
            <rect className="ta-card" x={x} y={y} width="84" height="74" rx="10" />
            <circle className={`ta-figure ta-p${(i % 4) + 1}`} cx={x + 22} cy={y + 24} r="10" />
            <rect className="ta-line" x={x + 38} y={y + 18} width="36" height="6" rx="3" />
            <rect className="ta-line ta-line-faint" x={x + 12} y={y + 46} width="60" height="6" rx="3" />
            <rect className="ta-line ta-line-faint" x={x + 12} y={y + 58} width="40" height="6" rx="3" />
            <path className={`ta-star${i === 1 || i === 3 ? ' ta-star-on' : ''}`} d={`M${x + 70} ${y + 10} l2.4 4.9 5.4 .8 -3.9 3.8 .9 5.4 -4.8 -2.5 -4.8 2.5 .9 -5.4 -3.9 -3.8 5.4 -.8 Z`} />
          </g>
        );
      })}
    </svg>
  );
}

function Community({ badge }: { badge: string }) {
  return (
    <svg className="teaser-svg" viewBox="0 0 320 200" aria-hidden focusable="false" data-art="community">
      <g className="ta-fade" style={{ animationDelay: '0s' }}>
        <rect className="ta-bubble" x="24" y="24" width="160" height="34" rx="14" />
        <rect className="ta-line" x="40" y="38" width="110" height="6" rx="3" />
      </g>
      <g className="ta-fade" style={{ animationDelay: '0.6s' }}>
        <rect className="ta-bubble ta-bubble-me" x="128" y="70" width="168" height="34" rx="14" />
        <rect className="ta-line ta-line-on-accent" x="144" y="84" width="120" height="6" rx="3" />
        <path className="ta-lock" d="M276 80 v-3 a5 5 0 0 1 10 0 v3 M273 80 h16 v11 h-16 Z" />
      </g>
      <g className="ta-fade" style={{ animationDelay: '1.2s' }}>
        <rect className="ta-bubble" x="24" y="116" width="196" height="34" rx="14" />
        <rect className="ta-line" x="40" y="130" width="150" height="6" rx="3" />
      </g>
      <g className="ta-stamp" style={{ animationDelay: '1.6s' }}>
        <rect className="ta-badge" x="196" y="160" width="100" height="24" rx="12" />
        <path className="ta-check" d="M208 172 l5 5 l10 -11" />
        <text className="ta-badge-text" x="258" y="176.5" textAnchor="middle">
          {badge}
        </text>
      </g>
    </svg>
  );
}

function Competitions() {
  return (
    <Frame label="competitions">
      {(
        [
          [104, 70, 2, '2'],
          [160, 100, 1, '1'],
          [216, 50, 3, '3'],
        ] as const
      ).map(([x, h, tone, place], i) => (
        <g key={x}>
          <rect className={`ta-figure ta-p${tone} ta-grow`} style={{ animationDelay: `${i * 0.25}s` }} x={x - 26} y={BASE - h} width="52" height={h} rx="6" />
          <text className="ta-place" x={x} y={BASE - h + 22} textAnchor="middle">
            {place}
          </text>
        </g>
      ))}
      <g className="ta-stamp" style={{ animationDelay: '1s' }}>
        <path className="ta-trophy" d="M146 34 h28 v12 a14 14 0 0 1 -28 0 Z M142 36 h-8 a8 8 0 0 0 10 10 M178 36 h8 a8 8 0 0 1 -10 10 M156 60 h8 v8 h6 v5 h-20 v-5 h6 Z" />
      </g>
    </Frame>
  );
}

function Settings() {
  return (
    <svg className="teaser-svg" viewBox="0 0 320 200" aria-hidden focusable="false" data-art="settings">
      <rect className="ta-card" x="40" y="26" width="240" height="148" rx="14" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect className="ta-line" x="60" y={50 + i * 32} width="90" height="7" rx="3.5" />
          <rect className="ta-track" x="190" y={46 + i * 32} width="70" height="16" rx="8" />
          <circle className={`ta-knob ta-knob-${i}`} cx={i % 2 ? 252 : 198} cy={54 + i * 32} r="6" />
        </g>
      ))}
    </svg>
  );
}

export function TeaserArt({ kind, you, badge }: { kind: ArtKind; you: string; badge: string }) {
  switch (kind) {
    case 'lineup':
      return <Lineup />;
    case 'backToBack':
      return <BackToBack />;
    case 'feet':
      return <Feet />;
    case 'statistics':
      return <Statistics you={you} />;
    case 'verified':
      return <Verified badge={badge} />;
    case 'show':
      return <Show />;
    case 'studio':
      return <Studio />;
    case 'library':
      return <Library />;
    case 'community':
      return <Community badge={badge} />;
    case 'competitions':
      return <Competitions />;
    case 'settings':
      return <Settings />;
  }
}
