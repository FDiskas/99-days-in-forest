import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { joinParts } from "../../src/render/join-parts";
import { SHADOW_ONLY_LAYER } from "../../src/render/layers";
import { Scatter, type Spot } from "../../src/render/scatter";

const VIEWER = { x: 0, z: 0 };
const FAR_FROM = 49;
const REACH = 200;
const spotAt = (x: number, z: number): Spot => ({
  matrix: new THREE.Matrix4().makeTranslation(x, 0, z),
  bounds: new THREE.Sphere(new THREE.Vector3(x, 0, z), 1),
});
/** A camera at the origin that looks along +Z. */
function viewAhead() {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 500);
  camera.lookAt(0, 0, 1);
  camera.updateMatrixWorld();
  return new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ),
  );
}
function scatter(spots: Spot[]) {
  const scene = new THREE.Scene();
  const parts = [
    {
      geometry: new THREE.BoxGeometry(),
      material: new THREE.MeshBasicMaterial(),
    },
  ];
  const subject = new Scatter(scene, spots, {
    parts,
    renderOrder: 1,
    distant: { parts, from: FAR_FROM, renderOrder: 2 },
  });
  const [near, far, casters] = scene.children as THREE.InstancedMesh[];
  const distances = (mesh: THREE.InstancedMesh | undefined) =>
    mesh!.visible
      ? Array.from({ length: mesh!.count }, (_, i) => {
          const matrix = new THREE.Matrix4();
          mesh!.getMatrixAt(i, matrix);
          return matrix.elements[14];
        })
      : [];
  return {
    subject,
    casters: casters!,
    near: () => distances(near),
    far: () => distances(far),
    shadows: () => distances(casters),
  };
}

describe("a shape at many places", () => {
  test("only places in front of the camera are drawn, the nearest first", () => {
    const { subject, near } = scatter([
      spotAt(0, 30),
      spotAt(0, -10),
      spotAt(0, 5),
      spotAt(0, 20),
    ]);
    subject.sync(VIEWER, REACH);
    subject.draw(viewAhead());
    expect(near()).toEqual([5, 20, 30]);
  });
  test("the simpler shape begins exactly at its distance", () => {
    const { subject, near, far } = scatter([
      spotAt(0, FAR_FROM - 0.1),
      spotAt(0, FAR_FROM),
    ]);
    subject.sync(VIEWER, REACH);
    subject.draw(viewAhead());
    expect(near()).toHaveLength(1);
    expect(far()).toEqual([FAR_FROM]);
  });
  test("a place beyond the reach is drawn while its edge is inside", () => {
    const { subject, far } = scatter([
      spotAt(0, REACH + 0.5),
      spotAt(0, REACH + 1.5),
    ]);
    subject.sync(VIEWER, REACH);
    subject.draw(viewAhead());
    expect(far()).toEqual([REACH + 0.5]);
  });
  test("nothing is drawn when every place is behind the camera", () => {
    const { subject, near } = scatter([spotAt(0, -10)]);
    subject.sync(VIEWER, REACH);
    subject.draw(viewAhead());
    expect(near()).toEqual([]);
  });
  test("a removed place never comes back", () => {
    const gone = spotAt(0, 5);
    const { subject, near } = scatter([gone, spotAt(0, 8)]);
    subject.removeWhere((spot) => spot === gone);
    subject.sync(VIEWER, REACH);
    subject.draw(viewAhead());
    expect(near()).toEqual([8]);
  });
  test("what stands behind the camera still throws a shadow", () => {
    const { subject, casters, shadows } = scatter([spotAt(0, -10)]);
    const everywhere = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.OrthographicCamera(-99, 99, 99, -99, -99, 99).projectionMatrix,
    );
    subject.sync(VIEWER, REACH);
    subject.draw(viewAhead());
    subject.drawShadows(everywhere);
    expect(shadows()).toEqual([-10]);
    expect(casters.layers.mask).toBe(1 << SHADOW_ONLY_LAYER);
  });
});

describe("a joined model", () => {
  const wood = new THREE.MeshBasicMaterial();
  const metal = new THREE.MeshBasicMaterial();
  const boxAt = (x: number, material: THREE.Material) => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    box.position.x = x;
    return box;
  };
  test("has one mesh for each material and the same size", () => {
    const model = new THREE.Group();
    const lid = new THREE.Group();
    lid.position.y = 2;
    lid.add(boxAt(0, metal));
    model.add(boxAt(-3, wood), boxAt(3, wood), lid);
    const size = new THREE.Box3().setFromObject(model);
    const joined = joinParts(model);
    expect(joined.children).toHaveLength(2);
    expect(new THREE.Box3().setFromObject(joined)).toEqual(size);
  });
  test("accepts parts with and without an index", () => {
    const model = new THREE.Group();
    const loose = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), wood);
    const triangles =
      loose.geometry.getAttribute("position").count / 3 + 12; /* of the box */
    model.add(loose, boxAt(2, wood));
    const [mesh] = joinParts(model).children as THREE.Mesh[];
    expect(mesh!.geometry.index!.count / 3).toBe(triangles);
  });
});
