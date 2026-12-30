import { describe, expect, test } from "bun:test";
import { spawnEnemy } from "../../src/domain/enemies";
import { Simulation } from "../../src/domain/simulation";
import { GuestSession } from "../../src/net/guest-session";
import { HostSession } from "../../src/net/host-session";
import { readGuestMessage, readHostMessage } from "../../src/net/protocol";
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
  const join = (name: string, key = name) =>
    GuestSession.join(connect(), { name, key });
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
    const joining = GuestSession.join(link, { name: "Ona", key: "secret-1" });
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
    yaw: 0,
    pitch: 0,
    stamina: 5,
    exhausted: false,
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
