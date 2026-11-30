// Whether the leash view draws the world's own marks along with the creatures' and hers (render/view/fightNull.ts: the Fight
// Arena's null ground has no ley route's dots, rune stones or challenge circle; Ed, 2026-11-30, "no decorations/scenery at all").
const hidden = new WeakSet<object>();

/** Set by the Fight Arena on its leash view (on: the world's marks drawn, as ever). */
export function setWorldShown(lv: object, on: boolean): void { if (on) hidden.delete(lv); else hidden.add(lv); }

/** Whether `lv` draws the world's marks: the ley route's dots, the rune stones' sigils and spell, the challenge circle's. */
export const worldShown = (lv: object): boolean => !hidden.has(lv);
