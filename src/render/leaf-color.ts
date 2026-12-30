import * as THREE from "three";
/** A slightly different leaf color for each tree. */
export const leafColor = (random: () => number) =>
  new THREE.Color().setHSL(0.16 + random() * 0.07, 0.1, 0.76 + random() * 0.22);
