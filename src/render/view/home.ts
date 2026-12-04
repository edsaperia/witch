// Home's pieces (from render/view.ts, issue #122): the rune stones' markers, beacons, symbols and wave
// numbers, the dancefloor's ring of speakers, and the treehouse stood on its spot.
import * as Art from "../../../art/generator.js";
import * as THREE from "three";
import { LIGHT_UNIFORMS } from "../lighting";
import { AREA_TYPES } from "../../rules/map";
import { type Beacon, type Laser, MARKER_LEVELS, type Mote } from "../markers";
import { SPRITE_UNIFORMS, SpriteBatch, type SpriteInstance } from "../sprites";
import type { WaveNumber } from "../waveNumbers";
import { beatAt, beatTime } from "../../rules/beat";
import { candleCount, candleMelt, candleRed } from "../../rules/knockout";
import { canopyShown } from "../../rules/witch";
import { deckOf, type Deck } from "../../rules/treehouse";
import { atDecks } from "../../rules/wakeUp";
import { groundHeight } from "../height";
import { cellKey, spawnMarkers, waveCountdown, wavePlan } from "../../rules/party";
import { leyKey } from "../../rules/leylines";
import { columnShown, leyReachTimes } from "../../rules/leypulse";
import { routeSeen } from "../../rules/hatSpells";
import { speakerBoot } from "../../rules/game";
import type { ForestLight, View } from "../view";
import { focusOf, inView, overBulge } from "./culling";
import { mark } from "./pops";
import { danceStoneKey, ringStoneKey, stumpId } from "../artBuild";
import type { TrunkShadow } from "../trunkShadows";
import type { RingSpeaker } from "../lasers";
import { STONE_FACE, stumpNoteSize } from "../leash/stones";
import { areaTopRanks, EMPTY_STONE, EMPTY_STONE_LIGHT, rankKnobs, stoneKnobs, stoneRank } from "../leash/ranks";
import { STUMP_WISPS, stumpWisps, type WispLight } from "../stumpWisps";

/** The wave numbers' colour over areas the party has reached (spent). */
const SPENT = new THREE.Vector3(0.7, 0.7, 0.8);

/** A 💌's sparkle as it vanishes at a slowed circle's edge: pink-white. */
const SPARKLE_RGB = new THREE.Vector3(1, 0.75, 0.9);

/** The markers' motes: one list, its records pooled (a record a mote a frame before, dozens a stone). */
const MOTES: Mote[] = [], MOTE_POOL: Mote[] = [];
let moteN = 0;
/** The wild stumps' wisps' lights this frame (render/stumpWisps.ts), the nearest kept. */
const WISP_LIGHTS: WispLight[] = [];
// Rank sigils' stones (render/leash/ranks.ts areaTopRanks): each area's top rank this frame, and the colours by it (the ranks', unlit).
const TOP = new Map<string, number>(), RANK_RGB: THREE.Vector3[] = [];
/** The great stumps' instances this frame, by their baked stump (reused: render/view/home.ts drawMarkers). */
const STUMP_LISTS = new Map<string, SpriteInstance[]>(), NONE: SpriteInstance[] = [];
function mote(x: number, y: number, z: number, colour: THREE.Vector3, alpha: number, size = 0): void {
  let m = MOTE_POOL[moteN];
  if (!m) MOTE_POOL[moteN] = m = { x, y, z, colour, alpha, size };
  else { m.x = x; m.y = y; m.z = z; m.colour = colour; m.alpha = alpha; m.size = size; }
  MOTES.push(m); moteN++;
}

/** The spawn markers (rune stones where soundsystems will come): their sprites, beacons and
 *  motes; returns the lights of the nearest. */
