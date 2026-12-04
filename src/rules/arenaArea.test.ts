import { describe, expect, it } from "vitest";
import { setupArena } from "./arena";
import { arenaArea, arenaOf, inArena, ARENA_STONE } from "./arenaArea";
import { fightOutline } from "./fightOutline";
import { inOwnArea, pointInArea } from "./creatures";
import { creatureInArea, newGame as fullGame, stepGame, STEP, type Controls, type Game } from "./game";
import { stoneStack } from "./stoneStacks";
import { smallWorld } from "../test/worlds";
import { TUNING } from "./tuning";

const newGame = smallWorld(fullGame, "The Fight Arena's one area uses an injected local pack, independent of world extent.");
const idle: Controls = { moveX: 0, moveZ: 0, toggleMode: false, zoom: 0, autoTalk: false };

/** A fight as app/fightArena.ts sets one up: the pack, and its area the outline round the arena's middle. */
function fight(spec: string, seed = 123): Game {
  const g = newGame(5, TUNING);
  g.clock.paused = false; g.party.paused = true;
  setupArena(g, spec, { wildOnly: true, aloft: true });
  const at = { x: g.witch.x, z: g.witch.z }, ids = g.arena!.ids; // (she starts at the middle, aloft)
  const room = 20 + Math.max(...ids.map(id => Math.hypot(g.creatures[id].x - at.x, g.creatures[id].z - at.z)));
  g.map.arenaArea = arenaArea(ids, at.x, at.z, fightOutline(seed, g.tuning, room, g.tuning.borders.step));
  return g;
}

describe("the Fight Arena's outline as a grid (rules/fightOutline.ts)", () => {
  it("holds its middle and the room round it, and its drawn line runs between inside and out", () => {
    for (const seed of [7, 123, 4242]) {
      const o = fightOutline(seed, TUNING, 45), A = arenaArea([], 0, 0, o);
      expect(inArena(A, 0, 0)).toBe(true);
      for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; expect(inArena(A, Math.cos(a) * 44, Math.sin(a) * 44)).toBe(true); }
      // each point of the line has the inside on one side of it and the outside on the other, within a step
      const s = o.grid.step;
      let split = 0;
      for (let i = 0; i < o.points.length; i += 2) {
        const x = o.points[i], z = o.points[i + 1], near = [[s, 0], [-s, 0], [0, s], [0, -s]].map(([dx, dz]) => inArena(A, x + dx * 0.6, z + dz * 0.6));
        if (near.includes(true) && near.includes(false)) split++;
      }
      expect(split / (o.points.length / 2)).toBeGreaterThan(0.95);
      expect(inArena(A, o.grid.R * 2, 0)).toBe(false); // (off the grid: out)
    }
  });
});

describe("the Fight Arena's one area (Ed, 2026-11-30: the drawn outline and the pack's area one and the same)", () => {
  it("the pack's area is the outline for every rule that asks; anyone else's is the map's, as ever", () => {
    const g = fight("wolf*3@2,raven*2@1"), A = g.map.arenaArea!, inArea = creatureInArea(g.map);
    const pack = g.arena!.ids.map(id => g.creatures[id]), other = g.creatures.find(c => !c.gone && !g.arena!.ids.includes(c.id))!;
    expect(arenaOf(g.map, other)).toBeNull();
    for (const c of pack) {
      expect(arenaOf(g.map, c)).toBe(A);
      // far outside the outline (in the hidden home area, even): out; deep in it: in
      for (const [x, z] of [[A.x, A.z], [A.x + 30, A.z - 20], [A.x + 900, A.z], [A.x, A.z - 900]]) {
        expect(inOwnArea(g.map, c, x, z)).toBe(inArena(A, x, z));
        expect(inArea(c, x, z)).toBe(inArena(A, x, z));
      }
      for (let i = 0; i < 40; i++) { const [x, z] = pointInArea(g.map, c, c.rand); expect(inArena(A, x, z)).toBe(true); }
    }
    // the map's answer for anyone else, and for everyone with no fight
    const far = { x: other.x + 3, z: other.z };
    const before = inOwnArea(g.map, other, far.x, far.z);
    g.map.arenaArea = undefined;
    other.safeR = undefined;
    expect(inOwnArea(g.map, other, far.x, far.z)).toBe(before);
  });

  it("the pack roams inside the line and stays in it, unprovoked (she up in the treetops over the stump)", () => {
    const g = fight("wolf*4@1"), A = g.map.arenaArea!;
    expect(g.witch.mode).toBe("treetop");
    expect([g.witch.x, g.witch.z]).toEqual([A.x, A.z]);
    for (let i = 0; i < 40 / STEP; i++) stepGame(g, idle, STEP);
    for (const id of g.arena!.ids) { const c = g.creatures[id]; if (!c.gone) expect(inArena(A, c.x, c.z)).toBe(true); }
  }, 60000);

  it("its stump's stack is the pack's sigils, going as they fall; no stump of the map lists them", () => {
    const g = fight("wolf*3@2");
    const ids = g.arena!.ids, stack = stoneStack(g, ARENA_STONE);
    expect(stack.map(e => e.id).sort()).toEqual([...ids].sort());
    expect(stack.every(e => !e.friend)).toBe(true);
    g.creatures[ids[0]].gone = true;
    expect(stoneStack(g, ARENA_STONE).map(e => e.id).sort()).toEqual(ids.slice(1).sort());
    g.map.arenaArea = undefined;
    expect(stoneStack(g, ARENA_STONE)).toEqual([]);
  });
});
