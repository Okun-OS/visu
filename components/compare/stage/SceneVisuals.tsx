'use client';
/**
 * Einblendungen der Szenen im 3D-Viewer: Messlatte (Latte fällt auf den Scheitel, rastet ein, Zahl zählt hoch),
 * Säulen beim Wachsen, Wand mit Reichhöhen-Marken, flache Hand „Rücken an Rücken“, Blickwinkel bei der Begegnung und
 * in der Ego-Perspektive. Alles Bild für Bild über Refs (Zahlen über `textContent`), ohne React-Neurendern.
 * Die Zahlen zählen genau bis zum berechneten Wert.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { clamp01, countUp, easeInCubic, easeInOutCubic, easeInOutSine, easeOutCubic, progress, smoothstep } from '@/domain/animation/timeline';
import { GROW_TIMING, growHeight, handState, MEASURE_TIMING, REACH_TIMING } from '@/domain/comparison/choreography';
import { formatLength, formatNumber, type LengthUnit } from '@/domain/units';
import { Label } from '@/rendering/parts/Label';
import { useT } from '@/i18n';
import type { GazeItem, ScenePlan } from './scenes';
import { playClick } from './sound';

type Clock = () => number;

const POST_COLOR = '#c9ced8';
const BAR_COLOR = '#eef1f6';

/** Text eines Elements setzen (nur bei Änderung). */
function setText(el: HTMLElement | null | undefined, text: string) {
  if (el && el.textContent !== text) el.textContent = text;
}

function setOpacity(el: HTMLElement | null | undefined, o: number) {
  if (!el) return;
  const v = o.toFixed(3);
  if (el.style.opacity !== v) el.style.opacity = v;
}

// --------------------------------------------------------------------------------------------- Messlatte --

