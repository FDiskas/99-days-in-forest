import * as THREE from "three";
import { SpriteNodeMaterial, type Node } from "three/webgpu";
import { instancedDynamicBufferAttribute, uv } from "three/tsl";
/** Values of one particle for the shader. `look` has a meaning chosen by the owner. */
export type CloudNodes = {
  position: Node<"vec3">;
  look: Node<"vec4">;
  /** 1 in the middle of the sprite, 0 at its round edge. */
  softness: Node<"float">;
};
const dynamicAttribute = (count: number, size: number) => {
  const attribute = new THREE.InstancedBufferAttribute(
    new Float32Array(count * size),
    size,
  );
  attribute.setUsage(THREE.DynamicDrawUsage);
  return attribute;
};
/** Many camera-facing particles in one draw call. WebGPU has no sized points. */
export class SpriteCloud {
  readonly object: THREE.Sprite;
  readonly positions: THREE.InstancedBufferAttribute;
  readonly looks: THREE.InstancedBufferAttribute;
  constructor(
    count: number,
    dress: (material: SpriteNodeMaterial, nodes: CloudNodes) => void,
  ) {
    this.positions = dynamicAttribute(count, 3);
    this.looks = dynamicAttribute(count, 4);
    const material = new SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
    });
    const position = instancedDynamicBufferAttribute(
      this.positions,
      "vec3",
    ) as unknown as Node<"vec3">;
    const look = instancedDynamicBufferAttribute(
      this.looks,
      "vec4",
    ) as unknown as Node<"vec4">;
    material.positionNode = position;
    dress(material, {
      position,
      look,
      softness: uv().sub(0.5).length().mul(2).oneMinus().saturate(),
    });
    this.object = new THREE.Sprite(material as unknown as THREE.SpriteMaterial);
    this.object.count = count;
    this.object.frustumCulled = false;
  }
  upload() {
    this.positions.needsUpdate = this.looks.needsUpdate = true;
  }
}
