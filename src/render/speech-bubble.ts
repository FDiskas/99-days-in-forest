import * as THREE from "three";
const WIDTH = 512;
const HEIGHT = 160;
const SHOWN_SECONDS = 6;
const FADE_SECONDS = 0.5;
const LINE_HEIGHT = 40;
const MOST_LINES = 3;
const PADDING = 26;
/** Metres above the feet, right over the name. */
const BUBBLE_HEIGHT = 2.32;
const SIZE_PER_METRE = 0.13;
const SMALLEST_DISTANCE = 5;
/** Cuts a text into lines that fit into the bubble. */
function linesOf(context: CanvasRenderingContext2D, text: string) {
  const lines = [""];
  for (const word of text.split(" ")) {
    const longer = `${lines.at(-1)!} ${word}`.trim();
    if (context.measureText(longer).width <= WIDTH - PADDING * 2)
      lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  const shown = lines.filter(Boolean).slice(0, MOST_LINES);
  if (lines.length > MOST_LINES) shown[MOST_LINES - 1] += "…";
  return shown;
}
/** The words of a friend above the head. */
export class SpeechBubble {
  private readonly canvas = document.createElement("canvas");
  private readonly texture = new THREE.CanvasTexture(this.canvas);
  private readonly material = new THREE.SpriteMaterial({
    map: this.texture,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  readonly object = new THREE.Sprite(this.material);
  private age = Infinity;
  constructor() {
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.object.center.set(0.5, 0);
    this.object.position.y = BUBBLE_HEIGHT;
    this.object.visible = false;
  }
  say(text: string) {
    this.age = 0;
    const context = this.canvas.getContext("2d")!;
    context.clearRect(0, 0, WIDTH, HEIGHT);
    context.font = "700 34px system-ui, sans-serif";
    const lines = linesOf(context, text);
    const width =
      Math.max(...lines.map((line) => context.measureText(line).width)) +
      PADDING * 2;
    const height = lines.length * LINE_HEIGHT + 20;
    const top = HEIGHT - height - 14;
    context.fillStyle = "#f3ecd9";
    context.beginPath();
    context.roundRect((WIDTH - width) / 2, top, width, height, 18);
    context.moveTo(WIDTH / 2 - 14, HEIGHT - 15);
    context.lineTo(WIDTH / 2, HEIGHT);
    context.lineTo(WIDTH / 2 + 14, HEIGHT - 15);
    context.fill();
    context.fillStyle = "#050805";
    context.textAlign = "center";
    context.textBaseline = "middle";
    lines.forEach((line, i) =>
      context.fillText(line, WIDTH / 2, top + 10 + (i + 0.5) * LINE_HEIGHT),
    );
    this.texture.needsUpdate = true;
  }
  sync(distance: number, dt: number) {
    this.age += dt;
    this.object.visible = this.age < SHOWN_SECONDS;
    this.material.opacity = Math.min(
      1,
      (SHOWN_SECONDS - this.age) / FADE_SECONDS,
    );
    const height = Math.max(distance, SMALLEST_DISTANCE) * SIZE_PER_METRE;
    this.object.scale.set((height * WIDTH) / HEIGHT, height, 1);
  }
  dispose() {
    this.texture.dispose();
    this.material.dispose();
  }
}
