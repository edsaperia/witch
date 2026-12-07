// The rune stones' sigils (Ed, 2026-10-28, after the runestone mocks; render/leash.ts draws them, with rank sigils on), from the rules'
// runestone stacks (rules/stoneStacks.ts: stoneStack, castShown, g.loose):
// - over each stone, its stack as one column of sigils, the friends (invited) above the enemies (still wild), each side in rank order,
//   legend lowest and babies on top, in the side's palette and the rank's size (Ed: "you mostly care about how many creatures are still
//   hostile"); it may run off the top of the screen;
// - the spell's spot, the HUD's music notes (render/indicator.ts NOTES) in a cycling rainbow, cast.spot m south of a stone with a stack (rules/stoneStacks.ts castSpot, where she casts),
//   fading in as she comes within `far` m of it and fully on within `near`;
// - the cast (castShown): a ring of rainbow bars round the stone's foot, an analyser of the music playing (Ed, 2026-10-28: "the
//   soundsystem spell audio analyser bars should move with the music": the mix's spectrum, platform/audio/music.ts spectrum, read once
//   a frame while the ring shows), as much of it lit as the cast has filled, the part a hit has cost it showing red a moment; and
//   rainbow motes up out of the stone, more as it fills;
// - the conversion (`convert` s; the rules scatter its friend sigils, g.loose, each with the stack slot it fell from): the stone
//   flares, the friends' sigils arc down off the column to where they lie, the enemies' fade;
// - the loose sigils lying on the ground, to pick up (a sleeping legend's tethers her: render/leash/stack.ts).
import { NOTES, rainbow } from "../indicator";
import renderKnobs from "../../../config/playtest-render.json";
import { castingStone, castOn, stoneOpen, hostileSigil, castShown, castSpot, stoneStack, type StackEntry } from "../../rules/stoneStacks";
import { RUNE_SCALE, sigilSize } from "../../rules/runeOffset";
import { hash2 } from "../../rules/random";
import type { LeashView } from "../leash";
import { SPRITE_UNIFORMS } from "../sprites";
import type { Tuning } from "../../rules/tuning";
import { groundHeight } from "../height";
import { SLOT, SLOTS, type Instances } from "./glyphs";
import { asleepLegend, drawEmbers, legendShine, rankColour, rankKnobs, rankSize, sigilRankColour, standScale, stoneKnobs } from "./ranks";
import { worldShown } from "./worldShown";
import { ARENA_STONE } from "../../rules/arenaArea";

/** Each stacked sigil's side as last drawn, and when it last turned (won over: Ed, 2026-10-29); its size times a pop as it flips to
 *  the friends' colour, swelling and settling over a third of a second (no flash: it's the colour that turns). */
const sides = new Map<number, { friend: boolean; at: number }>();
function flipPop(id: number, friend: boolean, time: number): number {
  const s = sides.get(id);
  if (!s) { sides.set(id, { friend, at: -9 }); return 1; }
  if (s.friend !== friend) { s.friend = friend; s.at = time; }
  const u = (time - s.at) / 0.35;
  return u >= 0 && u < 1 ? 1 + 0.6 * Math.sin(Math.PI * u) * (1 - u) : 1;
}

/** A rune stone drawn this frame: its area's key ("cx,cy"), where it stands and its stone's height (m, STONE_FACE of its drawn height;
 *  up its face: the sprites lean back toward the camera, render/sprites.ts uUp, and its column climbs on up that way, in its plane). */
export interface StoneSpot { iconSize?: number; key: string; x: number; z: number; top: number; /** On a great stump: its root area's outline round the rings' middle (m, at even angles from east towards the camera: StumpArt.roots), and whether it's drawn mirrored. */ roots?: number[]; flip?: boolean }
/** The share of a stone's drawn height (render/markers.ts MarkerArt.height: to the top of its rune's glow) that is the stone itself:
 *  measured in the game, 2026-10-28 (the column drawn at 1, 0.7, 0.5, 0.3 and 0 of it: 0.5 sits on the stone's top). */
export const STONE_FACE = 0.5;

