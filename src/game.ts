import { BackgroundTicker } from "./background-ticker";
import { perform, refTo, type Action } from "./domain/actions";
import { watchedFriend } from "./domain/players";
import { combatDamage } from "./domain/rules";
import { Simulation } from "./domain/simulation";
import {
  deleteSave,
  readRecord,
  readSave,
  recordGame,
  saveGame,
} from "./domain/storage";
import { GameView } from "./render/view";
import { createDevice, type GraphicsDevice } from "./render/renderer";
import { loadAssets } from "./render/assets";
import { prepareAnimals } from "./render/actors/animal-actor";
import { Physics } from "./physics";
import { ForestAudio } from "./audio/forest-audio";
import { Fullscreen } from "./fullscreen";
import { Input, type InputHandlers } from "./input";
import { TouchControls } from "./touch/touch-controls";
import { TouchMode } from "./touch/touch-mode";
import { UI } from "./ui";
import { ChatUI } from "./chat-ui";
import { CraftingUI } from "./crafting-ui";
import { KitUI } from "./kit-ui";
import {
  isTableBuilt,
  RECIPE_KINDS,
  STRUCTURE_KINDS,
} from "./domain/structures";
import { StoryUI } from "./story-ui";
import { FALL_SECONDS } from "./render/tree-fall";
import type {
  Cue,
  EnemyCue,
  Gesture,
  Player,
  RecipeKind,
  Slot,
  State,
  StructureKind,
  SwingResult,
  Target,
  Vec2,
} from "./domain/types";
import { ConnectionError } from "./net/link";
import { Party } from "./net/party";
import { PartyUI } from "./party-ui";
import { showDifficultyPicker } from "./difficulty-picker";
import { showLookPicker } from "./look-picker";
import { ATTACK_COOLDOWN, DAY_SECONDS, TABLE_LOGS } from "./domain/constants";
import {
  angleTo,
  distance,
  headingLabel,
  heightAt,
  radius,
  screenBearing,
} from "./domain/math";
import { starterChest } from "./domain/world";
const TICK_SECONDS = 1 / 60;
const MAX_TICKS_PER_FRAME = 30;
const LONGEST_FRAME_SECONDS = 0.5;
/** Metres at which the blow of a friend becomes silent. */
const SWING_AUDIBLE = 25;
const WORK_REACH = 6;
/** The bell and the radio are heard in the whole camp. */
const SIGNAL_REACH = 22;
const TREE_REACH = 9;
/** The game holds its breath for a moment when a blow lands. */
const HIT_STOP_SECONDS: Partial<Record<Cue["kind"], number>> = {
  playerHurt: 0.07,
  stagger: 0.05,
  death: 0.09,
};
const swingAt = (target: Target | null, { slot }: Player): SwingResult => {
  if (target?.kind === "enemy") return "hit";
  return target?.kind === "tree" && slot === 1 ? "wood" : "air";
};
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
const LAST_SLOT = 4;
type Mode = "menu" | "playing" | "pause" | "dead";
export class Game {
  private sim: Simulation | null = null;
  private device: GraphicsDevice | null = null;
  private view: GameView | null = null;
  private physics: Physics | null = null;
  private mode: Mode = "menu";
  private audio = new ForestAudio();
  private readonly touchMode = new TouchMode(() => this.keepLandscape());
  private readonly touch: TouchControls;
  private input: Input;
  private ui: UI;
  private previous = 0;
  private accumulator = 0;
  private nextUI = 0;
  private nextSave = 0;
  private sync = 0;
  private fps = 60;
  private speed = 0;
  private hitStop = 0;
  private changing = false;
  /** What the player already knows: the day and whether help has come. */
  private known = { day: 1, isRescued: false };
  /** Last position change by the rules that the physics already knows. */
  private placements = 0;
  private readonly party = new Party(localStorage);
  private readonly partyUI: PartyUI;
  private readonly craftingUI: CraftingUI;
  private readonly kitUI: KitUI;
  private readonly storyUI: StoryUI;
  private readonly chatUI: ChatUI;
  private readonly background = new BackgroundTicker(() =>
    this.run(performance.now()),
  );
  constructor(private container: HTMLElement) {
    this.ui = new UI(container, this.touchMode, {
      start: () => {
        this.warmAudio();
        void this.newGame();
      },
      continueGame: () => {
        this.warmAudio();
        void this.continueGame();
      },
      resume: () => this.resume(),
      pause: () => this.pause(),
      menu: () => this.menu(),
      mute: () => this.toggleSound(),
      quality: () => this.changeQuality(),
      camera: () => this.switchCamera(),
      slot: (slot) => this.slot(slot),
      throwJavelin: () => this.act("throw"),
      select: (n) => this.select(n),
      restart: () => {
        this.warmAudio();
        void this.newGame();
      },
    });
    this.partyUI = new PartyUI(
      {
        createRoom: (name) => void this.createRoom(name),
        joinRoom: (name, code) => void this.joinRoom(name, code),
        invite: (name) => void this.invite(name),
      },
      this.party.name,
    );
    showLookPicker(this.party.look, (look) => (this.party.look = look));
    showDifficultyPicker(
      this.party.difficulty,
      (difficulty) => (this.party.difficulty = difficulty),
    );
    this.craftingUI = new CraftingUI((kind) => this.craft(kind));
    this.kitUI = new KitUI((kind) => this.selectKit(kind));
    this.storyUI = new StoryUI();
    this.chatUI = new ChatUI({
      say: (text) => this.say(text),
      gesture: (gesture) => this.gesture(gesture),
    });
    const handlers: InputHandlers = {
      getSim: () => this.sim,
      playing: () => this.mode === "playing",
      pause: () => this.pause(),
      resume: () => this.resume(),
      attack: () => this.click(),
      interact: () => this.interact(),
      feed: () => this.act("feed"),
      plant: () => this.act("plant"),
      drop: () => this.drop(),
      dismantle: () => this.act("dismantle"),
      throwJavelin: () => this.act("throw"),
      gesture: (gesture) => this.gesture(gesture),
      chat: () => this.openChat(),
      numberKey: (place) => this.numberKey(place),
      jump: () => this.jump(),
      crouch: () => this.crouch(),
      next: () => this.next(),
      turnKit: (step) => this.turnKit(step),
      quality: () => this.changeQuality(),
      camera: () => this.switchCamera(),
      mute: () => this.toggleSound(),
      select: (n) => this.select(n),
    };
    this.input = new Input(handlers, this.touchMode);
    this.touch = new TouchControls(this.input, handlers);
    new Fullscreen(container, this.touchMode, () => this.pause());
    addEventListener("resize", () => {
      this.view?.resize();
      this.redraw();
    });
    addEventListener("beforeunload", (event) => {
      if (this.mode === "playing" || this.mode === "pause") this.save();
      if (this.mode === "playing" && this.input.mayCloseByAccident)
        event.preventDefault();
      else this.party.leave();
    });
    addEventListener("pagehide", () => this.party.leave());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.mode === "playing") this.pause();
      if (document.hidden && this.party.session) this.background.start();
      else this.background.stop();
    });
    this.ui.showMenu(readRecord(localStorage), readSave(localStorage));
    void this.preparePreview();
    requestAnimationFrame(this.frame);
  }
  private warmAudio() {
    void this.audio
      .start()
      .catch(() => this.sim?.emit("Garso mėginių nepavyko įkelti."));
  }
  private async preparePreview() {
    try {
      const saved = readSave(localStorage);
      await this.load(() =>
        this.ownWorld(saved?.seed || 18321, saved || undefined),
      );
      this.ui.loading(false);
    } catch (error) {
      this.ui.error("Nepavyko paleisti 3D variklio: " + String(error));
    }
  }
  /** A world of this computer, with the main character that is chosen in the menu. */
  private ownWorld(seed: number, saved?: State) {
    const sim = new Simulation(seed, saved, this.party.difficulty);
    sim.state.player.look = this.party.look;
    return sim;
  }
  private async load(createWorld: () => Simulation) {
    this.changing = true;
    this.ui.loading(true);
    try {
      this.physics?.dispose();
      this.view?.dispose();
      await Promise.all([loadAssets(), prepareAnimals()]);
      this.sim = createWorld();
      this.placements = this.sim.state.player.placements;
      this.known = this.newsOf(this.sim);
      this.view = new GameView(
        await this.startDevice(),
        this.sim,
        this.view?.chosenQuality,
      );
      const [physics] = await Promise.all([
        Physics.init(this.sim),
        this.view.warmUp(),
      ]);
      this.physics = physics;
      this.nextSave = this.sim.state.elapsed + 5;
      this.accumulator = 0;
      this.nextUI = 0;
      this.sync = 0;
      this.speed = 0;
      this.hitStop = 0;
      this.renderFrame(0);
    } finally {
      this.changing = false;
      this.ui.loading(false);
    }
  }
  private newsOf({ day, state: { isRescued } }: Simulation) {
    return { day, isRescued };
  }
  /** One graphics device serves every game, because its start is slow. */
  private async startDevice() {
    if (!this.device) {
      this.device = await createDevice(this.container);
      this.input.bind(this.device.renderer.domElement);
    }
    return this.device;
  }
  private async newGame() {
    if (this.changing || !this.mayReplaceSave()) return;
    try {
      await this.load(() => this.ownWorld(randomSeed()));
      this.begin();
    } catch (e) {
      this.ui.error("Nepavyko sukurti miško: " + String(e));
    }
  }
  private mayReplaceSave() {
    return (
      !readSave(localStorage) ||
      this.mode === "dead" ||
      confirm("Pradėti naują žaidimą? Dabartinis išsaugojimas bus pakeistas.")
    );
  }
  private async continueGame() {
    if (this.changing) return;
    const saved = readSave(localStorage);
    if (!saved) return;
    try {
      await this.load(() => this.ownWorld(saved.seed, saved));
      this.begin();
    } catch (e) {
      this.ui.error("Nepavyko atkurti žaidimo: " + String(e));
    }
  }
  /** Opens the room first, so that a network problem cannot cost the old save. */
  private async createRoom(name: string) {
    if (this.changing || !this.mayReplaceSave()) return;
    this.warmAudio();
    this.party.name = name;
    await this.whileConnecting("Kuriamas kambarys…", async () => {
      const room = await this.party.openRoom();
      await this.load(() => this.ownWorld(randomSeed()));
      this.party.startHosting(this.sim!, room);
      this.partyUI.showRoom({ code: room.code, isGuest: false });
      this.begin();
      this.sim!.emit(`Kambario kodas: ${room.code}`, "success");
    });
  }
  /** Lets friends into the game that already runs. */
  private async invite(name: string) {
    const { sim } = this;
    if (this.changing || !sim || this.party.session) return;
    this.party.name = name;
    await this.whileConnecting("Kuriamas kambarys…", async () => {
      const room = await this.party.openRoom();
      this.party.startHosting(sim, room);
      this.partyUI.showRoom({ code: room.code, isGuest: false });
      this.chatUI.setShared(true);
      this.showPause();
    });
  }
  private async joinRoom(name: string, code: string) {
    if (this.changing) return;
    this.warmAudio();
    this.party.name = name;
    await this.whileConnecting("Jungiamasi…", async () => {
      const session = await this.party.join(code);
      session.onEnd = () => this.hostLeft();
      await this.load(() => session.sim);
      if (!this.party.guest) throw new ConnectionError("Ryšys nutrūko.");
      this.partyUI.showRoom({ code: null, isGuest: true });
      this.begin();
    });
  }
  private async whileConnecting(message: string, connect: () => Promise<void>) {
    this.changing = true;
    this.partyUI.status(message);
    try {
      await connect();
    } catch (error) {
      this.party.leave();
      this.partyUI.status(
        error instanceof ConnectionError
          ? error.message
          : "Nepavyko sujungti: " + String(error),
      );
    } finally {
      this.changing = false;
    }
  }
  private hostLeft() {
    if (this.sim?.state.dead) return;
    this.menu();
    this.partyUI.status("Šeimininkas baigė žaidimą arba ryšys nutrūko.");
  }
  private begin() {
    if (!this.sim) return;
    if (!this.party.session)
      this.partyUI.showRoom({ code: null, isGuest: false });
    this.enter("playing");
    this.ui.showPlaying();
    this.chatUI.setShared(this.party.session !== null);
    this.save();
    void this.audio
      .start()
      .catch(() => this.sim?.emit("Garso mėginių nepavyko įkelti.", "info"));
    this.input.lock();
    this.sim.emit(
      this.sim.state.fuel > 0
        ? "Sėkmės miške."
        : "Iki nakties surink kuro ir užkurk laužą: {feed} prie laužavietės.",
    );
    this.hintAtSpear(this.sim);
    if (!isTableBuilt(this.sim.state))
      this.sim.emit(
        `Šalia laužo – stalo brėžinys. Mesk į jį malkas: spausk {interact}. Trūksta: ${TABLE_LOGS - this.sim.state.tableLogs}.`,
      );
    this.keepLandscape();
  }
  private hintAtSpear({ state, world }: Simulation) {
    if (state.player.spear) return;
    const { position } = starterChest(world);
    const side = headingLabel(angleTo({ x: 0, z: 0 }, position));
    const metres = Math.round(radius(position));
    this.sim?.emit(
      `Ietis guli skrynioje: ${metres} m nuo laužo, kryptis ${side}.`,
    );
  }
  private save() {
    if (!this.sim) return false;
    const state = this.sim.state;
    recordGame(localStorage, state.elapsed);
    // The world belongs to the host. A guest must not lose the own save to it.
    if (this.party.guest) return true;
    const ok = saveGame(localStorage, state);
    if (!ok) this.sim.emit("Nepavyko išsaugoti žaidimo.", "danger");
    return ok;
  }
  /** Behind the pause menu the forest looks like a small model. */
  private enter(mode: Mode) {
    this.mode = mode;
    this.view?.setMiniature(mode === "pause");
    this.redraw();
  }
  /** Shows a change while the game stands still. */
  private redraw() {
    requestAnimationFrame(() => {
      if (!this.isRunning && !this.changing) this.renderFrame(0);
    });
  }
  private changeQuality() {
    if (!this.view) return;
    this.view.cycleQuality();
    this.ui.quality(this.view.qualityName);
    this.redraw();
  }
  private freeControls() {
    this.chatUI.close();
    this.input.unlock();
    this.touch.release();
  }
  private keepLandscape() {
    if (this.touchMode.mustTurnDevice) this.pause();
  }
  private pause() {
    if (this.mode !== "playing") return;
    this.enter("pause");
    this.freeControls();
    this.showPause();
  }
  private showPause() {
    this.ui.showPause({
      isSaved: this.save(),
      isShared: this.party.session !== null,
      isGuest: this.party.guest !== null,
    });
  }
  private resume() {
    if (this.mode !== "pause") return;
    this.enter("playing");
    this.ui.showPlaying();
    this.input.lock();
    void this.audio.start().catch(() => {});
  }
  private menu() {
    if (this.mode === "playing" || this.mode === "pause") this.save();
    this.party.leave();
    this.enter("menu");
    this.freeControls();
    this.ui.showMenu(readRecord(localStorage), readSave(localStorage));
  }
  private death() {
    if (!this.sim) return;
    this.enter("dead");
    this.freeControls();
    if (!this.party.guest) deleteSave(localStorage);
    this.party.leave();
    const record = recordGame(localStorage, this.sim.state.elapsed);
    const { state } = this.sim;
    const days = Math.floor(state.elapsed / DAY_SECONDS);
    this.storyUI.showDeath(state, { days, record });
  }
  /** Greets every new morning, and tells once that help has come. */
  private followStory(sim: Simulation) {
    const before = this.known;
    this.known = this.newsOf(sim);
    if (sim.state.dead) return;
    if (this.known.isRescued && !before.isRescued) this.celebrate(sim);
    else if (sim.day > before.day) {
      this.storyUI.showDawn(sim);
      this.audio.play({ name: "chime", volume: 0.5 });
    }
  }
  private celebrate(sim: Simulation) {
    this.save();
    this.audio.play({ name: "chime", volume: 0.8 });
    if (this.mode !== "playing") return;
    this.enter("pause");
    this.freeControls();
    this.storyUI.showRescue(sim);
  }
  /** A crouching player stands up first and then jumps. */
  private jump() {
    const player = this.sim?.state.player;
    if (player?.condition !== "up") return;
    player.isCrouching = false;
    this.physics?.jump();
  }
  private crouch() {
    const player = this.sim?.state.player;
    if (player?.condition === "up") player.isCrouching = !player.isCrouching;
  }
  private switchCamera() {
    const player = this.sim?.state.player;
    if (!player) return;
    player.thirdPerson = !player.thirdPerson;
    if (!this.isRunning) this.renderFrame(0);
  }
  private slot(slot: Slot) {
    if (this.sim) this.sim.state.player.slot = slot;
  }
  private numberKey(place: number) {
    const recipe = RECIPE_KINDS[place - 1];
    if (this.craftingUI.isOpen && recipe) this.craft(recipe);
    else if (place <= LAST_SLOT) this.slot(place as Slot);
  }
  /** The start menu does not show the state of the sound, so nothing changes there. */
  private toggleSound() {
    if (this.mode !== "menu") this.ui.mute(this.audio.toggle());
  }
  private craft(kind: RecipeKind) {
    this.act("craft", kind);
  }
  private gesture(gesture: Gesture) {
    const { sim } = this;
    if (this.mode !== "playing" || !sim) return;
    const { guest } = this.party;
    if (guest) guest.act({ kind: "gesture", gesture });
    else perform(sim, { kind: "gesture", target: null, gesture });
  }
  private openChat() {
    if (this.party.session) this.chatUI.open();
    else this.sim?.emit("Rašyti gali, kai žaidi su draugais.");
  }
  private say(text: string) {
    const { guest } = this.party;
    if (guest) guest.say(text);
    else this.sim?.say(text);
  }
  private next() {
    const player = this.sim?.state.player;
    if (!player) return;
    if (player.slot === 4) this.turnKit(1);
    else if (player.inventory.length)
      this.select((player.selected + 1) % player.inventory.length);
  }
  private selectKit(kind: StructureKind) {
    const player = this.sim?.state.player;
    if (player?.kits[kind]) player.kit = kind;
  }
  /** Chooses the nearest finished kit in this direction: 1 forwards, -1 backwards. */
  private turnKit(step: number) {
    const player = this.sim?.state.player;
    if (!player) return;
    const { length } = STRUCTURE_KINDS;
    const start = STRUCTURE_KINDS.indexOf(player.kit) + length;
    const others = STRUCTURE_KINDS.map(
      (_, i) => STRUCTURE_KINDS[(start + step * (i + 1)) % length]!,
    );
    player.kit = others.find((kind) => player.kits[kind]) ?? player.kit;
  }
  /** The hand always shows a kit that the player has, so no key acts on a hidden one. */
  private keepOwnedKit({ state: { player } }: Simulation) {
    if (!player.kits[player.kit]) this.turnKit(1);
  }
  private drop() {
    const player = this.sim?.state.player;
    if (player?.slot === 4) this.act("drop", player.kit);
    else this.act("drop");
  }
  /** The table opens its recipes on this computer. Everything else is an action. */
  private interact() {
    const { sim } = this;
    if (this.mode !== "playing" || !sim) return;
    if (this.craftingUI.isOpen) this.craftingUI.close();
    else if (sim.target()?.kind === "table" && isTableBuilt(sim.state))
      this.craftingUI.open();
    else this.act("interact");
  }
  private select(index: number) {
    if (
      this.sim &&
      index >= 0 &&
      index < this.sim.state.player.inventory.length
    )
      this.sim.state.player.selected = index;
  }
  /** Guests ask the host. Everyone else changes the world directly. */
  private act(kind: Action["kind"], item?: RecipeKind) {
    const { sim } = this;
    if (this.mode !== "playing" || !sim) return;
    const needsTarget = ["interact", "attack", "dismantle"].includes(kind);
    const target = needsTarget ? sim.target() : null;
    const { guest } = this.party;
    if (!guest) {
      perform(sim, { kind, target, ...(item && { item }) });
      return;
    }
    guest.act({
      kind,
      ...(target && { target: refTo(target) }),
      ...(item && { item }),
    });
    if (kind === "attack") this.showOwnSwing(sim.state.player, target);
  }
  private attack() {
    const player = this.sim?.state.player;
    if (!player || player.condition !== "up" || player.attackCooldown > 0)
      return;
    this.act("attack");
  }
  /** One click builds one thing. Holding the button only repeats blows. */
  private click() {
    const player = this.sim?.state.player;
    if (player?.slot === 4) this.act("build", player.kit);
    else this.attack();
  }
  /** A guest sees the own swing at once and not after the answer of the host. */
  private showOwnSwing(player: Player, target: Target | null) {
    player.attackCooldown = ATTACK_COOLDOWN;
    if (!combatDamage(player)) return;
    this.react({
      kind: "swing",
      playerId: player.id,
      position: player.position,
      result: swingAt(target, player),
    });
  }
  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    const dt = this.run(now);
    if (!this.sim || !this.physics || !this.view || this.changing) return;
    this.fps = this.fps * 0.92 + (dt > 0 ? 1 / dt : 60) * 0.08;
    const isPlaying = this.mode === "playing";
    if (this.isRunning) this.renderFrame(dt);
    this.audio.update(this.sim, {
      isPlaying,
      speed: this.physics.isAirborne ? 0 : this.speed,
    });
    if (now >= this.nextUI) {
      this.nextUI = now + 100;
      this.ui.update(this.sim, this.fps, !!document.pointerLockElement);
      this.partyUI.update(this.sim.state);
      this.craftingUI.update(this.sim);
      this.kitUI.update(this.sim);
      this.storyUI.update(this.sim);
      if (this.touchMode.isActive)
        this.touch.update(this.sim, { isCrafting: this.craftingUI.isOpen });
    }
  };
  /** A shared game goes on while one of the players reads the pause menu. */
  private get isRunning() {
    return (
      this.mode === "playing" ||
      (this.mode === "pause" && this.party.session !== null)
    );
  }
  /** Moves the world to this moment. Returns the seconds since the last call. */
  private run(now: number) {
    const dt = this.previous
      ? Math.min(LONGEST_FRAME_SECONDS, (now - this.previous) / 1000)
      : 0;
    this.previous = now;
    // The host must hear from a guest whose forest is still loading.
    if (this.changing) this.party.guest?.update(dt);
    else if (this.sim && this.physics && this.isRunning)
      this.advance(this.sim, dt);
    return dt;
  }
  private advance(sim: Simulation, dt: number) {
    const { guest, host } = this.party;
    guest?.update(dt);
    this.hitStop = Math.max(0, this.hitStop - dt);
    if (!this.hitStop) this.accumulator += dt;
    for (
      let ticks = 0;
      this.accumulator >= TICK_SECONDS && ticks < MAX_TICKS_PER_FRAME;
      ticks++
    ) {
      this.tick(sim);
      this.accumulator -= TICK_SECONDS;
    }
    this.followPlacement(sim);
    this.keepOwnedKit(sim);
    const cues = guest ? guest.takeCues() : sim.takeCues();
    for (const cue of cues) this.react(cue);
    host?.relay(cues);
    host?.update(dt);
    this.sync += dt;
    if (this.sync > 0.35) {
      this.physics?.syncTrees();
      this.physics?.syncStructures();
      this.sync = 0;
    }
    if (sim.state.elapsed >= this.nextSave) {
      this.save();
      this.nextSave = sim.state.elapsed + 5;
    }
    if (sim.state.dead) this.death();
    this.followStory(sim);
  }
  private tick(sim: Simulation) {
    const { player } = sim.state;
    if (player.condition === "out") this.watchFriend(sim);
    else this.walk(sim, player.condition === "up");
    if (this.input.held && player.slot !== 4) this.attack();
    if (!this.party.guest) sim.step(TICK_SECONDS);
  }
  private walk(sim: Simulation, canWalk: boolean) {
    const direction =
      canWalk && this.mode === "playing"
        ? this.input.direction(sim.state.player.yaw)
        : { x: 0, z: 0 };
    const isMoving = Math.hypot(direction.x, direction.z) > 0;
    const pace = sim.paceMovement(
      isMoving && this.input.wantsSprint,
      TICK_SECONDS,
    );
    const step = pace * TICK_SECONDS;
    const before = sim.state.player.position;
    this.physics?.step(
      { x: direction.x * step, z: direction.z * step },
      TICK_SECONDS,
    );
    // Feet that push against a wall make no steps.
    const moved = distance(before, sim.state.player.position) / TICK_SECONDS;
    this.speed = isMoving ? Math.min(pace, moved) : 0;
  }
  /** A player who is out sees the forest over the shoulder of a friend. */
  private watchFriend(sim: Simulation) {
    this.speed = 0;
    const friend = watchedFriend(sim.state);
    if (friend) sim.move({ ...friend.position });
  }
  /** The rules can move the player, for example to the fire at dawn. */
  private followPlacement({ state }: Simulation) {
    const { placements, position } = state.player;
    if (placements === this.placements) return;
    this.placements = placements;
    this.physics?.teleport(
      position,
      heightAt(position.x, position.z, state.seed),
    );
  }
  private react(cue: Cue) {
    if (!this.sim) return;
    this.view?.react(cue);
    switch (cue.kind) {
      case "swing": {
        const { id, position } = this.sim.state.player;
        const gap = distance(cue.position, position);
        const isOwn = cue.playerId === id;
        this.audio.swing(cue.result, isOwn ? 1 : 1 - gap / SWING_AUDIBLE);
        break;
      }
      case "work":
        this.playWork(cue);
        break;
      case "fell":
        this.playFall(cue.position);
        break;
      case "throw":
        this.audio.play({
          name: "whoosh",
          volume: 0.7,
          rate: 1.15,
          position: cue.position,
        });
        break;
      case "gesture":
        break;
      default:
        this.reactToEnemy(cue, this.sim.state.player);
    }
  }
  private playWork({ work, position }: Extract<Cue, { kind: "work" }>) {
    const isSignal = work === "bell" || work === "radio";
    this.audio.play({
      name: work,
      volume: 0.8,
      position,
      reach: isSignal ? SIGNAL_REACH : WORK_REACH,
    });
  }
  private playFall(position: Vec2) {
    const shot = { position, reach: TREE_REACH };
    this.audio.play({ ...shot, name: "crack", volume: 0.9 });
    this.audio.play({ ...shot, name: "thud", volume: 1, delay: FALL_SECONDS });
  }
  private reactToEnemy(cue: EnemyCue, { id, position, yaw }: Player) {
    if (cue.kind === "playerHurt" && cue.playerId !== id) {
      this.audio.react({ ...cue, kind: "wound" });
      return;
    }
    this.audio.react(cue);
    // Time belongs to everybody in a shared game, so nobody may stop it.
    if (!this.party.session)
      this.hitStop = Math.max(this.hitStop, HIT_STOP_SECONDS[cue.kind] ?? 0);
    if (cue.kind === "playerHurt")
      this.ui.showHurt(cue.damage, screenBearing(position, cue.position, yaw));
  }
  private renderFrame(dt: number) {
    if (!this.view || !this.sim || !this.physics) return;
    const { player, seed } = this.sim.state;
    const { x, z } = player.position;
    const groundY =
      player.condition === "out" ? heightAt(x, z, seed) : this.physics.groundY;
    const { isAirborne } = this.physics;
    this.view.render({ dt, groundY, speed: this.speed, isAirborne });
  }
  // Test-only instrumentation: game rules and real keyboard controls remain the same.
  /** The live world, so that a test can prepare a situation. */
  testSim() {
    return this.sim;
  }
  testToolPose() {
    return this.view?.toolPose();
  }
  testAnimalMotion() {
    return this.view?.animalMotion();
  }
  testRenderStats() {
    return this.view?.stats();
  }
  testLootKinds() {
    return this.view?.lootKinds() ?? [];
  }
  testState() {
    return this.sim ? structuredClone(this.sim.state) : null;
  }
  testTarget(kind: "tree" | "resource" | "chest" | "fire"): Target | null {
    const sim = this.sim;
    if (!sim) return null;
    if (kind === "fire") return { kind: "fire" };
    if (kind === "tree") {
      const tree = sim.world.trees.find((t) => sim.treeAlive(t));
      return tree ? { kind: "tree", tree } : null;
    }
    if (kind === "resource") {
      const resource =
        sim.activeResources.find((r) => r.id.startsWith("D")) ||
        sim.activeResources[0];
      return resource ? { kind: "resource", resource } : null;
    }
    const chest = sim.world.chests[0];
    return chest ? { kind: "chest", chest } : null;
  }
  testPose(position: { x: number; z: number }, yaw: number, altitude = 0) {
    if (!this.sim || !this.physics) return;
    this.physics.teleport(
      position,
      heightAt(position.x, position.z, this.sim.state.seed) + altitude,
    );
    this.sim.state.player.yaw = yaw;
  }
  testAim(target: Target) {
    const sim = this.sim,
      physics = this.physics;
    if (!sim || !physics) return;
    const position =
      target.kind === "tree"
        ? target.tree.position
        : target.kind === "resource"
          ? target.resource.position
          : target.kind === "chest"
            ? target.chest.position
            : target.kind === "enemy"
              ? target.enemy.position
              : { x: 0, z: 0 };
    const p = { x: position.x, z: position.z + 2.3 };
    physics.teleport(p, heightAt(p.x, p.z, sim.state.seed));
    sim.state.player.yaw = angleTo(p, position);
  }
  testTick(seconds: number) {
    if (!this.sim) return;
    this.sim.step(seconds);
  }
}
