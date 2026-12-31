---
name: trees
description: Trees come from the patch block tree-generator (ez-tree) with own TSL materials; planted seeds grow visibly by the age control
keywords: [random, trees, ez-tree, patch, tree-generator, planting, sapling, growth, wind, lod, instancing]
source: project owner, requests of 2026-12-30 and 2026-12-31
updated: 2026-12-31
---

### Rule / Fact
- The owner asked for the trees of patch/tree-generator. `src/vendor/ez-tree` holds its generator unedited. The controls of each species are in `src/render/tree-species.ts`.
- Game kinds stay pine, spruce and birch. Pine and spruce use the preset Pine Medium, birch uses Aspen Medium with the own birch bark. This mapping was an implementation choice, not an answer of the owner.
- A planted seed becomes a random kind (pine, spruce, birch), one of three shapes and a random size. The kind never changes HP or logs. `treeFrom` in `src/domain/rules.ts` derives it from the id, the place and the seed of the world, so nothing is saved or sent.
- A planted seed must be visible at every moment of its 3 days. `growthOf` in `src/domain/rules.ts` is the only source of growth for rules and drawing.

### Why
- Saplings vanished because the view had its own number of seconds, which was wrong after a change of the day length.
- The materials of ez-tree are GLSL, which WebGPURenderer ignores. The bark sets of the block weigh about 4 MB each, so the existing bark stays.

### How to apply
- Never repeat a game duration as a number in the renderer.
- All individuals of a tile and species share one shape. Draw calls depend only on the number of shapes, not of tiles. See [[render-performance]].
- Keep the triangle budget in `tests/unit/tree-geometry.test.ts`: about 1600 trees can be in range by day.

Related: [[multiplayer-and-webgpu]], [[game-direction]]