/** A stone's column as drawn last: where it stands, and each sigil's height over its top and size. */
interface Column { x: number; z: number; top: number; items: (StackEntry & { y: number; size: number })[] }
/** A conversion seen: its stone (its column as it last was) and when. */
interface Converted { col: Column; at: number }
export interface StoneView {
  /** Each stone's column as last drawn, to fall from at its conversion. */
  last: Map<string, Column>;
  /** The conversions under way. */
  converted: Converted[];
  /** Each loose sigil's fall (by creature): from where, when it began and when it lands; none for one put down (a tether's).
   *  `hidden`: a legend circle's baby's (LooseSigil.to "circle"), not seen in flight: it fades out of the stack and in where it lands. */
  falls: Map<number, { x: number; y: number; z: number; t0: number; land: number; was: boolean; hidden?: boolean }>;
  /** The loose sigils seen so far (by creature). */
  seen: Set<number>;
  /** The music's spectrum this frame (app/pageFrame.ts sets it while `wantsSpectrum`: the ring showing; null: no audio running), and the bars'
   *  eased levels. */
  spectrum: Uint8Array | null;
  wantsSpectrum: boolean;
  /** The same in decibels, unclipped (platform/audio/music.ts spectrumDb), while `wantsDb`: the decks' analyser ring's
   *  (render/leash/decksRing.ts). */
  spectrumDb: Float32Array | null;
  wantsDb: boolean;
  bars: Float32Array;
  /** The spell's spot shown this frame (its 🎶: x, z, its size in m, how far faded in, and whether she's casting there), for its key
   *  prompt (render/castTag.ts); null: none shown. */
  notes: { x: number; z: number; size: number; on: number; casting: boolean; /** she can cast here (rules/stoneStacks.ts castingStone): on its casting ground, the stump's cut */ here: boolean } | null;
  /** On a stump, the light riding the dial's filling edge round it in that bar's colour (render/view/home.ts lights the stump and the
   *  trees round it with it, a frame on); null: none. */
  castLight: { x: number; z: number; rgb: [number, number, number]; k: number } | null;
}
export const newStoneView = (): StoneView => ({ last: new Map(), converted: [], falls: new Map(), seen: new Set(), spectrum: null, wantsSpectrum: false, spectrumDb: null, wantsDb: false, bars: new Float32Array(128), notes: null, castLight: null });
export const resetStoneView = (v: StoneView): void => { v.last.clear(); v.converted.length = 0; v.falls.clear(); v.seen.clear(); v.spectrum = null; v.wantsSpectrum = false; v.spectrumDb = null; v.wantsDb = false; v.bars.fill(0); v.notes = null; v.castLight = null; };

/** A column's sigils' heights over the stone's top and sizes (m), bottom first. */
export function columnOf(items: readonly { level: number }[], size: (level: number) => number): { y: number; size: number }[] {
  let y = 0.6;
  return items.map(it => { const s = size(it.level); y += s / 2; const at = { y, size: s }; y += s / 2 + s * 0.15; return at; });
}

/** Bar i of n round the ring's level from the music's spectrum: the ring mirrored left and right of its front (so it's whole), the
 *  bass at the front and the treble at the back, the bins spread to favour the low end (where the music's energy is). 0 to 1. */
export function barLevel(bins: ArrayLike<number>, i: number, n: number): number {
  const f = i / n, m = f < 0.5 ? f * 2 : (1 - f) * 2, used = Math.max(1, Math.floor(bins.length * 0.7));
  const b = Math.min(used - 1, Math.floor(Math.pow(m, 1.6) * used));
  return Math.max(0, Math.min(1, (bins[b] ?? 0) / 255));
}

/** ?stumpfx=old: the creature-magic vortex and dome over a great stump as a wave's soundsystem appears, as they were, to compare (as
 *  the decks' `?decksfx=old`, ./decksRing.ts). Read once, from the link. */
export const STUMP_FX = { old: new URLSearchParams(globalThis.location?.search ?? "").get("stumpfx") === "old" };

/** The two as they were (only under `?stumpfx=old`): the party element's vortex 2 m over the stump's top and its dome 1 m over it,
 *  growing with the bloom (`fill`) and fading with it (`fade`). */
export function stumpMagicOld(magic: { draw: (element: string, form: "vortex" | "dome", x: number, y: number, z: number, level: number, size: number, alpha: number, phase: number, seed: number) => void }, x: number, top: number, z: number, fill: number, fade: number): void {
  if (!STUMP_FX.old) return;
  magic.draw("party", "vortex", x, top + 2, z, 2, 0.8, fill * fade * 0.6, fill, 700001);
  magic.draw("party", "dome", x, top + 1, z, 2, 0.65, fill * fade * 0.35, fill, 700002);
}

