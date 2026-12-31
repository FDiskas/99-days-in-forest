---
name: main-character
description: Man and woman player bodies (low-poly), whole first person arms, legs by inverse kinematics, crouch and jump rules
keywords: [player, character, adventurer, low-poly, rig, animation, weapon, hold, spear, axe, sack, ladder, fist, vest, woman, braid, look, first person, elbow, crouch, jump, ctrl]
source: project owner, supplied model code and reference picture of 2026-12-31
updated: 2026-12-31
---

### Rule / Fact
- Every player chooses a man or a woman in the menu (`Player.look`); the choice of the menu also wins over the look in a save. Both share one low-poly style.
- The man: spiky brown hair, goatee, cream shirt with rolled sleeves, open brown vest, wrapped bracers, belt, strapped boots. The owner asked for many details.
- The woman: the same clothes, a long brown braid, narrower shoulders and waist, no goatee. Her hair is lighter than the vest, or the braid cannot be seen on it.
- First person: the whole arm up to the shoulder, bent at the elbow, and it always starts outside the picture. The spear is held with both hands, the axe with the right one.
- Ctrl toggles a crouch and is not held. Enemies see and smell a crouching player from half the distance; an enemy that already attacks nearby does not lose the player.
- Wild humans keep the realistic smooth body (`human-rig.ts`). Only the main character is low-poly.
- Friends differ only in the colour of the vest.

### Why
The owner supplied the design. It replaces the earlier realistic survivor, so realism is not the goal for the shape. Realistic movement is a goal.
Ctrl toggles because Ctrl+W closes the tab and no page can prevent it. The game only asks for confirmation (`beforeunload`).

### How to apply
- Shapes and colours: `adventurer-body.ts`. Bones and lengths: `adventurer-skeleton.ts`. Poses of tools: `tool-holds.ts`. Heads: `adventurer-heads.ts`. Steps: `gait.ts` and `leg-motion.ts`. All are in `src/render/actors/`.
- First person arms: `actors/view-arm.ts`, their holds: `src/render/first-person-holds.ts`. A new hold must pass `first-person-arms.test.ts`, which fails when the end of a shoulder gets into the picture.
- In the first person view the own body only throws a shadow (`src/render/layers.ts`).
- A new tool needs one hold: a hand point, a handle direction and an edge direction. The arms follow by inverse kinematics. Keep hand points inside 0.54 m of the shoulder; a unit test checks it.
- The spear needs the chest turned to the right, because the arms are too short to hold it with both hands in front of a straight chest.
- In the supplied code "left" is the viewer's left. In the rig the right hand is at negative X.
- The backpack of the old body was removed, because the design has none.

Related: [[game-direction]], [[multiplayer-and-webgpu]]
