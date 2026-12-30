# ez-tree

Procedural tree generator by Dan Greenheck, MIT (LICENSE), https://github.com/dgreenheck/ez-tree, commit `dcf309b`.
The files come unedited from the patch block [patch/tree-generator](https://patch.gg/patch/tree-generator) 1.0.6,
folder `ez-tree/lib`. Only `index.d.ts` and this file belong to this project.

The game uses `Tree.createGeometry` only. The materials of ez-tree are GLSL and do not work with WebGPURenderer,
so `src/render/tree-materials.ts` replaces them, including the wind.
