// The Fight Arena's great stump (Ed, 2026-11-30: "It should have a stump with the sigils of the spawned creatures", at the "Arena's
// middle, pack beside it"): a wild area's great stump at the arena's middle (app/fightArena.ts arenaLook; she starts above it), drawn
// lying on the ground as render/view/home.ts drawMarkers draws an area's, in a batch of its own that the null arena keeps (its name,
// render/view/fightNull.ts), with the sigil column a wild area's stump shows over it (render/leash/stones.ts, its stack the pack's:
// rules/stoneStacks.ts stoneStack with rules/arenaArea.ts ARENA_STONE, so a sigil goes as its creature falls). Its form is the one
// the night deals an area of the pack's (first) kind, else any wild area's. Scenery only: no soundsystem comes to it, and no spell is
// cast on it (rules/stoneStacks.ts castingStone looks only at the map's areas).
import { SPRITE_UNIFORMS, SpriteBatch, asFloor } from "../sprites";
import * as THREE from "three";
import { AREA_TYPES } from "../../rules/map";
import { castOn } from "../../rules/stoneStacks";
import { ARENA_STONE } from "../../rules/arenaArea";
import { stumpId } from "../artBuild";
import { groundHeight } from "../height";
import type { StumpSpec } from "../../rules/stumps";
import type { View } from "../view";
import type { FightArenaLook } from "./fightNull";

interface ArenaStump { kinds: string; spec: { spec: StumpSpec; flip: boolean } | null; batch: SpriteBatch | null; id: string }
const stumps = new WeakMap<View, ArenaStump>();

/** Each frame, after the markers (render/view/frame.ts): the arena's stump and its sigils with a fight on (`look`), else none. */
export function drawArenaStump(v: View, look: FightArenaLook | null): void {
  let s = stumps.get(v);
  if (!look) { if (s?.batch) s.batch.set([]); return; }
  if (!s) stumps.set(v, (s = { kinds: "", spec: null, batch: null, id: "" }));
  const kinds = look.kinds.join(",");
  if (s.kinds !== kinds || !s.spec) { s.kinds = kinds; s.spec = stumpFor(v, look.kinds); }
  const art = s.spec && v.assets.stumpArt(s.spec.spec, true); // (baked as it's first wanted: drawn once it's in)
  if (!s.spec || !art) return;
  const id = stumpId(s.spec.spec);
  if (s.id !== id) {
    s.batch?.release(); s.batch?.meshes.forEach(m => m.removeFromParent());
    const b = asFloor(new SpriteBatch(art.atlas, v.mpp, { scenery: true, flat: true, absolute: true, lie: art.art.depth }).name("Fight arena stump"));
    for (const m of b.meshes) Object.assign(m.material as THREE.Material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); // (as an area's: render/island.ts stumpBatch)
    v.scene.add(...b.meshes);
    s.batch = b; s.id = id;
  }
  // (its near edge, the rows below the cut's middle nearer the camera, along the ground; its cut's middle on the arena's middle: as
  // render/view/home.ts lays an area's)
  const Rt = SPRITE_UNIFORMS.uRight.value, frame = art.atlas.frames[0], flip = s.spec.flip, a = art.art;
  const dx = (a.top.x - frame.w / 2) * v.mpp * (flip ? -1 : 1), toward = (frame.h - a.top.y) * v.mpp * a.depth;
  s.batch!.set([{ x: look.x - Rt.x * dx - Rt.z * toward, y: groundHeight(look.x, look.z) + 0.03, z: look.z - Rt.z * dx + Rt.x * toward, frame, flip }]);
  // its sigils over it, from its cut, as a wild area's stump's (render/view/home.ts: its column clear over her head on its middle)
  const t = v.game.tuning;
  if (castOn(t)) v.leashView.stones.push({ key: ARENA_STONE, x: look.x, z: look.z, top: Math.max(a.height, (v.witchTall || 2.1) + (t.runeMarkers.stump?.stack ?? 0)), roots: a.roots.map(r => r * v.mpp), flip });
}

/** The stump the night deals an area of the first of `kinds` that has one, else any wild area's (render/markers.ts MarkerArt.stump). */
function stumpFor(v: View, kinds: readonly string[]): { spec: StumpSpec; flip: boolean } | null {
  const map = v.game.map, [hx, hy] = map.centreCell, wild = map.cells.filter(([cx, cy]) => cx !== hx || cy !== hy);
  for (const k of kinds) for (const c of wild) if (AREA_TYPES[map.typeOf(c[0], c[1])].creature === k) { const s = v.markerArt.stump(c); if (s) return s; }
  for (const c of wild) { const s = v.markerArt.stump(c); if (s) return s; }
  return null;
}
