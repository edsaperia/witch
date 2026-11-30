// The Fight Arena's one area (Ed, 2026-11-30: the drawn outline and the pack's area "one and the same"; the line itself still just a
// line, holding nobody in). While a fight is on (app/fightArena.ts sets it on the map; off, unset), the pack's creatures belong to
// the outline (rules/fightOutline.ts): they roam inside it as a real area's animals do inside its edge, idle round the arena's stump
// as a hostile area's do round its stone, and every rule that asks whether a point is in one of their areas (rules/creatures.ts
// inOwnArea and pickInArea, rules/game.ts creatureInArea: wandering, its edge, combat's pastEdge) answers by the outline. Every other
// creature, and the game with no fight, is answered by the map as ever. No drawing here.
import type { FightOutline } from "./fightOutline";

/** The arena's stump's key in the stone stacks (rules/stoneStacks.ts stoneStack: its pack's sigils; render/view/fightStump.ts). */
export const ARENA_STONE = "arena";

export interface ArenaArea {
  /** The pack's creatures (the arena's ids): only these belong to it. */
  ids: ReadonlySet<number>;
  /** The arena's middle: its great stump (the pack's stone), where she starts above it. */
  x: number;
  z: number;
  /** The outline's inside, round the middle (FightOutline.grid). */
  grid: FightOutline["grid"];
}

/** The arena's area for a fight: its pack, its middle and its outline. */
export const arenaArea = (ids: Iterable<number>, x: number, z: number, outline: Pick<FightOutline, "grid">): ArenaArea => ({ ids: new Set(ids), x, z, grid: outline.grid });

/** Whether (x, z) is inside the arena's outline. */
export function inArena(A: ArenaArea, x: number, z: number): boolean {
  const G = A.grid, i = Math.round((x - A.x + G.R) / G.step), j = Math.round((z - A.z + G.R) / G.step);
  return i >= 0 && j >= 0 && i < G.n && j < G.n && G.inside[j * G.n + i] === 1;
}

/** The arena's area if `c` is one of its pack (the map's hook set and its id among them), else null: the map answers as ever. */
export const arenaOf = (map: { arenaArea?: ArenaArea }, c: { id?: number }): ArenaArea | null =>
  map.arenaArea && c.id !== undefined && map.arenaArea.ids.has(c.id) ? map.arenaArea : null;
