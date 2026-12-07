// The Fight Arena's edge (Ed, 2026-11-30: "Generate a fractal shape similar to the size and shape we encounter in the game"; the
// line itself "Just a line", drawn only: render/view/fightNull.ts). The game's own areas come from the fractal jittered Voronoi
// partition (rules/partition.ts), cut after the world is warped so areas vary in size (rules/map/frame.ts); here the same
// partition and warp, with the same tuning (borderLayers, siteMargin, areaSize × areaScale, areaSizeVariance), seeded from the
// fight's seed, and one of its areas taken whole: an area of the size and shape a night has, the same seed the same shape. Only its
// outline: the points along its edge, as offsets in metres from the fight's middle. Nothing in the rules reads it. No drawing here.
import { makePartition } from "./partition";
import { vnoise } from "./random";
import type { Tuning } from "./tuning";

type OutlineTuning = Pick<Tuning, "areaSize" | "areaScale" | "areaSizeVariance" | "borderLayers" | "siteMargin">;

export interface FightOutline {
  /** Points along the edge (x, z pairs, metres from the fight's middle), about `step` apart. */
  points: Float32Array;
  /** The area's cell in its partition (which one of the seed's areas it is). */
  cell: readonly [number, number];
  /** What the outline holds, as a grid (rules/arenaArea.ts: the pack's area is the outline): `n` × `n` cells `step` m apart, the
   *  first at (-R, -R) m from the fight's middle, 1 inside (the area joined to the middle, its holes filled), 0 outside. */
  grid: { R: number; step: number; n: number; inside: Uint8Array };
}

/** The outline of an area for the fight with seed `seed`: the first of the seed's areas (along a row of cells) that holds a circle of
 *  `room` metres round the fight's middle (where she and the pack start), else the one that held most of it. `step`: the spacing of
 *  the samples (the line's sparks), in metres. */
export function fightOutline(seed: number, tuning: OutlineTuning, room: number, step = 1.6): FightOutline {
  const A = tuning.areaSize * tuning.areaScale, L = 3, V = Math.max(0, Math.min(1, tuning.areaSizeVariance)) * L * 0.3;
  const shapeSeed = (Math.imul(seed >>> 0, 2654435761) >>> 0) % 1_000_000; // (the fight's seed spread: neighbouring seeds, unrelated areas)
  const part = makePartition(shapeSeed, tuning.borderLayers, undefined, { margin: tuning.siteMargin ?? 0 });
  // The map's warp (rules/map/frame.ts toPart): world metres to partition cells, areas bigger in some stretches and smaller in others.
  const toPart = (x: number, z: number): [number, number] => {
    const u = x / A, v = z / A;
    return [u + V * (vnoise(u / L, v / L, shapeSeed + 91) - 0.5) * 2, v + V * (vnoise(u / L, v / L, shapeSeed + 92) - 0.5) * 2];
  };
  const owns = (cx: number, cy: number, x: number, z: number) => { const c = part.partition(...toPart(x, z)); return c[0] === cx && c[1] === cy; };
  // The area: its site's place in the world (unwarped, near enough: the circle test below is in the warped world), and how much of
  // the circle round it is its own.
  let best = { cx: 0, cy: 0, x: 0, z: 0, held: -1 };
  for (let k = 0; k < 24 && best.held < 1; k++) {
    const cx = k, cy = 0, s = part.site(cx, cy), x = s[0] * A, z = s[1] * A;
    let held = 0;
    const N = 48;
    for (let i = 0; i < N; i++) for (const r of [room * 0.5, room]) {
      const a = (i / N) * Math.PI * 2;
      if (owns(cx, cy, x + Math.cos(a) * r, z + Math.sin(a) * r)) held++;
    }
    held /= N * 2;
    if (owns(cx, cy, x, z) && held > best.held) best = { cx, cy, x, z, held };
  }
  const { cx, cy, x: ox, z: oz } = best;
  // Sample a square round it, then keep the part joined to the middle with its holes filled: one closed outline, no islands.
  const R = A * 1.6, n = Math.ceil((2 * R) / step) + 1, at = (i: number) => -R + i * step;
  const inside = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) inside[j * n + i] = owns(cx, cy, ox + at(i), oz + at(j)) ? 1 : 0;
  const mid = Math.round(R / step), joined = flood(n, (i, j) => inside[j * n + i] === 1, mid, mid);
  // (the outside: everything not joined that the square's edge reaches without crossing the area)
  const outside = flood(n, (i, j) => joined[j * n + i] === 0, -1, -1);
  const pts: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (outside[j * n + i]) continue;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= n || jj >= n || outside[jj * n + ii]) { pts.push(at(i) + di * step * 0.5, at(j) + dj * step * 0.5); }
    }
  }
  const held = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) held[k] = outside[k] ? 0 : 1;
  return { points: Float32Array.from(pts), cell: [cx, cy], grid: { R, step, n, inside: held } };
}

/** The cells reached from (i, j) through cells where `ok` holds, 4-connected; from (-1, -1): from every edge cell where it holds. */
function flood(n: number, ok: (i: number, j: number) => boolean, i0: number, j0: number): Uint8Array {
  const seen = new Uint8Array(n * n), stack: number[] = [];
  const push = (i: number, j: number) => { if (i >= 0 && j >= 0 && i < n && j < n && !seen[j * n + i] && ok(i, j)) { seen[j * n + i] = 1; stack.push(j * n + i); } };
  if (i0 < 0) for (let k = 0; k < n; k++) { push(k, 0); push(k, n - 1); push(0, k); push(n - 1, k); }
  else push(i0, j0);
  while (stack.length) {
    const c = stack.pop()!, i = c % n, j = (c - i) / n;
    push(i + 1, j); push(i - 1, j); push(i, j + 1); push(i, j - 1);
  }
  return seen;
}
