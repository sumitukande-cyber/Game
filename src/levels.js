/**
 * 20-Level Five-Act Off-Road Survival & Challenge Campaign for Kashmir Rally.
 * Pure data + progression/formatting helpers (zero Three.js dependencies — unit-tested with node:test).
 *
 * Uses two open-world maps:
 *   - Levels  1–10 : Himalayan Valley (Acts I–III, Sector Saves ON)
 *   - Levels 11–20 : Dense Forest     (Act IV Sector Saves ON, Act V Hardcore No-Save Protocol)
 *
 * Every stage defines:
 *   - Clear Goal (`goalText`): exact checkpoints + objective to win
 *   - Strict Fail Rule (`failRule`): instant Game Over triggers (Time Out, Wreck 100%, Deep Water Flood,
 *     Hull Limit Cap, Min-Speed Bomb Stall, False Decoy Trap, Falling Boulder Hit, Storm Catch, Zero-Rescue)
 */

export const MAPS = {
  valley: {
    id: 'valley',
    name: 'Himalayan Valley',
    shortName: 'Valley',
    levelRange: '1–10',
    unlockAfter: 0,
  },
  forest: {
    id: 'forest',
    name: 'Dense Forest',
    shortName: 'Dense Forest',
    levelRange: '11–20',
    unlockAfter: 10,
  },
};

export const ACTS = [
  { id: 1, title: 'Act I · Valley Trials', map: 'valley', levels: [1, 3], hardcore: false },
  { id: 2, title: 'Act II · Speed & Survival', map: 'valley', levels: [4, 6], hardcore: false },
  { id: 3, title: 'Act III · Extreme Canyon', map: 'valley', levels: [7, 10], hardcore: false },
  { id: 4, title: 'Act IV · Jungle Gauntlet', map: 'forest', levels: [11, 14], hardcore: false },
  { id: 5, title: 'Act V · Hardcore Protocol', map: 'forest', levels: [15, 20], hardcore: true },
];

export const LEVEL_TIERS = {
  SIMPLE: { label: 'SIMPLE', color: '#35d07f' },
  EASY: { label: 'EASY', color: '#4ad66d' },
  MEDIUM: { label: 'MEDIUM', color: '#f2b92e' },
  HARD: { label: 'HARD', color: '#f07b2d' },
  HARDER: { label: 'HARDER', color: '#ea580c' },
  EXTREME: { label: 'EXTREME', color: '#e03e2d' },
};