function MeasureVisuals({ plan, clock, unit, sound }: { plan: Extract<ScenePlan['visuals'], { kind: 'measure' }>; clock: Clock; unit: LengthUnit; sound: boolean }) {
  const tc = useT().compare;
  const posts = useRef<(THREE.Group | null)[]>([]);
  const bars = useRef<(THREE.Group | null)[]>([]);
  const mats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const texts = useRef<(HTMLElement | null)[]>([]);
  const boxes = useRef<(HTMLElement | null)[]>([]);
  const clicked = useRef(new Set<number>());
  const geo = useMemo(() => {
    return plan.items.map((it) => {
      const top = it.heightMm + it.standMm;
      // Pfosten hinter (oder bei „Rücken an Rücken“ vor) der Person, Latte reicht über den Scheitel
      const back = it.postSide === 'back';
      const postX = back ? Math.min(it.backX, it.crown[0] - 120) - 45 : Math.max(it.frontX, it.crown[0] + 120) + 45;
      const front = back ? it.crown[0] + 150 : it.crown[0] - 150;
      return { top, postX, front, postH: top + 460, barLen: Math.abs(front - postX), barX: (front + postX) / 2 };
    });
  }, [plan.items]);
  useFrame(() => {
    const t = clock();
    plan.items.forEach((it, i) => {
      const g = geo[i]!;
      const appear = progress(t, it.drop - MEASURE_TIMING.appear, MEASURE_TIMING.appear, easeOutCubic);
      const post = posts.current[i];
      if (post) {
        post.scale.set(1, Math.max(1e-3, appear), 1);
        post.visible = appear > 0;
      }
      const drop = progress(t, it.drop, MEASURE_TIMING.drop, easeInCubic);
      const bar = bars.current[i];
      if (bar) {
        bar.position.set(0, g.top + 380 * (1 - drop), 0);
        bar.visible = appear > 0.6;
      }
      // Einrasten: kurzes Aufleuchten (und optional ein Klick-Ton)
      const flash = t >= it.land ? Math.max(0, 1 - (t - it.land) / 0.35) : 0;
      const m = mats.current[i];
      if (m) m.emissiveIntensity = 0.9 * flash;
      if (t >= it.land && !clicked.current.has(i)) {
        clicked.current.add(i);
        if (sound && t - it.land < 0.2) playClick();
      }
      const k = progress(t, it.land, MEASURE_TIMING.count, easeOutCubic);
      setText(texts.current[i], formatLength(countUp(it.heightMm, k), unit));
      setOpacity(boxes.current[i], t >= it.land ? 1 : 0);
    });
  });
  return (
    <>
      {plan.items.map((it, i) => {
        const g = geo[i]!;
        return (
          <group key={it.id} position={[it.placed.x, 0, it.placed.z]} rotation={[0, it.placed.yaw, 0]}>
            <group
              ref={(el) => {
                posts.current[i] = el;
              }}
            >
              <mesh position={[g.postX, g.postH / 2, 0]}>
                <boxGeometry args={[26, g.postH, 26]} />
                <meshStandardMaterial color={POST_COLOR} roughness={0.5} metalness={0.3} />
              </mesh>
            </group>
            <group
              ref={(el) => {
                bars.current[i] = el;
              }}
              visible={false}
            >
              <mesh position={[g.barX, 9, 0]}>
                <boxGeometry args={[g.barLen, 18, 230]} />
                <meshStandardMaterial
                  ref={(el) => {
                    mats.current[i] = el;
                  }}
                  color={BAR_COLOR}
                  emissive={it.color}
                  emissiveIntensity={0}
                  roughness={0.35}
                  metalness={0.2}
                />
              </mesh>
              <mesh position={[g.front + (g.front > g.postX ? -4 : 4), 9, 0]}>
                <boxGeometry args={[8, 22, 232]} />
                <meshStandardMaterial color={it.color} roughness={0.4} />
              </mesh>
              {/* Zahl oberhalb der Latte (verdeckt sie nicht) */}
              <Label position={[g.barX, 150, 0]} testId="measure-label">
                <div
                  className="dim-label anim-count"
                  style={{ borderLeftColor: it.color, opacity: 0 }}
                  ref={(el) => {
                    boxes.current[i] = el;
                  }}
                >
                  <b
                    ref={(el) => {
                      texts.current[i] = el;
                    }}
                  >
                    {formatLength(0, unit)}
                  </b>
                  {it.standMm > 0 && <span>{tc.measureTop(formatLength(it.heightMm + it.standMm, unit))}</span>}
                </div>
              </Label>
            </group>
          </group>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------------------------- Wachsen --

const unitBox = (() => {
  let g: THREE.BoxGeometry | null = null;
  return () => {
    if (!g) {
      g = new THREE.BoxGeometry(1, 1, 1);
      g.translate(0, 0.5, 0);
    }
    return g;
  };
})();

function GrowVisuals({ plan, clock, unit }: { plan: Extract<ScenePlan['visuals'], { kind: 'grow' }>; clock: Clock; unit: LengthUnit }) {
  const cols = useRef<(THREE.Mesh | null)[]>([]);
  const tops = useRef<(THREE.Group | null)[]>([]);
  const texts = useRef<(HTMLElement | null)[]>([]);
  useFrame(() => {
    const k = progress(clock(), GROW_TIMING.delay, GROW_TIMING.duration, easeInOutCubic);
    plan.items.forEach((it, i) => {
      const h = growHeight(it.heightMm, it.startMm, k).heightMm;
      cols.current[i]?.scale.set(28, Math.max(1e-3, h), 28);
      tops.current[i]?.position.set(it.base[0], it.base[1] + h + 40, it.base[2]);
      setText(texts.current[i], formatLength(h, unit));
    });
  });
  return (
    <>
      {plan.items.map((it, i) => (
        <group key={it.id}>
          <mesh
            ref={(el) => {
              cols.current[i] = el;
            }}
            geometry={unitBox()}
            position={it.base}
            scale={[28, it.startMm, 28]}
          >
            <meshStandardMaterial color={it.color} roughness={0.45} transparent opacity={0.85} />
          </mesh>
          <group
            ref={(el) => {
              tops.current[i] = el;
            }}
            position={[it.base[0], it.base[1] + it.startMm + 40, it.base[2]]}
          >
            <Label position={[0, 0, 0]} testId="grow-label">
              <div className="dim-label anim-count" style={{ borderLeftColor: it.color }}>
                <b
                  ref={(el) => {
                    texts.current[i] = el;
                  }}
                >
                  {formatLength(it.startMm, unit)}
                </b>
              </div>
            </Label>
          </group>
        </group>
      ))}
    </>
  );
}

// ------------------------------------------------------------------------------------------- Reichhöhe --

function ReachVisuals({ plan, clock, unit }: { plan: Extract<ScenePlan['visuals'], { kind: 'reach' }>; clock: Clock; unit: LengthUnit }) {
  const marks = useRef<(THREE.Group | null)[]>([]);
  const texts = useRef<(HTMLElement | null)[]>([]);
  const w = plan.wall;
  useFrame(() => {
    const k = progress(clock(), REACH_TIMING.delay, REACH_TIMING.raise, easeInOutSine);
    plan.items.forEach((it, i) => {
      // Marke steigt mit der Hand: vom Boden bis genau zur Reichhöhe
      const y = countUp(it.reachMm, k);
      const g = marks.current[i];
      if (g) {
        g.position.set(it.mark[0], y, it.mark[2]);
        g.visible = k > 0;
      }
      setText(texts.current[i], formatLength(y, unit));
    });
  });
  const wallRot: [number, number, number] = w.facing === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0];
  return (
    <>
      <mesh position={w.center} rotation={wallRot} receiveShadow>
        <planeGeometry args={[w.width, w.height]} />
        <meshStandardMaterial color="#9fb3cf" roughness={0.95} transparent opacity={0.16} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      {plan.items.map((it, i) => (
        <group
          key={it.id}
          ref={(el) => {
            marks.current[i] = el;
          }}
          position={[it.mark[0], 0, it.mark[2]]}
          visible={false}
        >
          <mesh>
            <boxGeometry args={it.along === 'z' ? [10, 16, 440] : [440, 16, 10]} />
            <meshStandardMaterial color={it.color} emissive={it.color} emissiveIntensity={0.35} roughness={0.4} />
          </mesh>
          <Label position={[0, 110, 0]} testId="reach-mark-label">
            <div className="dim-label anim-count" style={{ borderLeftColor: it.color }}>
              <b
                ref={(el) => {
                  texts.current[i] = el;
                }}
              >
                {formatLength(0, unit)}
              </b>
            </div>
          </Label>
        </group>
      ))}
    </>
  );
}

// ------------------------------------------------------------------------------------- Rücken an Rücken --

function HandVisuals({ plan, clock, unit, names }: { plan: Extract<ScenePlan['visuals'], { kind: 'hand' }>; clock: Clock; unit: LengthUnit; names: Map<string, string> }) {
  const tc = useT().compare;
  const h = plan.hand;
  const hand = useRef<THREE.Group>(null);
  const line = useRef<THREE.Mesh>(null);
  const text = useRef<HTMLElement | null>(null);
  const box = useRef<HTMLElement | null>(null);
  const y = h.tallCrown[1] + 9;
  const diff = Math.max(1, h.tallCrown[1] - h.shortCrown[1]);
  useFrame(() => {
    const st = handState(clock() - h.contact);
    const g = hand.current;
    if (g) {
      g.visible = st.visible > 0;
      g.scale.setScalar(Math.max(1e-3, st.visible));
      g.position.set(h.tallCrown[0] + (h.shortCrown[0] - h.tallCrown[0]) * st.along, y, h.tallCrown[2] + (h.shortCrown[2] - h.tallCrown[2]) * st.along);
    }
    const l = line.current;
    if (l) {
      l.visible = st.label > 0;
      l.scale.set(1, Math.max(1e-3, diff * easeOutCubic(clamp01(st.label * 1.6))), 1);
    }
    setOpacity(box.current, smoothstep(0, 0.25, st.label));
    setText(text.current, `Δ ${formatLength(countUp(h.diffMm, easeOutCubic(st.label)), unit)}`);
  });
  const tall = names.get(h.tallId) ?? '';
  const short = names.get(h.shortId) ?? '';
  return (
    <>
      <group ref={hand} visible={false}>
        {/* Flache Hand (stilisiert): Handfläche mit Fingern, waagerecht über dem Scheitel */}
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[105, 16, 86]} />
          <meshStandardMaterial color="#d9a98a" roughness={0.6} />
        </mesh>
        <mesh position={[95, -1, 0]}>
          <boxGeometry args={[90, 12, 80]} />
          <meshStandardMaterial color="#d9a98a" roughness={0.6} />
        </mesh>
        <mesh position={[-10, 0, 52]} rotation={[0, -0.5, 0]}>
          <boxGeometry args={[60, 12, 22]} />
          <meshStandardMaterial color="#d9a98a" roughness={0.6} />
        </mesh>
      </group>
      <mesh ref={line} geometry={unitBox()} position={[h.shortCrown[0], h.shortCrown[1], h.shortCrown[2] + 40]} visible={false}>
        <meshStandardMaterial color="#f0b429" emissive="#f0b429" emissiveIntensity={0.5} />
      </mesh>
      <Label position={[(h.shortCrown[0] + h.tallCrown[0]) / 2, h.tallCrown[1] + 230, h.shortCrown[2]]} testId="hand-diff-label">
        <div
          className="dim-label anim-count hand-diff"
          style={{ opacity: 0 }}
          ref={(el) => {
            box.current = el;
          }}
        >
          <b
            ref={(el) => {
              text.current = el;
            }}
          >
            Δ {formatLength(0, unit)}
          </b>
          <span>{h.diffMm < 5 ? tc.handSame(tall, short) : tc.handTaller(tall, short)}</span>
          {Math.abs(h.bodyDiffMm - h.diffMm) > 1 && <span>{tc.handBodyDiff(formatLength(h.bodyDiffMm, unit))}</span>}
        </div>
      </Label>
    </>
  );
}

// ------------------------------------------------------------------------------------------- Blickwinkel --

/** Blickwinkel als Text („Blick 5,2° nach oben“). */
export function gazeText(tc: ReturnType<typeof useT>['compare'], angleRad: number): string {
  const deg = (angleRad * 180) / Math.PI;
  const txt = `${formatNumber(Math.abs(deg), 1)}°`;
  return Math.abs(deg) < 0.05 ? tc.gazeLevel : deg > 0 ? tc.gazeUp(txt) : tc.gazeDown(txt);
}

function GazeVisuals({ items, at, clock, unit, ego, names }: { items: GazeItem[]; at: number; clock: Clock; unit: LengthUnit; ego: boolean; names: Map<string, string> }) {
  const tc = useT().compare;
  const boxes = useRef<(HTMLElement | null)[]>([]);
  useFrame(() => {
    const o = smoothstep(at, at + 0.5, clock());
    for (const b of boxes.current) setOpacity(b, o);
  });
  return (
    <>
      {items.map((g, i) => {
        const rise = formatLength(Math.abs(g.riseMm), unit);
        return (
          <Label key={g.id} position={g.anchor} testId={ego ? 'ego-angle-label' : 'gaze-label'}>
            <div
              className="dim-label anim-count gaze"
              style={{ borderLeftColor: g.color, opacity: 0 }}
              ref={(el) => {
                boxes.current[i] = el;
              }}
            >
              {ego && <b>{names.get(g.id) ?? ''}</b>}
              {ego ? <span className="gaze-line">{tc.egoAngle(gazeText(tc, g.angleRad))}</span> : <b>{gazeText(tc, g.angleRad)}</b>}
              <span>{g.riseMm >= 0 ? tc.eyesHigher(rise) : tc.eyesLower(rise)}</span>
            </div>
          </Label>
        );
      })}
    </>
  );
}

// ------------------------------------------------------------------------------------------------ Gesamt --

export function SceneVisuals({ plan, clock, unit, sound, names }: { plan: ScenePlan; clock: Clock; unit: LengthUnit; sound: boolean; names: Map<string, string> }) {
  const invalidate = useThree((s) => s.invalidate);
  // Einblendungen laufen mit der Szene; danach noch einige Bilder (bis alle Beschriftungen eingehängt und
  // beschrieben sind – auch bei „Bewegung reduzieren“, wo die Szene sofort am Ende steht), dann kein Dauer-Rendern
  const after = useRef(0);
  useFrame(() => {
    if (clock() < plan.duration) {
      after.current = 0;
      invalidate();
    } else if (after.current < 30) {
      after.current++;
      invalidate();
    }
  });
  const v = plan.visuals;
  switch (v.kind) {
    case 'measure':
      return <MeasureVisuals plan={v} clock={clock} unit={unit} sound={sound} />;
    case 'grow':
      return <GrowVisuals plan={v} clock={clock} unit={unit} />;
    case 'reach':
      return <ReachVisuals plan={v} clock={clock} unit={unit} />;
    case 'hand':
      return <HandVisuals plan={v} clock={clock} unit={unit} names={names} />;
    case 'gaze':
      return <GazeVisuals items={v.items} at={v.at} clock={clock} unit={unit} ego={false} names={names} />;
    case 'ego':
      return <GazeVisuals items={v.items} at={1.2} clock={clock} unit={unit} ego names={names} />;
    default:
      return null;
  }
}

