import { describe, expect, test } from "bun:test";
import type { Action } from "../../src/domain/actions";
import { TABLE_LOGS } from "../../src/domain/constants";
import { towards } from "../../src/domain/math";
import { FENCE_HEIGHT, TABLE } from "../../src/domain/structures";
import type { Look } from "../../src/domain/types";
import { spawnEnemy } from "../../src/domain/enemies";
import { Simulation } from "../../src/domain/simulation";
import { GuestSession } from "../../src/net/guest-session";
import { HostSession } from "../../src/net/host-session";
import {
  readGuestMessage,
  readHostMessage,
  readLook,
} from "../../src/net/protocol";
import {
  cleanRoomCode,
  createRoomCode,
  isRoomCode,
} from "../../src/net/room-code";
import { loopbackRoom } from "./loopback";
const TICK = 1 / 60;
function openGame() {
  const sim = new Simulation(18321);
  sim.state.player.name = "Jonas";
  sim.state.enemies = [];
  sim.state.nextHuntAt = Infinity;
  const { room, connect } = loopbackRoom();
  const host = new HostSession(sim, room);
  const join = (name: string, key = name, look: Look = "man") =>
    GuestSession.join(connect(), { name, look, key });
  const play = (guests: GuestSession[], seconds: number) => {
    for (let t = 0; t < seconds; t += TICK) {
      sim.step(TICK);
      host.relay(sim.takeCues());
      host.update(TICK);
      for (const guest of guests) guest.update(TICK);
    }
  };
  return { sim, host, connect, join, play };
}
describe("joining", () => {
  test("a guest gets the same world and an own body", async () => {
    const { sim, join } = openGame();
    const guest = await join("Ona");
    expect(guest.sim.world.trees.length).toBe(sim.world.trees.length);
    expect(guest.sim.state.player.name).toBe("Ona");
    expect(guest.sim.state.companions.map(({ name }) => name)).toEqual([
      "Jonas",
    ]);
    expect(sim.state.companions).toHaveLength(1);
  });
  test("a guest plays with the difficulty of the host", async () => {
    const { sim, join } = openGame();
    sim.state.difficulty = "easy";
    const guest = await join("Ona");
    expect(guest.sim.state.difficulty).toBe("easy");
  });
  test("everybody sees the look that the guest chose", async () => {
    const { sim, join } = openGame();
    const guest = await join("Ona", "Ona", "woman");
    expect(guest.sim.state.player.look).toBe("woman");
    expect(sim.state.companions[0]!.look).toBe("woman");
    expect(guest.sim.state.companions[0]!.look).toBe("man");
  });
  test("a guest who returns can choose another look", async () => {
    const { sim, join } = openGame();
    (await join("Ona", "Ona", "man")).close();
    await join("Ona", "Ona", "woman");
    expect(sim.state.companions[0]!.look).toBe("woman");
  });
  test("a fifth player is refused", async () => {
    const { join } = openGame();
    for (const name of ["A", "B", "C"]) await join(name);
    await expect(join("D")).rejects.toThrow("Kambarys pilnas");
  });
  test("another game version is refused", () => {
    const { connect } = openGame();
    const link = connect();
    const answers: string[] = [];
    link.onText = (text) => answers.push(text);
    link.send(
      JSON.stringify({ type: "join", version: 0, name: "A", key: "a" }),
    );
    expect(answers.map(readHostMessage)).toEqual([
      { type: "refuse", reason: "version" },
    ]);
  });
  test("a guest who returns gets the old bag, a stranger does not", async () => {
    const { sim, join } = openGame();
    const guest = await join("Ona");
    sim.state.companions[0]!.inventory = ["gas"];
    guest.close();
    expect(sim.state.companions[0]!.isConnected).toBe(false);
    const stranger = await join("Ona", "other key");
    expect(stranger.sim.state.player.inventory).toEqual([]);
    const returned = await join("Ona");
    expect(returned.sim.state.player.inventory).toEqual(["gas"]);
  });
  test("secret keys of guests never leave the host", async () => {
    const { connect, play } = openGame();
    const link = connect();
    const received: string[] = [];
    const joining = GuestSession.join(link, {
      name: "Ona",
      look: "woman",
      key: "secret-1",
    });
    const guest = await joining;
    link.onText = (text) => received.push(text);
    play([guest], 0.5);
    expect(received.length).toBeGreaterThan(0);
    expect(received.join()).not.toContain("secret-1");
  });
});
describe("playing", () => {
  test("movement of the guest reaches the host", async () => {
    const { sim, join, play } = openGame();
    const guest = await join("Ona");
    guest.sim.move({ x: 7, z: 8 });
    play([guest], 0.2);
    expect(sim.state.companions[0]!.position).toEqual({ x: 7, z: 8 });
  });
  test("a crouch and a jump of the guest reach the host", async () => {
    const { sim, join, play } = openGame();
    const guest = await join("Ona");
    guest.sim.state.player.isCrouching = true;
    guest.sim.move({ x: 7, z: 8, altitude: 0.6 });
    play([guest], 0.2);
    const [body] = sim.state.companions;
    expect(body!.isCrouching).toBe(true);
    expect(body!.altitude).toBeCloseTo(0.6);
  });
  test("the guest sees enemies near it glide to their place", async () => {
    const { sim, join, play } = openGame();
    const guest = await join("Ona");
    spawnEnemy(sim.state, {
      kind: "bear",
      level: 1,
      position: { x: 40, z: 40 },
    });
    spawnEnemy(sim.state, {
      kind: "wolf",
      level: 1,
      position: { x: -390, z: 0 },
    });
    play([guest], 0.5);
    const { enemies } = guest.sim.state;
    expect(enemies.map(({ kind }) => kind)).toEqual(["bear"]);
    const [bear] = sim.state.enemies;
    expect(Math.abs(enemies[0]!.position.x - bear!.position.x)).toBeLessThan(
      0.5,
    );
  });
  test("the guest takes a thing and feeds the shared fire", async () => {
    const { sim, join, play } = openGame();
    const guest = await join("Ona");
    const { position } = sim.state.companions[0]!;
    sim.state.drops.push({ id: "D9", kind: "log", position: { ...position } });
    guest.act({ kind: "interact", target: { kind: "resource", id: "D9" } });
    play([guest], 0.2);
    expect(guest.sim.state.player.inventory).toEqual(["log"]);
    guest.act({ kind: "feed" });
    play([guest], 0.2);
    expect(sim.state.fuel).toBeGreaterThan(0);
    expect(guest.sim.state.fuel).toBeCloseTo(sim.state.fuel, 0);
    expect(guest.sim.state.player.inventory).toEqual([]);
  });
  test("the guest fills the blueprint, saws, crafts and builds for everyone", async () => {
    const { sim, join, play } = openGame();
    const guest = await join("Ona");
    const [body] = sim.state.companions;
    sim.state.tableLogs = TABLE_LOGS - 1;
    body!.inventory = ["log", "log", "coal"];
    const act = (action: Action) => {
      guest.act(action);
      play([guest], 0.2);
    };
    guest.sim.move(towards(TABLE.position, TABLE.yaw, 1.5));
    act({ kind: "interact", target: { kind: "table" } });
    act({ kind: "interact", target: { kind: "grinder" } });
    expect(guest.sim.state.planks).toBe(2);
    act({ kind: "craft", item: "torch" });
    expect(guest.sim.state.player.kits.torch).toBe(1);
    guest.sim.move({ x: -8.6, z: 0 });
    guest.sim.state.player.yaw = 0;
    act({ kind: "build", item: "torch" });
    expect(sim.state.structures.map(({ kind }) => kind)).toEqual(["torch"]);
    expect(guest.sim.state.structures).toEqual(sim.state.structures);
    const [torch] = sim.state.structures;
    act({ kind: "dismantle", target: { kind: "structure", id: torch!.id } });
    expect(guest.sim.state.structures).toEqual([]);
  });
  test("a crate carries a kit from the guest to the host", async () => {
    const { sim, join, play } = openGame();
    const guest = await join("Ona");
    const [body] = sim.state.companions;
    body!.kits.gate = 1;
    guest.sim.move({ x: -8.6, z: 0 });
    play([guest], 0.2);
    guest.act({ kind: "drop", item: "gate" });
    play([guest], 0.2);
    expect(guest.sim.state.player.kits.gate).toBe(0);
    expect(guest.sim.state.crates.map(({ kind }) => kind)).toEqual(["gate"]);
    sim.state.player.position = { x: -8.6, z: 0 };
    sim.interact({ kind: "crate", crate: sim.state.crates[0]! });
    play([guest], 0.2);
    expect(sim.state.player.kits.gate).toBe(1);
    expect(guest.sim.state.crates).toEqual([]);
  });
  test("a guest takes a crate only within reach", async () => {
    const { sim, join, play } = openGame();
    const guest = await join("Ona");
    const { position } = sim.state.companions[0]!;
    sim.state.crates = [
      { id: "K1", kind: "fence", position: { x: 90, z: 0 } },
      { id: "K2", kind: "torch", position: { ...position } },
    ];
    for (const id of ["K1", "K2"])
      guest.act({ kind: "interact", target: { kind: "crate", id } });
    play([guest], 0.2);
    expect(guest.sim.state.player.kits).toMatchObject({ fence: 0, torch: 1 });
  });
  test("only a tower lifts a guest higher than a jump", async () => {
    const { sim, join, play } = openGame();
    const guest = await join("Ona");
    const [body] = sim.state.companions;
    guest.sim.move({ x: 60, z: 60, altitude: 4 });
    play([guest], 0.2);
    expect(body!.altitude).toBeLessThan(2);
    const position = { x: 60, z: 60 };
    sim.state.structures = [{ id: "B1", kind: "tower", position, yaw: 0 }];
    play([guest], 0.2);
    expect(body!.altitude).toBe(4);
  });
  test.each(["fence", "gate"] as const)(
    "the host sees a guest on top of a %s and not inside it",
    async (kind) => {
      const { sim, join, play } = openGame();
      const guest = await join("Ona");
      const position = { x: 60, z: 60 };
      sim.state.structures = [{ id: "B1", kind, position, yaw: 0 }];
      guest.sim.move({ x: 61, z: 60.3, altitude: FENCE_HEIGHT });
      play([guest], 0.2);
      expect(sim.state.companions[0]!.altitude).toBeCloseTo(FENCE_HEIGHT);
      guest.sim.move({ x: 61, z: 62, altitude: FENCE_HEIGHT });
      play([guest], 0.2);
      expect(sim.state.companions[0]!.altitude).toBeLessThan(2);
    },
  );
  test("things out of reach stay where they are", async () => {
    const { sim, join, play } = openGame();
    const guest = await join("Ona");
    sim.state.drops.push({ id: "D9", kind: "log", position: { x: 90, z: 0 } });
    guest.act({ kind: "interact", target: { kind: "resource", id: "D9" } });
    play([guest], 0.2);
    expect(sim.state.companions[0]!.inventory).toEqual([]);
  });
  test("a guest cannot strike faster than the cooldown", async () => {
    const { sim, join } = openGame();
    const guest = await join("Ona");
    const { position } = sim.state.companions[0]!;
    const bear = spawnEnemy(sim.state, {
      kind: "bear",
      level: 1,
      position: { x: position.x + 1, z: position.z },
    });
    const full = bear.hp;
    for (let i = 0; i < 5; i++)
      guest.act({ kind: "attack", target: { kind: "enemy", id: bear.id } });
    expect(full - bear.hp).toBe(6);
  });
  test("the rules move a player who returns at dawn", async () => {
    const { sim, join, play } = openGame();
    const guest = await join("Ona");
    guest.sim.move({ x: 100, z: 0 });
    play([guest], 0.2);
    const [body] = sim.state.companions;
    body!.position = { x: 5, z: 0 };
    body!.placements++;
    sim.step(TICK);
    let isMoved = false;
    for (let i = 0; i < 12; i++) {
      isMoved = guest.update(TICK) || isMoved;
      // An old position must not drag the player back.
      play([], TICK);
    }
    expect(isMoved).toBe(true);
    expect(guest.sim.state.player.position).toEqual({ x: 5, z: 0 });
    expect(body!.position).toEqual({ x: 5, z: 0 });
  });
  test("the game of the guest ends when the host leaves or falls silent", async () => {
    const { host, join } = openGame();
    const endings: string[] = [];
    for (const name of ["A", "B"]) {
      const guest = await join(name);
      guest.onEnd = () => endings.push(name);
      if (name === "A") for (let t = 0; t < 11; t++) guest.update(1);
    }
    expect(endings).toEqual(["A"]);
    host.close();
    expect(endings).toEqual(["A", "B"]);
  });
  test("the host lets a silent guest go", async () => {
    const { sim, host, join } = openGame();
    await join("Ona");
    for (let t = 0; t < 11; t++) host.update(1);
    expect(sim.state.companions[0]!.isConnected).toBe(false);
  });
});
describe("messages", () => {
  const pose = {
    position: { x: 1, z: 2 },
    altitude: 0,
    yaw: 0,
    pitch: 0,
    stamina: 5,
    exhausted: false,
    isCrouching: false,
    slot: 1,
    selected: 0,
    placements: 0,
  };
  const read = (message: unknown) => readGuestMessage(JSON.stringify(message));
  test("a correct pose passes", () => {
    expect(read({ type: "pose", pose })).toEqual({
      type: "pose",
      pose: pose as never,
    });
  });
  test("an unknown look becomes the usual one", () => {
    expect(readLook("woman")).toBe("woman");
    expect(readLook("bear")).toBe("man");
    expect(readLook(undefined)).toBe("man");
  });
  test.each([
    ["no JSON", "{"],
    [
      "a number that is missing",
      JSON.stringify({ type: "pose", pose: { ...pose, yaw: null } }),
    ],
    [
      "a wrong slot",
      JSON.stringify({ type: "pose", pose: { ...pose, slot: 9 } }),
    ],
    [
      "an unknown action",
      JSON.stringify({ type: "act", action: { kind: "cheat" } }),
    ],
    [
      "a message that is too long",
      JSON.stringify({ type: "leave", junk: "x".repeat(3000) }),
    ],
  ])("%s is ignored", (_, text) => {
    expect(readGuestMessage(text)).toBeNull();
  });
  test("names lose extra spaces and length", () => {
    const name = "  Labai   ilgas žaidėjo vardas  ";
    expect(read({ type: "join", version: 1, name, key: "k" })).toMatchObject({
      name: "Labai ilgas žaid",
    });
  });
  test("room codes are readable and forgive typing", () => {
    const code = createRoomCode();
    expect(isRoomCode(code)).toBe(true);
    expect(
      cleanRoomCode(` ${code.toLowerCase().slice(0, 3)}-${code.slice(3)} `),
    ).toBe(code);
    expect(isRoomCode("ABC")).toBe(false);
  });
});
