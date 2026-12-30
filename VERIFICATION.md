# Verification report – 2026-12-30 (Windows 11)

Tested in headless Chrome on one computer with an RTX 4080 SUPER. No other device or browser was tested, and nobody has played the shared game by hand.

## Results
- `bun run typecheck`, `bun run lint`, `bun run build` passed.
- `bun run test`: 74 tests, 342 assertions passed.
- Browser scenarios with WebGPU: 9 of 9 passed, without page or shader errors. An earlier run repeated each of them twice: 18 of 18.
- Browser scenarios without a graphics card (WebGL 2 in software): 8 of 9 passed. The long survival scenario fails, because the page needs more than 30 s to load again.
- Production build: 27 MB, main script 5.98 MB raw (about 2.18 MB gzip). The Vite large-chunk warning remains.

## Browser scenarios
1. A wolf, a bear and a wild human each charge, hurt the player and are hurt by real mouse clicks (3 scenarios).
2. Sprinting drains stamina and rest restores it.
3. New game, movement, both cameras, axe swing, tree felling, pickup, fire, pause, reload, continue and night. All 16 sound files load.
4. Full bag, fuel selection, chest loot, upgrade and the three quality modes.
5. The ordinary entry page with real pointer lock and a held mouse button.
6. Two players: join by code, walk, take a log, feed the shared fire, fall, revive with E, menu without a pause, common end.
7. A guest keeps the own save and is told when the host leaves.

Scenarios 6 and 7 connect two tabs without the internet.

## Shared game over the internet
Two separate browser profiles on one computer, connected through the public PeerJS server:

| Measurement | Result |
|---|---|
| Open a room | 1.7 s |
| Join with the code | 1.5 s |
| Host tab in the background for 12 s | the world went on for 12.0 s |
| Host tab is killed | the guest is told after 10.4 s |
| Longest frame of the host when a friend appears | 258 ms, once per friend |

Two different networks, three or four real players and slow connections were not tested.

## Performance
Frame times without the 60 Hz limit, 2560×1440, high quality, 240 frames each. "Before" is the WebGL version of the same day. The times come from the browser's frame loop and do not measure the graphics card directly.

| Scene | Before, median / p95 | WebGPU, median / p95 |
|---|---|---|
| Forest by day | 1.3 / 1.7 ms | 2.4 / 3.2 ms |
| Close to the fire at night | 0.9 / 1.3 ms | 1.9 / 2.7 ms |
| 6 raiders and 7 wolves at night | 1.5 / 2.3 ms | 3.0 / 4.6 ms |

- With the 60 Hz limit both versions give 16.7 ms.
- 14 s of a fight with 13 enemies had no frame over 40 ms. Changes of the graphics quality with K had none either.
- WebGL 2 on the same card also runs at 16.7 ms.
- Without a graphics card a frame takes about 260 ms (360 ms before). That is not playable.
- The worst case is heavy for weak graphics cards. The K key selects the fast mode. No weak card was tested.

## Balance, simulated
A scripted player with perfect aim fought 24 times per case. Real players will do worse.

| Fight | Dodges 0% | Dodges 40% |
|---|---|---|
| One wolf, axe 1 | 12 HP lost | 3 HP lost |
| First raid (day 5), axe 1 | 44 HP lost | 31 HP lost |
| First raid (day 5), spear 1 | 25 HP lost | 13 HP lost |
| Bear, axe 1 | always dies | dies in 25% |
| Raid on day 95, spear 3 | always dies | dies in 4% |

With a fire that never goes out, a player who never fights died on day 3 in 3 of 3 worlds. A player who fights with the axe survived to day 12 in 3 of 3 worlds.

## Sound
Signal measured in the game during 7 s: −32.9 dB RMS in a quiet night and −12.4 to −17.8 dB RMS in fights, with peaks up to −0.9 dBFS. The master volume was lowered from 0.80 to 0.72 after this measurement. Nobody has listened to the mix.

## Limits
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
