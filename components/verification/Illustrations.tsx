/**
 * Kleine schematische Skizzen zur Foto-Messung (ohne Text außer Maßangaben, Farben aus dem Farbschema).
 * Bewusst abstrakt: Piktogramm-Figur bzw. zylindrischer Schaft, keine anatomischen Details.
 */
import type { MeasurementKind } from '@/domain/verification/types';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Markierung wie im Foto: Kreis mit Beschriftung (Versatz der Beschriftung wählbar). */
function Mark({ x, y, label, tone, lx = 7, ly = -5 }: { x: number; y: number; label: string; tone: 'scale' | 'measure'; lx?: number; ly?: number }) {
  return (
    <g className={`ill-mark ${tone}`} transform={`translate(${x} ${y})`}>
      <circle r={4.5} />
      <text x={lx} y={ly}>
        {label}
      </text>
    </g>
  );
}

function HeightIllustration() {
  // Zollstock: 2 m = 134 px (Kamerabild), Segmente à 20 cm
  const seg = 13.4;
  return (
    <>
      {/* Seitenansicht: Kamera auf Hüfthöhe, ≈ 2 m vor der Wand */}
      <line className="ill-floor" x1={6} y1={150} x2={166} y2={150} />
      <rect className="ill-wall" x={150} y={12} width={9} height={138} />
      <g className="ill-figure">
        <circle cx={140} cy={36} r={8.5} />
        <line x1={141} y1={48} x2={141} y2={98} />
        <line x1={141} y1={98} x2={141} y2={146} />
        <line x1={140} y1={56} x2={135} y2={92} />
      </g>
      <rect className="ill-book" x={126} y={24} width={24} height={3.5} />
      <g className="ill-camera">
        <rect x={20} y={84} width={20} height={13} rx={2} />
        <circle cx={41} cy={90.5} r={3.5} />
        <line x1={30} y1={97} x2={22} y2={150} />
        <line x1={30} y1={97} x2={38} y2={150} />
        <line x1={30} y1={97} x2={30} y2={150} />
      </g>
      <line className="ill-sight" x1={45} y1={90.5} x2={148} y2={90.5} />
      <g className="ill-dim">
        <line x1={30} y1={160} x2={150} y2={160} />
        <line x1={30} y1={156} x2={30} y2={164} />
        <line x1={150} y1={156} x2={150} y2={164} />
        <text x={90} y={157} textAnchor="middle">
          ≈ 2 m
        </text>
      </g>

      {/* Kamerabild: barfuß an der Wand, Zollstock senkrecht daneben ab dem Boden */}
      <rect className="ill-backdrop" x={180} y={8} width={96} height={142} rx={4} />
      <line className="ill-floor" x1={180} y1={150} x2={276} y2={150} />
      <g className="ill-figure">
        <circle cx={220} cy={36} r={8.5} />
        <line x1={220} y1={48} x2={220} y2={98} />
        <line x1={220} y1={98} x2={213} y2={146} />
        <line x1={220} y1={98} x2={227} y2={146} />
        <line x1={220} y1={56} x2={207} y2={94} />
        <line x1={220} y1={56} x2={233} y2={94} />
      </g>
      <rect className="ill-book" x={205} y={24} width={30} height={3.5} />
      <g className="ill-ruler">
        {range(10).map((i) => (
          <rect key={i} x={251} y={150 - (i + 1) * seg} width={7} height={seg} className={i % 2 ? 'alt' : ''} />
        ))}
      </g>
      <line className="ill-guide" x1={220} y1={27.5} x2={250} y2={27.5} />
      <Mark x={254.5} y={150} label="A" tone="scale" />
      <Mark x={254.5} y={150 - 5 * seg} label="B" tone="scale" />
      <Mark x={213} y={150} label="1" tone="measure" />
      <Mark x={220} y={27.5} label="2" tone="measure" />
    </>
  );
}

function LengthIllustration() {
  // Lineal oben (dorsal), Null am Schambein; 1 cm = 10 px
  return (
    <>
      <path className="ill-body" d="M8 6 H44 C52 40 60 52 60 74 C60 96 52 110 46 146 H8 Z" />
      <ellipse className="ill-bone" cx={44} cy={62} rx={7} ry={11} />
      <rect className="ill-shaft" x={56} y={62} width={150} height={26} rx={13} />
      <g className="ill-ruler">
        <rect x={50} y={50} width={196} height={11} />
        {range(20).map((i) => (
          <line key={i} x1={50 + i * 10} y1={50} x2={50 + i * 10} y2={i % 5 === 0 ? 58 : 55} />
        ))}
        <text x={50} y={44} textAnchor="middle">
          0
        </text>
        <text x={150} y={44} textAnchor="middle">
          10
        </text>
      </g>
      <g className="ill-push">
        <line x1={252} y1={55.5} x2={262} y2={55.5} />
        <path d="M252 55.5 l6 -4 v8 z" />
      </g>
      <line className="ill-guide" x1={205} y1={75} x2={205} y2={62} />
      <Mark x={50} y={61} label="1" tone="measure" lx={-13} ly={13} />
      <Mark x={205} y={75} label="2" tone="measure" />
      <Mark x={160} y={50} label="B" tone="scale" />
      <Mark x={60} y={50} label="A" tone="scale" />
      <g className="ill-camera" transform="translate(140 118)">
        <rect x={-11} y={0} width={22} height={14} rx={2} />
        <circle cx={0} cy={-2} r={4} />
      </g>
      <line className="ill-sight" x1={140} y1={112} x2={140} y2={92} />
    </>
  );
}

function GirthIllustration() {
  // Schaft mit umgelegtem Maßband; Lupe: Ablesestelle zwischen den Marken 12 und 13
  return (
    <>
      <rect className="ill-shaft" x={14} y={50} width={160} height={50} rx={25} />
      <ellipse className="ill-shaft-end" cx={39} cy={75} rx={10} ry={25} />
      <path className="ill-tape back" d="M92 50 C88 62 88 88 92 100" />
      <rect className="ill-tape" x={92} y={48} width={14} height={54} rx={2} />
      <rect className="ill-tape tab" x={86} y={44} width={26} height={8} rx={2} />
      <line className="ill-guide" x1={110} y1={48} x2={190} y2={40} />
      <circle className="ill-loupe" cx={226} cy={70} r={48} />
      <g className="ill-ruler">
        <rect x={184} y={64} width={86} height={22} />
        {range(17).map((i) => (
          <line key={i} x1={186 + i * 5} y1={64} x2={186 + i * 5} y2={i % 10 === 2 ? 76 : i % 5 === 2 ? 72 : 69} />
        ))}
        <text x={196} y={84} textAnchor="middle">
          12
        </text>
        <text x={246} y={84} textAnchor="middle">
          13
        </text>
      </g>
      <rect className="ill-tape tab" x={182} y={58} width={34} height={12} rx={1} />
      <line className="ill-reading" x1={216} y1={56} x2={216} y2={88} />
      <Mark x={196} y={64} label="A" tone="scale" />
      <Mark x={246} y={64} label="B" tone="scale" />
      <Mark x={216} y={70} label="1" tone="measure" />
    </>
  );
}

export function MeasureIllustration({ kind, label }: { kind: MeasurementKind; label: string }) {
  return (
    <svg className="pm-illustration" viewBox="0 0 280 170" role="img" aria-label={label}>
      {kind === 'bodyHeight' ? <HeightIllustration /> : kind === 'penisLength' ? <LengthIllustration /> : <GirthIllustration />}
    </svg>
  );
}