/** Which of the analyser's bars (barLevel's: 0 its front, the bass; n/2 its back, the treble) the soundsystem spell's bar i of n
 *  round a stone or a great stump shows (bar 0 due south, n/2 due north): the analyser's ring wrapped twice round, the bass due south
 *  and due north, the treble due west and due east. Ed, 2026-11-13, of the ring at a great stump: "Why so little of the north half of
 *  the soundsystem spell circle? (red and yellow part) compared to the southern part?" Measured that day (the music's sections played
 *  through the mix's analyser; the ring drawn with every bin loud, then with the music's): nothing cuts or hides the north bars (with
 *  every bin loud each reaches the edge, and only the dots behind the soundsystem itself are covered), but wrapped once round the bass
 *  lay due south and the highs due north, and the music's low bins sit at the read's top all the time while its highs stand at a
 *  third to a half of it, so the north bars were always the short ones; and the camera's view draws a metre north of the middle 0.74
 *  of a metre south of it, making them shorter still. Wrapped twice, north and south show the same bins. */
export const ringBar = (i: number, n: number): number => (2 * i) % n;

/** The bars' levels this frame (the soundsystem spell's analyser: a stump's dial and a wave's bloom): bar i of m from the music's
 *  spectrum (StoneView.spectrum) as ringBar lays it round, rising at once and falling slowly, as an analyser's do (eased in
 *  StoneView.bars); with no audio running, a gentle idle. */
export function analyserLevels(lv: LeashView, time: number): (i: number, m: number) => number {
  const V = lv.stoneView, spec = V.spectrum, dt = Math.min(0.1, lv.frameDt);
  return (i: number, m: number) => {
    const live = spec ? barLevel(spec, ringBar(i, m), m) : 0.25 + 0.2 * Math.abs(Math.sin(time * 1.3 + i * 1.7) * 0.6 + Math.sin(time * 2.1 + i * 0.9) * 0.4);
    return (V.bars[i] = Math.max(live, V.bars[i] - dt * 1.8));
  };
}

/** The flat analyser's sizes (a great stump's, runeMarkers.stump.ring; the decks', render/leash/decksRing.ts): its first dot `inner` m
 *  from the middle, a dot every `cell` m, out to `fill` of the edge; `glow`, how bright each blooms in its own colour (0: none). */
export interface FlatRing { inner: number; cell: number; fill: number; glow?: number }
/** A layer the dots go to (an Instances, or one standing in for it: render/leash/decksRing.ts noDeeper). */
export type DotLayer = Pick<Instances, "add">;
/** Where it's drawn: its dots painted on in `ink`, glowing over them as light in `glow`, `y` m over the ground. */
export interface RingLayers { ink: DotLayer; glow: DotLayer; y: number }

/** A bar's tip as it's drawn (its last dot: where, its colour, the ring's strength, and how far out it is, 0 to 1): for what's drawn
 *  on it (the decks' ring's glow, render/leash/decksRing.ts). */
export type BarTip = (x: number, z: number, c: number[], alpha: number, reach: number) => void;

/** One bar of the flat analyser lying on the ground (a great stump's: Ed, 2026-10-29, "the audio analyser effect should be the same
 *  orientation as the stump rings"): at angle `a` from its middle (x0, z0), `reach` (0 to 1) of the way out to `edge` m, in colour c. */
export function analyserBar(L: RingLayers, dot: number[], S: FlatRing, x0: number, z0: number, a: number, edge: number, reach: number, c: number[], alpha: number, tipAt?: BarTip): void {
  const ux = Math.cos(a), uz = Math.sin(a), steps = Math.max(1, Math.floor((edge * S.fill - S.inner) / S.cell)), top = Math.round(reach * steps);
  for (let j = 0; j <= top; j++) {
    const r = S.inner + j * S.cell, tip = j === top, x = x0 + ux * r, z = z0 + uz * r;
    // (painted on, not added: added light vanishes on the cut lit by its sigils)
    L.ink.add(x, L.y, z, S.cell, dot, c[0], c[1], c[2], alpha * (tip ? 1 : 0.9));
    // (and glowing bright over it, as light, in its own colour: Ed, 2026-10-29, "music spell filled bars can glow brightly", "don't
    // wash out to white light, it should bloom in the colour of the dot": its hue alone added, the grey in it taken out, so on the
    // lit wood and where the glows overlap it saturates rather than whitening)
    const gk = S.glow ?? 0, lo = Math.min(c[0], c[1], c[2]) * 0.9;
    if (gk > 0) L.glow.add(x, L.y + 0.02, z, S.cell * 1.8, dot, (c[0] - lo) * gk, (c[1] - lo) * gk, (c[2] - lo) * gk, alpha * (tip ? 0.6 : 0.45), 1, true);
    if (tip) tipAt?.(x, z, c, alpha, reach);
  }
}

