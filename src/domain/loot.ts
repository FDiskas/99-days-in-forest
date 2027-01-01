import { CONFIG } from "../config";
import { DAY_SECONDS } from "./constants";
import { polar } from "./math";
import { nightKind } from "./weather";
import type { Enemy, EnemyKind, MaterialKind, Resource, State } from "./types";
const LOOT: Record<
  EnemyKind,
  Partial<Record<MaterialKind, number>>
> = CONFIG.enemyLoot;
const LOOT_RING = 0.7;
/** What a killed enemy leaves. Under a blood moon animals have more pelts. */
export function lootOf(
  { kind, hasPart }: Pick<Enemy, "kind" | "hasPart">,
  moment: Pick<State, "seed" | "elapsed">,
): MaterialKind[] {
  const isBloodMoon = nightKind(moment) === "bloodMoon";
  const pelts = isBloodMoon ? CONFIG.specialNights.bloodMoonPelts : 1;
  const { pelt = 0, bone = 0, part = hasPart ? 1 : 0 } = LOOT[kind];
  return [
    ...Array<MaterialKind>(pelt * pelts).fill("pelt"),
    ...Array<MaterialKind>(bone).fill("bone"),
    ...Array<MaterialKind>(part).fill("part"),
  ];
}
/** Loot lies around the body. Only parts of the radio wait longer than a day. */
export function dropLoot(enemy: Enemy, state: State) {
  const loot = lootOf(enemy, state);
  loot.forEach((kind, i) => {
    const offset = polar(LOOT_RING, (i * Math.PI * 2) / loot.length);
    const { x, z } = enemy.position;
    const drop: Resource = {
      id: "D" + state.nextId++,
      position: { x: x + offset.x, z: z + offset.z },
      kind,
    };
    if (kind !== "part") drop.until = state.elapsed + DAY_SECONDS;
    state.drops.push(drop);
  });
}
export function removeOldLoot(state: State) {
  const isOld = ({ until }: Resource) =>
    until !== undefined && until <= state.elapsed;
  if (state.drops.some(isOld))
    state.drops = state.drops.filter((drop) => !isOld(drop));
}