export function drawMarkers(v: View, time: number): ForestLight[] {
  const g = v.game, t = g.tuning, R = t.runeMarkers, w = g.witch, range = t.haze.far + 20, mc = v.markerCache;
  if (mc.wave !== g.party.wave || mc.n !== g.party.areas.size) { mc.wave = g.party.wave; mc.n = g.party.areas.size; mc.list = g.map.zoo?.layout || g.map.empty ? [] : spawnMarkers(g.party, g.map); } // (the zoo's islands: only their animals, no runestones; the coordinator on Ed's spec, 2026-10-26; nor the Fight Arena's empty island)
  const cd = waveCountdown(g.party, g.map, time), build = g.party.paused ? 0 : cd.gone;
  const phase = (beatTime(g.beat, time) * t.beat.bpm) / 60, beat = Math.pow(0.5 + 0.5 * Math.cos(phase * Math.PI * 2), 2); // 1 on the beat
  const inst: SpriteInstance[] = [], lights: ForestLight[] = [], beacons: Beacon[] = [], motes = MOTES, lasers: Laser[] = [];
  motes.length = 0; moteN = 0;
  const WT = { ...STUMP_WISPS, ...R.stump?.wisps }; WISP_LIGHTS.length = 0;
  const scale = R.scale / v.markerArt.scale; // (baked at its size: 1)
  const casts = !!t.shadows.trunks?.scenery, cast: TrunkShadow[] = [];
  // Rank sigils on (baked so: MarkerArt.ranked), each stone in its area's top rank's colour, or unlit with nobody home (Ed, 2026-10-27);
  // else its species' neon.
  const ranked = v.markerArt.ranked, stones = stoneKnobs(t), stonesRange = stones.range;
  v.leashView.stones.length = 0;
  if (ranked) {
    areaTopRanks(g.creatures, TOP);
    const C = [...rankKnobs(t).enemy, [70, 80, 110]]; // (an empty one's light: cold moonlight, dim: EMPTY_STONE_LIGHT)
    C.forEach((c, i) => (RANK_RGB[i] ??= new THREE.Vector3()).set(c[0] / 255, c[1] / 255, c[2] / 255));
  }
  v.island.markerGlow.value = ranked ? rankKnobs(t).stoneGlow : 1; // (live: the pause page's Rune stone glow)
  const variant = (cell: readonly [number, number]) => ranked ? stoneRank(TOP, cell) : 0;
  const stoneCol = (cell: readonly [number, number]): THREE.Vector3 => ranked ? RANK_RGB[variant(cell)] : v.markerArt.colour.get(AREA_TYPES[g.map.typeOf(cell[0], cell[1])].creature)!;
  const col = (cell: readonly [number, number]) => { const c = stoneCol(cell); return c ? [c.x, c.y, c.z] : [0.8, 0.7, 1]; };
  const stumps = !!v.markerArt.stumps; // (the great stumps: drawn below, every area's, in place of the stones)
  // (an area's stump as baked so far: its art comes as it's wanted, AssetLibrary.stumpArt; urgent: on screen soon)
  const stumpOf = (cell: readonly [number, number], urgent = false) => { const s = v.markerArt.stump(cell); if (!s) return null; const a = v.assets.stumpArt(s.spec, urgent); return a ? { spec: s.spec, flip: s.flip, atlas: a.atlas, art: a.art } : null; };
  // (m: the stone's drawn height; on a stump, its column clear over her head as she stands on the rings' middle to cast, Ed 2026-10-29:
  // "high enough over the centre of the stump that the witch can stand underneath and not overlap it": her drawn height and `stack` m)
  const overHer = (v.witchTall || 2.1) + (R.stump?.stack ?? 0);
  const topOf = (cell: readonly [number, number]) => stumps ? Math.max(stumpOf(cell)?.art.height ?? 1, overHer) : v.markerArt.height(cell) * v.mpp * scale;
  const stone = (x: number, z: number, cell: readonly [number, number], level: number, y = 0) => {
    if (stumps) return true;
    const frame = v.markerArt.atlas.frames[v.markerArt.frame(cell, level, variant(cell))];
    if (!inView(v, x, z, frame.w * v.mpp * scale, frame.h * v.mpp * scale, 6)) return false;
    inst.push({ x, y, z, frame, flip: false, scale, fresh: mark(v, "marker", x, z, frame.h * v.mpp * scale) });
    // its shadow from her glow and the fires, as the scenery's (render/view/scenery.ts), shorter as it sinks
    const h = frame.h * v.mpp * scale, up = Math.max(0, Math.min(1, 1 + y / h));
    if (up > 0.05 && casts) cast.push({ x, z, w: frame.w * v.mpp * scale, h: h * up, frame, flip: false, scenery: true, glow: { rgb: col(cell), k: level > 0 ? 1 : 0.6 } }); // (glowing: a soft shade of its own colour)
    return true;
  };
  const near: { d: number; l: ForestLight }[] = [];
  // Ed (2026-10-06): "The column of light above a runestone first appears when the leyline meets it": when the line's
  // tip reaches each stone (rules/leypulse.ts, the line's own reveal), worked out again when the line changes, and twice a second
  // (its times ahead are by the pulse's speed now, which a knockdown's BPM raises).
  const lp = v.leyParty ?? g.party, rk = `${leyKey(lp)}:${g.party.spellAt ?? "-"}:${g.party.bootUntil}:${Math.floor(g.clock.time * 2)}`; // (the line's own party: leyLines.advance)
  if (v.leyReach.key !== rk) v.leyReach = { key: rk, times: leyReachTimes(lp, g.map, g.clock.time) };
  const FLARE = R.flare.time, allSeen = g.party.spellAt !== null && routeSeen(g); // (the Route-seer hat worn: every beacon up, rules/hatSpells.ts; none before the party, as the line: Ed, 2026-10-26)
  // (drawn, and lit, round the view's focus: her, or a sail's dive's aim, so the stones and stumps the dive flies over show; Ed,
  // 2026-11-06: "Campfires are nice to see, as are stumps"; her own sigils and notes by her, as ever)
  const fo = focusOf(v);
  for (const m of mc.list) {
    const d = Math.hypot(m.x - w.x, m.z - w.z), df = Math.hypot(m.x - fo.x, m.z - fo.z);
    // Register visible stump notes independently of the column and marker draw ranges.
    let iconSize: number | undefined;
    if (ranked && stumps && t.cast?.on) {
      const [x, y] = v.screenOf(m.x, 0.3, m.z);
      if (Math.abs(x) <= 1 && Math.abs(y) <= 1) {
        const right = SPRITE_UNIFORMS.uRight.value;
        const [edge] = v.screenOf(m.x + right.x, 0.3 + right.y, m.z + right.z);
        const pxPerMetre = Math.abs(edge - x) * v.canvas.clientWidth / 2;
        iconSize = stumpNoteSize(stones.size, pxPerMetre);
      }
    }
    if (iconSize !== undefined && (d >= stonesRange || d > range))
      v.leashView.stones.push({ key: m.key, x: m.x, z: m.z, top: 0, iconSize });
    if (df > range) continue;
    const col = stoneCol(m.cell), dim = ranked && variant(m.cell) === EMPTY_STONE ? EMPTY_STONE_LIGHT : 1;
    // Awake: brighter on the beat, more so as the countdown runs out; dormant: a steady glow.
    const level = m.awake ? 1 + Math.round(Math.min(1, beat * (0.4 + 0.6 * build)) * (MARKER_LEVELS - 2)) : 0;
    stone(m.x, m.z, m.cell, level);
    // The beam and laser rise from the top of the stone, not from inside it.
    const top = topOf(m.cell);
    if (ranked && d < stonesRange) { // (its sigils over it: render/leash/stones.ts; on a stump, from its cut, and the analyser on its cut)
      const s = stumps ? stumpOf(m.cell) : null;
      v.leashView.stones.push({ key: m.key, x: m.x, z: m.z, top: stumps ? top : top * STONE_FACE, iconSize, ...(s ? { roots: s.art.roots.map(r => r * v.mpp), flip: s.flip } : {}) });
    }
    const A = R.awake, D = R.dormant;
    const strength = (m.awake ? (A.light + A.lightBuild * build) * (0.55 + 0.45 * beat) : D.light) * dim;
    // (the trees, props and scenery round it cast shadows from it, as from a campfire, thrown from the stone itself, not from its
    // light's spot in front of it, so the stone casts none of its own: render/trunkShadows.ts; Ed, 2026-10-13)
    if (df < R.lightRange && !stumps) near.push({ d: df, l: { x: m.x, y: 0.5, z: m.z + 1.5, reach: m.awake ? A.reach : D.reach, rgb: col, strength, shadow: { x: m.x, y: 1.5, z: m.z, k: m.awake ? 1 : 0.7 } } });
    // A wild stump's clearing (before its soundsystem): no light of its own, eerie moonlight and a few pale wisps drifting round it,
    // the nearest few lighting the ground (Ed, 2026-10-29: "more like eerie moonlight ... blue/green/white wisps ... that move around
    // the stump area. Remove the current lighting"; render/stumpWisps.ts). (Its sigils' mixed light, runeMarkers.stump.light, is gone.)
    if (stumps) stumpWisps(WT, m.cell, m.x, m.z, df, time, mote, WISP_LIGHTS);
    // Awake: a column of light and a thin laser straight up (Ed, v149: "let's see both"); dormant:
    // only the faint column above the canopy. The beams grow as the
    // countdown to the stone's wake runs (Ed, 2026-10-04): the next stone's from half to full,
    // the after-next's up to half.
    const grow = m.stage === "next" ? 0.5 + 0.5 * build : m.stage === "afterNext" ? 0.15 + 0.35 * build : 1;
    // Not reached by the line yet: no column, no laser (its dim rune glow above is all, findable up close, not from the
    // treetops). Reached: the column shoots up with a flare-up as the line meets it, and stays.
    const shown = columnShown(allSeen ? -Infinity : v.leyReach.times?.get(m.key), time, FLARE);
    if (!shown) continue;
    const { up, flare } = shown;
    if (flare > 0) near.push({ d: d - 1e3, l: { x: m.x, y: 3, z: m.z, reach: R.awake.reach * 1.5, rgb: col, strength: R.flare.light * flare, shadow: { x: m.x, y: 3, z: m.z, k: flare } } });
    beacons.push({ x: m.x, z: m.z, colour: col, strength: dim * (m.awake ? A.beam * (0.6 + 0.4 * beat) * (1 + build) : m.stage === "afterNext" ? A.beam * 0.6 : D.beam) * (1 + 2 * flare), base: top, height: R.beamHeight * grow * up });
    if (m.awake) lasers.push({ x: m.x, z: m.z, colour: col, strength: dim * R.laser.opacity * (0.55 + 0.45 * beat) * (0.7 + 0.6 * build), width: R.laser.width, height: R.laser.length * grow * up, base: top });
    if (m.awake) {
      const n = Math.round((A.motes + A.moteBuild * build) * dim);
      for (let i = 0; i < n; i++) {
        const s = (m.cell[0] * 31 + m.cell[1] * 17 + i * 7.3) % 1 || 0.37 * (i + 1) % 1, rise = ((time * (0.25 + 0.15 * ((i * 0.618) % 1)) + i / n) % 1);
        const a = i * 2.399 + m.cell[0];
        mote(m.x + Math.cos(a) * (0.6 + rise * 1.4), 0.6 + rise * (A.moteRise ?? 7), m.z + Math.sin(a) * (0.6 + rise * 1.4), col, (1 - rise) * (0.5 + 0.5 * beat) * (0.6 + s * 0.4) * (A.moteBright ?? 1));
      }
    }
  }
  // The stones the party has just reached: they flare and sink as the soundsystems arrive.
  for (const a of g.party.areas.values()) {
    if (!a.soundsystem || time - a.at > R.flare.time || time < a.at) continue;
    const k = (time - a.at) / R.flare.time, col = stoneCol(a.cell);
    const s0 = g.map.soundsystemSpot(a.cell[0], a.cell[1]);
    stone(s0.x, s0.z, a.cell, MARKER_LEVELS - 1, -k * k * 4 * scale);
    near.push({ d: 0, l: { x: s0.x, y: 2.5, z: s0.z, reach: R.awake.reach * 1.5, rgb: col, strength: R.flare.light * (1 - k), shadow: { x: s0.x, y: 2.5, z: s0.z, k: 1 - k } } });
  }
  // (the wild stumps' wisps' lights: only the nearest few, so the markers' eight have room for the flares)
  WISP_LIGHTS.sort((p, q) => p.d - q.d);
  for (let i = 0; i < Math.min(WT.lights, WISP_LIGHTS.length); i++) { const L = WISP_LIGHTS[i]; near.push({ d: L.d, l: { x: L.x, y: L.y, z: L.z, reach: L.reach, rgb: L.rgb, strength: L.strength } }); }
  near.sort((p, q) => p.d - q.d);
  for (const n of near.slice(0, 8)) lights.push(n.l);
  // The spell's rainbow light going round its stump as the dial fills (render/leash/stones.ts castLight: last frame's, the leash drawn
  // after the lights are set)
  const CL = v.leashView?.stoneView.castLight, CK = R.stump?.ring.light;
  if (CL && CK) lights.push({ x: CL.x, y: CK.height, z: CL.z, reach: CK.reach, rgb: new THREE.Vector3(...CL.rgb), strength: CK.strength * CL.k });
  // Every area's great stump (but home's), partified or not: a floor under everything standing, lying on the ground (render/sprites.ts
  // `lie`: its rows away from the camera as the art's camera saw them, so its roots meet the ground at any pitch; Ed, 2026-10-29,
  // "Stumps do not sit on the ground"), with its rings' middle on its spot: where she casts, the soundsystem stands and the analyser
  // turns (Ed: "Music spell should be right in the centre of the stump rings"). It has no height in play: the cut is drawn at the
  // ground's, so everything on it stands on the ground at its spot.
  // (the stumps a wave has just partified, gone from the markers: their analyser fills out at once as the soundsystem rises, render/leash/
  // stones.ts; Ed, 2026-10-29)
  const WV = R.stump?.ring.wave;
  if (stumps && WV) for (const [key, a] of g.party.areas) {
    if (a.early || !(g.clock.time - a.at <= t.party.transition + WV.hold + WV.fade) || g.clock.time < a.at) continue;
    const s = stumpOf(a.cell), q = g.map.soundsystemSpot(a.cell[0], a.cell[1]);
    if (s && Math.hypot(q.x - w.x, q.z - w.z) < stonesRange) v.leashView.stones.push({ key, x: q.x, z: q.z, top: 0, roots: s.art.roots.map(r => r * v.mpp), flip: s.flip });
  }
  if (stumps) {
    const Rt = SPRITE_UNIFORMS.uRight.value, [hx, hy] = g.map.centreCell, lists = STUMP_LISTS;
    for (const l of lists.values()) l.length = 0;
    if (!g.map.zoo?.layout && !g.map.empty) for (const [cx, cy] of g.map.cells) { // (none on the Fight Arena's empty island: its own stump, render/view/fightStump.ts)
      if ((cx === hx && cy === hy) || !g.map.playable(cx, cy)) continue;
      const q = g.map.soundsystemSpot(cx, cy), d = Math.hypot(q.x - fo.x, q.z - fo.z);
      if (d > range) continue;
      const s = stumpOf([cx, cy], d < range * 0.6);
      if (!s) continue;
      // (its near edge, the rows below the cut's middle nearer the camera, along the ground; its cut's middle on the spot)
      const frame = s.atlas.frames[0], dx = (s.art.top.x - frame.w / 2) * v.mpp * (s.flip ? -1 : 1), toward = (frame.h - s.art.top.y) * v.mpp * s.art.depth;
      const at = { x: q.x - Rt.x * dx - Rt.z * toward, y: groundHeight(q.x, q.z) + 0.03, z: q.z - Rt.z * dx + Rt.x * toward };
      if (!inView(v, at.x, at.z, frame.w * v.mpp, frame.h * v.mpp * s.art.depth, 6)) continue; // (its box reaching north from its near edge over all its rows)
      const id = stumpId(s.spec); let l = lists.get(id); if (!l) lists.set(id, (l = []));
      v.island.stumpBatch(id, s.atlas, v.mpp, s.art.depth);
      l.push({ ...at, frame, flip: s.flip, fresh: mark(v, "marker", q.x, q.z, frame.h * v.mpp) });
    }
    for (const [id, b] of v.island.stumpBatches) b.set(lists.get(id) ?? NONE);
  }
  v.markerBatch.set(inst);
  if (casts || v.trunkShadowBatches.has("markers")) { // (a batch of their own: their atlas)
    let b = v.trunkShadowBatches.get("markers");
    if (!b) { b = v.island.markerShadowBatch(); v.trunkShadowBatches.set("markers", b); }
    b.set(cast);
  }
  // A 💌 that left a slowed circle outward vanishes in a small sparkle at its edge (render/slowtime.ts): 8 motes bursting
  // out and fading over SPARKLE seconds of real time.
  const now = LIGHT_UNIFORMS.uRealTime.value, SPARKLE = 0.45;
  if (v.edgeSparkles.length) v.edgeSparkles = v.edgeSparkles.filter(s => now - s.at < SPARKLE);
  for (const s of v.edgeSparkles) {
    const k = (now - s.at) / SPARKLE;
    for (let i = 0; i < 8; i++) { const a = i * 0.785 + s.at * 3, r = 0.2 + k * 1.1; mote(s.x + Math.cos(a) * r, 1 + Math.sin(a * 2) * 0.4 * k + k * 0.6, s.z + Math.sin(a) * r, SPARKLE_RGB, (1 - k) * (i % 2 ? 1 : 0.6)); }
  }
  for (let i = 0; i < v.fireSparks.length; i++) motes.push(v.fireSparks[i]); // (after the markers' own, as the joined list was)
  v.markerFx.update(beacons, R.beamHeight, canopyShown(w), motes, lasers, R.awake.moteSize ?? 3);
  const up = canopyShown(w);
  // Wave numbers over the stones (Ed, 2026-10-04, a design aid): above the stone on the ground,
  // above the canopy from the treetops; the reached areas' dimmed.
  const WN = t.waveNumbers, nums: WaveNumber[] = [];
  if (WN.on) {
    const P = g.party, pk = `${P.wave}:${P.areas.size}:${P.ruined?.size ?? 0}:${P.areasPerWave}:${P.next.map(cellKey).join(";")}`;
    if (v.plan.key !== pk) v.plan = { key: pk, waves: wavePlan(P, g.map) };
    const lift = (top: number) => top + WN.lift + up * (t.treetopHeight + WN.lift - top - WN.lift);
    // Past the bent horizon (Ed, 2026-10-05: "the glowing numbers can be seen past the bend"): a
    // number shows as much as its stone does over the bulge, by the culling's own test, eased so
    // it fades out as the stone sinks behind the horizon and in as it rises, never popping.
    const dt = Math.min(0.1, Math.max(0, time - v.numbersAt)), seen = new Map<string, number>();
    v.numbersAt = time;
    const shown = (key: string, x: number, z: number, top: number) => {
      const target = overBulge(v, x, z, top), was = v.numberSeen.get(key) ?? target;
      const k = was + (target - was) * Math.min(1, dt * 4);
      seen.set(key, k);
      return k;
    };
    // On the ground the camera looks steeply down and a near stone's top is often above the
    // picture: its number is held inside the top of the screen. Only near ones, and never over
    // the treetops (where it put far stones' numbers in the sky, and on the ground piled far ones up).
    const pin = (x: number, z: number) => up < 0.5 && Math.hypot(x - w.x, z - w.z) < WN.pinRange;
    for (const m of mc.list) {
      const wave = v.plan.waves.get(m.key);
      if (wave === undefined || Math.hypot(m.x - w.x, m.z - w.z) > range) continue;
      const species = AREA_TYPES[g.map.typeOf(m.cell[0], m.cell[1])].creature, top = topOf(m.cell);
      const k = shown(m.key, m.x, m.z, top);
      // the next stone's number as bright as its ring; the rest dimmer (the art director, #188)
      if (k > 0.02) nums.push({ x: m.x, z: m.z, y: lift(top), wave, colour: v.markerArt.colour.get(species)!, alpha: m.stage === "next" ? 1 : 0.5, show: k, top, pin: pin(m.x, m.z) });
    }
    for (const a of g.party.areas.values()) {
      if (!a.wave) continue;
      const s0 = g.map.soundsystemSpot(a.cell[0], a.cell[1]), key = cellKey(a.cell);
      if (Math.hypot(s0.x - w.x, s0.z - w.z) > range) continue;
      const k = shown(key, s0.x, s0.z, 4);
      if (k > 0.02) nums.push({ x: s0.x, z: s0.z, y: lift(4), wave: a.wave, colour: SPENT, alpha: WN.spent, show: k, top: 4, pin: pin(s0.x, s0.z) });
    }
    v.numberSeen = seen;
  }
  v.waveNumbers.update(nums, WN.size, v.width / v.height);
  return lights;
}

