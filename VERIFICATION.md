# Verification report – 2027-01-01 (Windows 11)

Tested in headless Chrome on one computer with an RTX 4080 SUPER. No other device or browser was tested, and nobody has played the shared game by hand.

## Things from pelts, the sound key and the list of keys, 2027-01-02

These changes came after the results below.

- Types, lint and 412 unit tests passed.
- Browser scenarios on the graphics card (WebGPU), one window: 49 of 49 passed in 7.5 min. Frames took 16.7 ms (median) with the 60 Hz limit.
- The keys 9, 0 and - made armor, a pouch and boots at the table. The bag grew from 15 to 18 places.
- M turned the sound off and on in the game and in the pause. The test reads the button, and nobody has listened.
- The pause shows the same list of keys as the start menu. Its buttons and the list fit on the screen at 1280×720.
- The recipe table does not cover the tools at 1280×720. On phones no buttons cover each other at 640×360, 667×375 and 932×430.
- Nobody has judged the balance of armor and boots in play, and no fights were simulated with them.

## Difficulty, growing predators and the distance of animals

These changes came after the results below.

- Types, lint and 396 unit tests passed.
- Browser scenarios on the graphics card (WebGPU), one window: 39 of 39 passed in 6.4 min. These are all files except `touch`. Frames took 16.7 ms (median) with the 60 Hz limit.
- Browser scenarios `touch`: 8 of 8 passed, one window, WebGL 2 in software. They include the place of the difficulty on a phone screen of 667×375.
- Nobody has looked at the wolves at their new distance in the browser.

Distance of animals from the ring of embers while the player stands inside it (24 simulated nights, days 2, 7, 13 and 31):

|        | Nearest               | Median         |
| ------ | --------------------- | -------------- |
| Before | 1.4 m inside the ring | 7.1 m outside  |
| Now    | 18.9 m outside        | 21.2 m outside |

Health that a scripted fighter with the first spear keeps (dodge 0.5, 16 fights each):

| Day | 3 wolves | 1 bear |
| --- | -------- | ------ |
| 1   | 93       | 90     |
| 10  | 84       | 76     |
| 20  | 69       | 69     |

Sieges survived out of 16 (dodge 0.8, best spear, inside a burning camp, no fences or traps). The numbers cannot be compared with the older siege table, because the conditions differ:

| Siege on day | Easy | Medium | Hard |
| ------------ | ---- | ------ | ---- |
| 31           | 16   | 16     | 16   |
| 60           | 16   | 16     | 14   |
| 99           | 16   | 15     | 7    |

## Results

- `bun run typecheck`, `bun run lint` and the production build passed.
- `bun run test`: 373 tests, 16637 assertions passed.
- Browser scenarios with WebGPU, 1280×720, six at once: 46 of 46 passed in one run (1.8 min), without page or shader errors.
- `adventure.spec.ts` without a graphics card (WebGL 2 in software), six at once: 11 of 12 passed. The scenario of the radio failed at a limit of 5 s and passed alone. The other files were not repeated there with this version. In the version before, 30 of 33 passed there, 5 of them only when they ran alone.
- Production build: 27 MB, main script 6.35 MB raw (about 2.28 MB gzip). The Vite large-chunk warning remains.

## Landmarks, loot, special nights and the siege

Checked in Chrome with WebGPU by `adventure.spec.ts` and by eye in its pictures:

- All 7 landmarks stand in a clearing, and each gives a part of the radio.
- The smoke was seen from the camp at a landmark 86 m away, by day as a dark column and at night as a glow.
- A felled tree cracks, falls and leaves its wood. Four kinds of nights, four kinds of enemies, the coat, the trap, the bell and the thrown spear were seen in pictures.
- Four parts repair the radio, the call sets the siege for the next night, and the rescue comes in the morning after it. The test moves the clock, so nobody has played this way from day 1.
- Two tabs: a friend writes, waves and points, and the other one sees it. The buttons for this work on a touch screen of 667×375, and no buttons cover each other at 640×360, 667×375 and 932×430.
- Frames took 16.7 ms (median) and 16.8 ms (p95) with the 60 Hz limit. The cost of the new parts without the limit was not measured.

