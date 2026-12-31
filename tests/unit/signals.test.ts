import { describe, expect, test } from "bun:test";
import { createPlayer } from "../../src/domain/rules";
import { MAX_CHAT_LENGTH, Simulation } from "../../src/domain/simulation";
import { GuestSession } from "../../src/net/guest-session";
import { HostSession } from "../../src/net/host-session";
import { readGuestMessage } from "../../src/net/protocol";
import { loopbackRoom } from "./loopback";
const TICK = 1 / 60;
function team() {
  const sim = new Simulation(18321);
  sim.state.enemies = [];
  sim.state.nextHuntAt = Infinity;
  const { player: host, companions } = sim.state;
  host.name = "Jonas";
  const friend = createPlayer("P2", "Ona");
  companions.push(friend);
  return { sim, host, friend };
}
describe("chat", () => {
  test("everybody sees who says it, without commands and extra spaces", () => {
    const { sim, friend } = team();
    expect(sim.say("  Eik   prie {fire} ", friend)).toBe(true);
    expect(sim.events.at(-1)).toMatchObject({
      message: "Eik prie fire",
      tone: "chat",
      speakerId: "P2",
    });
    expect(sim.events.at(-1)).not.toHaveProperty("playerId");
  });
  test("empty words and floods are ignored", () => {
    const { sim, host } = team();
    expect(sim.say("   ")).toBe(false);
    expect(sim.say("a", host)).toBe(true);
    expect(sim.say("b", host)).toBe(false);
    sim.step(0.8);
    expect(sim.say("b", host)).toBe(true);
  });
  test("long texts are cut", () => {
    const { sim } = team();
    sim.say("a".repeat(300));
    expect(sim.events.at(-1)!.message).toHaveLength(MAX_CHAT_LENGTH);
  });
});
describe("gestures", () => {
  test("friends read the direction of a pointing finger", () => {
    const { sim, host, friend } = team();
    host.yaw = Math.PI / 2;
    expect(sim.gesture("point")).toBe(true);
    expect(sim.events.at(-1)).toMatchObject({
      message: "Jonas rodo kryptį: R.",
      playerId: friend.id,
    });
    expect(sim.takeCues()).toContainEqual({
      kind: "gesture",
      playerId: host.id,
      gesture: "point",
    });
  });
  test("a fallen player cannot wave", () => {
    const { sim, friend } = team();
    friend.condition = "down";
    expect(sim.gesture("wave", friend)).toBe(false);
  });
});
describe("between two computers", () => {
  async function connected() {
    const sim = new Simulation(18321);
    sim.state.player.name = "Jonas";
    sim.state.enemies = [];
    sim.state.nextHuntAt = Infinity;
    const { room, connect } = loopbackRoom();
    const host = new HostSession(sim, room);
    const guest = await GuestSession.join(connect(), {
      name: "Ona",
      look: "woman",
      key: "Ona",
    });
    const play = (seconds: number) => {
      for (let t = 0; t < seconds; t += TICK) {
        sim.step(TICK);
        host.relay(sim.takeCues());
        host.update(TICK);
        guest.update(TICK);
      }
    };
    return { sim, guest, play };
  }
  test("words and gestures travel in both directions", async () => {
    const { sim, guest, play } = await connected();
    guest.say("Labas");
    guest.act({ kind: "gesture", gesture: "wave" });
    sim.say("Sveika");
    play(0.2);
    const spoken = guest.sim.events.filter(({ tone }) => tone === "chat");
    expect(spoken.map(({ message }) => message)).toEqual(["Labas", "Sveika"]);
    expect(guest.takeCues()).toContainEqual({
      kind: "gesture",
      playerId: "P2",
      gesture: "wave",
    });
  });
  test("a guest throws spears, and sees them fly", async () => {
    const { sim, guest, play } = await connected();
    sim.state.companions[0]!.javelins = 2;
    play(0.1);
    guest.sim.state.player.pitch = 0.6;
    guest.act({ kind: "throw" });
    play(0.2);
    expect(guest.sim.state.player.javelins).toBe(1);
    expect(guest.sim.state.missiles).toHaveLength(1);
  });
  test("a guest repairs the radio for the team", async () => {
    const { sim, guest, play } = await connected();
    sim.state.companions[0]!.inventory = ["part"];
    guest.act({ kind: "interact", target: { kind: "radio" } });
    play(0.2);
    expect(guest.sim.state.radioParts).toBe(sim.state.radioParts);
    expect(sim.state.radioParts).toBeLessThanOrEqual(1);
  });
  test("strange chat messages are refused", () => {
    const read = (value: unknown) => readGuestMessage(JSON.stringify(value));
    expect(read({ type: "say", text: 5 })).toBeNull();
    expect(read({ type: "say", text: "a".repeat(500) })).toBeNull();
    expect(
      read({ type: "act", action: { kind: "gesture", gesture: "kick" } }),
    ).toEqual({ type: "act", action: { kind: "gesture" } });
  });
});