/** The dancefloor's ring of speakers (Ed, v160): gameplay, always drawn and never see-through.
 *  Each shows its front to the camera, the far half facing in and the near half out, so its
 *  sprite is the drawn angle nearest its yaw, flipped for the other side; a playing speaker's
 *  cones pump on the beat. Anchored by its ground point, like a path piece. */
/** The share of a home speaker's turn spent as its runestone (glowing, stretching) before the speaker springs up. (The stone's
 *  baked as tall as an area's rune stone at half its width, render/artBuild.ts SPEAKER_STONE_WIDTH, at the speakers' angles, and drawn at 1.) */
const TURN = 0.4;
/** How much the stone stretches up (and thins) as it charges: as tall as the speaker it becomes already, so a little. */
const STRETCH = { up: 0.15, thin: 0.1 };
/** The low rounded stones (Ed, 2026-11-13: "They should be more knee height"; art/danceStones.js) rise as they charge, to about the
 *  height its speaker springs up from (a fifth of its own), so the stone seems to grow into it; and their dots' halos are this share
 *  of the rune stones' (a stone a tenth as tall). */
const DANCE_STRETCH = { up: 0.7, thin: 0.1 }, DANCE_GLOW = { size: 0.3, k: 0.25 };
/** A speaker's facing by its ring place, its frames' keys by angle, state and frame, the boot's light colour, and where one stands:
 *  each made once (a record a speaker a frame before: the churn hunt, 2026-10-13). */
