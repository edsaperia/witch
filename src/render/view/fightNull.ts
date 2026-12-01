// The Fight Arena's null ground (Ed, 2026-11-30: "I'd like for the combat lab background to be more 'null' ... no
// decorations/scenery at all"; the floor dark grey; its edge "Just a line"). While ?fight= is on (app/fightArena.ts), the world
// isn't drawn: no trees, grass, flora, props, rocks, treehouse, dancefloor, soundsystems, beach or sea, mist, area moods, party
// borders or scenery shadows. What's left is her, the creatures, their attacks and effects (the leash view's spells, telegraphs,
// imprints and pools, the magic's glows, the ground's magic field) and her own magic, on a plain dark-grey floor lit by her glow
// and theirs (the bloom still works), with the arena's edge a line of sparks in the style of the Edge-seer hat's borders
// (render/borders.ts): drawn only, nobody held in. The edge's shape is rules/fightOutline.ts.
// Since the empty island (Ed, 2026-12-01: "An empty island for the arena"; rules/emptyIsland.ts) the world isn't there to hide: no
// forest, creatures of its own, treehouse, speakers, coast or lakes in the rules, and none of their art asked for. This hiding stays
// as a safety net for what the view still makes from the map's layout (the ground's plane, which the floor borrows, the sky, an
// artless treehouse and dancefloor), and for any piece of the world a later change draws.
import * as THREE from "three";
import type { View, ViewInternals } from "../view";
import { LIGHT_GLSL, LIGHT_UNIFORMS } from "../lighting";
import { HEIGHT_UNIFORMS, HEIGHT_VERT_GLSL } from "../height";
import { FX_FIELD_GLSL, FX_UNIFORMS } from "../fx/uniforms";
import { BORDER_SHADERS } from "../borders";
import { GROUND_ORDER } from "../ground";
import { dodgeEchoesFor } from "./dodgeEchoes";
import { setWorldShown } from "../leash/worldShown";

/** The arena as the view draws it: the fight's middle (its great stump) and its edge's points (x, z pairs, metres from the middle),
 *  and the pack's kinds (its stump's: render/view/fightStump.ts). */
export interface FightArenaLook { x: number; z: number; points: Float32Array; kinds: readonly string[] }

/** The floor's colour (Ed: "dark grey"), before the night's light falls on it. */
const FLOOR = new THREE.Color(0.2, 0.2, 0.21);
/** The floor's own light, so it reads dark grey, not black, away from every glow (Ed: "Lit enough that creatures, glows and
 *  the red telegraphs read clearly"). */
const LIFT = 1.1; // (with FLOOR, about rgb 47 on screen after the grade: measured in the cloud renderer, 2026-11-30)
/** The floor's checkerboard (Ed, 2026-11-30: "Add a slight checkerboard effect to the arena floor"): its squares' side (m), about
 *  two creatures long, a dozen across the screen on the ground at the game's zoom, and how far each square's shade is off the grey's
 *  (a share: one lighter, the next darker). Laid on the world's x and z, so it follows the rolling ground. */
const CHECK = 4, CHECK_SHADE = 0.08;
/** The edge's colour: the Edge-seer's sparks in one colour (Ed: "One colour is fine"), the runes' cyan. */
const EDGE = new THREE.Color(0.3, 0.9, 1);

const FLOOR_VERT = /* glsl */ `
varying vec3 vWorld;
${HEIGHT_VERT_GLSL}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  w.y += groundH(w.xz); // (on the rolling ground, as the creatures and she stand: render/ground.ts)
  vWorld = w.xyz;
  gl_Position = clipOf(w.xyz);
}`;