Siege, 16 simulated fights for each value. A scripted fighter with the best spear, no fences, no traps and no throwing spears. "Dodge" is the share of blows that the fighter avoids:

| Siege on day | Survived, dodge 0.5 | Dodge 0.8 | Dodge 0.95 |
| ------------ | ------------------- | --------- | ---------- |
| 31           | 13                  | 16        | 16         |
| 60           | 1                   | 7         | 13         |
| 99           | 1                   | 9         | 13         |

No person has judged the balance, the sounds or the fun of these parts in play.

## Day length

One day lasts 5 minutes: 3 of daylight and 2 of night. Checked in Chrome with WebGPU:

- A save with 10-minute days, 6 s before sunset on day 7, opened at 2:57 of 5:00 on day 7. Night began at 3:00 and day 8 at 5:00.
- Sunrise, sunset, nightfall and first light take half as long as before, so their share of the day is about the same.
- The moonlight and the balance below were measured with 10-minute days and were not measured again.

## Browser scenarios

1. A wolf, a bear and a wild human each charge, hurt the player and are hurt by real mouse clicks (3 scenarios).
2. Sprinting drains stamina and rest restores it.
3. New game, movement, both cameras, axe swing, tree felling, pickup, fire, pause, reload, continue and night. Every sound file loads.
4. Full bag, fuel selection, chest loot, upgrade and the three quality modes.
5. The ordinary entry page with real pointer lock and a held mouse button.
6. Two players: join by code, walk, take a log, feed the shared fire, fall, revive with E, menu without a pause, common end.
7. A guest keeps the own save and is told when the host leaves.
8. The mouse wheel changes the tool once for each notch. Sideways and tiny movements change nothing.
9. A seed planted with F is seen at every age, becomes a tree after 3 days and is felled with the mouse.

10. Logs thrown into the blueprint build the table and the saw. The saw makes planks. A fence, a torch and a tower are crafted, previewed and built with the mouse, and X takes the fence back.
11. W climbs the ladder of a tower, the state keeps the height, S goes down.
12. A wolf cannot hurt a player on a tower for 4 s. A wild human climbs up and hurts the player.
13. The name and the room code accept every letter from the keyboard, also W, A, S, D, P and spaces.
14. The woman is chosen in the menu, plays, and is still chosen after a reload. In scenario 6 the guest is a woman and the host sees it.
15. Space jumps. Ctrl crouches until it is pressed again, and W is slow meanwhile.
16. The browser asks before it closes a running game while Ctrl is held.

17. At night a player inside the ring of a burning fire keeps 100 HP, loses health outside it and recovers after the return.
18. All three quality modes and the pause draw a camp with fences and torches at night without errors.

In scenario 6 the host also sees the guest on top of a fence, not inside it.

Scenario 6 also covers the workshop: the guest saws, crafts and builds a torch, and the host takes it down.

Scenarios 6 and 7 connect two tabs without the internet.

## Main character

Checked in Chrome with WebGPU on 2026-12-31, with pictures from four sides and by unit tests of the skeleton:

- The body of the man has 5034 triangles, that of the woman 4660. The buckles are a second mesh.
- The third person pictures show both characters with the axe, the spear and the sack, during blows, a walk, a run, steps back and sideways, a crouch and a jump.
- First person arms: unit tests go through 49 moments of every blow for both characters, hit and miss, at 16:9 and 21:9 with the widest view and the largest lag of a quick look. The elbow and the wrist never come apart, and the end of the shoulder never gets into the picture.
- Boots on the ground move within 10% of the speed of the body (median) at a walk, a run and a walk backwards. Before it was 25%. The legs also follow a slope.
- A jump reaches 0.9 m (within −10% and +15%), does not start again in the air and does not get over a fence.
- A crouch halves the distance of sight and smell of enemies. An enemy that attacks from 8 m does not lose the player.
- Frames took 16.7 ms (median) and 16.8 ms (p95) at 1280×720 with the 60 Hz limit. The cost without the limit was not measured.
- WebGL 2 without a graphics card was not checked with these bodies, and no person has judged the movement in play.