const FACES = new Map<unknown, { angle: number; flip: boolean }>();
const faceOf = (ring: unknown): { angle: number; flip: boolean } => { let f = FACES.get(ring); if (!f) FACES.set(ring, (f = Art.dancefloorSpeakerFacing(ring as number) as { angle: number; flip: boolean })); return f; };
const FRAME_KEYS = new Map<number, Map<string, string[]>>();
const frameKey = (angle: number, state: string, frame: number): string => {
  let byState = FRAME_KEYS.get(angle); if (!byState) FRAME_KEYS.set(angle, (byState = new Map()));
  let ks = byState.get(state); if (!ks) byState.set(state, (ks = []));
  return (ks[frame] ??= `${angle}:${state}:${frame}`);
};
const BOOT_RGB = new THREE.Vector3(0.3, 0.9, 1);
const STAND = { x: 0, z: 0 };
const SPEAKER_LIST: SpriteInstance[] = [];
export function drawSpeakers(v: View, time: number, angle: number): ForestLight[] {
  const g = v.game, A = g.map.empty ? undefined : v.assets.speakerArt(), lights: ForestLight[] = []; // (none on the Fight Arena's empty island)
  if (!A || g.map.zoo?.layout) { v.leashView.ringGlows.length = 0; return lights; } // (the zoo has no speakers: Ed, 2026-10-26)
  // The boot-up (Ed, 2026-10-06): each starts as a runestone (as tall as an area's, half as wide: Ed, 2026-10-08), and when the boot pulse reaches it (g.speakerBoot,
  // rules/game.ts) it turns into its speaker: the stone glows white and stretches up, then the speaker springs up out of
  // the ground with a flare, overshooting a little and settling, its glow fading.
  if (!v.speakerBatch) {
    v.speakerBatch = new SpriteBatch(A.atlas, v.mpp, { solid: true });
    v.scene.add(...v.speakerBatch.meshes);
  }
  const mpp = v.mpp, U = SPRITE_UNIFORMS.uUp.value, R = SPRITE_UNIFORMS.uRight.value;
  const pitch = (angle * Math.PI) / 180, upOnScreen = U.dot(v.v3.set(0, Math.cos(pitch), -Math.sin(pitch)));
  const beat = (beatTime(g.beat, time) * g.tuning.beat.bpm) / 60, ph = beat - Math.floor(beat);
  const list = SPEAKER_LIST, glows = v.leashView.ringGlows;
  list.length = 0; glows.length = 0;
  // Where a sprite stands so its ground point (o, art pixels in its frame; mirrored with it) lands on the spot: the part drawn below
  // the ground point lies on the ground nearer the camera. (Into STAND: read before the next is asked.)
  const standAt = (sp: { x: number; z: number }, f: { w: number; h: number; pad?: number }, o: { x: number; y: number }, flip: boolean) => {
    const dx = ((flip ? f.w - o.x : o.x) - f.w / 2) * mpp, below = Math.max(0, f.h - (f.pad ?? 0) - o.y) * mpp;
    STAND.x = sp.x - R.x * dx; STAND.z = sp.z - R.z * dx + (below * upOnScreen) / Math.max(0.2, Math.sin(pitch));
    return STAND;
  };
  const top = (i: number, x: number, y: number, z: number, state: RingSpeaker["state"], powered: boolean) => { // (its record kept: the lasers read it this frame)
    const T = v.speakerTops[i];
    if (T) { T.x = x; T.y = y; T.z = z; T.state = state; T.powered = powered; } else v.speakerTops[i] = { x, y, z, state, powered };
  };
  const speakers = g.map.dancefloor.speakers;
  for (let i = 0; i < speakers.length; i++) {
    const sp = speakers[i], face = faceOf(sp.ring), state = g.speakers[i] ?? "playing", k = speakerBoot(g, i, time), powered = k >= TURN;
    const dance = A.dance !== undefined, sk = dance ? danceStoneKey(i, A.dance!) : ringStoneKey(i, face.angle), si = A.stones?.[sk];
    if (!powered && si !== undefined) { // still its runestone (charging once the pulse has reached it), turned as its speaker is
      const S = dance ? DANCE_STRETCH : STRETCH, flip = dance ? false : face.flip; // (a rounded stone: one for each place, not turned or mirrored)
      const f = A.atlas.frames[si], o = A.stoneOrigin![sk], c = k / TURN, d = (f.pad ?? 0) * mpp, p = standAt(sp, f, o, flip);
      top(i, sp.x, (dance ? (A.stoneDots?.[sk]?.length ? o.y - A.stoneDots[sk][A.stoneDots[sk].length - 1].y : 0) : o.y) * mpp * (1 + S.up * c), sp.z, state, false);
      if (!inView(v, p.x, p.z, f.w * mpp, f.h * mpp, 6)) continue;
      if (c > 0) lights.push({ x: sp.x, y: 1.5, z: sp.z, reach: 8, rgb: BOOT_RGB, strength: 1.5 * c });
      list.push({ x: p.x - U.x * d, y: -U.y * d, z: p.z - U.z * d, frame: f, flip, sx: 1 - S.thin * c, sy: 1 + S.up * c, glow: c, fresh: mark(v, "speaker", sp.x, sp.z, f.h * mpp) });
      // its dots' glow (Ed, 2026-10-09: "They should glow"): each dot's middle in the world, stretched with the stone, for the
      // soft halos LeashView draws (drawRingGlows), brighter as it charges
      for (const q of dance ? [] : A.stoneDots?.[sk] ?? []) { // (the dance stones have no dots: Ed, 2026-11-13, "drop them")
        const a = ((flip ? f.w - q.x : q.x) - f.w / 2) * mpp * (1 - S.thin * c), b = (f.h - q.y) * mpp * (1 + S.up * c);
        glows.push({ x: p.x - U.x * d + R.x * a + U.x * b, y: -U.y * d + R.y * a + U.y * b, z: p.z - U.z * d + R.z * a + U.z * b, k: (1 + c) * (dance ? DANCE_GLOW.k : 1), s: dance ? DANCE_GLOW.size : 1 });
      }
      continue;
    }
    const u = si === undefined ? 1 : Math.min(1, (k - TURN) / (1 - TURN)), rise = u >= 1 ? 1 : 1 - Math.pow(1 - u, 3) * Math.cos(u * 4.2); // springs up, past full, settles
    if (powered && v.speakerFlare[i] === undefined) v.speakerFlare[i] = time;
    if (!powered) v.speakerFlare[i] = undefined;
    const flare = powered ? Math.max(0, 1 - (time - (v.speakerFlare[i] ?? time)) / 0.8) : 0;
    if (flare > 0) lights.push({ x: sp.x, y: 3, z: sp.z, reach: 14, rgb: BOOT_RGB, strength: 3 * flare });
    // Playing: rest, then the cones thump out and settle, once a beat; damaged: a slow stutter; off: still.
    const frame = !powered ? 0 : state === "playing" ? (ph < 0.12 ? 2 : ph < 0.3 ? 1 : 0) : state === "damaged" ? Math.floor(time * 2.5 + i) % 2 : 0;
    const fi = A.frames[frameKey(face.angle, state, frame)];
    if (fi === undefined) continue;
    const f = A.atlas.frames[fi], o = A.origin[face.angle];
    top(i, sp.x, o.y * mpp * 0.96, sp.z, state, powered); // its laser's source (lasers.ts)
    const d = (f.pad ?? 0) * mpp, { x, z } = standAt(sp, f, o, face.flip);
    if (!inView(v, x, z, f.w * mpp, f.h * mpp, 6)) continue;
    list.push({ x: x - U.x * d, y: -U.y * d, z: z - U.z * d, frame: f, flip: face.flip, fresh: mark(v, "speaker", sp.x, sp.z, f.h * mpp), sy: u < 1 ? Math.max(0.2, rise) : undefined, sx: u < 1 ? 1 + 0.15 * (1 - u) : undefined, glow: u < 1 ? 1 - u : undefined });
  }
  v.speakerBatch.set(list);
  return lights;
}

