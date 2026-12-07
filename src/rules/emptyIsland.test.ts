import { describe, expect, it } from "vitest";
import { setupArena } from "./arena";
import { arenaArea } from "./arenaArea";
import { fightOutline } from "./fightOutline";
import { clearOfScenery, newGame, stepGame, STEP, type Controls, type Game } from "./game";
import { emptyNight } from "./emptyIsland";
import { deckOf } from "./treehouse";
import { beachOf } from "./mapShape";
import { smallWorldTuning } from "../test/worlds";
import { TUNING } from "./tuning";

const tuning = () => smallWorldTuning(TUNING, "The empty island has nothing on it however big the map is.");
const idle: Controls = { moveX: 0, moveZ: 0, toggleMode: false, zoom: 0, autoTalk: false };

/** A Fight Arena night as app/night.ts and app/fightArena.ts make one: the empty island, the pack, its area the outline. */
function arenaNight(spec = "wolf*4@2", seed = 7): Game {
  const g = newGame(5, tuning(), 1, undefined, true);
  g.clock.paused = false; g.party.paused = true;
  setupArena(g, spec, { wildOnly: true, aloft: true });
  const at = { x: g.witch.x, z: g.witch.z }, ids = g.arena!.ids;
  const room = 20 + Math.max(...ids.map(id => Math.hypot(g.creatures[id].x - at.x, g.creatures[id].z - at.z)));
  g.map.arenaArea = arenaArea(ids, at.x, at.z, fightOutline(seed, g.tuning, room, g.tuning.borders.step));
  return g;
}

describe("the Fight Arena's empty island (rules/emptyIsland.ts; Ed, 2026-12-01: \"An empty island for the arena\")", () => {
  it("is only a ?fight= night's, not the debug ?arena='s or the game's", () => {
    expect(emptyNight(new URLSearchParams("fight=7&creator=0"))).toBe(true);
    expect(emptyNight(new URLSearchParams("fight=7&arena=wolf*3"))).toBe(false);
    expect(emptyNight(new URLSearchParams("seed=123"))).toBe(false);
    expect(newGame(5, tuning()).map.empty).toBeUndefined();
  });

  it("has nothing on it but her and the pack: no creatures, forest, treehouse, speakers, finds, coast or lakes", () => {
    const g = arenaNight(), { x, z } = g.witch, R = 400;
    expect(g.map.empty).toBe(true);
    expect(g.creatures.map(c => c.id).sort((a, b) => a - b)).toEqual([...g.arena!.ids].sort((a, b) => a - b)); // (only the pack)
    for (const near of ["treesNear", "bushesNear", "decorNear", "lightsNear", "relicsNear", "wallsNear", "bedsNear", "rimNear", "setPiecesNear"] as const)
      expect(g.forest[near](x, z, R), near).toEqual([]);
    expect(deckOf(g.map, g.tuning)).toBeNull();
    expect(g.combat.sounds.size).toBe(0);
    expect(g.berries.bushes.length + g.berries.berries.length + g.mushrooms.patches.length + g.relics.length).toBe(0);
    expect([g.trunk, g.challenge, g.beach]).toEqual([null, null, null]);
    expect(g.map.bounds.land ?? null).toBeNull(); expect(g.map.bounds.lakes ?? null).toBeNull();
    expect(beachOf(g.map.bounds, g.tuning)).toBeNull();
    expect(g.witch.mode).toBe("treetop"); expect(g.witch.perch).toBeUndefined(); // (aloft over the stump, not on any treehouse)
    for (let k = 0; k < 64; k++) { const a = k * 2.4, d = (k % 8) * 12; expect(clearOfScenery(g, x + Math.cos(a) * d, z + Math.sin(a) * d)).toBe(true); }
  });

  it("fights: she comes down, the pack comes for her, nobody else turns up, and a new pack is made new", () => {
    const g = arenaNight("wolf*3@2,boar*2@1");
    stepGame(g, { ...idle, toggleMode: true }, STEP); // (down from the treetops)
    let closest = Infinity;
    for (let i = 0; i < 60 / STEP; i++) { stepGame(g, idle, STEP); for (const c of g.creatures) if (!c.gone) closest = Math.min(closest, Math.hypot(c.x - g.witch.x, c.z - g.witch.z)); }
    expect(closest).toBeLessThan(6); // (the pack came for her)
    expect(g.witch.mode).toBe("ground");
    expect(g.witch.perch).toBeFalsy();
    const ids = new Set(g.arena!.ids);
    expect(g.creatures.every(c => ids.has(c.id))).toBe(true);
    expect(g.partyWitches.list.length).toBe(0);
    // a new pack (the panel's 🎲): the last left gone, the new one made new, nobody borrowed
    setupArena(g, "fox*4@1", { wildOnly: true, aloft: true });
    const live = g.creatures.filter(c => !c.gone);
    expect(live.map(c => c.id).sort((a, b) => a - b)).toEqual([...g.arena!.ids].sort((a, b) => a - b));
    expect(live.every(c => c.species === "fox")).toBe(true);
  });
});