## Tree levels

- Three seeds of the forest give the same place, number and kind of every tree, and the same chests and resources as before. Between 282 and 316 of about 2600 trees became level 3 there.
- In Chrome with WebGPU an axe of level 2 could not hurt a tree with 135 HP. An axe of level 3 felled it with real mouse clicks, and 5 logs and a seed lay on the ground.

## Planted trees

Seven seeds planted one after the other with F were seen from the same place at 12 moments of 3 days, also after a load, with WebGPU and with WebGL 2 on the graphics card. This was done before seeds went into the ground in front of the player. After that change, scenario 9 was repeated with WebGPU.

300 seeds in a unit test gave more than 60 trees of each kind and more than 200 different sizes, all with the same HP. The same seed gives the same tree on every computer. A picture of 10 planted seeds in Chrome shows pines, spruces and birches with different shapes. Seeds that were planted before this version can change their kind.

## Shared game over the internet

Two separate browser profiles on one computer, connected through the public PeerJS server:

| Measurement                                     | Result                         |
| ----------------------------------------------- | ------------------------------ |
| Open a room                                     | 1.7 s                          |
| Join with the code                              | 1.5 s                          |
| Host tab in the background for 12 s             | the world went on for 12.0 s   |
| Host tab is killed                              | the guest is told after 10.4 s |
| Longest frame of the host when a friend appears | 258 ms, once per friend        |

Camera of a player who is out and watches a running friend, two tabs, 2.5 s at 60 frames per second:

| Camera speed (the friend runs 7.4 m/s)                   | Mean     | Standard deviation |
| -------------------------------------------------------- | -------- | ------------------ |
| Host watches a simulated 20 Hz friend, before the change | 7.42 m/s | 10.51 m/s          |
| The same, after the change                               | 7.41 m/s | 0.39 m/s           |
| Host watches a guest                                     | 7.36 m/s | 0.46 m/s           |
| Guest watches the host                                   | 7.47 m/s | 1.10 m/s           |

Two different networks, three or four real players and slow connections were not tested.

## Firelight, low quality and the pause

Checked by eye in pictures of 1920×1080 from Chrome with WebGPU:

- High quality: people, the player, fences and torches throw shadows from the campfire and from torches. The lit camp was seen through the fog from 67 m, its glow from 90 m. Between 90 and 120 m no picture was taken.
- Low quality: simpler trees, less undergrowth, no shadows. Trees near the camera show large leaf cards.
- The pause blurs the top and the bottom of the view, by day and at night.

1920×1080 without the 60 Hz limit, 400 frames, one run for each scene. "High" and "low" are the modes of the K key.

| Scene                     | High before, median / p95 | High now, median / p95 | Low before, median / p95 | Low now, median / p95 | Triangles, low before / now |
| ------------------------- | ------------------------- | ---------------------- | ------------------------ | --------------------- | --------------------------- |
| Night, in the camp        | 1.0 / 1.5 ms              | 2.0 / 3.6 ms           | 0.7 / 1.0 ms             | 0.7 / 0.9 ms          | 254k / 132k                 |
| Night, 34 m from the fire | 1.1 / 1.5 ms              | 2.0 / 2.9 ms           | 0.9 / 1.2 ms             | 0.9 / 1.2 ms          | not noted / 141k            |
| Night, 90 m from the fire | 1.1 / 1.6 ms              | 2.0 / 3.1 ms           | 0.7 / 0.9 ms             | 0.6 / 0.9 ms          | not noted / 130k            |
| Forest by day             | 1.2 / 1.6 ms              | 2.2 / 2.8 ms           | 0.8 / 1.2 ms             | 0.7 / 1.1 ms          | 449k / 181k                 |