/** The whole ring at once (a wave's soundsystem appearing, Ed, 2026-10-29: "all the stacks in the soundwave filling out from the centre
 *  simultaneously"; and the decks' at the party start): `n` bars round (x0, z0), the first due south, each reaching out `fill` (0 to
 *  1) of the way times the music's level (`level`: analyserLevels), in the rainbow drifting round, at `alpha`. `edge`: how far out
 *  the bars may reach (m), or that by each bar's angle (the decks': the Terrace's rim); `least`: the share of the way a silent bar
 *  still reaches (a stump's 0.55; the decks' much less, so its bars are the music's own heights). */
export function analyserBloom(L: RingLayers, dot: number[], S: FlatRing, x0: number, z0: number, edge: number | ((a: number) => number), n: number, fill: number, alpha: number, level: (i: number, m: number) => number, time: number, least = 0.55, tipAt?: BarTip): void {
  for (let i = 0; i < n; i++) { const f = i / n, a = Math.PI / 2 + f * Math.PI * 2; analyserBar(L, dot, S, x0, z0, a, typeof edge === "number" ? edge : edge(a), fill * (least + (1 - least) * level(i, n)), rainbow(f + time * 0.15), alpha, tipAt); }
}

/** A rainbow hue, 0 to 1 round (the wave pointer cycles the same: render/indicator.ts). */
const hue = rainbow;
const smooth = (k: number) => { const q = Math.max(0, Math.min(1, k)); return q * q * (3 - 2 * q); };

/** A ready note is a billboard. Keep its normal size nearby and a readable pixel width far away. */
export function stumpNoteSize(normal: number, pxPerMetre: number): number | undefined {
  return pxPerMetre > 0 ? Math.max(normal, renderKnobs.stumpIconMinPixels / pxPerMetre) : undefined;
}

/** A column's sigil's size (m) by its rank: a stone's and the challenge's columns' alike (render/challenge.ts). */
export const columnSigilSize = (t: Tuning, lvl: number): number => (2 + 2 * 0.4) * t.stack.scale * rankSize(t, lvl) * standScale(t);
/** One sigil standing in a column (a stone's, or a challenge column's: render/challenge.ts): creature `id`'s bare glyph at rank
 *  `level`, `size` m, in colour c, its backing behind it and its embers round it while it's mostly shown. */
export function columnSigil(lv: LeashView, time: number, dot: number[], id: number, level: number, x: number, y: number, z: number, size: number, alpha: number, c: [number, number, number]): void {
  const g = lv.game, S = g.tuning.stack, RK = rankKnobs(g.tuning), sp = g.creatures[id]?.species ?? "fox", uv = lv.uv(lv.bareSlot(sp, level >= 3)), sh = lv.shadeOf(uv);
  if (sh) lv.stackBack.add(x, y, z, size, sh, 0.02, 0.02, 0.035, (S.backing ?? 0.6) * alpha);
  lv.stackGlyphs.add(x, y, z, size, uv, c[0], c[1], c[2], alpha, 1, false, legendShine(level, time, id)); // (a legend's shiny: ranks.ts)
  if (alpha > 0.5) drawEmbers(lv.stackGlyphs, dot, lv.glyphPts.get(`${uv[0]},${uv[1]}`) ?? [], x, y, z, size, false, level, c, time, id * 7 + 3, RK.embers, RK.embers.stack);
}
/** A point `h` m up a standing sprite's face from its foot at (x, z) (its sprite's up: leaning back toward the camera), a little in
 *  front of it: where a column's sigils stand. (The batches stand things on the ground under them, render/height.ts onGround, and a
 *  point up a face is over ground further north, maybe higher or lower on a hill: the difference taken off, so it's the foot's
 *  ground it stands on.) */
export const upZ = (z: number, h: number): number => z + 0.3 + h * SPRITE_UNIFORMS.uUp.value.z;
export const upY = (x: number, z: number, h: number): number => h * SPRITE_UNIFORMS.uUp.value.y + groundHeight(x, z) - groundHeight(x, upZ(z, h));