// One colour, lit as the forest floor is (render/ground.ts: the night's light, her pool, the magic's field on the ground), no relief.
const FLOOR_FRAG = /* glsl */ `
uniform vec3 uColour;
uniform float uLift; // light it has of its own: dark grey where nothing else lights it
uniform vec2 uCheck; // the checkerboard: its squares' side (m), its shade
varying vec3 vWorld;
${LIGHT_GLSL}
${FX_FIELD_GLSL}
// 1 on one colour of squares, -1 on the other, box-filtered over the pixel so it fades to 0 far off rather than shimmering (iq's).
float checker(vec2 p) {
  vec2 w = max(fwidth(p), vec2(1e-4)), i = 2.0 * (abs(fract((p - 0.5 * w) * 0.5) - 0.5) - abs(fract((p + 0.5 * w) * 0.5) - 0.5)) / w;
  return i.x * i.y;
}
void main() {
  vec3 c = fxTint(uColour * (1.0 + uCheck.y * checker(vWorld.xz / uCheck.x)), fxField(vWorld.xz));
  vec3 lit = glowPool(min(vec3(1.0), c * (vec3(uLift) + nightLight(vec3(0.0, 1.0, 0.0), vWorld)) * 1.25), vWorld); // (dark grey where nothing lights it; every glow on top)
  lit += vec3(0.1, 0.15, 0.22) * fxExtra(vWorld.xz).r * 0.65; // (the magic's charge on the ground, as on the forest floor)
  gl_FragColor = vec4(haze(lit, vWorld), 1.0);
}`;

interface NullArena { look: FightArenaLook | null; floor: THREE.Mesh | null; edge: THREE.Points | null; drawn: FightArenaLook | null; keep: Set<THREE.Object3D>; kids: number; /** the height field given the arena's ground, and for which stump */ ground: View["heights"] | null; groundAt: string }
const arenas = new WeakMap<View, NullArena>();

/** The Fight Arena on this view (app/fightArena.ts, each frame): its middle and edge, or null with no fight (the world as ever). */
export function setFightArena(v: View, look: FightArenaLook | null): void {
  let a = arenas.get(v);
  if (!a) { if (!look) return; arenas.set(v, (a = { look, floor: null, edge: null, drawn: null, keep: new Set(), kids: -1, ground: null, groundAt: "" })); }
  a.look = look;
}

/** Whether the view draws the Fight Arena's null ground (render/view/creatures.ts: no scenery shadows then). */
export const fightNulled = (v: View): boolean => !!arenas.get(v)?.look;
/** The Fight Arena on this view, or null (render/view/fightStump.ts). */
export const fightLook = (v: View): FightArenaLook | null => arenas.get(v)?.look ?? null;

// What's kept: her, the creatures, their attacks and effects, her magic. Found from these owners' own fields (a few deep), so a
// mesh one of them adds later is kept too; everything else in the scene is the world's.
const KEEP_OWNERS = (v: View, p: ViewInternals): unknown[] => [v.witchBatch, v.bareBatch, v.creatureBatches, v.leashView, v.rig, v.occlusion, v.stateMarks, v.swoopTrails, v.spellFx, p.trail, v.shadow, v.shadows, p.potionObservers, dodgeEchoesFor(v)];
const SKIP = new Set(["game", "scene", "camera", "renderer", "assets", "atlas", "map", "tuning", "view", "v", "ground", "parent", "children"]);
function collect(o: unknown, out: Set<THREE.Object3D>, depth: number, seen: Set<object>): void {
  if (!o || typeof o !== "object" || seen.has(o) || ArrayBuffer.isView(o)) return;
  seen.add(o);
  if ((o as THREE.Object3D).isObject3D) { out.add(o as THREE.Object3D); return; }
  if (depth <= 0) return;
  if (o instanceof Map) { for (const x of o.values()) collect(x, out, depth - 1, seen); return; }
  if (Array.isArray(o)) { if (o.length <= 64) for (const x of o) collect(x, out, depth - 1, seen); return; }
  for (const k of Object.keys(o)) if (!SKIP.has(k)) collect((o as Record<string, unknown>)[k], out, depth - 1, seen);
}

/** Just before the frame is drawn (render/view/frame.ts): with a fight on, the world hidden, the floor and edge drawn, the world's
 *  mist, light rings, haze and area moods off. */
