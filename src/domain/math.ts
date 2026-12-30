import type { Vec2 } from "./types";
export function rng(seed: number) {
  let n = seed >>> 0;
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
export const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
export const radius = (a: Vec2) => Math.hypot(a.x, a.z);
export const angleTo = (from: Vec2, to: Vec2) =>
  Math.atan2(to.x - from.x, to.z - from.z);
export const angleDelta = (a: number, b: number) =>
  Math.atan2(Math.sin(a - b), Math.cos(a - b));
// Three.js camera looks along +Z at yaw 0; its screen-right vector is -X.
// CSS rotation is clockwise, so the HUD bearing uses the opposite yaw delta.
export const screenBearing = (from: Vec2, to: Vec2, yaw: number) =>
  angleDelta(yaw, angleTo(from, to));
export function headingLabel(yaw: number) {
  const directions = ["Š", "ŠR", "R", "PR", "P", "PV", "V", "ŠV"] as const;
  const octant = Math.round((Math.PI - yaw) / (Math.PI / 4));
  return directions[((octant % 8) + 8) % 8]!;
}
export const towards = (p: Vec2, heading: number, length: number): Vec2 => ({
  x: p.x + Math.sin(heading) * length,
  z: p.z + Math.cos(heading) * length,
});
export const polar = (r: number, a: number): Vec2 => ({
  x: Math.sin(a) * r,
  z: Math.cos(a) * r,
});
export function bound(p: Vec2, max: number) {
  const r = radius(p);
  return r > max ? { x: (p.x / r) * max, z: (p.z / r) * max } : p;
}
export function heightAt(x: number, z: number, seed: number) {
  const phase = (seed % 1237) * 0.007;
  const hills =
    4.5 * Math.sin(x * 0.022 + phase) * Math.cos(z * 0.019 + phase) +
    2.2 * Math.sin((x + z) * 0.039 + phase) +
    0.8 * Math.sin(x * 0.095 - phase) * Math.sin(z * 0.068);
  return hills * Math.min(1, Math.hypot(x, z) / 38);
}
export function lineDistance(point: Vec2, a: Vec2, b: Vec2) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const len = dx * dx + dz * dz;
  const t = clamp(
    len ? ((point.x - a.x) * dx + (point.z - a.z) * dz) / len : 0,
    0,
    1,
  );
  return Math.hypot(point.x - a.x - dx * t, point.z - a.z - dz * t);
}