/** How far nearer the camera than the treehouse's own plane the booth's layers are drawn (metres, along the ray to the camera, so
 *  each lands on its own pixels): her, the DJ table over her, then her upper half over the table (her hands on the decks). */
export const DJ_DEPTH = { her: 0.25, fore: 0.5, upper: 0.75, candles: 1 };
/** A point `d` metres nearer the camera along the ray from it (so it lands on the same pixel on screen). */
export function nearerCamera(v: View, p: { x: number; y: number; z: number }, d: number): { x: number; y: number; z: number } {
  const c = v.camera.position, dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, l = Math.hypot(dx, dy, dz) || 1;
  return { x: p.x - (dx / l) * d, y: p.y - (dy / l) * d, z: p.z - (dz / l) * d };
}

/** The treehouse Ent's halves (rules/treehouse.ts, art/ent.js): drawn in the plane through the deck's middle, the far half (the Ent,
 *  the floor, the rail's far side, the map table) moved this far back along the rays from the camera and the near half (the rail's
 *  near side, the decks' desk) this far forward, each scaled to land on its own pixels, so she, anywhere on the deck, stands
 *  between them (metres: past the deck's radius and its rail). The DJ table's frames, her hands over it and the candles go in
 *  front of the near half as DJ_DEPTH says. */
