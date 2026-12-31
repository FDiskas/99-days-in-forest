import { TREE_HP, WORLD_RADIUS } from "./constants";
import { chestsOf, createLandmarks, isInClearing } from "./landmarks";
import { distance, polar, radius, rng } from "./math";
import type {
  Chest,
  GeneratedWorld,
  Loot,
  Resource,
  Tree,
  TreeKind,
  Vec2,
  Level,
} from "./types";
const KINDS: TreeKind[] = ["pine", "spruce", "birch"];
/** Trees of level 3 grow only this far from the camp. */
const GIANTS_FROM = 150;
/** This share of the large trees there is of level 3. */
const GIANT_SHARE = 0.4;
/** How much larger trees of each level are. */
const LEVEL_SCALE: Record<Level, number> = { 1: 1, 2: 1.35, 3: 1.7 };
const TOOLS = ["axe", "spear", "bag"] as const;
export function chestLoot(depth: number, random: () => number): Loot {
  const chance = random();
  if (chance < 0.3 + depth * 0.2)
    return {
      kind: "resource",
      resource: random() < 0.6 - depth * 0.25 ? "coal" : "gas",
    };
  const level: Level =
    random() < depth * 0.57 ? 3 : random() < 0.42 + depth * 0.33 ? 2 : 1;
  return {
    kind: "upgrade",
    tool: TOOLS[Math.floor(random() * TOOLS.length)]!,
    level,
  };
}
const STARTER_CHEST_ID = "S0";
/** Every world has a spear close to camp, so the first raid can be survived. */
function starterSpearChest(seed: number, trees: Tree[]): Chest {
  const random = rng(seed ^ 0x51ea7);
  let position: Vec2;
  do position = polar(34 + random() * 10, random() * Math.PI * 2);
  while (trees.some((t) => distance(t.position, position) < 1.9));
  return {
    id: STARTER_CHEST_ID,
    position,
    loot: { kind: "upgrade", tool: "spear", level: 1 },
  };
}
export const starterChest = (world: GeneratedWorld) =>
  world.chests.find((chest) => chest.id === STARTER_CHEST_ID)!;
export function generateWorld(seed: number): GeneratedWorld {
  const random = rng(seed),
    trees: Tree[] = [],
    resources: Resource[] = [],
    chests: Chest[] = [];
  // A separate stream: older saves keep the place and the number of every tree.
  const giants = rng(seed ^ 0x2c9b57);
  const levelOf = (position: Vec2, isLarge: boolean): Level => {
    if (!isLarge) return 1;
    return radius(position) >= GIANTS_FROM && giants() < GIANT_SHARE ? 3 : 2;
  };
  const addTree = (position: Vec2, forceSmall = false) => {
    const depth = radius(position) / WORLD_RADIUS;
    const isLarge = !forceSmall && random() < 0.2 + depth * 0.35;
    const level = levelOf(position, isLarge);
    trees.push({
      id: "T" + trees.length,
      position,
      kind: KINDS[Math.floor(random() * KINDS.length)]!,
      scale: LEVEL_SCALE[level] * (0.78 + random() * 0.42),
      level,
      hp: TREE_HP[level],
    });
  };
  for (let i = 0; i < 20; i++)
    addTree(
      polar(11 + random() * 15, (i * Math.PI * 2) / 20 + random() * 0.14),
      true,
    );
  for (let i = 0; i < 1900; i++) {
    const position = polar(
      Math.sqrt(random()) * (WORLD_RADIUS - 5),
      random() * Math.PI * 2,
    );
    if (radius(position) < 30) continue;
    addTree(position);
  }
  for (let i = 0; i < 56; i++) {
    const position = polar(
      36 + Math.sqrt(random()) * (WORLD_RADIUS - 52),
      random() * Math.PI * 2,
    );
    if (trees.some((t) => distance(t.position, position) < 1.9)) continue;
    const depth = radius(position) / WORLD_RADIUS;
    chests.push({ id: "C" + i, position, loot: chestLoot(depth, random) });
  }
  for (let i = 0; i < 100; i++) {
    const position = polar(
      24 + Math.sqrt(random()) * (WORLD_RADIUS - 34),
      random() * Math.PI * 2,
    );
    resources.push({
      id: "R" + i,
      position,
      kind: random() < 0.72 ? "coal" : "gas",
    });
  }
  chests.push(starterSpearChest(seed, trees));
  // Additional trees use a separate stream: older seed saves retain the original locations and IDs.
  const dense = rng(seed ^ 0x3f39a1);
  const local = new Grid(trees);
  for (let i = 0; i < 1150; i++) {
    const position = polar(
      28 + Math.sqrt(dense()) * 142,
      dense() * Math.PI * 2,
    );
    if (
      local.near(position, 4.4).length ||
      chests.some((c) => distance(c.position, position) < 3.2) ||
      resources.some((r) => distance(r.position, position) < 2)
    )
      continue;
    const tree: Tree = {
      id: "X" + i,
      position,
      kind: KINDS[Math.floor(dense() * KINDS.length)]!,
      scale: 0.72 + dense() * 0.55,
      level: 1,
      hp: TREE_HP[1],
    };
    trees.push(tree);
    local.add(tree);
  }
  // Trees keep their numbers, because saves know felled trees by number.
  const landmarks = createLandmarks(seed, { chests, resources });
  return {
    trees: trees.filter(({ position }) => !isInClearing(landmarks, position)),
    resources,
    chests: [...chests, ...landmarks.flatMap(chestsOf)],
    landmarks,
  };
}
export interface Positioned {
  position: Vec2;
}
export class Grid<T extends Positioned> {
  private cells = new Map<string, T[]>();
  constructor(
    items: T[],
    private size = 24,
  ) {
    for (const item of items) this.add(item);
  }
  private key(x: number, z: number) {
    return Math.floor(x / this.size) + ":" + Math.floor(z / this.size);
  }
  add(item: T) {
    const key = this.key(item.position.x, item.position.z);
    const items = this.cells.get(key) || [];
    items.push(item);
    this.cells.set(key, items);
  }
  near(position: Vec2, range: number) {
    const items: T[] = [];
    for (
      let x = Math.floor((position.x - range) / this.size);
      x <= Math.floor((position.x + range) / this.size);
      x++
    )
      for (
        let z = Math.floor((position.z - range) / this.size);
        z <= Math.floor((position.z + range) / this.size);
        z++
      ) {
        for (const item of this.cells.get(x + ":" + z) || [])
          if (distance(item.position, position) <= range) items.push(item);
      }
    return items;
  }
}
