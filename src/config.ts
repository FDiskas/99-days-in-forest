/**
 * Every number that balances the game. Change a value here and restart the game.
 * Seconds, metres and metres per second are the units, unless a name says otherwise.
 * Lists hold one value for each level: [level 1, level 2, level 3].
 *
 * A change of the day length is safe: old saves keep their day number and hour.
 */
export const CONFIG = {
  /**
   * The player chooses one of these in the menu. An ordinary wild human comes in
   * place of every missing kind. The chief always leads the last wave of the siege.
   */
  difficulties: {
    easy: { missing: ["thrower", "brute", "chief"], hasStamina: false },
    medium: { missing: ["brute", "chief"], hasStamina: true },
    hard: { missing: [], hasStamina: true },
  },
  day: {
    daylightSeconds: 180,
    nightSeconds: 120,
  },
  player: {
    maxHp: 100,
    walkSpeed: 4.4,
    runSpeed: 7.4,
    climbSpeed: 2.4,
    crouchSpeed: 2.1,
    /** Height of a jump. Fences must stay too high for a jump from the table. */
    jumpHeight: 0.9,
    maxStamina: 100,
    sprintCostPerSecond: 12.5,
    staminaRegenPerSecond: 9,
    /** After total exhaustion the player must recover this much before the next sprint. */
    sprintRecoveryStamina: 30,
    bagCapacity: [5, 10, 15],
  },
  /** A player without health lies down. Friends can help for some time. */
  recovery: {
    downSeconds: 60,
    reviveSeconds: 3,
    reviveReach: 2.8,
    revivedHp: 35,
    /** Health of a player who comes back at dawn. */
    returnHp: 60,
  },
  weapons: {
    attackCooldownSeconds: 0.5,
    axeReach: 3.1,
    spearReach: 5,
    axeDamage: [6, 9, 14],
    spearDamage: [10, 16, 24],
    /** A throwing spear breaks when it hits. Otherwise it can be picked up again. */
    javelinDamage: 30,
    javelinSpeed: 22,
    maxJavelins: 9,
    /** Damage of the axe to a tree. */
    axeChopping: [3, 5, 9],
  },
  fire: {
    fuelSeconds: { log: 60, coal: 120, gas: 300, seed: 20 },
    maxFuelDays: 3,
    healingPerSecond: 0.35,
    /** Animals keep this far from the ring of embers, unless somebody stands outside it. */
    animalGap: 20,
  },
  /**
   * At night everybody outside the ring of the campfire freezes. In a storm by day
   * people freeze only while the campfire is out.
   */
  cold: {
    damagePerSecond: 0.4,
    /** A warm coat lets only this share of the cold through. */
    coatShare: 0.5,
  },
  /**
   * The seed of the forest makes some nights special. Everybody hears about them
   * one day before. Nights of big raids are never special.
   */
  specialNights: {
    firstDay: 4,
    /** Raids take one night of five, so about one night of seven is special. */
    chance: 0.18,
    /** The cold of a frosty night is this many times stronger. */
    frostCold: 2,
    /** In a foggy night everybody sees only this share of the usual distance. */
    fogSight: 0.5,
    /** Under a blood moon the pause between two packs is shorter by this share. */
    bloodMoonPause: 0.5,
    bloodMoonPelts: 2,
  },
  /** The seed of the forest decides on which days a storm comes, and when. */
  storms: {
    firstDay: 2,
    chancePerDay: 0.4,
    /** [shortest, longest] */
    seconds: [50, 90],
    /** A storm needs this time to rise and the same time to calm down. */
    riseSeconds: 10,
    /** At full strength the campfire burns its fuel this many times faster. */
    fuelBurnRate: 3,
  },
  trees: {
    /** A tree needs an axe of its own level or a better one. */
    hp: [45, 90, 135],
    logs: [3, 4, 5],
    /** Planted trees always have level 1. */
    plantGrowthDays: 3,
    /** A seed goes into the ground this far in front of the player. */
    plantDistance: 2.4,
  },
  crafting: {
    /** Logs that turn the blueprint next to the fire into the table and the saw. */
    tableLogs: 15,
    planksPerLog: 2,
    recipes: {
      fence: { planks: 12, coal: 0 },
      torch: { planks: 2, coal: 1 },
      tower: { planks: 24, coal: 0 },
      gate: { planks: 16, coal: 0 },
      trap: { planks: 4, bone: 2 },
      bell: { planks: 8, part: 1 },
      coat: { planks: 0, pelt: 4 },
      javelins: { planks: 2, bone: 1 },
      /** The first bag has 5 places, so no recipe may need more things than that. */
      armor: { planks: 0, pelt: 4, bone: 1 },
      pouch: { planks: 0, pelt: 4 },
      boots: { planks: 0, pelt: 3 },
    },
    /** So many throwing spears come from one recipe. */
    javelinsPerCraft: 3,
  },
  /** Things from pelts. Each player needs only one of each kind. */
  garments: {
    /** Armor lets this share of bites, blows and stones through. It does not warm. */
    armorShare: 0.75,
    /** Enemies see and smell a player in soft boots only from this share of the distance. */
    bootsNoticeShare: 0.75,
    /** The pouch adds these places to a bag of any level. */
    pouchPlaces: 3,
  },
  structures: {
    fenceLength: 3,
    fenceHeight: 2.6,
    /** A gate opens for a player who is this close, and closes behind the last one. */
    gateOpenDistance: 2.6,
    towerHeight: 4,
    torchLightRadius: 13,
    trapDamage: 34,
    /** A trap is worn out after this many bites. */
    trapBites: 5,
    trapReach: 0.75,
    /** A bell rings when enemies who hunt come this close to it. */
    bellReach: 30,
    bellPauseSeconds: 25,
  },
  senses: {
    predatorSmell: 80,
    /** Steps and growls of enemies are heard up to this distance. */
    hearing: 24,
    dayVisibility: 170,
    nightVisibility: 46,
    enemySightByDay: 40,
    enemySightAtNight: 22,
    /** Enemies see and smell a crouching player only from this share of the distance. */
    crouchNoticeShare: 0.5,
  },
  /**
   * reach: largest distance at which a blow still lands.
   * standoff: fighters keep this far from the player, so that their heads stay in view.
   * lungeSpeed: forward speed during the wind-up.
   * turnSpeed: radians per second. Animals only run in the direction that they face.
   */
  enemies: {
    wolf: {
      levels: [
        { hp: 34, damage: 12 },
        { hp: 48, damage: 16 },
        { hp: 66, damage: 20 },
      ],
      fieldOfView: 2.2,
      reach: 2.9,
      standoff: 2.05,
      chargeSpeed: 8.6,
      trackSpeed: 4.1,
      windupSeconds: 0.5,
      lungeSpeed: 2.4,
      turnSpeed: 5.5,
      recoverSeconds: 1.4,
      canBeInterrupted: true,
    },
    alpha: {
      levels: [
        { hp: 50, damage: 16 },
        { hp: 70, damage: 20 },
        { hp: 95, damage: 25 },
      ],
      fieldOfView: 2.45,
      reach: 3.1,
      standoff: 2.3,
      chargeSpeed: 9,
      trackSpeed: 4.3,
      windupSeconds: 0.5,
      lungeSpeed: 2.8,
      turnSpeed: 5.5,
      recoverSeconds: 1.2,
      canBeInterrupted: true,
    },
    bear: {
      levels: [{ hp: 130, damage: 36 }],
      fieldOfView: 1.55,
      reach: 4.2,
      standoff: 3.1,
      chargeSpeed: 7.8,
      trackSpeed: 3.3,
      windupSeconds: 1.2,
      lungeSpeed: 0.4,
      turnSpeed: 3.2,
      recoverSeconds: 1.7,
      canBeInterrupted: false,
    },
    human: {
      levels: [
        { hp: 44, damage: 11 },
        { hp: 60, damage: 13 },
        { hp: 66, damage: 14 },
      ],
      fieldOfView: 2.05,
      reach: 2.5,
      standoff: 1.55,
      chargeSpeed: 5.9,
      trackSpeed: 3.6,
      windupSeconds: 0.6,
      lungeSpeed: 1.4,
      turnSpeed: 12,
      recoverSeconds: 1.4,
      canBeInterrupted: true,
    },
    /** Throws stones, also over fences. The reach is the reach of the stones. */
    thrower: {
      levels: [
        { hp: 32, damage: 9 },
        { hp: 42, damage: 11 },
        { hp: 50, damage: 13 },
      ],
      fieldOfView: 2.2,
      reach: 15,
      standoff: 1.55,
      chargeSpeed: 5.4,
      trackSpeed: 3.6,
      windupSeconds: 0.9,
      lungeSpeed: 0,
      turnSpeed: 12,
      recoverSeconds: 2.4,
      canBeInterrupted: true,
    },
    brute: {
      levels: [
        { hp: 130, damage: 26 },
        { hp: 150, damage: 28 },
        { hp: 180, damage: 32 },
      ],
      fieldOfView: 1.9,
      reach: 3.1,
      standoff: 1.9,
      chargeSpeed: 4.7,
      trackSpeed: 3.2,
      windupSeconds: 1.1,
      lungeSpeed: 1.2,
      turnSpeed: 9,
      recoverSeconds: 2,
      canBeInterrupted: false,
    },
    chief: {
      levels: [
        { hp: 170, damage: 20 },
        { hp: 200, damage: 22 },
        { hp: 240, damage: 25 },
      ],
      fieldOfView: 2.4,
      reach: 2.9,
      standoff: 1.75,
      chargeSpeed: 6.1,
      trackSpeed: 3.6,
      windupSeconds: 0.75,
      lungeSpeed: 1.6,
      turnSpeed: 12,
      recoverSeconds: 1.5,
      canBeInterrupted: false,
    },
  },
  /** Wolves and bears have this share of their health and damage on day 1, and all of it from the last day on. */
  predatorGrowth: {
    firstDayShare: 0.5,
    fullStrengthDay: 20,
  },
  thrower: {
    /** Closer players make a thrower step back. */
    retreatDistance: 6,
    stoneSpeed: 13,
    /** Over a fence the stone flies slower and higher. */
    lobSpeed: 8.5,
  },
  chief: {
    /** Raiders this close to their chief rest only this share of the usual time. */
    commandReach: 14,
    recoverShare: 0.6,
  },
  /** What a killed enemy leaves on the ground. It is gone after one day. */
  enemyLoot: {
    wolf: { pelt: 1 },
    alpha: { pelt: 1, bone: 1 },
    bear: { pelt: 2, bone: 1 },
    human: { bone: 1 },
    thrower: { bone: 1 },
    brute: { bone: 1, part: 1 },
    chief: { bone: 2, part: 1 },
  },
  /** Speed of a wild human on the ladder of a tower. */
  enemyClimbSpeed: 1.5,
  /** Only this many enemies strike one player at once. The others circle and wait. */
  maxSimultaneousAttackers: 3,
  /** Wild humans who come to the fire at night. */
  raids: {
    intervalDays: 5,
    firstSize: 2,
    daysPerExtraRaider: 20,
    maxSize: 6,
    /** Every friend raises the size of a raid by this share. */
    sharePerFriend: 0.5,
    maxSharedSize: 12,
    /** Single scouts come on the other nights, from this day on. */
    firstScoutDay: 3,
    secondScoutDay: 35,
    /** From these days on raids bring new kinds of people. */
    firstThrowerDay: 10,
    firstBruteDay: 25,
    firstChiefDay: 50,
  },
  /** The way out of the forest: a radio, a call for help and one last night. */
  finale: {
    radioParts: 4,
    /** Before this day nobody hears the radio. The siege comes one day after the call. */
    firstCallDay: 30,
    /** The siege comes on this night, also when nobody has called. */
    lastDay: 99,
    /** Seconds of the night at which the waves come, and how many people each brings. */
    waveSeconds: [2, 38, 72],
    waveSizes: [3, 4, 5],
    daysPerExtraRaider: 45,
  },
  /** Animals never appear closer than this to any player. */
  predatorSpawnDistance: 150,
  /** Wolf packs that look for the player. */
  hunts: {
    /** Pause between two packs: [shortest, longest]. */
    pauseByDay: [110, 180],
    pauseAtNight: [38, 62],
    maxHunters: 7,
    maxPackSize: 4,
    daysPerExtraWolf: 6,
    huntersPerFriend: 2,
    maxSharedPackSize: 6,
  },
} as const;