export function drawStones(lv: LeashView, time: number, dot: number[]): void {
  const g = lv.game, t = g.tuning, V = lv.stoneView, K = stoneKnobs(t), RK = rankKnobs(t), w = g.witch, world = worldShown(lv); // (world: not the Fight Arena, render/leash/worldShown.ts: there only its own stump's column, render/view/fightStump.ts)
  if (!t.leash.ranks?.on) return;
  const sizeOf = (lvl: number) => columnSigilSize(t, lvl), notes = notesSlot(lv);
  const sigil = (id: number, level: number, x: number, y: number, z: number, size: number, alpha: number, c: [number, number, number]) => columnSigil(lv, time, dot, id, level, x, y, z, size, alpha, c);
  const shown = new Set<string>();
  V.notes = null;
  const W0 = g.witches?.[0];
  const castKey = W0 ? castingStone(g, W0)?.key : undefined;
  for (const st of lv.stones) {
    if (!castOn(t) || !stoneOpen(g, st.key) || (!world && st.key !== ARENA_STONE)) continue;
    const items = stoneStack(g, st.key);
    const vis = smooth((K.range - Math.hypot(st.x - w.x, st.z - w.z)) / Math.max(1, K.fade));
    if (vis > 0.01 && items.length) {
      shown.add(st.key);
      const P = columnOf(items, sizeOf);
      V.last.set(st.key, { x: st.x, z: st.z, top: st.top, items: items.map((it, i) => ({ ...it, y: P[i].y, size: P[i].size })) });
      items.forEach((it, i) => { const h = st.top + P[i].y; sigil(it.id, it.level, st.x, upY(st.x, st.z, h), upZ(st.z, h), P[i].size * flipPop(it.id, it.friend, time), vis, sigilRankColour(t, it.level, it.friend, asleepLegend(g.creatures[it.id]))); });
    }
    if (items.some(hostileSigil)) continue;
    const { x: sx, z: sz } = castSpot(st, t), colour = hue(time * 0.25), stump = !!t.runeMarkers.stump?.on;
    const on = stump ? (st.iconSize === undefined ? 0 : 1) : smooth((K.far - Math.hypot(w.x - sx, w.z - sz)) / Math.max(0.1, K.far - K.near));
    if (on <= 0.01) continue;
    const size = st.iconSize ?? K.size;
    if (stump) {
      lv.stackBack.add(sx, 0.3, sz, size, notes, ...colour, 1);
    } else {
      lv.flat.add(sx, 0, sz, size * 1.9, dot, ...colour, 0.22 * on, 1, true);
      lv.ink.add(sx, 0, sz, size, notes, colour[0] * on, colour[1] * on, colour[2] * on, on);
      lv.flat.add(sx, 0, sz, size, notes, ...colour, 0.6 * on);
    }
    // Only the local cast target gets the hold prompt, even if several ready stumps are visible.
    if (castKey === st.key) V.notes = { x: sx, z: sz, size, on, casting: W0?.casting === st.key, here: true };
  }
  if (!world) return;
  // The conversions: a stone's friend sigils newly loose, each from its slot in the stack (rules/game.ts, LooseSigil.from).
  const looseIds = new Set<number>();
  for (const p of g.loose ?? []) {
    looseIds.add(p.id);
    if (V.seen.has(p.id)) continue;
    V.seen.add(p.id);
    if (!p.from) continue; // (put down, not scattered: no fall)
    let C = V.converted.find(c => Math.abs(c.col.x - p.from!.x) < 0.5 && Math.abs(c.col.z - p.from!.z) < 0.5 && time - c.at < 0.5);
    if (!C) {
      const col = [...V.last.values()].find(c => Math.abs(c.x - p.from!.x) < 0.5 && Math.abs(c.z - p.from!.z) < 0.5) ?? { x: p.from.x, z: p.from.z, top: 5.4, items: [] };
      V.converted.push(C = { col, at: time });
      lv.look.magic.emit("party","eruption",col.x,col.top+3,col.z,3,1.3,1.5,950001,true);
    }
    const it = C.col.items.find(q => q.id === p.id), lvl = it?.level ?? Math.min(3, g.creatures[p.id]?.level ?? 0), y = it?.y ?? 0.6 + (p.from.y + 0.5) * sizeOf(lvl) * 1.15;
    const t0 = time + K.convert * (0.1 + 0.2 * hash2(p.id, 3, 91));
    V.falls.set(p.id, { x: C.col.x, y: upY(C.col.x, C.col.z, C.col.top + y), z: upZ(C.col.z, C.col.top + y), t0, land: time + K.convert * (0.65 + 0.2 * hash2(p.id, 5, 91)), was: it?.friend ?? true, ...(p.to === "circle" ? { hidden: true } : {}) });
  }
  for (const id of [...V.seen]) if (!looseIds.has(id)) { V.seen.delete(id); V.falls.delete(id); }
  V.converted = V.converted.filter(C => time - C.at < K.convert);
  for (const C of V.converted) {
    const T = (time - C.at) / K.convert, c = C.col;
    if (T < 0.3) { const f = 1 - T / 0.3; lv.over.add(c.x, upY(c.x, c.z, c.top + 1), upZ(c.z, c.top + 1), 9 * (1.2 - f), dot, 1, 0.95, 0.85, 0.55 * f, 1, true); } // (its flare)
    if (T < 0.35) for (const it of c.items) if (!looseIds.has(it.id)) { const h = c.top + it.y; sigil(it.id, it.level, c.x, upY(c.x, c.z, h), upZ(c.z, h), it.size, 1 - T / 0.35, sigilRankColour(t, it.level, it.friend, asleepLegend(g.creatures[it.id]))); } // (the wild ones' fade)
  }
  // The loose sigils: falling, or lying on the ground to pick up.
  for (const p of g.loose ?? []) {
    const cr = g.creatures[p.id], lvl = Math.min(3, cr?.boss ? 3 : cr?.level ?? 0), to = rankColour(t, lvl, true), F = V.falls.get(p.id);
    if (F?.hidden && time < F.land) { // (gone from the stack in a fade, unseen on its way to its circle)
      const out = 1 - smooth((time - F.t0) / Math.max(0.05, (F.land - F.t0) * 0.3));
      if (out > 0.01) sigil(p.id, lvl, F.x, F.y, F.z, sizeOf(lvl), out, rankColour(t, lvl, F.was));
      continue;
    }
    if (F && time < F.land) {
      const e = smooth((time - F.t0) / Math.max(0.05, F.land - F.t0)), from = rankColour(t, lvl, F.was), m = smooth((time - F.t0) / 0.6);
      const c: [number, number, number] = [from[0] + (to[0] - from[0]) * m, from[1] + (to[1] - from[1]) * m, from[2] + (to[2] - from[2]) * m];
      const at = (q: number) => [F.x + (p.x - F.x) * q, Math.max(0.3, F.y * (1 - q) + Math.sin(q * Math.PI) * 2.5), F.z + (p.z - F.z) * q];
      const [x, y, z] = at(e), size = sizeOf(lvl);
      sigil(p.id, lvl, x, y, z, size * (1 - 0.2 * e), 1, c);
      if (e > 0.02) for (let k2 = 1; k2 <= 4; k2++) { const [bx, by, bz] = at(Math.max(0, e - k2 * 0.06)); lv.over.add(bx, by, bz, 0.35, dot, c[0], c[1], c[2], 0.5 * (1 - k2 / 5)); } // (a short trail)
      continue;
    }
    if (Math.abs(p.x - w.x) > K.range || Math.abs(p.z - w.z) > K.range) continue;
    const uv = lv.uv(lv.bareSlot(cr?.species ?? "fox", lvl >= 3)), size = sigilSize(2, RUNE_SCALE) * rankSize(t, lvl) * (p.legend ? 1.25 : 1), a = (0.62 + 0.12 * Math.sin(time * 2 + p.id)) * (F?.hidden ? smooth((time - F.land) / Math.max(0.05, K.convert * 0.3)) : 1);
    lv.groundSigil(p.x, 0.03, p.z, size, uv, to[0] * 0.8, to[1] * 0.8, to[2] * 0.8, a);
    lv.flat.add(p.x, 0.015, p.z, size * 0.9, dot, to[0], to[1], to[2], 0.18 * a / 0.62); // (a glint: ready to pick up)
    drawEmbers(lv.standing, dot, lv.glyphPts.get(`${uv[0]},${uv[1]}`) ?? [], p.x, 0.02, p.z, size, true, lvl, to, time, p.id * 11 + 5, RK.embers);
  }
  for (const k of [...V.last.keys()]) if (!shown.has(k) && !V.converted.some(C => C.col === V.last.get(k))) V.last.delete(k);
  // The cast: the ring round the stone's foot, its bars the music's analyser, and the motes.
  const W = g.witches?.[0], cs = W ? castShown(g, W) : null, show = !!cs && (cs.casting || cs.k > 0 || cs.lostFrom !== undefined);
  const n = Math.max(8, Math.min(V.bars.length, Math.round(K.bars))), level = analyserLevels(lv, time);
  // On a great stump (Ed, 2026-10-29: "the audio analyser effect should be the same orientation as the stump rings and fill the whole
  // treestump area"; "The audio bars should be long enough that they fill the whole root area, not just the cut trunk circle"): it lies
  // on the ground with the stump, its bars running out from the rings' middle (where she casts) over the roots all round, following
  // the root area's outline (StoneSpot.roots), only the filled ones drawn ("the unfilled white bars don't need to be drawn").
  const SR = t.runeMarkers.stump?.on ? t.runeMarkers.stump.ring : null, nb = Math.min(V.bars.length, n * 2); // (twice the bars: they reach out over the roots, so their ends stay close)
  // (an even circle round the cut's middle, as far out as the root area reaches on average: Ed, 2026-10-29, after "why is the spectrum
  // circle longer at the bottom than at the top?" (the drawn roots lie farther south, the picture laid on the ground by its cut); the
  // even circle chosen over following them)
  const edgeOf = (st: StoneSpot) => { const R = st.roots!, mean = R.reduce((p, q) => p + q, 0) / Math.max(1, R.length); return (_a: number) => mean; };
  // (one bar, at angle a from the rings' middle (x, z), `reach` of the way out to the roots' edge, in colour c: analyserBar, below)
  const ground: RingLayers = { ink: lv.ink, glow: lv.flat, y: 0.06 };
  const rootBar = (S: NonNullable<typeof SR>, edge: (a: number) => number, x0: number, z0: number, a: number, reach: number, c: number[], alpha: number) => analyserBar(ground, dot, S, x0, z0, a, edge(a), reach, c, alpha);
  V.castLight = null;
  // A wave's cast (Ed, 2026-10-29: "when the wave causes the soundsystem spell to be cast, it does it instantly, and the visual effect is
  // all the stacks in the soundwave filling out from the centre simultaneously as the soundsystem appears, instead of filling up
  // radially"): an area the wave partified (not one she cast early, Partified.early), every bar at once growing out from the rings'
  // middle over the soundsystem's rise (party.transition), held a moment at the music's level, then fading; its light at the middle.
  let waving = false;
  if (SR) for (const st of lv.stones) {
    const A = g.party.areas.get(st.key), WV = SR.wave;
    if (!st.roots?.length || !A || A.early || !WV) continue;
    const e = g.clock.time - A.at, T = Math.max(0.1, t.party.transition);
    if (e < 0 || e > T + WV.hold + WV.fade) continue;
    const fill = smooth(e / T), fade = 1 - smooth((e - T - WV.hold) / Math.max(0.05, WV.fade)), edge = edgeOf(st);
    waving = true;
    analyserBloom(ground, dot, SR, st.x, st.z, edge(0), nb, fill, fade, level, time);
    if (!V.castLight) V.castLight = { x: st.x, z: st.z, rgb: hue(time * 0.3) as [number, number, number], k: fill * fade };
    // (No creature-magic effect over the stump: Ed, 2026-11-13, "remove this purple effect above the stump which happens during the
    // soundsystem spell - I think it was part of the creature magic pass - this is not the audio analyser effect". It was two of
    // #1468's magic effects in the party element's pink, a vortex 2 m over the stump's top and a dome 1 m over it, added with the
    // challenge columns (2026-11-03); the analyser's bloom, its light, the sigil and the soundsystem's rise are the spell.
    // `?stumpfx=old` draws the two again, to compare. Not to come back with #1928's spell glow either.)
    stumpMagicOld(lv.look.magic, st.x, st.top, st.z, fill, fade);
  }
  V.wantsSpectrum = show || waving;
  if (!cs || !show) return;
  const st = lv.stones.find(s => s.key === cs.key), top = st ? upY(st.x, st.z, st.top) : 5.4, k = Math.max(0, Math.min(1, cs.k)), dr = Math.max(k, cs.lostFrom ?? k);
  const lostA = cs.hitAt === undefined ? 0 : Math.max(0, 1 - (g.herTime - cs.hitAt) / 1.2);
  // Her cast on a stump: the cast's share lights the bars round the dial, each reaching out as far as the music's level, and a hit
  // flashes the lost part red.
  if (SR && st?.roots?.length) {
    const edge = edgeOf(st);
    for (let i = 0; i < nb; i++) {
      const lv0 = level(i, nb), f = i / nb, lit = f < k, lost = !lit && f < dr && lostA > 0;
      if (!lit && !lost) continue;
      rootBar(SR, edge, cs.x, cs.z, Math.PI / 2 + f * Math.PI * 2, lit ? lv0 * (cs.casting ? 1 : 0.6) : lv0 * 0.5, lit ? hue(f + time * 0.15) : [1, 0.2, 0.15], lit ? 1 : lostA);
    }
    // The bloom going round (Ed, 2026-10-29: "a bloom of the rainbow light go round the stump and surrounding trees as the bar fills"):
    // one light at the dial's filling edge, partway out over the roots, in that bar's colour, brighter while she casts.
    if (k > 0) {
      const a = Math.PI / 2 + k * Math.PI * 2, r = edge(a) * 0.55;
      V.castLight = { x: cs.x + Math.cos(a) * r, z: cs.z + Math.sin(a) * r, rgb: hue(k + time * 0.15) as [number, number, number], k: cs.casting ? 1 : 0.5 };
    }
  } else for (let i = 0; i < n; i++) {
    const lv0 = level(i, n), f = i / n, a = Math.PI / 2 + f * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a) * (K.ringTilt ?? 1), cx = cs.x, cz = cs.z + 0.6;
    const lit = f < k, lost = !lit && f < dr && lostA > 0;
    const h = lit ? 1 + Math.round(lv0 * 7 * (cs.casting ? 1 : 0.6)) : lost ? 1 + Math.round(lv0 * 3) : 1 + Math.round(lv0 * 1.5), c = lit ? hue(f + time * 0.15) : lost ? [1, 0.2, 0.15] : [0.45, 0.45, 0.5];
    for (let j = 0; j < h; j++) {
      const r = K.radius + j * K.cell * 1.1, x = cx + ux * r, z = cz + uz * r, tip = j === h - 1;
      // (the ring's far half, behind the stone from the camera, over it: Ed's playtest, 2026-10-29, "I can usually only see the beginning
      // and the end of the dial"; the near half lies on the ground as before)
      (uz < 0 ? lv.over : lv.flat).add(x, uz < 0 ? 0.06 : 0, z, K.cell * (lit ? 1 : 0.85), dot, c[0], c[1], c[2], lit ? (tip ? 1 : 0.85) : lost ? lostA : 0.35);
      if (lit && tip) lv.over.add(x, 0.2, z, K.cell * 0.9, dot, c[0], c[1], c[2], 0.45);
    }
  }
  const m = Math.round(6 + 34 * k * (cs.casting ? 1 : 0.4));
  for (let j = 0; j < m; j++) {
    const life = (time * (0.45 + 0.25 * hash2(j, 9, 93)) + hash2(j, 7, 93)) % 1, a = hash2(j, 5, 93) * Math.PI * 2, out = 0.6 + life * (2.5 + 3 * k), c = hue(hash2(j, 4, 93) + time * 0.1);
    lv.over.add(cs.x + Math.cos(a) * out, top * 0.6 + life * (3 + 4 * k), cs.z + 0.3 + Math.sin(a) * out * 0.6, 0.28 + 0.12 * k, dot, c[0], c[1], c[2], (1 - life) * (0.5 + 0.5 * k));
  }
}

/** The music notes in the leash atlas (made once): the HUD's 🎶 (render/indicator.ts NOTES). */
export function notesSlot(lv: LeashView): number[] {
  const had = lv.slots.get("stone:notes");
  if (had !== undefined) return lv.uv(had);
  const s = lv.nextSlot++, g = lv.canvas.getContext("2d")!, ox = (s % SLOTS) * SLOT, oy = Math.floor(s / SLOTS) * SLOT;
  g.clearRect(ox, oy, SLOT, SLOT); g.fillStyle = "#fff";
  NOTES.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === "#") g.fillRect(ox + 1 + x * 2, oy + 3 + y * 2, 2, 2); }));
  lv.slots.set("stone:notes", s); lv.tex.needsUpdate = true;
  return lv.uv(s);
}