export const ENT_DEPTH = { far: 8, near: 7.6 };
/** The halves' depths for the house (rules/treehouse.ts): the far half past the Terrace's back, the near half past the decks' desk
 *  on its open rim, so she stands between them on its floor; the deck's as ever. */
export const entDepth = (d: Deck | null): { far: number; near: number } => (d?.house ? { far: d.r + 4, near: d.house.desk.z - d.z + d.house.desk.d / 2 + 0.3 } : ENT_DEPTH); // (the far half's wall stands up the sprite, its top tilted toward the camera: a few metres more, so she's in front of it at the back wall)
/** A point `d` metres nearer the camera along the ray from it, and how much smaller to draw what stands there to cover the same
 *  pixels as at `p` (negative `d`: farther, bigger). */
export function alongRay(v: View, p: { x: number; y: number; z: number }, d: number): { x: number; y: number; z: number; scale: number } {
  const c = v.camera.position, l = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) || 1, q = nearerCamera(v, p, d);
  return { ...q, scale: Math.max(0.05, (l - d) / l) };
}

/** A point `p` of a flat picture whose anchor `a` is laid `d` metres nearer the camera: moved toward the camera by the share of its
 *  ray that `a`'s `d` is of `a`'s (not by `d` itself), so every point of the picture lands on its own pixel and the picture stays flat,
 *  parallel to its plane. Each corner pushed by `d` along its own ray (alongRay) bends a picture: the far corners go a smaller share
 *  of the way than the near ones, the GPU's interpolation inside it no longer matches its plane, and what's drawn inside it lands off
 *  its pixel by an amount that changes as the camera moves: a room's dressing, a picture across the house in Ed's layout, slid over
 *  the floor as she walked (Ed, 2026-11-05: "Some scenery items in the treehouse move around the floor when you walk around"). */