export function nullArena(v: View, p: ViewInternals): void {
  const a = arenas.get(v);
  if (!a) return;
  setWorldShown(v.leashView, !a.look); // (the leash view's own marks of the world: the ley route's dots, the rune stones, the challenge)
  groundFor(a, v);
  if (!a.look) { if (a.floor) a.floor.visible = false; if (a.edge) a.edge.visible = false; return; }
  const floor = (a.floor ??= makeFloor(v)), edge = (a.edge ??= makeEdge(v));
  if (a.drawn !== a.look) { a.drawn = a.look; setEdge(edge, a.look); }
  const g = v.ground.mesh;
  floor.geometry = g.geometry; floor.position.copy(g.position); floor.visible = true; // (the ground's plane: another night's, if the night's moved on) edge.visible = true;
  // (the kept set found again only as the scene gains or loses a piece: a batch made for a new kind, an effect's first use)
  const kids = v.scene.children;
  if (a.kids !== kids.length) {
    a.kids = kids.length; a.keep.clear();
    const seen = new Set<object>();
    for (const o of KEEP_OWNERS(v, p)) collect(o, a.keep, 4, seen);
    for (const k of kids) if ((k.name.startsWith("Magic ") && !k.name.startsWith("Magic party start")) || k.name.startsWith("Fight arena")) a.keep.add(k); // (the magic's glows, render/fx; the arena's stump, render/view/fightStump.ts)
    a.keep.add(floor); a.keep.add(edge);
  }
  for (const k of kids) if (!a.keep.has(k)) k.visible = false;
  for (const k of v.post.fxScene?.children ?? []) k.visible = false; // (the mist, the light rings, the loading mist)
  LIGHT_UNIFORMS.uHazeRange.value.set(1e5, 2e5); // (no haze: nothing far off to fade)
  v.post.gradeTint.set(1, 1, 1); v.post.wild = 0; // (no area's mood)
}

/** The arena's rolling ground (Ed, 2026-11-30): the height field's hills with only its stump's plateau (rules/heightSamples.ts
 *  setArena), given once a fight and again for a new night's field; the map's own ground back with the fight off. */
function groundFor(a: NullArena, v: View): void {
  const at = a.look ? `${a.look.x},${a.look.z}` : "", hf = v.heights;
  if ((!a.look && !a.ground) || (a.ground === hf && a.groundAt === at)) return;
  if (a.ground && a.ground !== hf) a.ground.setArena(null); // (a night's field let go: as it was, in case it's used again)
  hf.setArena(a.look ? { x: a.look.x, z: a.look.z } : null);
  a.ground = a.look ? hf : null; a.groundAt = at;
}

function makeFloor(v: View): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({ name: "Fight arena floor", vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, uniforms: { ...LIGHT_UNIFORMS, ...HEIGHT_UNIFORMS, ...FX_UNIFORMS, uColour: { value: FLOOR.clone() }, uLift: { value: LIFT }, uCheck: { value: new THREE.Vector2(CHECK, CHECK_SHADE) } } });
  const m = new THREE.Mesh(v.ground.mesh.geometry, mat); // (the ground's own plane, following her as it does)
  m.name = "Fight arena floor"; m.renderOrder = GROUND_ORDER; m.frustumCulled = false;
  v.scene.add(m);
  return m;
}

function makeEdge(v: View): THREE.Points {
  const B = v.game.tuning.borders;
  const mat = new THREE.ShaderMaterial({
    ...BORDER_SHADERS, name: "Fight arena edge",
    uniforms: { ...LIGHT_UNIFORMS, ...HEIGHT_UNIFORMS, uWidth: { value: B.width }, uSparkle: { value: B.sparkle }, uBright: { value: B.brightness }, uBeat: { value: 0 }, uTwinkle: { value: new THREE.Vector3(B.twinkle, 0, 0) } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const p = new THREE.Points(new THREE.BufferGeometry(), mat);
  p.name = "Fight arena edge"; p.frustumCulled = false;
  v.scene.add(p);
  return p;
}

/** The edge's sparks (render/borders.ts's attributes): each at its point, one colour both sides, on from the start. */
function setEdge(edge: THREE.Points, look: FightArenaLook): void {
  const P = look.points, n = P.length / 2, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), spark = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = look.x + P[2 * i], z = look.z + P[2 * i + 1];
    pos.set([x, 0.15, z], 3 * i); col.set([EDGE.r, EDGE.g, EDGE.b], 3 * i);
    spark[2 * i] = ((x * 12.9898 + z * 78.233) % 1 + 1) % 1; spark[2 * i + 1] = -1e9;
  }
  const geo = edge.geometry;
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColour", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aColour2", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aSpark", new THREE.BufferAttribute(spark, 2));
}