export const LEVELS = [
  // ── ACT I: VALLEY TRIALS (Valley, Lv 1–3, Sector Saves ON) ──
  {
    id: 1,
    act: 1,
    map: 'valley',
    name: 'Valley Sprint',
    tier: 'SIMPLE',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 48,
    courseStyle: 'Time Trial · Reach 7 Checkpoints',
    goalText: 'Reach all 7 checkpoints before 0:55 runs out.',
    failRule: 'GAME OVER if timer hits 0:00, hull hits 100%, or you flood in deep water.',
    twistBadge: 'TIME ATTACK',
    twistTitle: 'Tight 0:55 Sprint + Turbo Boost',
    openingClue: 'GOAL: Hit all 7 checkpoints in 0:55! Grab green +5s crystals and speed rings to beat the clock.',
    nextTeaser: 'Next Stage: Low-gravity jumps — collect +6s crystals or the clock runs out!',
    gripScale: 1.00,
    mudDrag: 1.00,
    hazardLevel: 1,
    spawn: { x: 0, z: 128, h: 0 },
    timeLimit: 55, // 0:55
    bounty: 550,
    mission: { name: 'Sprint Finisher', desc: 'Max 60% damage · beat 0:55', maxDamagePct: 60, strictFail: true },
    damageMult: 0.85,
    fogScale: 1.08,
    sunTint: 0xffd59c,
    checkpoints: [
      { x: 4, z: 78, label: 'Village Exit' },
      { x: 6, z: 30, label: 'River Ford' },
      { x: 10, z: -28, label: 'Valley Meadow' },
      { x: 18, z: -88, label: 'North Basin' },
      { x: 88, z: -112, label: 'Blue Lake Shore' },
      { x: 158, z: -74, label: 'Lake Turnoff' },
      { x: 182, z: 12, label: 'East Relay Finish' },
    ],
    events: [
      {
        atCp: 2,
        type: 'turboSurge',
        accent: 'cyan',
        banner: 'TURBO ZONE UNLOCKED!',
        clue: 'Full throttle! Hit the glowing blue rings for top-speed bursts.',
        params: { speedBoostMult: 1.18, durationSec: 999 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 5, z: 54, bonusSec: 5 },
        { x: 14, z: -58, bonusSec: 5 },
        { x: 52, z: -102, bonusSec: 5 },
        { x: 124, z: -94, bonusSec: 5 },
        { x: 170, z: -30, bonusSec: 5 },
      ],
      speedRings: [
        { x: 12, z: -10, radius: 5.8, boost: 1.32 },
        { x: 172, z: -18, radius: 5.8, boost: 1.32 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 2,
    act: 1,
    map: 'valley',
    name: 'Crystal Time Relay',
    tier: 'SIMPLE',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 56,
    courseStyle: 'Time Relay · Grab +6s Green Crystals',
    goalText: 'Cross 8 checkpoints starting with only 0:56 on the clock.',
    failRule: 'GAME OVER if the tight timer expires or you flood in the lake.',
    twistBadge: 'LOW GRAVITY',
    twistTitle: 'Low-Gravity Jumps + Crystal Clock',
    openingClue: 'GOAL: Beat 8 checkpoints on a 0:56 clock! Collect green +6s crystals along jumps to survive.',
    nextTeaser: 'Next Stage: Purple decoy pillars — touch a fake gate and lose instantly!',
    gripScale: 0.96,
    mudDrag: 1.04,
    hazardLevel: 2,
    spawn: { x: 0, z: 128, h: 0 },
    timeLimit: 56, // 0:56 — tight without crystals!
    bounty: 700,
    mission: { name: 'Crystal Relay', desc: 'Collect >= 2 Time Crystals', minCrystals: 2 },
    damageMult: 0.92,
    fogScale: 1.05,
    sunTint: 0xffce8f,
    checkpoints: [
      { x: 4, z: 78, label: 'Lower Trail' },
      { x: 6, z: 30, label: 'River Ford' },
      { x: 72, z: 122, label: 'East Approach' },
      { x: 148, z: 86, label: 'East Junction' },
      { x: 182, z: 12, label: 'East Bank' },
      { x: 158, z: -74, label: 'Lake Turnoff' },
      { x: 88, z: -112, label: 'Blue Lake' },
      { x: 0, z: -138, label: 'North Saddle' },
    ],
    events: [
      {
        atCp: 2,
        type: 'gravity',
        accent: 'cyan',
        banner: 'LOW GRAVITY ACTIVE · 0.55×',
        clue: 'Low gravity! Launch straight over ramps and collect +6s green crystals.',
        params: { gravityScale: 0.55, airTimeScale: 1.0 },
      },
      {
        atCp: 6,
        type: 'turboSurge',
        accent: 'emerald',
        banner: 'FINAL RIDGE SPRINT',
        clue: 'Use speed rings along the lake shore to reach North Saddle in time!',
        params: { speedBoostMult: 1.22, gravityScale: 0.60 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 38, z: 74, bonusSec: 6 },
        { x: 166, z: 48, bonusSec: 6 },
        { x: 170, z: -32, bonusSec: 6 },
        { x: 120, z: -96, bonusSec: 6 },
        { x: 44, z: -124, bonusSec: 6 },
      ],
      speedRings: [
        { x: 112, z: 102, radius: 6.0, boost: 1.34 },
        { x: 172, z: -30, radius: 6.0, boost: 1.34 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 3,
    act: 1,
    map: 'valley',
    name: 'Trap Compass',
    tier: 'EASY',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 58,
    courseStyle: 'Avoid Purple Decoys · Follow Compass',
    goalText: 'Follow the top Yellow Compass through 9 real checkpoints.',
    failRule: 'INSTANT GAME OVER if you touch ANY Purple Decoy Pillar or time hits 0:00!',
    twistBadge: 'DECOY TRAPS',
    twistTitle: 'Purple Decoy Traps (Instant Fail)',
    openingClue: 'GOAL: Reach 9 gates in 1:04! NEVER hit Purple Decoy Pillars — follow the top Yellow Compass.',
    nextTeaser: 'Next Stage: Hit the Green Warp Portal to jump across the canyon!',
    gripScale: 0.94,
    mudDrag: 1.07,
    hazardLevel: 3,
    spawn: { x: 148, z: 86, h: Math.PI * 0.12 },
    timeLimit: 64, // 1:04
    bounty: 850,
    mission: { name: 'No Decoy Hits', desc: 'Touch 0 Purple Decoys', maxDecoyHits: 0, strictFail: true },
    damageMult: 1.00,
    fogScale: 1.00,
    sunTint: 0xffc882,
    checkpoints: [
      { x: 182, z: 12, label: 'Valley East' },
      { x: 158, z: -74, label: 'Lake Turnoff' },
      { x: 88, z: -112, label: 'Blue Lake Shore' },
      { x: 0, z: -138, label: 'North Saddle' },
      { x: 18, z: -88, label: 'Basin Gate' },
      { x: 10, z: -28, label: 'Meadow Straight' },
      { x: 6, z: 30, label: 'River Ford' },
      { x: 4, z: 78, label: 'Village Road' },
      { x: 0, z: 128, label: 'Village Finish' },
    ],
    events: [
      {
        atCp: 2,
        type: 'mirage',
        accent: 'violet',
        banner: 'DECOY TRAPS ARMED — WATCH COMPASS!',
        clue: 'Purple pillars are traps! Touching one ends the race immediately.',
        params: { mirageActive: true },
      },
      {
        atCp: 6,
        type: 'gravity',
        accent: 'cyan',
        banner: 'FINAL DASH · LOW GRAVITY',
        clue: 'Keep avoiding purple traps all the way back to Village Square!',
        params: { gravityScale: 0.65 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 170, z: -30, bonusSec: 5 },
        { x: 48, z: -124, bonusSec: 5 },
        { x: 14, z: -56, bonusSec: 5 },
        { x: 8, z: 4, bonusSec: 5 },
        { x: 2, z: 104, bonusSec: 5 },
      ],
      speedRings: [
        { x: 126, z: -92, radius: 6.0, boost: 1.32 },
        { x: 8, z: 2, radius: 6.0, boost: 1.30 },
      ],
      portals: [],
      mirages: [
        { x: 28, z: -126, forCp: 3 },
        { x: 46, z: -72, forCp: 4 },
        { x: -24, z: -18, forCp: 5 },
        { x: 34, z: 34, forCp: 6 },
        { x: -28, z: 86, forCp: 7 },
      ],
      skyBoulderZones: [],
      stormWall: null,
    },
  },

  // ── ACT II: SPEED & SURVIVAL (Valley, Lv 4–6, Sector Saves ON) ──
  {
    id: 4,
    act: 2,
    map: 'valley',
    name: 'Portal Shortcut',
    tier: 'EASY',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 65,
    courseStyle: 'Green Warp Portal · Tight 1:12 Clock',
    goalText: 'Drive into the Green Warp Portal at East Hamlet to clear 10 gates.',
    failRule: 'GAME OVER if 1:12 expires or hull exceeds 50% damage.',
    twistBadge: 'WARP PORTAL',
    twistTitle: 'Green Warp Shortcut + 50% Hull Cap',
    openingClue: 'GOAL: Clear 10 gates in 1:12! Hit the East Green Portal to warp straight across the valley.',
    nextTeaser: 'Next Stage: BOMB RUN — never drop below 45 km/h or you explode!',
    gripScale: 0.92,
    mudDrag: 1.10,
    hazardLevel: 4,
    spawn: { x: 0, z: 128, h: Math.PI * 0.56 },
    timeLimit: 72, // 1:12
    bounty: 1050,
    mission: { name: 'Portal Hull', desc: 'Max 50% damage · beat 1:12', maxDamagePct: 50, strictFail: true },
    damageMult: 1.08,
    fogScale: 0.96,
    sunTint: 0xffbd75,
    checkpoints: [
      { x: 44, z: 146, label: 'Terrace Gate' },
      { x: 102, z: 166, label: 'Mustard Ridge' },
      { x: 198, z: 136, label: 'Hamlet Bend' },
      { x: 232, z: 72, label: 'Portal Launch' },
      { x: 0, z: -138, label: 'North Saddle Exit' },
      { x: 18, z: -88, label: 'Basin Gate' },
      { x: 10, z: -28, label: 'Meadow Straight' },
      { x: 6, z: 30, label: 'River Ford' },
      { x: 72, z: 122, label: 'East Return' },
      { x: 148, z: 86, label: 'Ring Finish' },
    ],
    events: [
      {
        atCp: 2,
        type: 'portalOpen',
        accent: 'emerald',
        banner: 'GREEN WARP PORTAL OPEN!',
        clue: 'Drive straight through the spinning Green Portal near East Hamlet!',
        params: { speedBoostMult: 1.24 },
      },
      {
        atCp: 5,
        type: 'turboSurge',
        accent: 'cyan',
        banner: 'WARP EXIT HYPER BOOST!',
        clue: 'Keep damage under 50% while sprinting down the meadow!',
        params: { speedBoostMult: 1.32, gravityScale: 0.72 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 72, z: 156, bonusSec: 5 },
        { x: 150, z: 152, bonusSec: 5 },
        { x: 12, z: -112, bonusSec: 5 },
        { x: 14, z: -56, bonusSec: 5 },
        { x: 42, z: 78, bonusSec: 5 },
        { x: 112, z: 104, bonusSec: 5 },
      ],
      speedRings: [
        { x: 162, z: 150, radius: 6.2, boost: 1.35 },
        { x: 10, z: -60, radius: 6.2, boost: 1.38 },
        { x: 104, z: 108, radius: 6.0, boost: 1.35 },
      ],
      portals: [
        { x: 226, z: 62, toX: 0, toZ: -124, toHeading: Math.PI, radius: 7.5, boostExit: 18, label: 'WARP TO NORTH SADDLE' },
      ],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 5,
    act: 2,
    map: 'valley',
    name: 'Bomb Run: 45 km/h',
    tier: 'MEDIUM',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 74,
    courseStyle: 'Minimum Speed · Stay Above 45 km/h',
    goalText: 'Clear 11 forest-loop checkpoints while holding speed >= 45 km/h.',
    failRule: 'GAME OVER if speed drops below 45 km/h for 3.0s once armed!',
    twistBadge: 'MIN 45 KM/H',
    twistTitle: 'Speed Bomb: Never Drop Under 45 km/h',
    openingClue: 'GOAL: Accelerate above 45 km/h! After 6s, dropping below 45 km/h for 3s triggers GAME OVER.',
    nextTeaser: 'Next Stage: Frozen ice trail + falling sky boulders (Max 35% Hull)!',
    gripScale: 0.90,
    mudDrag: 1.13,
    hazardLevel: 5,
    spawn: { x: 0, z: 128, h: -Math.PI * 0.48 },
    timeLimit: 80, // 1:20
    bounty: 1250,
    mission: { name: 'Speed Bomb 45', desc: 'Stay >= 45 km/h (3s fail)', minSpeedKmh: 45, minSpeedHoldSec: 3.0, maxDamagePct: 45, strictFail: true },
    damageMult: 1.16,
    fogScale: 0.91,
    sunTint: 0xf4ae6c,
    checkpoints: [
      { x: -86, z: 124, label: 'Forest Gate' },
      { x: -134, z: 178, label: 'Pine Bend' },
      { x: -144, z: 242, label: 'Deep Jungle' },
      { x: -206, z: 206, label: 'Moss Hollow' },
      { x: -224, z: 128, label: 'Log Outpost' },
      { x: -152, z: 74, label: 'West Junction' },
      { x: -86, z: 124, label: 'Trail Return' },
      { x: 0, z: 128, label: 'Village Square' },
      { x: 6, z: 30, label: 'River Ford' },
      { x: 10, z: -28, label: 'Meadow Straight' },
      { x: 18, z: -88, label: 'Signal Finish' },
    ],
    events: [
      {
        atCp: 1,
        type: 'speedFloor',
        accent: 'red',
        banner: 'SPEED BOMB ARMED · MIN 45 KM/H!',
        clue: 'Stay above 45 km/h around corners! Crashing into trees will stall and fail the run.',
        params: { speedFloorKmh: 45, stallFailSec: 3.0, slowClockRate: 1.6, speedBoostMult: 1.16 },
      },
      {
        atCp: 6,
        type: 'scramble',
        accent: 'violet',
        banner: 'STEER JAM PULSE + 48 KM/H!',
        clue: 'Watch the warning! Steering flips for 3.5s periodically — stay above 48 km/h!',
        params: { scrambleIntervalSec: 12, scrambleWarnSec: 2.8, scrambleActiveSec: 3.5, speedFloorKmh: 48, stallFailSec: 3.0, speedBoostMult: 1.24 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -110, z: 150, bonusSec: 5 },
        { x: -176, z: 224, bonusSec: 5 },
        { x: -190, z: 100, bonusSec: 5 },
        { x: -42, z: 126, bonusSec: 5 },
        { x: 8, z: 2, bonusSec: 5 },
        { x: 14, z: -58, bonusSec: 5 },
      ],
      speedRings: [
        { x: -46, z: 126, radius: 6.0, boost: 1.32 },
        { x: 12, z: -48, radius: 6.0, boost: 1.35 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 6,
    act: 2,
    map: 'valley',
    name: 'Fragile Avalanche',
    tier: 'MEDIUM',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 78,
    courseStyle: 'Ice + Sky Boulders · Max 35% Damage',
    goalText: 'Navigate 12 icy mountain gates without exceeding 35% damage.',
    failRule: 'GAME OVER if Damage > 35%, struck by a Falling Boulder, or 1:24 expires!',
    twistBadge: 'ICE + ROCKFALL',
    twistTitle: 'Frozen Road + Falling Sky Boulders',
    openingClue: 'GOAL: Cross 12 icy gates with <= 35% damage! Dodge red rockfall target circles on the snow.',
    nextTeaser: 'Next Stage: Midnight Eclipse — race 13 checkpoints on headlights!',
    gripScale: 0.88,
    mudDrag: 1.17,
    hazardLevel: 6,
    spawn: { x: 182, z: 12, h: -Math.PI * 0.14 },
    timeLimit: 84, // 1:24
    bounty: 1450,
    mission: { name: 'Rockfall Dodger', desc: 'Max 35% Dmg · 0 Boulder hits', maxDamagePct: 35, maxBoulderHits: 0, strictFail: true },
    damageMult: 1.24,
    fogScale: 0.88,
    sunTint: 0xd8ebff,
    checkpoints: [
      { x: 158, z: -74, label: 'Boulder Mouth' },
      { x: 194, z: -124, label: 'Rock Garden' },
      { x: 186, z: -184, label: 'Slate Switchback' },
      { x: 132, z: -248, label: 'Temple Approach' },
      { x: 72, z: -238, label: 'High Crest' },
      { x: 18, z: -196, label: 'Snow Descent' },
      { x: 0, z: -138, label: 'North Saddle' },
      { x: 88, z: -112, label: 'Frozen Lake' },
      { x: 158, z: -74, label: 'East Return' },
      { x: 182, z: 12, label: 'Ice Bank' },
      { x: 148, z: 86, label: 'East Junction' },
      { x: 72, z: 122, label: 'Terrace Finish' },
    ],
    events: [
      {
        atCp: 1,
        type: 'iceFreeze',
        accent: 'cyan',
        banner: 'ICE GRIP + SKY ROCKFALL!',
        clue: 'Trail is frozen! Feather your steering and avoid red ground target rings.',
        params: { gripOverride: 0.60, boulderRateSec: 2.9 },
      },
      {
        atCp: 6,
        type: 'turboSurge',
        accent: 'amber',
        banner: 'AVALANCHE SPRINT!',
        clue: 'Rockfall rate increased! Keep speed high through the boost rings.',
        params: { speedBoostMult: 1.26, boulderRateSec: 2.1 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 176, z: -98, bonusSec: 5 },
        { x: 160, z: -216, bonusSec: 5 },
        { x: 44, z: -216, bonusSec: 5 },
        { x: 44, z: -124, bonusSec: 5 },
        { x: 170, z: -30, bonusSec: 5 },
        { x: 112, z: 104, bonusSec: 5 },
      ],
      speedRings: [
        { x: 170, z: -30, radius: 6.2, boost: 1.35 },
        { x: 110, z: 104, radius: 6.0, boost: 1.35 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [
        { x: 176, z: -110, radius: 36 },
        { x: 164, z: -206, radius: 38 },
        { x: 48, z: -214, radius: 34 },
        { x: 158, z: -24, radius: 34 },
      ],
      stormWall: null,
    },
  },

  // ── ACT III: EXTREME CANYON (Valley, Lv 7–10, Sector Saves ON) ──
  {
    id: 7,
    act: 3,
    map: 'valley',
    name: 'Midnight Eclipse',
    tier: 'HARD',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 86,
    courseStyle: 'Darkness + Fog · Max 40% Damage',
    goalText: 'Survive 13 eclipse checkpoints on headlights under 40% hull damage.',
    failRule: 'GAME OVER if Damage > 40%, 1:32 runs out, or you drown off-road!',
    twistBadge: 'SOLAR ECLIPSE',
    twistTitle: 'Total Darkness + Thick Fog',
    openingClue: 'GOAL: Clear 13 dark checkpoints in 1:32 with <= 40% damage! Follow headlights & glowing rings.',
    nextTeaser: 'Next Stage: Crosswind Cliff — NO Recovery (R) allowed!',
    gripScale: 0.85,
    mudDrag: 1.21,
    hazardLevel: 7,
    spawn: { x: 0, z: -138, h: Math.PI * 0.16 },
    timeLimit: 92, // 1:32
    bounty: 1700,
    mission: { name: 'Night Survivor', desc: 'Max 40% damage · beat 1:32', maxDamagePct: 40, strictFail: true },
    damageMult: 1.32,
    fogScale: 0.84,
    sunTint: 0xff8a65,
    checkpoints: [
      { x: 18, z: -196, label: 'Snow Line' },
      { x: 72, z: -238, label: 'Glacier Crest' },
      { x: 132, z: -248, label: 'Snow Temple' },
      { x: 186, z: -184, label: 'East Pass' },
      { x: 194, z: -124, label: 'Rock Descent' },
      { x: 158, z: -74, label: 'Lake Junction' },
      { x: 88, z: -112, label: 'Lake Overlook' },
      { x: 0, z: -138, label: 'North Saddle' },
      { x: -86, z: -104, label: 'North Gorge' },
      { x: -124, z: -148, label: 'High Prayer Gate' },
      { x: 10, z: -28, label: 'Meadow Light' },
      { x: 6, z: 30, label: 'River Ford' },
      { x: 0, z: 128, label: 'Dawn Finish' },
    ],
    events: [
      {
        atCp: 2,
        type: 'eclipse',
        accent: 'red',
        banner: 'TOTAL ECLIPSE · USE HEADLIGHTS!',
        clue: 'Darkness & dense fog dropped! Watch the road curves and stay under 40% damage.',
        params: { eclipseAmt: 0.88, fogMult: 1.55 },
      },
      {
        atCp: 9,
        type: 'goldenDawn',
        accent: 'amber',
        banner: 'DAWN BREAKING · TURBO FINISH!',
        clue: 'Final stretch home — hit every blue ring to beat the 1:32 clock!',
        params: { eclipseAmt: 0.12, fogMult: 0.9, speedBoostMult: 1.32 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 46, z: -216, bonusSec: 5 },
        { x: 162, z: -216, bonusSec: 5 },
        { x: 176, z: -98, bonusSec: 5 },
        { x: 44, z: -126, bonusSec: 5 },
        { x: -42, z: -120, bonusSec: 5 },
        { x: 12, z: -42, bonusSec: 5 },
        { x: 3, z: 78, bonusSec: 5 },
      ],
      speedRings: [
        { x: 166, z: -154, radius: 6.2, boost: 1.35 },
        { x: 10, z: -56, radius: 6.2, boost: 1.36 },
        { x: 4, z: 76, radius: 6.2, boost: 1.36 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 8,
    act: 3,
    map: 'valley',
    name: 'Crosswind Cliff',
    tier: 'HARD',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 92,
    courseStyle: 'Heavy Side Wind · Zero Rescues (R)',
    goalText: 'Race 14 cliffside checkpoints without flipping or pressing Recover.',
    failRule: 'INSTANT GAME OVER if you press Recover (R), overturn, or miss 1:38!',
    twistBadge: 'ZERO RESCUES',
    twistTitle: 'Gale Crosswind · No Recoveries',
    openingClue: 'GOAL: Cross 14 cliff checkpoints in 1:38! Strong side wind active — flipping or pressing R is GAME OVER.',
    nextTeaser: 'Next Stage: 1.38× Fast Clock + 52 km/h Speed Bomb!',
    gripScale: 0.82,
    mudDrag: 1.24,
    hazardLevel: 8,
    spawn: { x: 0, z: -138, h: -Math.PI * 0.62 },
    timeLimit: 98, // 1:38
    bounty: 1950,
    mission: { name: 'No Rescue Run', desc: '0 Recoveries · beat 1:38', maxRecoveries: 0, strictFail: true },
    damageMult: 1.40,
    fogScale: 0.81,
    sunTint: 0xe89a6e,
    checkpoints: [
      { x: -86, z: -104, label: 'North Gorge' },
      { x: -124, z: -148, label: 'High Prayer Gate' },
      { x: -212, z: -108, label: 'Canyon Rim' },
      { x: -250, z: -18, label: 'West Cliff' },
      { x: -238, z: 56, label: 'Waterfall Vista' },
      { x: -152, z: 74, label: 'Lower Junction' },
      { x: -86, z: 124, label: 'Village Return' },
      { x: -134, z: 178, label: 'Pine Bend' },
      { x: -144, z: 242, label: 'Deep Jungle' },
      { x: -206, z: 206, label: 'Moss Hollow' },
      { x: -224, z: 128, label: 'Log Outpost' },
      { x: -152, z: 74, label: 'West Gate' },
      { x: -86, z: 124, label: 'Forest Exit' },
      { x: 0, z: 128, label: 'Village Finish' },
    ],
    events: [
      {
        atCp: 2,
        type: 'wind',
        accent: 'cyan',
        banner: 'GALE CROSSWIND · COUNTER-STEER!',
        clue: 'Heavy wind shoving sideways + lower gravity! Land flat or overturn = GAME OVER.',
        params: { windStrength: 6.8, gravityScale: 0.65, speedBoostMult: 1.24 },
      },
      {
        atCp: 8,
        type: 'wind',
        accent: 'red',
        banner: 'WIND REVERSAL IN PINES!',
        clue: 'Crosswind reversed direction — keep wheels down between the trees!',
        params: { windStrength: 8.4, windFlip: true, speedBoostMult: 1.30 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -168, z: -128, bonusSec: 5 },
        { x: -238, z: -64, bonusSec: 5 },
        { x: -242, z: 18, bonusSec: 5 },
        { x: -120, z: 100, bonusSec: 5 },
        { x: -176, z: 224, bonusSec: 5 },
        { x: -188, z: 100, bonusSec: 5 },
        { x: -42, z: 126, bonusSec: 5 },
      ],
      speedRings: [
        { x: -234, z: -62, radius: 6.4, boost: 1.38 },
        { x: -120, z: 150, radius: 6.2, boost: 1.36 },
        { x: -50, z: 126, radius: 6.2, boost: 1.38 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 9,
    act: 3,
    map: 'valley',
    name: 'Redline Clock',
    tier: 'HARDER',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 98,
    courseStyle: '1.38× Fast Timer + Min 52 km/h',
    goalText: 'Outrun a 1.38× accelerated timer across 15 checkpoints.',
    failRule: 'GAME OVER if speed < 52 km/h for 3s or accelerated clock hits 0:00!',
    twistBadge: 'CLOCK + 52 KM/H',
    twistTitle: 'Accelerated Clock + 52 km/h Bomb',
    openingClue: 'GOAL: Beat 15 checkpoints! Grab every +7s crystal and NEVER fall below 52 km/h.',
    nextTeaser: 'Next Stage: VALLEY BOSS — clear 17 gates across 4 phases to unlock Dense Forest!',
    gripScale: 0.79,
    mudDrag: 1.28,
    hazardLevel: 9,
    spawn: { x: -238, z: 56, h: Math.PI * 0.42 },
    timeLimit: 105, // 1:45
    bounty: 2250,
    mission: { name: 'Redline 52', desc: 'Hold >= 52 km/h · grab crystals', minSpeedKmh: 52, minSpeedHoldSec: 3.0, maxDamagePct: 45, strictFail: true },
    damageMult: 1.48,
    fogScale: 0.78,
    sunTint: 0xe08256,
    checkpoints: [
      { x: -152, z: 74, label: 'West Gate' },
      { x: -224, z: 128, label: 'Log Outpost' },
      { x: -144, z: 242, label: 'Deep Jungle' },
      { x: -86, z: 124, label: 'Forest Exit' },
      { x: 0, z: 128, label: 'Village Square' },
      { x: 44, z: 146, label: 'Terrace Gate' },
      { x: 102, z: 166, label: 'Mustard Ridge' },
      { x: 198, z: 136, label: 'Hamlet Bend' },
      { x: 232, z: 72, label: 'East Hamlet' },
      { x: 182, z: 12, label: 'Valley East' },
      { x: 158, z: -74, label: 'Lake Junction' },
      { x: 88, z: -112, label: 'Blue Lake' },
      { x: 0, z: -138, label: 'North Saddle' },
      { x: 18, z: -88, label: 'Basin Core' },
      { x: 10, z: -28, label: 'Meadow Finish' },
    ],
    events: [
      {
        atCp: 2,
        type: 'clockOverdrive',
        accent: 'red',
        banner: 'CLOCK 1.38× + MIN 52 KM/H!',
        clue: 'Timer drains 1.38× fast! Hit every +7s crystal and keep speed over 52 km/h!',
        params: { clockRate: 1.38, speedFloorKmh: 52, stallFailSec: 3.0, slowClockRate: 1.75, speedBoostMult: 1.28 },
      },
      {
        atCp: 10,
        type: 'clockOverdrive',
        accent: 'amber',
        banner: 'OVERDRIVE · CLOCK 1.50×!',
        clue: 'Final climb! Hit boost rings and stay above 52 km/h to finish!',
        params: { clockRate: 1.50, speedFloorKmh: 52, stallFailSec: 3.0, speedBoostMult: 1.38, gravityScale: 0.72 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -190, z: 100, bonusSec: 7 },
        { x: -182, z: 184, bonusSec: 7 },
        { x: -42, z: 126, bonusSec: 7 },
        { x: 74, z: 156, bonusSec: 7 },
        { x: 150, z: 152, bonusSec: 7 },
        { x: 214, z: 104, bonusSec: 7 },
        { x: 170, z: -30, bonusSec: 7 },
        { x: 122, z: -94, bonusSec: 7 },
        { x: 44, z: -124, bonusSec: 7 },
        { x: 14, z: -58, bonusSec: 7 },
      ],
      speedRings: [
        { x: 112, z: 162, radius: 6.2, boost: 1.36 },
        { x: 172, z: -28, radius: 6.2, boost: 1.38 },
        { x: 12, z: -60, radius: 6.2, boost: 1.40 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 10,
    act: 3,
    map: 'valley',
    name: 'Valley Boss: Rift',
    tier: 'HARDER',
    hardcore: false,
    sectorStep: 4,
    targetPlaySec: 132,
    courseStyle: 'VALLEY BOSS · Max 30% Dmg & No Decoys',
    goalText: 'Defeat the 17-gate Valley Boss to unlock Dense Forest (Levels 11–20).',
    failRule: 'GAME OVER if Damage > 30%, hit a Purple Decoy, or 2:25 expires!',
    twistBadge: 'VALLEY BOSS',
    twistTitle: '4-Phase Valley Boss Gauntlet',
    openingClue: 'BOSS STAGE: Beat 17 gates in 2:25 with <= 30% damage and 0 Decoy hits to unlock Dense Forest!',
    nextTeaser: 'DENSE FOREST UNLOCKED! Deep mud traps and bridge-or-flood rivers ahead.',
    gripScale: 0.76,
    mudDrag: 1.32,
    hazardLevel: 10,
    spawn: { x: 0, z: 128, h: 0 },
    timeLimit: 145, // 2:25
    bounty: 3200,
    mission: { name: 'Valley Champion', desc: 'Max 30% Dmg · 0 Decoys', maxDamagePct: 30, maxDecoyHits: 0, strictFail: true },
    damageMult: 1.56,
    fogScale: 0.75,
    sunTint: 0xd9734c,
    checkpoints: [
      { x: 6, z: 30, label: 'River Ford' },
      { x: 10, z: -28, label: 'Meadow Straight' },
      { x: 0, z: -138, label: 'North Saddle' },
      { x: 72, z: -238, label: 'Glacier Crest' },
      { x: 132, z: -248, label: 'Snow Temple' },
      { x: 194, z: -124, label: 'Rock Garden' },
      { x: 182, z: 12, label: 'East Bank' },
      { x: 148, z: 86, label: 'East Junction' },
      { x: 232, z: 72, label: 'Portal Hamlet' },
      { x: -152, z: 74, label: 'West Rift Exit' },
      { x: -238, z: 56, label: 'Waterfall Cliff' },
      { x: -212, z: -108, label: 'Canyon Rim' },
      { x: -124, z: -148, label: 'Prayer Gate' },
      { x: -86, z: -104, label: 'Gorge Return' },
      { x: 18, z: -88, label: 'Inner Basin' },
      { x: 88, z: -112, label: 'Blue Lake' },
      { x: 158, z: -74, label: 'Forest Boss Gate' },
    ],
    events: [
      {
        atCp: 2,
        type: 'gravity',
        accent: 'cyan',
        banner: 'PHASE 1 · LOW-GRAV CLIMB',
        clue: 'Climb over North Saddle & Snow Temple — keep hull damage under 30%!',
        params: { gravityScale: 0.55, speedBoostMult: 1.24 },
      },
      {
        atCp: 5,
        type: 'eclipse',
        accent: 'red',
        banner: 'PHASE 2 · ECLIPSE + WARP PORTAL',
        clue: 'Darkness falls! Hit the Hamlet Green Portal to warp to the West Canyon!',
        params: { eclipseAmt: 0.78, fogMult: 1.45, gravityScale: 0.85 },
      },
      {
        atCp: 10,
        type: 'mirage',
        accent: 'violet',
        banner: 'PHASE 3 · DECOYS + CROSSWIND',
        clue: 'Crosswind active! Dodge purple decoy traps — trust the Yellow Compass!',
        params: { mirageActive: true, windStrength: 5.5 },
      },
      {
        atCp: 14,
        type: 'goldenDawn',
        accent: 'amber',
        banner: 'PHASE 4 · FINAL TURBO DASH!',
        clue: 'Daylight returns — sprint straight to Forest Boss Gate!',
        params: { eclipseAmt: 0.0, fogMult: 0.85, windStrength: 0, speedBoostMult: 1.40, gravityScale: 0.92 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 12, z: -60, bonusSec: 6 },
        { x: 42, z: -206, bonusSec: 6 },
        { x: 162, z: -190, bonusSec: 6 },
        { x: 186, z: -56, bonusSec: 6 },
        { x: -196, z: 66, bonusSec: 6 },
        { x: -234, z: -42, bonusSec: 6 },
        { x: -42, z: -102, bonusSec: 6 },
        { x: 122, z: -92, bonusSec: 6 },
      ],
      speedRings: [
        { x: 168, z: -30, radius: 6.4, boost: 1.38 },
        { x: -232, z: -60, radius: 6.4, boost: 1.40 },
        { x: 120, z: -94, radius: 6.4, boost: 1.42 },
      ],
      portals: [
        { x: 224, z: 62, toX: -140, toZ: 74, toHeading: -Math.PI * 0.5, radius: 7.5, boostExit: 19, label: 'WARP TO WEST CANYON' },
      ],
      mirages: [
        { x: -182, z: -136, forCp: 12 },
        { x: -58, z: -142, forCp: 13 },
        { x: 48, z: -128, forCp: 15 },
      ],
      skyBoulderZones: [],
      stormWall: null,
    },
  },

  // ── ACT IV: JUNGLE GAUNTLET (Dense Forest, Lv 11–14, Sector Saves ON) ──
  {
    id: 11,
    act: 4,
    map: 'forest',
    name: 'Deep Mud & Bridges',
    tier: 'MEDIUM',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 76,
    courseStyle: 'Heavy Mud + Flood Rivers · No Rescues',
    goalText: 'Use timber bridges & momentum through 13 muddy forest gates.',
    failRule: 'GAME OVER if you flood in deep river, press Recover (R), or miss 1:22!',
    twistBadge: 'NO RESCUES',
    twistTitle: 'Living Mud Bog + Flood Rivers',
    openingClue: 'GOAL: Cross 13 muddy gates in 1:22! Take timber bridges over deep rivers — R (Recover) = GAME OVER.',
    nextTeaser: 'Next Stage: RED STORM PURSUIT — outrun a deadly storm chasing behind you!',
    gripScale: 0.90,
    mudDrag: 1.12,
    hazardLevel: 1,
    spawn: { x: 0, z: 166, h: 0 },
    timeLimit: 82, // 1:22
    bounty: 2100,
    mission: { name: 'Bog Conqueror', desc: '0 Recoveries · 0 Floods', maxRecoveries: 0, maxMudStalls: 1, strictFail: true },
    damageMult: 1.30,
    fogScale: 0.90,
    sunTint: 0xf4dfad,
    checkpoints: [
      { x: 16, z: 112, label: 'Mud Entry Dip' },
      { x: 22, z: 54, label: 'Redwood Bend' },
      { x: 8, z: -2, label: 'Stream Crossing' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: -78, z: -32, label: 'Vine Tunnel' },
      { x: -118, z: 22, label: 'Buttress Curve' },
      { x: -116, z: 98, label: 'Mud Hollow' },
      { x: -68, z: 152, label: 'Fern Flats' },
      { x: 0, z: 166, label: 'Base Camp' },
      { x: 74, z: 148, label: 'Rooted Bend' },
      { x: 132, z: 92, label: 'East Mud Bend' },
      { x: 138, z: 22, label: 'Rapids Fork' },
      { x: 92, z: -18, label: 'Rapids Finish' },
    ],
    events: [
      {
        atCp: 2,
        type: 'livingBog',
        accent: 'emerald',
        banner: 'HEAVY MUD BOG SURGES!',
        clue: 'Mud thickens then slingshots — keep momentum across bridges or time runs out!',
        params: { livingBog: true, speedBoostMult: 1.22 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 18, z: 82, bonusSec: 6 },
        { x: -44, z: -36, bonusSec: 6 },
        { x: -116, z: 60, bonusSec: 6 },
        { x: -34, z: 160, bonusSec: 6 },
        { x: 102, z: 120, bonusSec: 6 },
        { x: 114, z: 2, bonusSec: 6 },
      ],
      speedRings: [
        { x: 16, z: 32, radius: 6.2, boost: 1.36 },
        { x: 134, z: 58, radius: 6.2, boost: 1.36 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 12,
    act: 4,
    map: 'forest',
    name: 'Red Storm Pursuit',
    tier: 'HARD',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 88,
    courseStyle: 'Chasing Storm Wall · Keep Driving!',
    goalText: 'Stay ahead of the approaching Red Storm Wall across 14 checkpoints.',
    failRule: 'GAME OVER if the Storm catches you for 2s, you Recover, or 1:36 ends!',
    twistBadge: 'STORM CHASE',
    twistTitle: 'Outrun the Red Storm Wall',
    openingClue: 'GOAL: Outrun the chasing Storm Wall across 14 gates! Stopping or crashing lets the storm swallow you.',
    nextTeaser: 'Next Stage: SKY LEAP — clock slows only while airborne, max 30% damage!',
    gripScale: 0.87,
    mudDrag: 1.18,
    hazardLevel: 2,
    spawn: { x: -10, z: -42, h: -Math.PI * 0.48 },
    timeLimit: 96, // 1:36
    bounty: 2400,
    mission: { name: 'Storm Escaper', desc: 'Never get caught · 0 Rescues', noStormTouch: true, maxRecoveries: 0, strictFail: true },
    damageMult: 1.38,
    fogScale: 0.87,
    sunTint: 0xccf2d8,
    checkpoints: [
      { x: -78, z: -32, label: 'Vine Tunnel' },
      { x: -118, z: 22, label: 'Buttress Curve' },
      { x: -116, z: 98, label: 'Mud Hollow' },
      { x: -68, z: 152, label: 'Fern Flats' },
      { x: 0, z: 166, label: 'Base Camp' },
      { x: 74, z: 148, label: 'Rooted Bend' },
      { x: 132, z: 92, label: 'East Mud Bend' },
      { x: 138, z: 22, label: 'Rapids Fork' },
      { x: 204, z: 10, label: 'East Fork' },
      { x: 186, z: -86, label: 'Deep Rut Pit' },
      { x: 124, z: -146, label: 'Slick Turn' },
      { x: 34, z: -168, label: 'North Bog' },
      { x: -44, z: -152, label: 'North Saddle' },
      { x: -24, z: -92, label: 'Storm Escape Finish' },
    ],
    events: [
      {
        atCp: 1,
        type: 'stormWall',
        accent: 'red',
        banner: 'RED STORM CHASING BEHIND YOU!',
        clue: 'Do NOT stop! The red storm wall advances constantly — catch blue speed rings.',
        params: { stormActive: true, stormSpeedMs: 14.2, stormDrainPerSec: 0.22 },
      },
      {
        atCp: 8,
        type: 'stormWall',
        accent: 'red',
        banner: 'STORM ACCELERATING!',
        clue: 'Storm sped up to 17 m/s! Sprint across the north ridge!',
        params: { stormActive: true, stormSpeedMs: 17.0, stormDrainPerSec: 0.28, speedBoostMult: 1.28 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -116, z: 60, bonusSec: 6 },
        { x: 38, z: 158, bonusSec: 6 },
        { x: 135, z: 58, bonusSec: 6 },
        { x: 196, z: -38, bonusSec: 6 },
        { x: 78, z: -158, bonusSec: 6 },
        { x: -34, z: -120, bonusSec: 6 },
      ],
      speedRings: [
        { x: 134, z: 58, radius: 6.2, boost: 1.38 },
        { x: 80, z: -156, radius: 6.2, boost: 1.38 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: { startBehindM: 44, radius: 22, drainPerSec: 0.22 },
    },
  },
  {
    id: 13,
    act: 4,
    map: 'forest',
    name: 'Sky Leap Relay',
    tier: 'HARD',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 90,
    courseStyle: 'Air-Freeze Clock · Fragile 30% Hull',
    goalText: 'Hit ramps to slow the clock in mid-air across 15 forest gates.',
    failRule: 'GAME OVER if Hull Damage > 30% or 1:38 clock expires!',
    twistBadge: 'AIR-FREEZE',
    twistTitle: 'Mid-Air Time Freeze + 30% Hull Limit',
    openingClue: 'GOAL: Finish 15 gates in 1:38 with <= 30% damage! Clock freezes 75% while flying off ramps.',
    nextTeaser: 'Next Stage: Last Stage with Sector Saves! Beacons vanish + Decoys appear!',
    gripScale: 0.84,
    mudDrag: 1.24,
    hazardLevel: 3,
    spawn: { x: 0, z: 166, h: 0 },
    timeLimit: 98, // 1:38
    bounty: 2700,
    mission: { name: 'Fragile Flyer', desc: 'Max 30% damage · beat 1:38', maxDamagePct: 30, strictFail: true },
    damageMult: 1.46,
    fogScale: 0.84,
    sunTint: 0xffe4a8,
    checkpoints: [
      { x: 16, z: 112, label: 'Mud Entry' },
      { x: 22, z: 54, label: 'Redwood Jump' },
      { x: 8, z: -2, label: 'Stream Crossing' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: -24, z: -92, label: 'North Canopy' },
      { x: -44, z: -152, label: 'North Saddle' },
      { x: 34, z: -168, label: 'North Bog' },
      { x: 124, z: -146, label: 'East Canopy' },
      { x: 186, z: -86, label: 'Deep Rut Pit' },
      { x: 204, z: 10, label: 'Bamboo Bend' },
      { x: 178, z: 116, label: 'East Marsh' },
      { x: 108, z: 188, label: 'Bog Exit' },
      { x: 10, z: 214, label: 'Monsoon Trench' },
      { x: -98, z: 194, label: 'Lower Bog' },
      { x: -178, z: 128, label: 'Swamp Finish' },
    ],
    events: [
      {
        atCp: 1,
        type: 'airFreeze',
        accent: 'cyan',
        banner: 'AIR-FREEZE TIME + LOW GRAVITY!',
        clue: 'Ramps freeze the clock while airborne — land clean so damage stays <= 30%!',
        params: { gravityScale: 0.48, airborneClockScale: 0.25, speedBoostMult: 1.30 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 18, z: 76, bonusSec: 6 },
        { x: -34, z: -120, bonusSec: 6 },
        { x: 80, z: -156, bonusSec: 6 },
        { x: 196, z: -38, bonusSec: 6 },
        { x: 142, z: 152, bonusSec: 6 },
        { x: -46, z: 204, bonusSec: 6 },
        { x: -142, z: 162, bonusSec: 6 },
      ],
      speedRings: [
        { x: 18, z: 34, radius: 6.4, boost: 1.40 },
        { x: 80, z: -156, radius: 6.4, boost: 1.40 },
        { x: 178, z: 42, radius: 6.4, boost: 1.40 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 14,
    act: 4,
    map: 'forest',
    name: 'Blindfold Signal',
    tier: 'HARDER',
    hardcore: false,
    sectorStep: 4,
    targetPlaySec: 100,
    courseStyle: 'Vanishing Gates + Decoys · Max 35% Dmg',
    goalText: 'Navigate 16 forest gates with blinking pillars & steering scrambles.',
    failRule: 'GAME OVER if you touch a Purple Decoy, Damage > 35%, or 1:48 ends!',
    twistBadge: 'BLINK + SCRAMBLE',
    twistTitle: 'Vanishing Gates + Decoy Traps + Steer Flip',
    openingClue: 'GOAL: Cross 16 gates in 1:48 with <= 35% damage! Gates blink out — follow compass & dodge decoys.',
    nextTeaser: 'WARNING: LEVEL 15+ IS HARDCORE! Zero mid-run saves, zero rescues, lethal damage!',
    gripScale: 0.81,
    mudDrag: 1.28,
    hazardLevel: 4,
    spawn: { x: 0, z: 166, h: 0 },
    timeLimit: 108, // 1:48
    bounty: 3000,
    mission: { name: 'Compass Master', desc: '0 Decoys · Max 35% Damage', maxDecoyHits: 0, maxDamagePct: 35, strictFail: true },
    damageMult: 1.54,
    fogScale: 0.80,
    sunTint: 0xe8cc8c,
    checkpoints: [
      { x: 16, z: 112, label: 'Mud Entry' },
      { x: 8, z: -2, label: 'Stream Ford' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: -44, z: -152, label: 'North Saddle' },
      { x: -144, z: -162, label: 'Canopy Crest' },
      { x: -206, z: -90, label: 'Timber Drop' },
      { x: -158, z: -68, label: 'West Spur' },
      { x: -92, z: -48, label: 'West Arch Exit' },
      { x: -10, z: -42, label: 'Echo Arch' },
      { x: 92, z: -18, label: 'Stream Wash' },
      { x: 138, z: 22, label: 'Rapids Gate' },
      { x: 204, z: 10, label: 'East Fork' },
      { x: 178, z: 116, label: 'East Marsh' },
      { x: 108, z: 188, label: 'Bog Exit' },
      { x: 10, z: 214, label: 'Monsoon Trench' },
      { x: 0, z: 166, label: 'Base Finish' },
    ],
    events: [
      {
        atCp: 3,
        type: 'splitReality',
        accent: 'violet',
        banner: 'GATES BLINKING + DECOY TRAPS!',
        clue: 'Beacons blink invisible! Watch your Yellow Compass and avoid purple traps.',
        params: { beaconPulse: true, beaconHideSec: 3.4, beaconShowSec: 4.5, mirageActive: true, scrambleIntervalSec: 13, scrambleWarnSec: 3.0, scrambleActiveSec: 3.5 },
      },
      {
        atCp: 10,
        type: 'turboSurge',
        accent: 'cyan',
        banner: 'STEER NORMAL · SPRINT TO FINISH!',
        clue: 'Scramble cleared — sprint cleanly under 35% hull damage!',
        params: { scrambleActive: false, scrambleIntervalSec: 0, speedBoostMult: 1.32, beaconPulse: true, beaconHideSec: 2.6, beaconShowSec: 5.2 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 14, z: 54, bonusSec: 6 },
        { x: -94, z: -156, bonusSec: 6 },
        { x: -178, z: -78, bonusSec: 6 },
        { x: 40, z: -30, bonusSec: 6 },
        { x: 192, z: 62, bonusSec: 6 },
        { x: 58, z: 202, bonusSec: 6 },
      ],
      speedRings: [
        { x: -116, z: -56, radius: 6.2, boost: 1.36 },
        { x: 192, z: 64, radius: 6.2, boost: 1.38 },
      ],
      portals: [],
      mirages: [
        { x: -72, z: -120, forCp: 4 },
        { x: -182, z: -136, forCp: 5 },
        { x: -118, z: -10, forCp: 7 },
        { x: 54, z: 18, forCp: 9 },
        { x: 162, z: 72, forCp: 12 },
        { x: 46, z: 178, forCp: 14 },
      ],
      skyBoulderZones: [],
      stormWall: null,
    },
  },

  // ── ACT V: HARDCORE PROTOCOL (Dense Forest, Lv 15–20, ZERO Rescues, NO Sector Saves!) ──
  {
    id: 15,
    act: 5,
    map: 'forest',
    name: 'Hardcore: Iron Gauntlet',
    tier: 'HARDER',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 98,
    courseStyle: 'HARDCORE · Max 25% Dmg · Gravity Flips',
    goalText: 'Survive alternating heavy/light gravity across 16 gates (<= 25% Dmg).',
    failRule: 'INSTANT GAME OVER on Damage > 25%, Flip/Recover, Flood, or 1:45!',
    twistBadge: 'HARDCORE',
    twistTitle: 'HARDCORE · Gravity Flip + 25% Hull Cap',
    openingClue: 'HARDCORE: No saves, no rescues! Keep damage <= 25% as gravity flips heavy/light each gate.',
    nextTeaser: 'Next Stage: HARDCORE STORM BLACKOUT — blind corners & gale wind!',
    gripScale: 0.79,
    mudDrag: 1.30,
    hazardLevel: 5,
    spawn: { x: -44, z: -152, h: Math.PI * 0.48 },
    timeLimit: 105, // 1:45
    bounty: 3400,
    mission: { name: 'Iron Survivor', desc: 'Max 25% Dmg · 0 Recoveries', maxDamagePct: 25, maxRecoveries: 0, strictFail: true },
    damageMult: 1.62,
    fogScale: 0.78,
    sunTint: 0xe2c482,
    checkpoints: [
      { x: 34, z: -168, label: 'North Bog Trench' },
      { x: 124, z: -146, label: 'Slick Turn' },
      { x: 186, z: -86, label: 'Deep Rut Pit' },
      { x: 204, z: 10, label: 'Bamboo Bend' },
      { x: 138, z: 22, label: 'Rapids Connector' },
      { x: 132, z: 92, label: 'East Mud Bend' },
      { x: 74, z: 148, label: 'Lower Trail' },
      { x: 0, z: 166, label: 'Base Camp' },
      { x: -68, z: 152, label: 'Fern Flats' },
      { x: -116, z: 98, label: 'Mud Hollow' },
      { x: -118, z: 22, label: 'Buttress Curve' },
      { x: -78, z: -32, label: 'Vine Tunnel' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: 92, z: -18, label: 'Rocky Rapids' },
      { x: 138, z: 22, label: 'East Fork' },
      { x: 178, z: 116, label: 'Marsh Finish' },
    ],
    events: [
      {
        atCp: 1,
        type: 'gravityFlipFlop',
        accent: 'cyan',
        banner: 'HARDCORE · GRAVITY FLIP-FLOP!',
        clue: 'Every checkpoint switches between 1.68× Heavy Slam and 0.46× Moon Float!',
        params: { gravityFlipFlop: true, speedBoostMult: 1.28 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 80, z: -158, bonusSec: 6 },
        { x: 196, z: -38, bonusSec: 6 },
        { x: 102, z: 120, bonusSec: 6 },
        { x: -34, z: 158, bonusSec: 6 },
        { x: -118, z: 60, bonusSec: 6 },
        { x: 40, z: -30, bonusSec: 6 },
      ],
      speedRings: [
        { x: 196, z: -36, radius: 6.4, boost: 1.38 },
        { x: 38, z: -30, radius: 6.4, boost: 1.40 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 16,
    act: 5,
    map: 'forest',
    name: 'Hardcore: Storm Blackout',
    tier: 'EXTREME',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 110,
    courseStyle: 'HARDCORE · Blackout + Wind + 25% Cap',
    goalText: 'Survive pitch-black lightning forest for 17 gates (<= 25% Dmg).',
    failRule: 'GAME OVER if Damage > 25%, Flip/Recover, or 1:58 expires!',
    twistBadge: 'BLACKOUT WIND',
    twistTitle: 'HARDCORE · Blackout Storm + Crosswind',
    openingClue: 'HARDCORE: Zero saves! Pitch-dark storm with lightning flashes & gale wind — keep damage <= 25%.',
    nextTeaser: 'Next Stage: 65 KM/H HARDCORE SPEED BOMB — drop under speed and explode!',
    gripScale: 0.77,
    mudDrag: 1.34,
    hazardLevel: 6,
    spawn: { x: 178, z: 116, h: -Math.PI * 0.14 },
    timeLimit: 118, // 1:58
    bounty: 3800,
    mission: { name: 'Blackout Legend', desc: 'Max 25% Dmg · 0 Recoveries', maxDamagePct: 25, maxRecoveries: 0, strictFail: true },
    damageMult: 1.70,
    fogScale: 0.74,
    sunTint: 0x99b8c2,
    checkpoints: [
      { x: 204, z: 10, label: 'East Fork' },
      { x: 138, z: 22, label: 'Rapids Gate' },
      { x: 92, z: -18, label: 'Stream Wash' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: -92, z: -48, label: 'West Arch Exit' },
      { x: -158, z: -68, label: 'Fern Gorge' },
      { x: -206, z: -90, label: 'Rain Shelf' },
      { x: -212, z: 22, label: 'West Canyon' },
      { x: -178, z: 128, label: 'West Swamp' },
      { x: -98, z: 194, label: 'Lower Bog' },
      { x: 10, z: 214, label: 'Monsoon Trench' },
      { x: 108, z: 188, label: 'Bog Exit' },
      { x: 178, z: 116, label: 'East Return' },
      { x: 132, z: 92, label: 'Mud Bend' },
      { x: 74, z: 148, label: 'Rooted Bend' },
      { x: 0, z: 166, label: 'Camp Trail' },
      { x: 16, z: 112, label: 'Blackout Finish' },
    ],
    events: [
      {
        atCp: 1,
        type: 'blackout',
        accent: 'red',
        banner: 'MONSOON BLACKOUT + SIDE WIND!',
        clue: 'Lightning reveals corners ahead — steer smooth against side wind to stay under 25% damage!',
        params: { eclipseAmt: 0.94, lightning: true, fogMult: 1.72, windStrength: 6.4, speedBoostMult: 1.24 },
      },
      {
        atCp: 12,
        type: 'goldenDawn',
        accent: 'amber',
        banner: 'STORM CLEARING · FINAL SPRINT!',
        clue: 'Sprint past Base Camp to finish before 1:58!',
        params: { eclipseAmt: 0.28, lightning: false, fogMult: 1.0, windStrength: 0, speedBoostMult: 1.36 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 190, z: 62, bonusSec: 6 },
        { x: 42, z: -30, bonusSec: 6 },
        { x: -124, z: -58, bonusSec: 6 },
        { x: -208, z: -34, bonusSec: 6 },
        { x: -138, z: 160, bonusSec: 6 },
        { x: 58, z: 200, bonusSec: 6 },
        { x: 38, z: 158, bonusSec: 6 },
      ],
      speedRings: [
        { x: 42, z: -30, radius: 6.4, boost: 1.36 },
        { x: -208, z: -32, radius: 6.4, boost: 1.36 },
        { x: 40, z: 158, radius: 6.4, boost: 1.38 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 17,
    act: 5,
    map: 'forest',
    name: 'Hardcore: 64 km/h Bomb',
    tier: 'EXTREME',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 118,
    courseStyle: 'HARDCORE · Stay Above 64 km/h',
    goalText: 'Hold >= 64 km/h (72 km/h in Phase 2) through 18 tight forest gates.',
    failRule: 'GAME OVER if speed stalls below floor for 2.8s, Flip, or 2:06!',
    twistBadge: '64→72 KM/H BOMB',
    twistTitle: 'HARDCORE · Escalating Speed Bomb',
    openingClue: 'HARDCORE: Drop below 64 km/h for 2.8s = GAME OVER! Hit boost rings & crystals — upgrades help!',
    nextTeaser: 'Next Stage: PARADOX ICE — Twin Portals + Frozen Mud + Inverted Steering!',
    gripScale: 0.75,
    mudDrag: 1.37,
    hazardLevel: 7,
    spawn: { x: -212, z: 22, h: Math.PI * 0.88 },
    timeLimit: 126, // 2:06
    bounty: 4200,
    mission: { name: 'Speed Demon 72', desc: 'Hold 64→72 km/h · 0 Rescues', minSpeedKmh: 64, minSpeedHoldSec: 2.8, maxRecoveries: 0, strictFail: true },
    damageMult: 1.78,
    fogScale: 0.73,
    sunTint: 0xd4bb84,
    checkpoints: [
      { x: -178, z: 128, label: 'West Swamp' },
      { x: -98, z: 194, label: 'Lower Bog' },
      { x: 10, z: 214, label: 'Monsoon Trench' },
      { x: 108, z: 188, label: 'Bog Exit' },
      { x: 178, z: 116, label: 'East Marsh' },
      { x: 204, z: 10, label: 'River Plunge' },
      { x: 186, z: -86, label: 'Muddy Climb' },
      { x: 124, z: -146, label: 'High Canopy' },
      { x: 34, z: -168, label: 'North Bog' },
      { x: -44, z: -152, label: 'North Saddle' },
      { x: -144, z: -162, label: 'Giant Trunks' },
      { x: -206, z: -90, label: 'West Drop' },
      { x: -158, z: -68, label: 'Fern Gorge' },
      { x: -92, z: -48, label: 'West Arch' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: 8, z: -2, label: 'Stream Ford' },
      { x: 22, z: 54, label: 'Redwood Bend' },
      { x: 0, z: 166, label: 'Base Finish' },
    ],
    events: [
      {
        atCp: 1,
        type: 'speedFloor',
        accent: 'amber',
        banner: 'SPEED BOMB ARMED · MIN 64 KM/H!',
        clue: 'Keep speed >= 64 km/h! Use turbo rings before tight turns.',
        params: { speedFloorKmh: 64, stallFailSec: 2.8, slowClockRate: 1.85, speedBoostMult: 1.32 },
      },
      {
        atCp: 10,
        type: 'speedFloor',
        accent: 'red',
        banner: 'FLOOR RAISED TO 72 KM/H!',
        clue: 'Minimum speed increased to 72 km/h! Pin the throttle to Base Camp!',
        params: { speedFloorKmh: 72, stallFailSec: 2.8, slowClockRate: 2.1, speedBoostMult: 1.40 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -138, z: 160, bonusSec: 6 },
        { x: -46, z: 204, bonusSec: 6 },
        { x: 142, z: 152, bonusSec: 6 },
        { x: 196, z: -38, bonusSec: 6 },
        { x: 80, z: -158, bonusSec: 6 },
        { x: -94, z: -156, bonusSec: 6 },
        { x: -180, z: -78, bonusSec: 6 },
        { x: 14, z: 26, bonusSec: 6 },
        { x: 12, z: 112, bonusSec: 6 },
      ],
      speedRings: [
        { x: -44, z: 204, radius: 6.4, boost: 1.40 },
        { x: 194, z: -36, radius: 6.4, boost: 1.42 },
        { x: -92, z: -158, radius: 6.4, boost: 1.42 },
        { x: 14, z: 96, radius: 6.4, boost: 1.42 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 18,
    act: 5,
    map: 'forest',
    name: 'Hardcore: Paradox Ice',
    tier: 'EXTREME',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 144,
    courseStyle: 'HARDCORE · Dual Warps + Ice + Steer Flip',
    goalText: 'Cross twin Green Warp Portals & icy trails across 19 gates (<= 25% Dmg).',
    failRule: 'GAME OVER if Damage > 25%, Recover/Flip, or 2:38 expires!',
    twistBadge: 'TWIN WARPS',
    twistTitle: 'HARDCORE · Twin Portals + Ice + Steer Scramble',
    openingClue: 'HARDCORE: Hit both Green Portals to clear 19 gates in 2:38! Damage > 25% = GAME OVER.',
    nextTeaser: 'Next Stage: METEOR STORM — Chasing Storm + Falling Boulders + Eclipse!',
    gripScale: 0.73,
    mudDrag: 1.40,
    hazardLevel: 8,
    spawn: { x: 34, z: -168, h: -Math.PI * 0.52 },
    timeLimit: 158, // 2:38
    bounty: 4700,
    mission: { name: 'Paradox Ace', desc: 'Max 25% Dmg · 0 Recoveries', maxDamagePct: 25, maxRecoveries: 0, strictFail: true },
    damageMult: 1.86,
    fogScale: 0.72,
    sunTint: 0xcab07d,
    checkpoints: [
      { x: -44, z: -152, label: 'North Saddle' },
      { x: -144, z: -162, label: 'Giant Trunks' },
      { x: -206, z: -90, label: 'Portal West' },
      { x: 178, z: 116, label: 'East Warp Exit' },
      { x: 204, z: 10, label: 'Bamboo Bend' },
      { x: 186, z: -86, label: 'Deep Rut Pit' },
      { x: 124, z: -146, label: 'North Ridge' },
      { x: 34, z: -168, label: 'Portal North' },
      { x: -178, z: 128, label: 'Swamp Warp Exit' },
      { x: -98, z: 194, label: 'Bog Floor' },
      { x: 10, z: 214, label: 'Deep Trench' },
      { x: 108, z: 188, label: 'Root Maze' },
      { x: 132, z: 92, label: 'Mud Bend' },
      { x: 138, z: 22, label: 'Rapids Gate' },
      { x: 92, z: -18, label: 'Rapids Run' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: 8, z: -2, label: 'Stream Ford' },
      { x: 22, z: 54, label: 'Redwood Bend' },
      { x: 0, z: 166, label: 'Paradox Finish' },
    ],
    events: [
      {
        atCp: 2,
        type: 'scramble',
        accent: 'violet',
        banner: 'STEERING PULSE + WEST PORTAL!',
        clue: 'Enter the Green Portal ahead! Watch for steering inversion beeps.',
        params: { scrambleIntervalSec: 12, scrambleWarnSec: 3.0, scrambleActiveSec: 3.6, speedBoostMult: 1.30 },
      },
      {
        atCp: 8,
        type: 'iceFreeze',
        accent: 'cyan',
        banner: 'FROZEN BOG · STEERING NORMAL',
        clue: 'Swamp turned to slick ice! Drift wide and keep hull damage <= 25%.',
        params: { scrambleActive: false, scrambleIntervalSec: 0, gripOverride: 0.56, speedBoostMult: 1.36 },
      },
      {
        atCp: 14,
        type: 'gravity',
        accent: 'emerald',
        banner: 'LOW GRAV FINISH!',
        clue: 'Launch cleanly over Waterfall Arch to Paradox Finish!',
        params: { gripOverride: null, gravityScale: 0.58, speedBoostMult: 1.40 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -94, z: -156, bonusSec: 6 },
        { x: 196, z: -38, bonusSec: 6 },
        { x: 80, z: -156, bonusSec: 6 },
        { x: -138, z: 162, bonusSec: 6 },
        { x: 58, z: 202, bonusSec: 6 },
        { x: 114, z: 2, bonusSec: 6 },
        { x: 12, z: 112, bonusSec: 6 },
      ],
      speedRings: [
        { x: 192, z: 62, radius: 6.4, boost: 1.40 },
        { x: -46, z: 204, radius: 6.4, boost: 1.40 },
        { x: 14, z: 96, radius: 6.4, boost: 1.42 },
      ],
      portals: [
        { x: -200, z: -80, toX: 170, toZ: 108, toHeading: Math.PI * 0.14, radius: 7.5, boostExit: 19, label: 'WARP TO EAST FOREST' },
        { x: 30, z: -162, toX: -170, toZ: 120, toHeading: Math.PI * 0.72, radius: 7.5, boostExit: 19, label: 'WARP TO WEST SWAMP' },
      ],
      mirages: [],
      skyBoulderZones: [],
      stormWall: null,
    },
  },
  {
    id: 19,
    act: 5,
    map: 'forest',
    name: 'Hardcore: Meteor Storm',
    tier: 'EXTREME',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 130,
    courseStyle: 'HARDCORE · Storm + Rockfall + Eclipse',
    goalText: 'Outrun the Red Storm & dodge every sky boulder across 20 gates.',
    failRule: 'INSTANT GAME OVER if hit by ANY Boulder, caught by Storm, Recover, or 2:22!',
    twistBadge: 'TRIPLE THREAT',
    twistTitle: 'HARDCORE · Storm Pursuit + Sky Rockfall',
    openingClue: 'HARDCORE: Red Storm behind + falling boulders ahead! One boulder strike or storm catch = GAME OVER.',
    nextTeaser: 'FINAL BOSS STAGE: OMEGA HORIZON — beat the 22-gate 6-phase survival gauntlet!',
    gripScale: 0.71,
    mudDrag: 1.43,
    hazardLevel: 9,
    spawn: { x: 178, z: 116, h: -Math.PI * 0.14 },
    timeLimit: 142, // 2:22
    bounty: 5300,
    mission: { name: 'Meteor Ghost', desc: '0 Boulders · Outrun Storm', maxBoulderHits: 0, noStormTouch: true, maxRecoveries: 0, strictFail: true },
    damageMult: 1.94,
    fogScale: 0.70,
    sunTint: 0xc2a878,
    checkpoints: [
      { x: 204, z: 10, label: 'Boulder Trench' },
      { x: 186, z: -86, label: 'Deep Rut Pit' },
      { x: 124, z: -146, label: 'North Ridge' },
      { x: 34, z: -168, label: 'High Bog' },
      { x: -44, z: -152, label: 'Dark Saddle' },
      { x: -24, z: -92, label: 'Arch Drop' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: -92, z: -48, label: 'West Arch' },
      { x: -158, z: -68, label: 'Fern Gorge' },
      { x: -206, z: -90, label: 'Rain Shelf' },
      { x: -212, z: 22, label: 'Rain Canyon' },
      { x: -178, z: 128, label: 'Monsoon Swamp' },
      { x: -98, z: 194, label: 'Lower Bog' },
      { x: 10, z: 214, label: 'Bog Trench' },
      { x: 108, z: 188, label: 'Root Maze' },
      { x: 132, z: 92, label: 'Mud Bend' },
      { x: 92, z: -18, label: 'Rapids Run' },
      { x: 8, z: -2, label: 'Stream Ford' },
      { x: 22, z: 54, label: 'Redwood Bend' },
      { x: 0, z: 166, label: 'Storm Exit Finish' },
    ],
    events: [
      {
        atCp: 1,
        type: 'stormAndBoulders',
        accent: 'red',
        banner: 'STORM CHASE + SKY ROCKFALL!',
        clue: 'Never stop! Red storm chases behind while boulders drop on red ground circles!',
        params: { stormActive: true, stormSpeedMs: 15.0, stormDrainPerSec: 0.24, boulderRateSec: 2.6, speedBoostMult: 1.32 },
      },
      {
        atCp: 8,
        type: 'eclipse',
        accent: 'red',
        banner: 'RED ECLIPSE · STORM SURGING!',
        clue: 'Storm sped up to 17.5 m/s in red eclipse — keep dodging rockfall rings!',
        params: { eclipseAmt: 0.82, fogMult: 1.5, stormSpeedMs: 17.5, boulderRateSec: 2.1, speedBoostMult: 1.38 },
      },
      {
        atCp: 15,
        type: 'goldenDawn',
        accent: 'amber',
        banner: 'BOULDERS CLEAR · FINAL SPRINT!',
        clue: 'Sky cleared — race through Base Camp to win Stage 19!',
        params: { eclipseAmt: 0.18, fogMult: 0.9, stormSpeedMs: 11, boulderRateSec: 0, speedBoostMult: 1.44 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 196, z: -38, bonusSec: 6 },
        { x: 80, z: -158, bonusSec: 6 },
        { x: -34, z: -120, bonusSec: 6 },
        { x: -124, z: -58, bonusSec: 6 },
        { x: -208, z: -34, bonusSec: 6 },
        { x: -138, z: 160, bonusSec: 6 },
        { x: 58, z: 202, bonusSec: 6 },
        { x: 12, z: 112, bonusSec: 6 },
      ],
      speedRings: [
        { x: 196, z: -36, radius: 6.4, boost: 1.42 },
        { x: -208, z: -32, radius: 6.4, boost: 1.42 },
        { x: 14, z: 96, radius: 6.4, boost: 1.44 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [
        { x: 184, z: -110, radius: 36 },
        { x: 60, z: -158, radius: 34 },
        { x: -164, z: -72, radius: 36 },
        { x: -194, z: 68, radius: 36 },
        { x: 60, z: 196, radius: 34 },
      ],
      stormWall: { startBehindM: 46, radius: 22, drainPerSec: 0.24 },
    },
  },
  {
    id: 20,
    act: 5,
    map: 'forest',
    name: 'Omega Horizon (Final Boss)',
    tier: 'EXTREME',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 152,
    courseStyle: 'FINAL BOSS · Max 25% Dmg · All Hazards',
    goalText: 'Survive all 6 championship phases across 22 gates in 2:45.',
    failRule: 'GAME OVER on Damage > 25%, Decoy, Storm Catch, Stall < 62 km/h, or 2:45!',
    twistBadge: 'FINAL BOSS',
    twistTitle: '6-Phase Championship Finale',
    openingClue: 'FINAL BOSS: 22 gates, <= 25% max damage, 0 Decoys, 0 Rescues! Beat Omega Horizon!',
    nextTeaser: 'CAMPAIGN COMPLETE! Replay any stage for 3-Star records.',
    gripScale: 0.70,
    mudDrag: 1.48,
    hazardLevel: 10,
    spawn: { x: 0, z: 166, h: 0 },
    timeLimit: 165, // 2:45
    bounty: 7500,
    mission: { name: 'Omega Champion', desc: 'Max 25% Dmg · 0 Decoys · 0 Rescues', maxDamagePct: 25, maxDecoyHits: 0, maxRecoveries: 0, strictFail: true },
    damageMult: 2.02,
    fogScale: 0.68,
    sunTint: 0xbda478,
    checkpoints: [
      { x: 16, z: 112, label: 'Sector 1 · Entry' },
      { x: 22, z: 54, label: 'Redwood Jump' },
      { x: 8, z: -2, label: 'Stream Crossing' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: -24, z: -92, label: 'North Canopy' },
      { x: -44, z: -152, label: 'Phase 2 · Saddle' },
      { x: -144, z: -162, label: 'Redwood Peak' },
      { x: -206, z: -90, label: 'Portal Abyss' },
      { x: 178, z: 116, label: 'Phase 3 · East Warp' },
      { x: 204, z: 10, label: 'Boulder Rapids' },
      { x: 186, z: -86, label: 'Slick Switchback' },
      { x: 124, z: -146, label: 'North Ridge' },
      { x: 34, z: -168, label: 'Phase 4 · Eclipse' },
      { x: -78, z: -32, label: 'Vine Tunnel' },
      { x: -118, z: 22, label: 'Buttress Curve' },
      { x: -116, z: 98, label: 'Mud Hollow' },
      { x: -178, z: 128, label: 'Phase 5 · Storm' },
      { x: -98, z: 194, label: 'Lower Bog' },
      { x: 10, z: 214, label: 'Deep Trench' },
      { x: 108, z: 188, label: 'Bog Exit' },
      { x: 74, z: 148, label: 'Phase 6 · Dawn Gate' },
      { x: 0, z: 166, label: 'OMEGA HORIZON FINISH' },
    ],
    events: [
      {
        atCp: 3,
        type: 'gravityFlipFlop',
        accent: 'cyan',
        banner: 'PHASE 2 · GRAVITY OVERDRIVE',
        clue: 'Heavy/Moon gravity alternating! Stay under 25% total hull damage.',
        params: { gravityFlipFlop: true, clockRate: 1.15, speedBoostMult: 1.32 },
      },
      {
        atCp: 7,
        type: 'mirage',
        accent: 'violet',
        banner: 'PHASE 3 · WARP PORTAL + DECOYS',
        clue: 'Take the Abyss Green Portal! Dodge purple traps in the East.',
        params: { gravityFlipFlop: false, gravityScale: 0.78, mirageActive: true, clockRate: 1.12, speedBoostMult: 1.34 },
      },
      {
        atCp: 12,
        type: 'blackout',
        accent: 'red',
        banner: 'PHASE 4 · BLACKOUT ICE STORM',
        clue: 'Darkness + lightning + icy grip + crosswind! Watch corners.',
        params: { eclipseAmt: 0.86, lightning: true, fogMult: 1.6, gripOverride: 0.60, windStrength: 6.2, speedBoostMult: 1.34 },
      },
      {
        atCp: 16,
        type: 'omegaStorm',
        accent: 'red',
        banner: 'PHASE 5 · STORM + MIN 62 KM/H!',
        clue: 'Outrun the storm wall AND stay above 62 km/h while steering scrambles pulse!',
        params: {
          stormActive: true,
          stormSpeedMs: 15.8,
          stormDrainPerSec: 0.22,
          speedFloorKmh: 62,
          stallFailSec: 3.0,
          slowClockRate: 1.75,
          scrambleIntervalSec: 13,
          scrambleWarnSec: 3.2,
          scrambleActiveSec: 3.4,
          gripOverride: null,
          windStrength: 3.8,
          speedBoostMult: 1.40,
        },
      },
      {
        atCp: 20,
        type: 'goldenDawn',
        accent: 'amber',
        banner: 'PHASE 6 · FINAL DAWN SPRINT!',
        clue: 'All hazards cleared! Full turbo to OMEGA HORIZON FINISH!',
        params: {
          eclipseAmt: 0,
          lightning: false,
          fogMult: 0.75,
          windStrength: 0,
          stormActive: false,
          scrambleIntervalSec: 0,
          speedFloorKmh: 0,
          clockRate: 1.0,
          gravityScale: 0.90,
          speedBoostMult: 1.52,
        },
      },
    ],
    anomalies: {
      crystals: [
        { x: 16, z: 82, bonusSec: 6 },
        { x: -34, z: -120, bonusSec: 6 },
        { x: -94, z: -156, bonusSec: 6 },
        { x: 196, z: -38, bonusSec: 6 },
        { x: 80, z: -156, bonusSec: 6 },
        { x: -98, z: -6, bonusSec: 6 },
        { x: -138, z: 162, bonusSec: 6 },
        { x: -46, z: 204, bonusSec: 6 },
        { x: 58, z: 202, bonusSec: 6 },
        { x: 38, z: 158, bonusSec: 6 },
      ],
      speedRings: [
        { x: 16, z: 32, radius: 6.5, boost: 1.40 },
        { x: 194, z: 62, radius: 6.5, boost: 1.42 },
        { x: 80, z: -156, radius: 6.5, boost: 1.42 },
        { x: -46, z: 204, radius: 6.5, boost: 1.44 },
        { x: 40, z: 158, radius: 6.5, boost: 1.50 },
      ],
      portals: [
        { x: -200, z: -80, toX: 170, toZ: 108, toHeading: Math.PI * 0.14, radius: 7.5, boostExit: 20, label: 'OMEGA WARP TO EAST' },
      ],
      mirages: [
        { x: 152, z: -26, forCp: 10 },
        { x: 84, z: -128, forCp: 11 },
        { x: -116, z: 60, forCp: 15 },
      ],
      skyBoulderZones: [
        { x: 186, z: -102, radius: 34 },
      ],
      stormWall: { startBehindM: 50, radius: 22, drainPerSec: 0.22 },
    },
  },
];

export function getLevelDifficultyProfile(level) {
  const lv = typeof level === 'number' ? getLevelById(level) : (level || LEVELS[0]);
  return {
    gripScale: lv.gripScale ?? 1.0,
    mudDrag: lv.mudDrag ?? 1.0,
    hazardLevel: lv.hazardLevel ?? 1,
    damageMult: lv.damageMult ?? 1.0,
    fogScale: lv.fogScale ?? 1.0,
    courseStyle: lv.courseStyle || 'Off-Road Rally Stage',
    goalText: lv.goalText || 'Reach all checkpoints before time expires.',
    failRule: lv.failRule || 'GAME OVER if time expires or hull hits 100%.',
    hardcore: Boolean(lv.hardcore),
    sectorStep: lv.sectorStep || 0,
  };
}

export function getLevelById(id) {
  return LEVELS.find((l) => l.id === id) || LEVELS[0];
}

export function getLevelsForMap(mapId) {
  return LEVELS.filter((l) => (l.map || 'valley') === mapId);
}

// Strict sequential campaign & vehicle unlock progression
export const TESTING_UNLOCK_ALL = false;

export function isMapUnlocked(mapId, progress = {}) {
  if (TESTING_UNLOCK_ALL) return true;
  const m = MAPS[mapId];
  if (!m || !m.unlockAfter) return true;
  return Boolean(progress && progress[m.unlockAfter]);
}

export function isLevelUnlocked(levelId, progress = {}) {
  if (TESTING_UNLOCK_ALL) return true;
  if (levelId <= 1) return true;
  return Boolean(progress && progress[levelId - 1]);
}

export function getHighestUnlockedLevel(progress = {}) {
  let highest = 1;
  for (const lv of LEVELS) {
    if (isLevelUnlocked(lv.id, progress)) highest = lv.id;
  }
  return highest;
}

/**
 * Ensures zero checkpoints, crystals, portals, or mirage pillars overlap ANY solid obstacle.
 * Mutates coordinates in place using an expanding spiral search preferring road proximity.
 */
export function sanitizeCheckpointPositions(levels, obstacles, opts = {}) {
  const margin = opts.margin ?? 6.5;
  const roadDistAt = opts.roadDistAt || null;
  const maxBound = opts.maxBound ?? 315;
  const obsList = (obstacles || []).map((o) =>
    Array.isArray(o)
      ? { x: o[0], z: o[1], r: o[2] ?? 1.5 }
      : { x: o.x, z: o.z, r: o.r ?? 1.5 }
  );

  const isClear = (cx, cz, m = margin) => {
    if (Math.abs(cx) > maxBound || Math.abs(cz) > maxBound) return false;
    for (let i = 0; i < obsList.length; i++) {
      const o = obsList[i];
      const need = o.r + m;
      const dx = cx - o.x;
      const dz = cz - o.z;
      if (dx * dx + dz * dz < need * need) return false;
    }
    return true;
  };

  const relocatePoint = (pt, useMargin) => {
    if (isClear(pt.x, pt.z, useMargin)) return false;
    let best = null;
    let bestScore = Infinity;
    for (let rad = 2; rad <= 30; rad += 2) {
      for (let k = 0; k < 20; k++) {
        const ang = (k / 20) * Math.PI * 2;
        const nx = pt.x + Math.cos(ang) * rad;
        const nz = pt.z + Math.sin(ang) * rad;
        if (!isClear(nx, nz, useMargin)) continue;
        const rDist = roadDistAt ? roadDistAt(nx, nz) : 0;
        const score = rad + rDist * 0.45;
        if (score < bestScore) {
          bestScore = score;
          best = { x: nx, z: nz };
        }
      }
      if (best && rad >= 10) break;
    }
    if (best) {
      pt.x = Math.round(best.x * 10) / 10;
      pt.z = Math.round(best.z * 10) / 10;
      return true;
    }
    return false;
  };

  let relocatedCount = 0;
  for (const lv of levels) {
    for (const cp of lv.checkpoints || []) {
      if (relocatePoint(cp, margin)) relocatedCount++;
    }
    const anom = lv.anomalies;
    if (!anom) continue;
    for (const cr of anom.crystals || []) relocatePoint(cr, 3.2);
    for (const sr of anom.speedRings || []) relocatePoint(sr, 3.8);
    for (const pr of anom.portals || []) {
      relocatePoint(pr, 4.5);
      const dest = { x: pr.toX, z: pr.toZ };
      if (relocatePoint(dest, 5.2)) {
        pr.toX = dest.x;
        pr.toZ = dest.z;
      }
    }
    for (const mg of anom.mirages || []) relocatePoint(mg, 3.6);
  }
  return relocatedCount;
}

export function computeStars(level, timeLeft, carDamage = 0) {
  const ratio = timeLeft / Math.max(1, level.timeLimit);
  if (ratio >= 0.30 && carDamage < 0.35) return 3;
  if (ratio >= 0.14 && carDamage < 0.65) return 2;
  return 1;
}

export function formatTime(sec) {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

const STORAGE_KEY = 'kashmir_rally_progress_v1';
const REVEAL_KEY = 'kashmir_rally_twists_v1';

export function loadLevelProgress() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveLevelProgress(levelId, stars, timeUsed) {
  try {
    if (typeof localStorage === 'undefined') return {};
    const data = loadLevelProgress();
    const prev = data[levelId];
    data[levelId] = {
      stars: Math.max(prev ? prev.stars : 0, stars),
      bestTime: prev ? Math.min(prev.bestTime, timeUsed) : timeUsed,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return data;
  } catch {
    return {};
  }
}

export function loadRevealedTwists() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(REVEAL_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveRevealedTwist(levelId) {
  try {
    if (typeof localStorage === 'undefined') return {};
    const data = loadRevealedTwists();
    data[String(levelId)] = true;
    localStorage.setItem(REVEAL_KEY, JSON.stringify(data));
    return data;
  } catch {
    return {};
  }
}
