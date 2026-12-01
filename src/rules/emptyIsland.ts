// The Fight Arena's empty island (Ed, 2026-12-01: "An empty island for the arena"; app/fightArena.ts). With ?fight= the night's map
// keeps its grid, its areas' cells and its hills (the arena's rolling floor, rules/heightSamples.ts setArena, and the pack's area,
// rules/arenaArea.ts, stand on them), but nothing else is on it: her alone with the pack, on a floor, round its stump. So
//   - the map (emptyMap, as it's made: rules/game.ts newGame): no coast, sea or lakes (her flight's edge the map's box, as on the
//     square map), and an empty forest: no trees, bushes, decor, lights, finds, walls, beds, rims or set pieces (rules/forest.ts);
//   - the game (emptyIsland, once it's made): no creatures of the island's own (newGame spawns none; the Fight Arena's pack is made
//     new by rules/arena.ts setupArena), no speakers in the fight, no berries, mushrooms, relics, trunk, challenge, party witches
//     or beach witches;
//   - no treehouse or house (rules/treehouse.ts deckOf: none on an empty map, as in the zoo).
// Nothing hidden is left for her or the creatures to stand on, bump into or meet. The view builds none of it either
// (render/view/lifecycle.ts: no island art waited for). Only a ?fight= night is empty (app/night.ts); every other map is as ever.
import type { Game } from "./game";
import type { ForestMap } from "./map";

/** Whether a night's link makes the Fight Arena's empty island: ?fight= (not the debug ?arena=, which fights on the island). */
export const emptyNight = (params: URLSearchParams): boolean => params.has("fight") && !params.has("arena");

/** The map made empty as it's made: marked (map.empty, which the forest and the rules read), and its coast and lakes gone. */
export function emptyMap(map: ForestMap): void {
  map.empty = true;
  const { minX, maxX, minZ, maxZ, seed } = map.bounds;
  (map as { bounds: ForestMap["bounds"] }).bounds = { minX, maxX, minZ, maxZ, seed }; // (no land: the box her edge; no lakes, no fence)
}

/** The game made on an empty map, with nothing of the island's left in it (newGame's last step). */
export function emptyIsland(g: Game): Game {
  g.creatures.length = 0;
  g.combat.sounds.clear(); // (no speakers in the fight: nothing for the pack to march on)
  g.berries = { ...g.berries, bushes: [], berries: [], onBush: new Int32Array(0) };
  g.mushrooms.patches = [];
  g.relics = []; g.trunk = null; g.challenge = null; g.beach = null;
  g.partyWitches.list = [];
  return g;
}
