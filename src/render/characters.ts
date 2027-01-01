import * as THREE from "three";
import { createEnemy } from "../domain/enemies";
import { distance, heightAt, towards } from "../domain/math";
import type { Simulation } from "../domain/simulation";
import { isAnimal } from "../domain/rules";
import type { Enemy, EnemyCue, EnemyKind, SwingResult } from "../domain/types";
import type { Sign } from "./actors/left-arm-signs";
import type { ActorFrame, EnemyActor } from "./actors/actor";
import { AnimalActor } from "./actors/animal-actor";
import { HumanActor } from "./actors/human-actor";
import { terrainHeight } from "./terrain-data";
import { CompanionBody, PlayerBody, type PlayerFrame } from "./player-bodies";
/** Bodies exist only near the player. The gap between the limits prevents flicker. */
const APPEAR_DISTANCE = { day: 120, night: 62 } as const;
const DISAPPEAR_MARGIN = 14;
const MODEL_KINDS: EnemyKind[] = ["wolf", "alpha", "bear", "human", "thrower"];
const MODEL_DISTANCE = 6;
export class CharactersView {
  private readonly actors = new Map<string, EnemyActor>();
  private readonly pending = new Set<string>();
  private readonly companions = new Map<string, CompanionBody>();
  private readonly player: PlayerBody;
  /** Hidden bodies that keep shaders and textures on the graphics card. */
  private readonly models: EnemyActor[] = [];
  private isDisposed = false;
  /** Friends show only words that are newer than this. */
  private lastWords: number;
  constructor(
    private readonly scene: THREE.Scene,
    private readonly sim: Simulation,
  ) {
    this.lastWords = sim.events.at(-1)?.id ?? 0;
    this.player = new PlayerBody(sim, this.drawnGround);
    scene.add(this.player.object);
  }
  private readonly ground = (x: number, z: number) =>
    heightAt(x, z, this.sim.state.seed);
  private readonly drawnGround = (x: number, z: number) =>
    terrainHeight(x, z, this.sim.state.seed);
  private isNear(enemy: Enemy, margin = 0) {
    const limit = APPEAR_DISTANCE[this.sim.night ? "night" : "day"] + margin;
    return distance(enemy.position, this.sim.state.player.position) < limit;
  }
  private async createActor(enemy: Enemy): Promise<EnemyActor> {
    return isAnimal(enemy.kind)
      ? AnimalActor.create(enemy, this.ground)
      : new HumanActor(enemy, this.ground);
  }
  async prepare() {
    const { player } = this.sim.state;
    const position = towards(player.position, player.yaw, MODEL_DISTANCE);
    const actors = await Promise.all(
      MODEL_KINDS.map((kind, i) =>
        this.createActor(
          createEnemy({ kind, level: 1, position }, { id: "M" + i, day: 1 }),
        ),
      ),
    );
    this.models.push(...actors);
    this.scene.add(...actors.map((actor) => actor.object));
  }
  hideModels() {
    for (const { object } of this.models) object.visible = false;
  }
  private async appear(enemy: Enemy) {
    this.pending.add(enemy.id);
    const actor = await this.createActor(enemy);
    this.pending.delete(enemy.id);
    if (this.isDisposed) {
      actor.dispose();
      return;
    }
    this.actors.set(enemy.id, actor);
    this.scene.add(actor.object);
  }
  sync(frame: ActorFrame, player: PlayerFrame) {
    const { enemies } = this.sim.state;
    const nearby = new Map(
      enemies
        .filter((enemy) => this.isNear(enemy, DISAPPEAR_MARGIN))
        .map((enemy) => [enemy.id, enemy]),
    );
    for (const [id, actor] of this.actors) {
      const enemy = nearby.get(id);
      if (enemy) actor.sync(enemy, frame);
      else {
        actor.dispose();
        this.actors.delete(id);
      }
    }
    for (const enemy of nearby.values()) {
      const isMissing =
        !this.actors.has(enemy.id) && !this.pending.has(enemy.id);
      if (isMissing && this.isNear(enemy)) void this.appear(enemy);
    }
    this.player.sync(player);
    this.poseCompanions(frame);
  }
  /** Moves the friends. It runs before the camera, which can ride along with one. */
  moveCompanions(dt: number) {
    const present = this.presentCompanions();
    for (const [id, body] of this.companions)
      if (!present.has(id)) {
        body.dispose();
        this.companions.delete(id);
      }
    for (const [id, companion] of present) {
      const body =
        this.companions.get(id) ??
        new CompanionBody(companion, {
          state: this.sim.state,
          ground: this.drawnGround,
        });
      this.companions.set(id, body);
      if (!body.object.parent) this.scene.add(body.object);
      body.follow(companion, dt);
    }
  }
  /** Where the body of a friend is drawn. */
  companionPlace(id: string) {
    return this.companions.get(id)?.object.position;
  }
  private presentCompanions() {
    const { companions } = this.sim.state;
    return new Map(
      companions.filter((c) => c.isConnected).map((c) => [c.id, c]),
    );
  }
  private speakUp() {
    for (const { id, tone, speakerId, message } of this.sim.events) {
      if (id <= this.lastWords) continue;
      this.lastWords = id;
      if (tone === "chat" && speakerId)
        this.companions.get(speakerId)?.say(message);
    }
  }
  private poseCompanions({ dt, camera }: ActorFrame) {
    this.speakUp();
    for (const [id, companion] of this.presentCompanions())
      this.companions.get(id)?.sync(companion, { dt, camera });
  }
  testAnimalMotion() {
    const animal = [...this.actors.values()].find(
      (actor) => actor instanceof AnimalActor,
    );
    return animal?.testMotion();
  }
  react(cue: EnemyCue) {
    this.actors.get(cue.enemyId)?.react(cue);
  }
  /** Shows the blow of the own player or of a friend. */
  swing(playerId: string, result: SwingResult) {
    const friend = this.companions.get(playerId);
    (friend ?? this.player).swing(result);
  }
  /** Shows what the left arm of the own player or of a friend does. */
  show(playerId: string, sign: Sign) {
    const friend = this.companions.get(playerId);
    if (friend) friend.show(sign);
    else if (playerId === this.sim.state.player.id) this.player.show(sign);
  }
  dispose() {
    this.isDisposed = true;
    for (const actor of [
      ...this.actors.values(),
      ...this.models,
      ...this.companions.values(),
    ])
      actor.dispose();
    this.actors.clear();
  }
}
