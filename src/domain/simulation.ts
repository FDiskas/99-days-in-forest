import {
  ATTACK_COOLDOWN,
  FIRE_HEALING_PER_SECOND,
  MAX_FUEL,
  MAX_HP,
  MAX_STAMINA,
  PLANTED_TREE,
  PLAYER_SPEED,
  RUN_SPEED,
  SPRINT_COST_PER_SECOND,
  SPRINT_RECOVERY_STAMINA,
  STAMINA_REGEN_PER_SECOND,
  WORLD_RADIUS,
  RESOURCE_NAMES,
  TOOL_NAMES,
} from "./constants";
import {
  angleDelta,
  angleTo,
  bound,
  clamp,
  distance,
  polar,
  radius,
  towards,
} from "./math";
import {
  addFuel,
  canCut,
  canPickup,
  canPlant,
  capacity,
  choppingDamage,
  combatDamage,
  createState,
  dayFrom,
  fireRadius,
  growthOf,
  isNight,
  lootName,
  takeItem,
} from "./rules";
import {
  activePlayers,
  isExposed,
  isUp,
  shareTools,
  standingPlayers,
} from "./players";
import { offerHelp, updateRecovery } from "./recovery";
import { Grid, generateWorld } from "./world";
import {
  BEHAVIOR,
  cueFor,
  initialEnemies,
  interruptAttack,
  keepStandoff,
  separate,
  smells,
  updateEnemy,
} from "./enemies";
import { removeGoneEnemies, updateSpawns } from "./spawns";
import type {
  Cue,
  Enemy,
  GameEvent,
  GeneratedWorld,
  Loot,
  Plant,
  Player,
  Resource,
  State,
  SwingResult,
  Target,
  Tree,
  Vec2,
} from "./types";
const FIRE_REACH = 5.2;
const AXE_REACH = 3.1;
const SPEAR_REACH = 5;
/** Depth of the chest and head that stand in front of an enemy's centre. */
const BODY_DEPTH = 0.7;
const REMEMBERED_EVENTS = 12;
const BAG_IS_FULL = "Maišas pilnas. R – pasirink, G – išmesk daiktą.";
type ToolUpgrade = Extract<Loot, { kind: "upgrade" }>;
/** Large animals are hit on the muzzle, well before their centre is in reach. */
export const strikingDistance = (enemy: Enemy, slot: State["player"]["slot"]) =>
  Math.max(
    slot === 2 ? SPEAR_REACH : AXE_REACH,
    BEHAVIOR[enemy.kind].standoff + BODY_DEPTH,
  );