- High quality costs about twice the frame time of before. With 3 enemies at the fire it took 2.4 / 7.5 ms.
- Low quality draws about half of the triangles or fewer. This card is too fast to show a gain in time. No weak card and no phone was tested.
- A change to high quality freezes the game once for 0.15-0.3 s. Single frames of 0.12 and 0.7 s were seen shortly after it.
- WebGL 2 in software, 1280×720: 373 ms per frame before, 385 ms now (one run each). Not playable, as before.

## Performance

### Fewer draw calls, 2026-12-31

2560×1440, high quality, without the 60 Hz limit, 240 frames, the same saves before and after. Each value is the middle one of three runs. The time of the graphics card comes from GPU timestamps.

| Scene                                                       | Frame, median before / after | Frame, p95 before / after | Graphics card, median before / after | Draw calls before / after |
| ----------------------------------------------------------- | ---------------------------- | ------------------------- | ------------------------------------ | ------------------------- |
| Dense forest by day                                         | 4.0 / 1.9 ms                 | 5.2 / 3.0 ms              | 2.55 / 1.87 ms                       | 417 / 129                 |
| Clearing by day                                             | 3.2 / 1.5 ms                 | 4.0 / 2.3 ms              | 1.80 / 1.40 ms                       | 335 / 102                 |
| Night, fire, 7 wolves, 6 wild humans, 26 fences, 12 torches | 4.0 / 2.1 ms                 | 5.4 / 3.4 ms              | 2.57 / 2.09 ms                       | 244 / 196                 |

- 11 s of running in the forest: the longest frame fell from 9.3 to 5.4 ms (one run each).
- WebGL 2 on the same card, the same run: median 3.8 / 2.9 ms, longest frame 15.0 / 9.0 ms (one run each).
- With the 60 Hz limit the game still shows 16.7 ms, so this card hides the difference. No weak card was tested.
- Pictures of the three scenes were compared by eye. Trees, rocks, shadows and light stand in the same places.
- The fur of the wolves is now most of the triangles of a night fight (3.4 of 4.8 million). It was not changed.
- The clouds above the horizon no longer show vertical bars. Checked by day, at dusk and in a storm.

The tables below are older.

Frame times without the 60 Hz limit, 2560×1440, high quality, 240 frames each. "Before" is the WebGL version of the same day. The times come from the browser's frame loop and do not measure the graphics card directly.

| Scene                           | Before, median / p95 | WebGPU, median / p95 |
| ------------------------------- | -------------------- | -------------------- |
| Forest by day                   | 1.3 / 1.7 ms         | 2.4 / 3.2 ms         |
| Close to the fire at night      | 0.9 / 1.3 ms         | 1.9 / 2.7 ms         |
| 6 raiders and 7 wolves at night | 1.5 / 2.3 ms         | 3.0 / 4.6 ms         |

- With the 60 Hz limit both versions give 16.7 ms.
- 14 s of a fight with 13 enemies had no frame over 40 ms. Changes of the graphics quality with K had none either.
- WebGL 2 on the same card also runs at 16.7 ms.
- Without a graphics card a frame takes about 260 ms (360 ms before). That is not playable.
- The worst case is heavy for weak graphics cards. The K key selects the fast mode. No weak card was tested.

### New trees

Forest by day at 1600×900 without the 60 Hz limit, 300 frames each, before and after the trees of ez-tree:

| View                     | Triangles before / after | Median before / after | p95 before / after |
| ------------------------ | ------------------------ | --------------------- | ------------------ |
| Dense forest             | 765k / 1102k             | 2.9 / 3.1 ms          | 3.8 / 4.1 ms       |
| Dense forest, camera up  | 470k / 1156k             | 3.4 / 3.5 ms          | 4.4 / 4.6 ms       |
| Clearing                 | 446k / 652k              | 3.0 / 3.1 ms          | 3.8 / 3.9 ms       |
| Edge of the dense forest | 411k / 600k              | 2.9 / 2.9 ms          | 3.8 / 3.7 ms       |

