---
name: phone-controls
description: Touch controls on a phone - landscape only, attack button that also turns the view, contextual buttons, neutral command names in rules
keywords: [phone, mobile, touch, joystick, stick, landscape, portrait, fullscreen, hud, buttons, hint, key, command]
source: project owner, choices of 2026-12-31
updated: 2026-12-31
---

### Rule / Fact
- A phone plays in landscape only. Portrait pauses the game and asks to turn the phone.
- One large button hits, chops and builds. The same thumb drags to turn the view. A tap on the forest never hits.
- Small buttons (feed, plant, dismantle, drop, take) show only when the action can work, each in a fixed place.
- The bag panel shows only while the bag is in the hand (slot 3). Camera, graphics and sound are in the pause menu.
- The keyboard and mouse controls stay as they were.

### Why
The owner chose these over a portrait layout, tap-to-hit and always visible buttons. Portrait makes predators at the side hard to see, and tap-to-hit causes accidental blows.

### How to apply
- Rules and labels never name a key. They write `{interact}`, `{drop}` and so on; `src/control-names.ts` turns them into keys or button names. In a shared game the host can have a keyboard while a guest has a phone.
- Browsers make no `click` for a second finger. HUD buttons on touch therefore answer to `pointerup` in `src/touch/touch-controls.ts`.
- A new action needs an entry in `touch-actions.ts` (when it is usable) and a button place in `src/styles/touch.css`.
- `tests/e2e/touch.spec.ts` checks that no buttons overlap at 640×360, 667×375 and 932×430. For `Input.dispatchTouchEvent`, Chrome lifts exactly the fingers that `touchEnd` names.

Related: [[multiplayer-and-webgpu]], [[crafting-and-structures]]