export class Simulation {
  readonly state: State;
  readonly world: GeneratedWorld;
  readonly trees: Grid<Tree>;
  readonly events: GameEvent[] = [];
  private cues: Cue[] = [];
  private nextEventId = 1;
  private grown = new Set<string>();
  constructor(seed: number, saved?: State) {
    this.state = saved || createState(seed);
    this.world = generateWorld(this.state.seed);
    this.trees = new Grid(this.world.trees);
    if (!saved) initialEnemies(this.state);
    this.growPlants();
  }
  get day() {
    return dayFrom(this.state.elapsed);
  }
  get night() {
    return isNight(this.state.elapsed);
  }
  get radius() {
    return fireRadius(this.state.fuel);
  }
  get safe() {
    return !isExposed(this.state.player, this.state);
  }
  get capacity() {
    return capacity(this.state.player.bag);
  }
  /** Distance to the closest animal that smells the player of this computer. */
  get predatorDistance() {
    const { player, enemies } = this.state;
    const distances = enemies
      .filter((enemy) => enemy.hp > 0 && smells(enemy, this.state, player))
      .map((enemy) => distance(enemy.position, player.position));
    return distances.length ? Math.min(...distances) : null;
  }
  get activeResources() {
    const gone = new Set(this.state.collected);
    return [...this.world.resources, ...this.state.drops].filter(
      (r) => !gone.has(r.id),
    );
  }
  treeAlive(tree: Tree) {
    return (this.state.treeHp[tree.id] ?? tree.hp) > 0;
  }
  /** A plant stands until the tree that it became is felled. */
  plantAlive({ id }: Plant) {
    return (this.state.treeHp[id] ?? PLANTED_TREE.hp) > 0;
  }
  /** Tells something to everyone. */
  emit(message: string, tone: GameEvent["tone"] = "info") {
    this.announce({ message, tone });
  }
  /** Tells something to one player only. */
  private tell(
    { id: playerId }: Player,
    message: string,
    tone: GameEvent["tone"] = "info",
  ) {
    this.announce({ message, tone, playerId });
  }
  private announce(event: Pick<GameEvent, "message" | "tone" | "playerId">) {
    const at = this.state.elapsed;
    const last = this.events
      .filter((e) => e.playerId === event.playerId)
      .at(-1);
    if (last?.message === event.message && at - last.at < 1) return;
    this.remember([{ ...event, at, id: this.nextEventId++ }]);
  }
  /** Adds events, also those that a host has sent, and forgets the oldest. */
  remember(events: GameEvent[]) {
    this.events.push(...events);
    this.events.splice(0, this.events.length - REMEMBERED_EVENTS);
  }
  /** Hands over everything that happened since the last call. */
  takeCues() {
    const cues = this.cues;
    this.cues = [];
    return cues;
  }
  /** Spends or restores stamina and returns the speed for this tick. */
  paceMovement(wantsSprint: boolean, dt: number) {
    const player = this.state.player;
    const isSprinting = wantsSprint && !player.exhausted && player.stamina > 0;
    player.stamina = clamp(
      player.stamina +
        (isSprinting ? -SPRINT_COST_PER_SECOND : STAMINA_REGEN_PER_SECOND) * dt,
      0,
      MAX_STAMINA,
    );
    if (player.stamina === 0) player.exhausted = true;
    else if (player.stamina >= SPRINT_RECOVERY_STAMINA)
      player.exhausted = false;
    return isSprinting ? RUN_SPEED : PLAYER_SPEED;
  }
  step(dt: number) {
    if (this.state.dead) return;
    const s = this.state;
    const previousFuel = s.fuel;
    s.elapsed += dt;
    s.fuel = Math.max(0, s.fuel - dt);
    if (previousFuel > 0 && !s.fuel)
      this.emit("Laužas užgeso. Užkurk jį bet kuriuo kuru!", "danger");
    for (const player of activePlayers(s)) this.updatePlayer(player, dt);
    this.growPlants();
    this.updateEnemies(dt);
    updateRecovery({
      state: s,
      dt,
      notify: (message, tone) => this.emit(message, tone),
      callForHelp: (fallen) => this.callForHelp(fallen),
    });
    if (s.dead) this.emit("Tu neišgyvenai.", "danger");
  }
  private callForHelp(fallen: Player) {
    for (const friend of activePlayers(this.state))
      if (friend !== fallen)
        this.tell(
          friend,
          `${fallen.name} parkrito! Prieik ir spausk E.`,
          "danger",
        );
  }
  /** Runs only the clocks. In a shared game the host decides everything else. */
  drift(dt: number) {
    const s = this.state;
    if (s.dead) return;
    s.elapsed += dt;
    s.fuel = Math.max(0, s.fuel - dt);
    s.player.attackCooldown = Math.max(0, s.player.attackCooldown - dt);
    this.growPlants();
  }
  private updatePlayer(player: Player, dt: number) {
    player.attackCooldown = Math.max(0, player.attackCooldown - dt);
    if (isUp(player) && player.hp > 0 && !isExposed(player, this.state))
      player.hp = Math.min(MAX_HP, player.hp + dt * FIRE_HEALING_PER_SECOND);
  }
  private updateEnemies(dt: number) {
    const { state, trees, cues } = this;
    updateSpawns({
      state,
      cues,
      notify: (message, tone) => this.emit(message, tone),
    });
    const living = state.enemies.filter((enemy) => enemy.hp > 0);
    for (const enemy of living) updateEnemy(enemy, { state, trees, cues, dt });
    separate(living);
    for (const { position } of standingPlayers(state))
      keepStandoff(living, position);
    for (const enemy of state.enemies) if (enemy.hp <= 0) enemy.deadTime += dt;
    removeGoneEnemies(state);
  }
  move(position: Vec2, player = this.state.player) {
    player.position = bound(position, WORLD_RADIUS - 2);
  }
  private growPlants() {
    for (const plant of this.state.plants) {
      if (
        growthOf(plant, this.state.elapsed) === 1 &&
        !this.grown.has(plant.id)
      ) {
        const tree: Tree = {
          id: plant.id,
          position: plant.position,
          ...PLANTED_TREE,
        };
        this.grown.add(plant.id);
        this.world.trees.push(tree);
        this.trees.add(tree);
        this.tell(
          this.state.player,
          "Pasodinta sėkla išaugo į medį.",
          "success",
        );
      }
    }
  }
  target(player = this.state.player): Target | null {
    if (!isUp(player)) return null;
    const p = player.position;
    const candidates: { target: Target; score: number }[] = [];
    const add = (target: Target, position: Vec2, max: number, angle = 0.8) => {
      const d = distance(p, position);
      const delta = Math.abs(angleDelta(player.yaw, angleTo(p, position)));
      if (d <= max && (d < 1.6 || delta < angle))
        candidates.push({ target, score: d + delta * 0.7 });
    };
    for (const tree of this.trees.near(p, 4.7))
      if (this.treeAlive(tree))
        add({ kind: "tree", tree }, tree.position, 3.4 + tree.scale * 0.5);
    for (const resource of this.activeResources)
      if (distance(p, resource.position) < 5)
        add({ kind: "resource", resource }, resource.position, 3.1, 1.1);
    for (const chest of this.world.chests)
      if (!this.state.lootedChests.includes(chest.id))
        add({ kind: "chest", chest }, chest.position, 3.7, 1);
    for (const enemy of this.state.enemies)
      if (enemy.hp > 0)
        add(
          { kind: "enemy", enemy },
          enemy.position,
          strikingDistance(enemy, player.slot),
          0.95,
        );
    for (const friend of activePlayers(this.state))
      if (friend.condition === "down")
        add({ kind: "companion", player: friend }, friend.position, 3, 1.3);
    if (radius(p) < FIRE_REACH)
      add({ kind: "fire" }, { x: 0, z: 0 }, FIRE_REACH, 1.6);
    candidates.sort((a, b) => a.score - b.score);
    return candidates[0]?.target || null;
  }
  /** Uses the thing in front of the player. */
  interact(target = this.target(), player = this.state.player) {
    if (!isUp(player)) return;
    switch (target?.kind) {
      case undefined:
        this.tell(player, "Priartėk prie daikto ar laužo.");
        break;
      case "fire":
        this.feedFire(player);
        break;
      case "resource":
        this.pickup(target.resource, player);
        break;
      case "chest":
        this.openChest(target.chest.id, player);
        break;
      case "companion":
        offerHelp(player, target.player);
        break;
      case "tree":
        this.tell(player, "Kirsti: pasirink kirvį (1) ir spausk pelę.");
        break;
      case "enemy":
        this.tell(player, "Ginkis kirviu arba ietimi!");
    }
  }
  private pickup(resource: Resource, player: Player) {
    const { state } = this;
    if (state.collected.includes(resource.id)) return;
    if (!canPickup(player)) {
      this.tell(player, BAG_IS_FULL, "danger");
      return;
    }
    player.inventory.push(resource.kind);
    state.collected.push(resource.id);
    state.drops = state.drops.filter((r) => r.id !== resource.id);
    this.tell(player, "Paimta: " + RESOURCE_NAMES[resource.kind], "success");
  }
  dropSelected(player = this.state.player) {
    if (!isUp(player)) return false;
    const kind = takeItem(player, player.selected);
    if (!kind) {
      this.tell(player, "Maišas tuščias.");
      return false;
    }
    const position = bound(
      towards(player.position, player.yaw, 1.5),
      WORLD_RADIUS - 1,
    );
    this.state.drops.push({ id: "D" + this.state.nextId++, position, kind });
    this.tell(player, "Išmesta: " + RESOURCE_NAMES[kind]);
    return true;
  }
  feedFire(player = this.state.player) {
    const s = this.state;
    if (!isUp(player)) return false;
    if (radius(player.position) > FIRE_REACH) {
      this.tell(player, "Priartėk prie laužo.");
      return false;
    }
    if (!player.inventory.length) {
      this.tell(
        player,
        "Maiše nėra kuro. Surink malkų, anglies, degalų arba sėklų.",
        "danger",
      );
      return false;
    }
    if (s.fuel >= MAX_FUEL) {
      this.tell(player, "Laužas jau pilnas kuro.");
      return false;
    }
    const wasOff = !s.fuel;
    const index = clamp(player.selected, 0, player.inventory.length - 1);
    const kind = addFuel(s, index, player);
    if (!kind) return false;
    if (wasOff) this.emit("Laužas užkurtas!", "success");
    else this.tell(player, "Pridėta: " + RESOURCE_NAMES[kind], "success");
    return true;
  }
  plant(player = this.state.player) {
    const s = this.state;
    if (!isUp(player)) return false;
    const index = player.inventory.indexOf("seed");
    if (index < 0) {
      this.tell(player, "Maiše nėra sėklos.");
      return false;
    }
    const position = { ...player.position };
    if (!canPlant(position, s.fuel)) {
      this.tell(player, "Šioje teritorijoje sodinti negalima.", "danger");
      return false;
    }
    if (this.trees.near(position, 2).some((t) => this.treeAlive(t))) {
      this.tell(player, "Pasirink laisvą vietą.");
      return false;
    }
    takeItem(player, index);
    s.plants.push({ id: "P" + s.nextId++, position, plantedAt: s.elapsed });
    this.tell(player, "Sėkla pasodinta. Išaugs per 3 dienas.", "success");
    return true;
  }
  openChest(id: string, player = this.state.player) {
    const s = this.state;
    const chest = this.world.chests.find((c) => c.id === id);
    if (!isUp(player) || !chest || s.lootedChests.includes(id)) return false;
    if (!s.openedChests.includes(id)) {
      s.openedChests.push(id);
      this.tell(
        player,
        `Skrynioje: ${lootName(chest.loot)}. E – paimti.`,
        "success",
      );
      return true;
    }
    if (!this.takeLoot(chest.loot, player)) return false;
    s.lootedChests.push(id);
    return true;
  }
  private takeLoot(loot: Loot, player: Player) {
    if (loot.kind === "upgrade") return this.upgradeTeam(loot, player);
    if (!canPickup(player)) {
      this.tell(player, BAG_IS_FULL, "danger");
      return false;
    }
    player.inventory.push(loot.resource);
    this.tell(player, "Skrynioje: " + lootName(loot), "success");
    return true;
  }
  /** A better tool serves the whole team, so nobody has to fight over chests. */
  private upgradeTeam({ tool, level }: ToolUpgrade, player: Player) {
    if (player[tool] >= level) {
      this.tell(player, "Tokį patį arba geresnį daiktą jau turi.");
      return false;
    }
    Object.assign(player, { [tool]: level });
    const { state } = this;
    for (const friend of [state.player, ...state.companions])
      shareTools(player, friend);
    this.emit(`${TOOL_NAMES[tool]} – ${level} lygis!`, "success");
    return true;
  }
  /** Swings the tool in hand. Returns whether the blow landed on something. */
  attack(target = this.target(), player = this.state.player) {
    if (!isUp(player) || player.attackCooldown > 0 || player.slot === 3)
      return false;
    if (!combatDamage(player)) {
      this.tell(player, "Ieties dar neturi.");
      return false;
    }
    player.attackCooldown = ATTACK_COOLDOWN;
    const result = this.strike(target, player);
    const { id: playerId, position } = player;
    this.cues.push({ kind: "swing", playerId, position, result });
    return result !== "air";
  }
  private strike(target: Target | null, player: Player): SwingResult {
    if (target?.kind === "tree" && player.slot === 1)
      return this.chop(target.tree, choppingDamage(player), player)
        ? "wood"
        : "air";
    if (target?.kind !== "enemy") return "air";
    this.hitEnemy(target.enemy, combatDamage(player), player);
    return "hit";
  }
  chop(tree: Tree, damage: number, player = this.state.player) {
    if (!this.treeAlive(tree)) return false;
    if (!canCut(tree, player.axe)) {
      this.tell(
        player,
        "Dideliam medžiui reikia 2 arba 3 lygio kirvio.",
        "danger",
      );
      return false;
    }
    const { treeHp } = this.state;
    const hp = Math.max(0, (treeHp[tree.id] ?? tree.hp) - damage);
    treeHp[tree.id] = hp;
    if (!hp) {
      this.scatterWood(tree);
      this.tell(player, "Medis nukirstas: 3 malkos ir sėkla.", "success");
    }
    return true;
  }
  private scatterWood({ position }: Tree) {
    const s = this.state;
    for (let i = 0; i < 4; i++) {
      const offset = polar(1.05 + i * 0.13, (i * Math.PI) / 2 + 0.5);
      s.drops.push({
        id: "D" + s.nextId++,
        position: { x: position.x + offset.x, z: position.z + offset.z },
        kind: i === 3 ? "seed" : "log",
      });
    }
  }
  hitEnemy(enemy: Enemy, damage: number, player = this.state.player) {
    enemy.hp = Math.max(0, enemy.hp - damage);
    if (!enemy.hp) {
      this.cues.push(cueFor("death", enemy));
      this.tell(player, "Priešas nugalėtas.", "success");
    } else
      this.cues.push(
        cueFor(interruptAttack(enemy) ? "stagger" : "wound", enemy),
      );
  }
}
