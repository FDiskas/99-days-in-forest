import {
  ATTACK_COOLDOWN,
  AXE_REACH,
  CROUCH_SPEED,
  COLD_DAMAGE_PER_SECOND,
  FIRE_HEALING_PER_SECOND,
  MAX_FUEL,
  MAX_HP,
  MAX_STAMINA,
  LOGS_PER_TREE,
  PLANT_DISTANCE,
  PLANT_GROWTH_DAYS,
  PLANT_GROWTH_SECONDS,
  PLANTED_TREE_HP,
  PLAYER_SPEED,
  RUN_SPEED,
  SPEAR_REACH,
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
  treeFrom,
} from "./rules";
import {
  activePlayers,
  isExposed,
  isUp,
  shareTools,
  standingPlayers,
} from "./players";
import { offerHelp, updateRecovery } from "./recovery";
import { Barriers } from "./barriers";
import { descend, isOnTop, isSameLevel, towerUnder } from "./climbing";
import { GRINDER, isTableBuilt, nearestPointOf, TABLE } from "./structures";
import { isFenceBetween, openGates } from "./gates";
import { fuelBurnRate, isCold, isFreezing, isStormy } from "./weather";
import { hasRoomForSeed } from "./placement";
import { Workshop } from "./workshop";
import { Grid, generateWorld } from "./world";
import {
  BEHAVIOR,
  cueFor,
  initialEnemies,
  interruptAttack,
  keepStandoff,
  separate,
  settle,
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
/** After this time a grown plant is no news any more. */
const GROWTH_NEWS_SECONDS = 2;
const FIRE_REACH = 5.2;
const USUAL_TOUCH = 1.6;
const TABLE_REACH = 3.2;
const GRINDER_REACH = 2.8;
const STRUCTURE_REACH = 2.6;
/** Things next to a structure are more important than the structure. */
const STRUCTURE_HANDICAP = 1.5;
/** Depth of the chest and head that stand in front of an enemy's centre. */
const BODY_DEPTH = 0.7;
const REMEMBERED_EVENTS = 12;
const BAG_IS_FULL = "Maišas pilnas. {next} – pasirink, {drop} – išmesk daiktą.";
type Candidate = {
  target: Target;
  position: Vec2;
  reach: number;
  /** Largest angle between the gaze and the target. */
  angle?: number;
  /** Up to this distance the target may also be beside or behind the player. */
  touch?: number;
  handicap?: number;
};
/** Why something is impossible now, in the words for the player. */
type Problem = Pick<GameEvent, "message" | "tone">;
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
  readonly workshop: Workshop;
  private readonly barriers = new Barriers();
  private cues: Cue[] = [];
  private nextEventId = 1;
  private grown = new Set<string>();
  private openGateIds: string[] = [];
  constructor(seed: number, saved?: State) {
    this.state = saved || createState(seed);
    this.world = generateWorld(this.state.seed);
    this.trees = new Grid(this.world.trees);
    this.workshop = new Workshop(this, {
      tell: (player, message, tone) => this.tell(player, message, tone),
      emit: (message, tone) => this.emit(message, tone),
      cue: (cue) => this.cues.push(cue),
    });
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
    return (this.state.treeHp[id] ?? PLANTED_TREE_HP) > 0;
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
  /**
   * Spends or restores stamina and returns the speed for this tick.
   * Whoever wants to sprint stands up first.
   */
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
    if (isSprinting) player.isCrouching = false;
    if (player.isCrouching) return CROUCH_SPEED;
    return isSprinting ? RUN_SPEED : PLAYER_SPEED;
  }
  step(dt: number) {
    if (this.state.dead) return;
    const s = this.state;
    const before = { seed: s.seed, elapsed: s.elapsed, fuel: s.fuel };
    this.passTime(dt);
    this.tellWeather(before);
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
  private passTime(dt: number) {
    const { state } = this;
    state.elapsed += dt;
    state.fuel = Math.max(0, state.fuel - dt * fuelBurnRate(state));
  }
  private tellWeather(before: Pick<State, "seed" | "elapsed" | "fuel">) {
    const { state } = this;
    if (before.fuel > 0 && !state.fuel)
      this.emit("Laužas užgeso. Užkurk jį bet kuriuo kuru!", "danger");
    if (isStormy(state) !== isStormy(before))
      if (isStormy(state))
        this.emit("Kyla audra! Laužas silpsta greičiau.", "danger");
      else this.emit("Audra nurimo.", "success");
    if (isCold(state) && !isCold(before))
      this.emit(
        state.fuel > 0
          ? "Šalta naktis! Toliau nuo laužo pamažu sušalsi."
          : "Šalta! Be ugnies pamažu sušalsi.",
        "danger",
      );
  }
  private callForHelp(fallen: Player) {
    for (const friend of activePlayers(this.state))
      if (friend !== fallen)
        this.tell(
          friend,
          `${fallen.name} parkrito! Prieik ir spausk {interact}.`,
          "danger",
        );
  }
  /** Runs only the clocks. In a shared game the host decides everything else. */
  drift(dt: number) {
    const s = this.state;
    if (s.dead) return;
    this.passTime(dt);
    s.player.attackCooldown = Math.max(0, s.player.attackCooldown - dt);
    this.growPlants();
  }
  private updatePlayer(player: Player, dt: number) {
    player.attackCooldown = Math.max(0, player.attackCooldown - dt);
    if (!isUp(player) || player.hp <= 0) return;
    if (!isExposed(player, this.state))
      player.hp = Math.min(MAX_HP, player.hp + dt * FIRE_HEALING_PER_SECOND);
    else if (isFreezing(player, this.state))
      player.hp = Math.max(0, player.hp - dt * COLD_DAMAGE_PER_SECOND);
  }
  private updateEnemies(dt: number) {
    const { state, trees, cues, barriers } = this;
    this.swingGates();
    barriers.sync(state, this.openGateIds);
    updateSpawns({
      state,
      cues,
      notify: (message, tone) => this.emit(message, tone),
    });
    const living = state.enemies.filter((enemy) => enemy.hp > 0);
    const before = living.map(({ position }) => position);
    for (const enemy of living)
      updateEnemy(enemy, { state, trees, barriers, cues, dt });
    separate(living);
    for (const player of standingPlayers(state)) keepStandoff(living, player);
    living.forEach((enemy, i) =>
      settle(enemy, before[i]!, { state, barriers }),
    );
    for (const enemy of state.enemies)
      if (enemy.hp <= 0) this.updateCorpse(enemy, dt);
    removeGoneEnemies(state);
  }
  private swingGates() {
    const open = openGates(this.state);
    const wasOpen = this.openGateIds;
    this.openGateIds = open.map(({ id }) => id);
    for (const { id, kind, position } of this.state.structures)
      if (
        kind === "gate" &&
        wasOpen.includes(id) !== this.openGateIds.includes(id)
      )
        this.cues.push({ kind: "work", work: "gate", position });
  }
  private updateCorpse(enemy: Enemy, dt: number) {
    enemy.deadTime += dt;
    const tower = towerUnder(enemy, this.state);
    if (!tower || !isOnTop(enemy)) descend(enemy, tower, dt);
  }
  move(
    { x, z, altitude = 0 }: Vec2 & { altitude?: number },
    player = this.state.player,
  ) {
    player.position = bound({ x, z }, WORLD_RADIUS - 2);
    player.altitude = altitude;
  }
  private growPlants() {
    for (const plant of this.state.plants) {
      if (
        growthOf(plant, this.state.elapsed) === 1 &&
        !this.grown.has(plant.id)
      ) {
        const tree = treeFrom(plant, this.state.seed);
        this.grown.add(plant.id);
        this.world.trees.push(tree);
        this.trees.add(tree);
        if (this.hasJustGrown(plant))
          this.tell(
            this.state.player,
            "Pasodinta sėkla išaugo į medį.",
            "success",
          );
      }
    }
  }
  /** False for the old trees of a loaded or joined game. */
  private hasJustGrown(plant: Plant) {
    const age = this.state.elapsed - plant.plantedAt - PLANT_GROWTH_SECONDS;
    return age < GROWTH_NEWS_SECONDS && this.plantAlive(plant);
  }
  target(player = this.state.player): Target | null {
    if (!isUp(player)) return null;
    const isOnGround = isSameLevel(player, { ...player, altitude: 0 });
    const candidates = [
      ...this.beings(player),
      ...(isOnGround ? this.things(player) : []),
    ];
    const { position: p, yaw } = player;
    let best: { target: Target; score: number } | null = null;
    for (const candidate of candidates) {
      const { target, position, reach, angle = 0.8 } = candidate;
      const { touch = USUAL_TOUCH, handicap = 0 } = candidate;
      const d = distance(p, position);
      const delta = Math.abs(angleDelta(yaw, angleTo(p, position)));
      const score = d + delta * 0.7 + handicap;
      const isInView = d <= reach && (d < touch || delta < angle);
      if (isInView && (!best || score < best.score)) best = { target, score };
    }
    return best?.target ?? null;
  }
  private beings(player: Player): Candidate[] {
    const enemies = this.state.enemies
      .filter((enemy) => enemy.hp > 0 && this.canStrike(player, enemy))
      .map((enemy) => ({
        target: { kind: "enemy", enemy } as const,
        position: enemy.position,
        reach: strikingDistance(enemy, player.slot),
        angle: 0.95,
      }));
    const fallen = activePlayers(this.state)
      .filter((friend) => friend.condition === "down")
      .map((friend) => ({
        target: { kind: "companion", player: friend } as const,
        position: friend.position,
        reach: 3,
        angle: 1.3,
      }));
    return [...enemies, ...fallen];
  }
  private things({ position: p }: Player): Candidate[] {
    const { state, world } = this;
    const isClose = ({ position }: { position: Vec2 }) =>
      distance(p, position) < 5;
    return [
      ...this.trees
        .near(p, 4.7)
        .filter((tree) => this.treeAlive(tree))
        .map((tree) => ({
          target: { kind: "tree", tree } as const,
          position: tree.position,
          reach: 3.4 + tree.scale * 0.5,
        })),
      ...this.activeResources.filter(isClose).map((resource) => ({
        target: { kind: "resource", resource } as const,
        position: resource.position,
        reach: 3.1,
        angle: 1.1,
      })),
      ...world.chests
        .filter((c) => isClose(c) && !state.lootedChests.includes(c.id))
        .map((chest) => ({
          target: { kind: "chest", chest } as const,
          position: chest.position,
          reach: 3.7,
          angle: 1,
        })),
      ...state.crates.filter(isClose).map((crate) => ({
        target: { kind: "crate", crate } as const,
        position: crate.position,
        reach: 3.1,
        angle: 1.1,
      })),
      ...state.structures.filter(isClose).map((structure) => ({
        target: { kind: "structure", structure } as const,
        position: nearestPointOf(structure, p),
        reach: STRUCTURE_REACH,
        touch: 0,
        handicap: STRUCTURE_HANDICAP,
      })),
      ...this.campThings(p),
    ];
  }
  private campThings(p: Vec2): Candidate[] {
    const table: Candidate = {
      target: { kind: "table" },
      position: TABLE.position,
      reach: TABLE_REACH,
      angle: 1,
    };
    const grinder: Candidate = {
      target: { kind: "grinder" },
      position: GRINDER.position,
      reach: GRINDER_REACH,
      angle: 1,
    };
    const fire: Candidate = {
      target: { kind: "fire" },
      position: { x: 0, z: 0 },
      reach: FIRE_REACH,
      angle: 1.6,
    };
    return [
      table,
      ...(isTableBuilt(this.state) ? [grinder] : []),
      ...(radius(p) < FIRE_REACH ? [fire] : []),
    ];
  }
  /** Blows do not pass a high fence and do not reach up or down a tower. */
  private canStrike(player: Player, enemy: Enemy) {
    return (
      isSameLevel(player, enemy) &&
      !isFenceBetween(this.state, player.position, enemy.position)
    );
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
      case "table":
        this.workshop.supplyTable(player);
        break;
      case "grinder":
        this.workshop.saw(player);
        break;
      case "crate":
        this.workshop.pickUp(target.crate, player);
        break;
      case "structure":
        this.tell(player, "Išardyti: spausk {dismantle}.");
        break;
      case "tree":
        this.tell(player, "Kirsti: pasirink kirvį ({axe}) ir spausk {attack}.");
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
  /** Why the fire takes no fuel from this player now. */
  feedingProblem({ position, inventory }: Player): Problem | null {
    if (radius(position) > FIRE_REACH)
      return { message: "Priartėk prie laužo.", tone: "info" };
    if (!inventory.length)
      return {
        message: "Maiše nėra kuro. Surink malkų, anglies, degalų arba sėklų.",
        tone: "danger",
      };
    if (this.state.fuel >= MAX_FUEL)
      return { message: "Laužas jau pilnas kuro.", tone: "info" };
    return null;
  }
  feedFire(player = this.state.player) {
    const s = this.state;
    if (!isUp(player)) return false;
    const problem = this.feedingProblem(player);
    if (problem) {
      this.tell(player, problem.message, problem.tone);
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
  /** Where a seed would go now, and what is wrong with this place. */
  previewSeed({ position: from, yaw }: Player): {
    position: Vec2;
    problem: Problem | null;
  } {
    const position = bound(
      towards(from, yaw, PLANT_DISTANCE),
      WORLD_RADIUS - 2,
    );
    if (!canPlant(position, this.state.fuel))
      return {
        position,
        problem: {
          message: "Šioje teritorijoje sodinti negalima.",
          tone: "danger",
        },
      };
    if (!hasRoomForSeed(from, position, this))
      return {
        position,
        problem: { message: "Pasirink laisvą vietą.", tone: "info" },
      };
    return { position, problem: null };
  }
  plant(player = this.state.player) {
    const s = this.state;
    if (!isUp(player)) return false;
    const index = player.inventory.indexOf("seed");
    if (index < 0) {
      this.tell(player, "Maiše nėra sėklos.");
      return false;
    }
    const { position, problem } = this.previewSeed(player);
    if (problem) {
      this.tell(player, problem.message, problem.tone);
      return false;
    }
    takeItem(player, index);
    s.plants.push({ id: "P" + s.nextId++, position, plantedAt: s.elapsed });
    this.tell(
      player,
      `Sėkla pasodinta. Dienų iki medžio: ${PLANT_GROWTH_DAYS}.`,
      "success",
    );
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
        `Skrynioje: ${lootName(chest.loot)}. Paimti: spausk {interact}.`,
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
    if (!isUp(player) || player.attackCooldown > 0 || player.slot > 2)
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
    if (target?.kind !== "enemy" || !this.canStrike(player, target.enemy))
      return "air";
    this.hitEnemy(target.enemy, combatDamage(player), player);
    return "hit";
  }
  chop(tree: Tree, damage: number, player = this.state.player) {
    if (!this.treeAlive(tree)) return false;
    if (!canCut(tree, player.axe)) {
      this.tell(
        player,
        `Šiam medžiui reikia bent ${tree.level} lygio kirvio.`,
        "danger",
      );
      return false;
    }
    const { treeHp } = this.state;
    const hp = Math.max(0, (treeHp[tree.id] ?? tree.hp) - damage);
    treeHp[tree.id] = hp;
    if (!hp) {
      this.scatterWood(tree);
      this.tell(
        player,
        `Medis nukirstas: malkų – ${LOGS_PER_TREE[tree.level]} ir sėkla.`,
        "success",
      );
    }
    return true;
  }
  private scatterWood({ position, level }: Tree) {
    const s = this.state;
    const logs = LOGS_PER_TREE[level];
    const turn = (Math.PI * 2) / (logs + 1);
    for (let i = 0; i <= logs; i++) {
      const offset = polar(1.05 + i * 0.13, i * turn + 0.5);
      s.drops.push({
        id: "D" + s.nextId++,
        position: { x: position.x + offset.x, z: position.z + offset.z },
        kind: i === logs ? "seed" : "log",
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
