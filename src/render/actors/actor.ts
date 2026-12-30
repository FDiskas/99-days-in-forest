import type * as THREE from "three";
import type { Cue, Enemy } from "../../domain/types";
export type ActorFrame = {
  dt: number;
  camera: THREE.Camera;
  /** 0 in full daylight, 1 in the middle of the night. */
  darkness: number;
};
/** The visible body of one enemy. The simulation decides, the actor only shows. */
export interface EnemyActor {
  readonly object: THREE.Object3D;
  sync(enemy: Enemy, frame: ActorFrame): void;
  react(cue: Cue): void;
  dispose(): void;
}