export function alongRayFlat(v: { camera: { position: { x: number; y: number; z: number } } }, p: { x: number; y: number; z: number }, a: { x: number; y: number; z: number }, d: number): { x: number; y: number; z: number } {
  const c = v.camera.position, k = d / (Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z) || 1);
  return { x: p.x - (p.x - c.x) * k, y: p.y - (p.y - c.y) * k, z: p.z - (p.z - c.z) * k };
}

/** The knockdown candles last shown, per view: their count, how many red, and (once she's free) when their smoke is done. */
const candlesSeen = new WeakMap<View, { n: number; red: number; until: number }>();
/** Another night in the view (View.setGame): no candles burning down. */
export function forgetCandles(v: View): void { candlesSeen.delete(v); }

/** The ground a sprite `w` metres wide stands on at (x, z), as the sprites' shader finds it (render/sprites.ts: the lowest of five
 *  points across its foot, up to 5 m either side, or as far as its drawn foot reaches, `foot` metres). */
export function underFoot(x: number, z: number, w: number, foot = 0): number {
  const R = SPRITE_UNIFORMS.uRight.value, fw = Math.max(Math.min(w * 0.45, 5), foot);
  let m = groundHeight(x, z);
  for (const f of [-1, -0.5, 0.5, 1]) m = Math.min(m, groundHeight(x + R.x * fw * f, z + R.z * fw * f));
  return m;
}

/** Where the Ent's deck middle (its art's anchor, art/ent.js) is drawn this frame, as the sprites' shader stands its far half: for
 *  tools/house/terrace-lock.cjs, which holds it to the house's floor's own middle of the Terrace (render/houseRooms.ts plan). */
export function entDeckDrawn(v: View): { x: number; y: number; z: number } | null {
  const T = v.assets.treehouse, it = v.treehouseBatch.items[0];
  if (!T.ent || !it) return null;
  const k = it.scale ?? 1, fr = it.frame, R = SPRITE_UNIFORMS.uRight.value, U = SPRITE_UNIFORMS.uUp.value;
  const ox = (T.ent.deck.x - fr.w / 2) * v.mpp * k, oy = (fr.h - T.ent.deck.y) * v.mpp * k, g = underFoot(it.x, it.z, fr.w * v.mpp * k, (fr.foot ?? 0) * v.mpp * k);
  return { x: it.x + R.x * ox + U.x * oy, y: it.y + g + R.y * ox + U.y * oy, z: it.z + R.z * ox + U.z * oy };
}

/** Stand the treehouse with its trunk's foot (its base anchor) on its spot: like a set piece's
 *  origin, the roots drawn below the foot lie on the ground nearer the camera, its lowest drawn
 *  pixel on the ground. Returns where its sprite stands (the bottom middle of its box). */