- The longest frame while the first seed is planted was 18 ms, at 60 Hz.
- The other tables on this page were measured with the old trees.
- A weak graphics card has more work than before. None was tested.

### Closed camp with structures

Night, burning fire, 7 wolves and 6 wild humans, 1280×720, without the 60 Hz limit, 8 s each. The camp has 26 fences in a closed ring, 12 torches and 4 towers.

| Scene              | Draw calls | Median / p95 | Longest frame |
| ------------------ | ---------- | ------------ | ------------- |
| Without structures | 155        | 3.6 / 4.8 ms | 8.7 ms        |
| With structures    | 347        | 3.4 / 4.7 ms | 9.3 ms        |

- After about 10 s the player who stood still had 3 HP without the fences and 100 HP behind them. No enemy came through the ring.
- In this version only the 4 torches nearest to the player lit the ground. High quality now lights 10.

## Balance, simulated

A scripted player with perfect aim fought 24 times per case. Real players will do worse.

| Fight                       | Dodges 0%   | Dodges 40%  |
| --------------------------- | ----------- | ----------- |
| One wolf, axe 1             | 12 HP lost  | 3 HP lost   |
| First raid (day 5), axe 1   | 44 HP lost  | 31 HP lost  |
| First raid (day 5), spear 1 | 25 HP lost  | 13 HP lost  |
| Bear, axe 1                 | always dies | dies in 25% |
| Raid on day 95, spear 3     | always dies | dies in 4%  |

With a fire that never goes out, a player who never fights died on day 3 in 3 of 3 worlds. A player who fights with the axe survived to day 12 in 3 of 3 worlds.

## Sound

Signal measured in the game after the limiter during 8 s, with the recordings:

| Scene                          | RMS      | Peak       |
| ------------------------------ | -------- | ---------- |
| Quiet day at the camp          | −33.8 dB | −13.0 dBFS |
| Quiet night at the camp        | −31.3 dB | −13.7 dBFS |
| Sprint by day                  | −26.4 dB | −8.1 dBFS  |
| Fight with 3 wolves            | −12.4 dB | −1.1 dBFS  |
| Fight with a bear and 2 humans | −13.5 dB | −2.0 dBFS  |

The parts of the recordings were chosen by spectrogram and level. Nobody has listened to the mix.

## Moonlight

Mean brightness (0–255) of the middle of a 1280×720 picture in the same world, 2 minutes after sunset:

| Scene                                 | Before | With the moon |
| ------------------------------------- | ------ | ------------- |
| Forest, no fire                       | 9.2    | 21.2          |
| Camp, fire is out, away from the moon | 8.6    | 20.6          |
| Camp with a fire                      | 24.2   | 34.9          |
| Day, for comparison                   | 64.1   | 64.1          |

The moon was checked with WebGPU and with WebGL 2 in software. The distance of view at night is still 46 m. The frame times above were not measured again without the 60 Hz limit.

## Limits

- A closed ring of fences makes the camp fully safe, because nothing breaks a fence. The balance table does not include structures.
- The sounds of the saw and the hammer were not listened to by a person.
- No complete 99-day playthrough by a person.
- The balance table is for one player. The balance for two to four players has unit tests for the size of packs and raids, but no simulated fights.
- The shared game depends on the free public PeerJS server and has no relay (TURN) server of its own, so some strict networks cannot connect.
- Trees, hands and human bodies are procedural and do not reach the fidelity of professional assets.
- GitHub Pages workflow is configured. Nothing was pushed or published.

## Repeat the tests

```powershell
bun run typecheck
bun run lint
bun run test
bun run build
$env:PLAYWRIGHT_CHANNEL='chrome'
$env:PLAYWRIGHT_GPU='1'
bun run e2e
```
