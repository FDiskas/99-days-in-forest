import * as THREE from "three";
import type { Player } from "../domain/types";
const WIDTH = 256;
const HEIGHT = 64;
const HEAD_HEIGHT = 2.15;
const FALLEN_HEIGHT = 0.9;
/** The tag keeps about the same size on the screen, but not across the whole forest. */
const SIZE_PER_METRE = 0.035;
const SMALLEST_DISTANCE = 6;
const VISIBLE_DISTANCE = 60;
const COLORS = { up: "#f3ecd9", down: "#ff8f70", out: "#f3ecd9" } as const;
/**
 * The name of a friend above the head. When the friend needs help, it turns red
 * and shows through trees and hills.
 */
export class NameTag {
  private readonly canvas = document.createElement("canvas");
  private readonly texture = new THREE.CanvasTexture(this.canvas);
  private readonly material = new THREE.SpriteMaterial({
    map: this.texture,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  readonly object = new THREE.Sprite(this.material);
  private shown: Player["condition"] | null = null;
  constructor(private readonly name: string) {
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }
  sync({ condition }: Player, distance: number) {
    if (condition !== this.shown) this.draw(condition);
    const isDown = condition === "down";
    this.object.visible = isDown || distance < VISIBLE_DISTANCE;
    this.material.depthTest = !isDown;
    this.object.position.y = isDown ? FALLEN_HEIGHT : HEAD_HEIGHT;
    const height = Math.max(distance, SMALLEST_DISTANCE) * SIZE_PER_METRE;
    this.object.scale.set((height * WIDTH) / HEIGHT, height, 1);
  }
  private draw(condition: Player["condition"]) {
    this.shown = condition;
    const context = this.canvas.getContext("2d")!;
    context.clearRect(0, 0, WIDTH, HEIGHT);
    context.font = "700 30px system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineWidth = 6;
    context.strokeStyle = "#0c120ecc";
    context.fillStyle = COLORS[condition];
    const text = condition === "down" ? `✚ ${this.name}` : this.name;
    context.strokeText(text, WIDTH / 2, HEIGHT / 2, WIDTH - 12);
    context.fillText(text, WIDTH / 2, HEIGHT / 2, WIDTH - 12);
    this.texture.needsUpdate = true;
  }
  dispose() {
    this.texture.dispose();
    this.material.dispose();
  }
}
