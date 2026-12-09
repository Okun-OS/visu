/**
 * Schnittfläche des Körpernetzes in einer waagerechten Ebene (rein, ohne 3D-Bibliothek): z. B. um einen auf die
 * Füße zugeschnittenen Körper oben sauber abzudecken (sonst blickt man von oben in das offene Bein).
 */

/** Konvexe Hülle (Andrew-Monotone-Chain), gegen den Uhrzeigersinn in (a, b); ohne doppelte Endpunkte. */
export function convexHull(points: readonly (readonly [number, number])[]): [number, number][] {
  const pts = [...points].map((p) => [p[0], p[1]] as [number, number]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  if (pts.length < 3) return pts;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/**
 * Schnitt der Beine mit der Ebene y = `y`: Kanten der Dreiecke, die die Ebene kreuzen, ergeben Schnittpunkte (x, z);
 * je Bein (links z < 0, rechts z > 0) deren konvexe Hülle. Nur gerenderte Vertices (`renderCount`).
 */
export function legSections(positions: Float32Array, indices: Uint16Array | Uint32Array, renderCount: number, y: number): { L: [number, number][]; R: [number, number][] } {
  const pts = { L: [] as [number, number][], R: [] as [number, number][] };
  const edge = (a: number, b: number) => {
    const ya = positions[a * 3 + 1]! - y;
    const yb = positions[b * 3 + 1]! - y;
    if (ya * yb > 0 || ya === yb) return;
    const t = ya / (ya - yb);
    const x = positions[a * 3]! + (positions[b * 3]! - positions[a * 3]!) * t;
    const z = positions[a * 3 + 2]! + (positions[b * 3 + 2]! - positions[a * 3 + 2]!) * t;
    (z < 0 ? pts.L : pts.R).push([x, z]);
  };
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i]!;
    const b = indices[i + 1]!;
    const c = indices[i + 2]!;
    if (a >= renderCount || b >= renderCount || c >= renderCount) continue;
    edge(a, b);
    edge(b, c);
    edge(c, a);
  }
  return { L: convexHull(pts.L), R: convexHull(pts.R) };
}
