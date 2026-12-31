import * as THREE from "three";
type JointTable = Record<
  string,
  { parent: string | null; at: Readonly<THREE.Vector3Tuple> }
>;
type JointSet<T extends JointTable> = Record<keyof T & string, THREE.Bone>;
/** Builds bones from positions in the rest pose. Parents must come before their children. */
export function createJoints<T extends JointTable>(table: T): JointSet<T> {
  const joints: Record<string, THREE.Bone> = {};
  for (const [name, { parent, at }] of Object.entries(table)) {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(...at);
    if (parent) {
      bone.position.sub(new THREE.Vector3(...table[parent]!.at));
      joints[parent]!.add(bone);
    }
    joints[name] = bone;
  }
  return joints as JointSet<T>;
}
/** Hangs skinned meshes on bones that stand in their rest pose. */
export function bindMeshes(
  body: THREE.Object3D,
  bones: THREE.Bone[],
  meshes: THREE.SkinnedMesh[],
) {
  body.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  for (const mesh of meshes) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.bind(skeleton, new THREE.Matrix4());
    body.add(mesh);
  }
  return skeleton;
}
