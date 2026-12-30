import * as THREE from "three";
import { heightAt } from "../../domain/math";
import { activePlayers } from "../../domain/players";
import type { Simulation } from "../../domain/simulation";
import type { Vec2 } from "../../domain/types";
import { MAX_STIRRERS, type Stirrer } from "./fluid";
const CHEST_HEIGHT = 1;
/** Faster than any run, so it must be a teleport. */
const FASTEST_METRES_PER_SECOND = 12;
/** Measures how people move, so that they can drag the flames along. */
export class AirStirrers {
  private readonly previous = new Map<string, Vec2>();
  track(sim: Simulation, dt: number): Stirrer[] {
    const { seed } = sim.state;
    return activePlayers(sim.state)
      .slice(0, MAX_STIRRERS)
      .map(({ id, position: { x, z } }) => {
        const last = this.previous.get(id);
        this.previous.set(id, { x, z });
        const velocity = new THREE.Vector3();
        if (last && dt > 0)
          velocity.set((x - last.x) / dt, 0, (z - last.z) / dt);
        if (velocity.length() > FASTEST_METRES_PER_SECOND)
          velocity.set(0, 0, 0);
        const y = heightAt(x, z, seed) + CHEST_HEIGHT;
        return { position: new THREE.Vector3(x, y, z), velocity };
      });
  }
}