export function placeTreehouse(v: View, angle: number, time: number): { x: number; y: number; z: number } {
  const T = v.assets.treehouse, f = T.atlas.frames, th = v.game.map.treehouse, mpp = v.mpp, U = SPRITE_UNIFORMS.uUp.value;
  const pitch = (angle * Math.PI) / 180, upOnScreen = U.dot(v.v3.set(0, Math.cos(pitch), -Math.sin(pitch)));
  const pad = f[0].pad ?? 0, below = Math.max(0, f[0].h - pad - T.base.y) * mpp, d = pad * mpp;
  const x = th.x - (T.base.x - f[0].w / 2) * mpp, z = th.z + (below * upOnScreen) / Math.max(0.2, Math.sin(pitch));
  let at = { x: x - U.x * d, y: -U.y * d, z: z - U.z * d };
  const deck = T.ent ? deckOf(v.game.map, v.game.tuning) : null, R0 = SPRITE_UNIFORMS.uRight.value, ED = entDepth(deck);
  // (in the house off the Terrace, slid up its plane with the house's floors, by v.houseShift (render/view/witch.ts houseShiftOf), so
  // the Terrace's art and her decks stay on the floor they're drawn on: Ed, 2026-10-26, "the DJ booth and maybe the whole terrace
  // behaves strangely as you walk around the treehouse"; the anchor returned isn't slid, as what's placed by it slides itself)
  const sh = deck?.house ? v.houseShift * mpp : 0, D = { x: -U.x * sh, y: -U.y * sh, z: -U.z * sh };
  const S = v.leashView?.seatSlide; if (S) { S.x = D.x; S.y = D.y; S.z = D.z; } // (the tempo over her decks with them: render/leash/deckBpm.ts)
  // The treehouse Ent: its deck's middle (its anchor) on the rules' deck, its two halves either side of her (ENT_DEPTH)
  const ent = (p: { x: number; y: number; z: number }, dd: number, frame: SpriteInstance["frame"], o: Partial<SpriteInstance> = {}): SpriteInstance => {
    const P = deckAt!, g0 = groundHeight(P.x, P.z);
    const put = (dx: number, dy: number, dz: number) => { // (the ray in the world's heights; sprites stand on the ground: p's offset from the deck's middle, shrunk or grown with it)
      const q = alongRay(v, { x: P.x + dx, y: P.y + dy + g0, z: P.z + dz }, dd), k = q.scale;
      return { x: q.x + (p.x - P.x) * k, y: q.y - g0 + (p.y - P.y) * k, z: q.z + (p.z - P.z) * k, k };
    };
    const a = put(D.x, D.y, D.z);
    // (slid, it's stood on the ground under where it's slid to (sprites.ts: the lowest ground under its foot): the ground it stood on
    // unslid kept, so it moves with the floors, which stand on the deck's ground)
    if (sh) { const b = put(0, 0, 0); a.y -= underFoot(a.x, a.z, frame.w * mpp * a.k, (frame.foot ?? 0) * mpp * a.k) - underFoot(b.x, b.z, frame.w * mpp * b.k, (frame.foot ?? 0) * mpp * b.k); }
    return { x: a.x, y: a.y, z: a.z, frame, flip: false, scale: a.k, ...o };
  };
  let deckAt: { x: number; y: number; z: number } | null = null;
  if (deck && T.ent) {
    deckAt = { x: deck.x, y: deck.h, z: deck.z }; // (over the ground, as every sprite's y)
    const ox = (T.ent.deck.x - f[0].w / 2) * mpp, oy = (f[0].h - T.ent.deck.y) * mpp;
    at = { x: deckAt.x - R0.x * ox - U.x * oy, y: deckAt.y - R0.y * ox - U.y * oy, z: deckAt.z - R0.z * ox - U.z * oy };
  }
  const items: SpriteInstance[] = deckAt ? [ent(at, -ED.far, f[0]), ent(at, ED.near, f[1])] : [{ ...at, frame: f[0], flip: false }, { ...at, frame: f[1], flip: false, top: true, foot: f[0].foot }];
  const terrace = new Set<SpriteInstance>(items); // (the Terrace's own art: the Ent's two halves, and below its DJ table)
  // The studio's DJ table over her (Ed, 2026-10-06): its crop where it shows in the base, a frame two to a beat (the platters
  // turning an eighth, the LEDs chasing), nearer the camera than her.
  if (T.hasFore) {
    const k = Math.floor(beatAt(v.game.beat, time) * 2) % T.foreFrames, ff = f[2 + Math.max(0, k)], R = SPRITE_UNIFORMS.uRight.value;
    const dx = (T.foreBox.x + ff.w / 2 - f[0].w / 2) * mpp, dy = (f[0].h - T.foreBox.y - ff.h) * mpp;
    const p0 = { x: at.x + R.x * dx + U.x * dy, y: at.y + R.y * dx + U.y * dy, z: at.z + R.z * dx + U.z * dy };
    // (lit while E there starts the party, as the house's objects she can use are: Ed's playtest, 2026-10-26; render/useGlow.ts's breath)
    const g = v.game, lit = !!g.wake?.open && g.party.spellAt === null && atDecks(g) ? 0.18 + 0.12 * Math.cos((2 * Math.PI * g.clock.time) / 1.4) : 0;
    items.push(deckAt ? ent(p0, ED.near + DJ_DEPTH.fore - DJ_DEPTH.her, ff, { overlay: true, glow: lit }) : { ...nearerCamera(v, p0, DJ_DEPTH.fore), frame: ff, flip: false, overlay: true, glow: lit });
    terrace.add(items[items.length - 1]);
  }
  // The knockdown candles along the front edge of the studio's terrace (Ed, 2026-10-07), a loading bar (rules/knockout.ts: candleCount, one for every knockout.candleStep
  // seconds of her wait; candleRed of them red, the wait past the base; candleMelt, burning down one after another as she
  // scratches, on her clock): white at the left, red at the right, the bar emptying from its right end, spaced evenly
  // along the row's line (T.candleRow, art/treehouse.js candleRow); nearest of all.
  // (the rules clear her knockout the moment she's free: the last count kept here, the stubs smoking out for a second after)
  const tu = v.game.tuning, ko = v.game.witches[0]?.ko, live = candleCount(ko, tu), ht = v.game.herTime, was = candlesSeen.get(v);
  if (live > 0) candlesSeen.set(v, { n: live, red: candleRed(ko, tu), until: Infinity }); else if (was && was.until === Infinity) was.until = ht + 1; else if (was && ht > was.until) candlesSeen.delete(v);
  const n = live || (candlesSeen.get(v)?.n ?? 0), red = candlesSeen.get(v)?.red ?? 0;
  if (n > 0 && T.candleRow.length >= 2) {
    const row = T.candleRow, R = SPRITE_UNIFORMS.uRight.value, lens = [0];
    for (let k = 1; k < row.length; k++) lens.push(lens[k - 1] + Math.hypot(row[k].x - row[k - 1].x, row[k].y - row[k - 1].y));
    const along = (u: number) => { // the point u (0 to 1) of the way along the row, by its length
      const d = u * lens[lens.length - 1]; let k = 1; while (k < row.length - 1 && lens[k] < d) k++;
      const t = (d - lens[k - 1]) / Math.max(1e-6, lens[k] - lens[k - 1]); return { x: row[k - 1].x + (row[k].x - row[k - 1].x) * t, y: row[k - 1].y + (row[k].y - row[k - 1].y) * t };
    };
    for (let i = 0; i < n; i++) {
      const j = n - 1 - i, m = live ? candleMelt(ko, ht, j, tu) : 1, { x: px, y: py } = along(n === 1 ? 0.5 : (i + 0.5) / n);
      const level = m >= 1 ? T.candleLevels - 1 : Math.min(T.candleLevels - 2, Math.floor(m * (T.candleLevels - 1)));
      const fr = f[T.candle0 + (j < red ? T.candleRed : 0) + level * T.candleFlicker + (Math.floor(time * 7 + i * 1.7) % T.candleFlicker)]; if (!fr) continue;
      const dx = (px - f[0].w / 2) * mpp, dy = (f[0].h - py) * mpp; // (the candle's foot on the row, in the base's pixels: its sprite's bottom middle there)
      const c0 = { x: at.x + R.x * dx + U.x * dy, y: at.y + R.y * dx + U.y * dy, z: at.z + R.z * dx + U.z * dy };
      items.push(deckAt ? ent(c0, ED.near + DJ_DEPTH.candles - DJ_DEPTH.her, fr, { overlay: true }) : { ...nearerCamera(v, c0, DJ_DEPTH.candles), frame: fr, flip: false, overlay: true });
    }
  }
  // (the Terrace one of the house's rooms, treehouse.house.terraceRoom: Ed, 2026-10-26, "not having the terrace drawn separately":
  // its art, its round of wood, her decks and the DJ table, drawn only while the house is, as render/houseRooms.ts shows its rooms;
  // a knockout's candles stay, as she waits there)
  const w = v.game.witch, hide = !!(deckAt && deck?.house && v.game.tuning.treehouse.house?.terraceRoom && !(w.perch && (w.mode === "ground" || w.mode === "descending")) && !ko);
  if (v.leashView) v.leashView.decksHidden = hide; // (their tempo with them: render/leash/deckBpm.ts)
  if (hide) { v.treehouseBatch.set(items.filter(it => !terrace.has(it))); return at; }
  v.treehouseBatch.set(items);
  return at;
}

