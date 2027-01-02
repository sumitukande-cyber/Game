/**
 * 20-Level Five-Act Adventure & Suspense Campaign for Kashmir Rally.
 * Pure data + progression/formatting helpers (zero Three.js dependencies — unit-tested with node:test).
 *
 * Uses the exact same two maps:
 *   - Levels  1–10 : Himalayan Valley (Acts I–III, Sector Checkpoints ON)
 *   - Levels 11–20 : Dense Forest     (Act IV Sector Checkpoints ON, Act V Hardcore Protocol)
 *
 * Every stage begins with a cryptic radio clue, runs escalating multi-sector routes
 * (~2 min on Level 1 up to 6–7 min finale on Level 20), and triggers mid-stage
 * non-realistic rule flips & arcade anomalies for maximum curiosity and fun.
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
  { id: 1, title: 'Act I · Raaz Ki Shuruat', map: 'valley', levels: [1, 3], hardcore: false },
  { id: 2, title: 'Act II · Niyam Badle', map: 'valley', levels: [4, 6], hardcore: false },
  { id: 3, title: 'Act III · Ghati Toot Gayi', map: 'valley', levels: [7, 10], hardcore: false },
  { id: 4, title: 'Act IV · Zinda Jungle', map: 'forest', levels: [11, 14], hardcore: false },
  { id: 5, title: 'Act V · Hardcore Mode', map: 'forest', levels: [15, 20], hardcore: true },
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
  // ── ACT I: ANOMALY AWAKENS (Valley, Lv 1–3, Sector Saves ON) ──
  {
    id: 1,
    act: 1,
    map: 'valley',
    name: 'First Signal',
    tier: 'SIMPLE',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 115,
    courseStyle: 'Easy Shuruat · Time Crystals',
    twistBadge: 'TURBO SURGE',
    twistTitle: 'Turbo Speed aur Time Crystals',
    openingClue: 'Seedha river ford chalo — raaste mein chamakte crystals uthao, +6s extra milenge!',
    nextTeaser: 'Agla Stage: Base camp pe wajan aadha ho gaya hai — gaadi hawa mein udegi!',
    gripScale: 1.00,
    mudDrag: 1.00,
    hazardLevel: 1,
    spawn: { x: 0, z: 128, h: 0 },
    timeLimit: 150, // 2:30
    bounty: 550,
    mission: { name: 'Crystal Hunter', desc: '3 Time Crystals uthao', minCrystals: 3 },
    damageMult: 0.72,
    fogScale: 1.08,
    sunTint: 0xffd59c,
    checkpoints: [
      { x: 4, z: 78, label: 'Village Exit' },
      { x: 6, z: 30, label: 'River Ford' },
      { x: 10, z: -28, label: 'Valley Meadow' },
      { x: 18, z: -88, label: 'North Basin' },
      { x: 88, z: -112, label: 'Blue Lake Shore' },
      { x: 158, z: -74, label: 'Lake Turnoff' },
      { x: 182, z: 12, label: 'East Relay' },
    ],
    events: [
      {
        atCp: 2,
        type: 'turboSurge',
        accent: 'cyan',
        banner: 'TURBO SURGE CHALU!',
        clue: 'Speed badh gayi! Cyan crystals uthate raho — har ek se +6s milega.',
        params: { speedBoostMult: 1.24, durationSec: 999 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 5, z: 54, bonusSec: 6 },
        { x: 14, z: -58, bonusSec: 6 },
        { x: 52, z: -102, bonusSec: 6 },
        { x: 124, z: -94, bonusSec: 6 },
        { x: 170, z: -30, bonusSec: 6 },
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
    name: 'Feather Ridge',
    tier: 'SIMPLE',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 135,
    courseStyle: 'Kam Gravity · Lambe Jumps',
    twistBadge: 'MOON GRAVITY',
    twistTitle: 'Moon Gravity — Hawa Mein Udo',
    openingClue: 'Base camp mein wajan aadha padh raha hai. Bridge ke baad gaadi seedhi rakhna!',
    nextTeaser: 'Agla Stage: Jheel pe 2 pillars chamkenge — sirf ek asli hai.',
    gripScale: 0.98,
    mudDrag: 1.03,
    hazardLevel: 2,
    spawn: { x: 0, z: 128, h: 0 },
    timeLimit: 165, // 2:45
    bounty: 700,
    mission: { name: 'Low Orbit', desc: '3 bade jumps maaro', minJumps: 3 },
    damageMult: 0.80,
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
        banner: 'MOON GRAVITY · 0.48×',
        clue: 'Gravity aadhi ho gayi! Ramps par full race dabao aur ridge paar udo.',
        params: { gravityScale: 0.48, airTimeScale: 1.0 },
      },
      {
        atCp: 6,
        type: 'turboSurge',
        accent: 'emerald',
        banner: 'HAVA MEIN OVERDRIVE',
        clue: 'Flow bana hua hai — speed ke saath seedha saddle tak nikal jao!',
        params: { speedBoostMult: 1.22, gravityScale: 0.56 },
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
    name: 'Broken Compass',
    tier: 'EASY',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 155,
    courseStyle: 'Nakli Pillars · Lake Loop',
    twistBadge: 'MIRAGE BEACONS',
    twistTitle: 'Nakli Mirage Pillars ka Dhokha',
    openingClue: 'Aage 2 pillars chamkenge — asli sirf ek hai! Upar compass arrow pe bharosa rakho.',
    nextTeaser: 'Agla Stage: Mustard Ridge ke aakhiri mein aasman phat raha hai.',
    gripScale: 0.96,
    mudDrag: 1.06,
    hazardLevel: 3,
    spawn: { x: 148, z: 86, h: Math.PI * 0.12 },
    timeLimit: 180, // 3:00
    bounty: 850,
    mission: { name: 'True Signal', desc: 'Nakli pillar mat chhuna', maxDecoyHits: 0 },
    damageMult: 0.90,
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
      { x: 0, z: 128, label: 'Village Square' },
    ],
    events: [
      {
        atCp: 2,
        type: 'mirage',
        accent: 'violet',
        banner: 'NAKLI PILLARS AA GAYE!',
        clue: 'Violet pillars nakli hain! Aankhon pe nahi, top compass ke meter dekho.',
        params: { mirageActive: true },
      },
      {
        atCp: 6,
        type: 'gravity',
        accent: 'cyan',
        banner: 'GAADI HALKI HO GAYI',
        clue: 'Ford ke paar gravity phir kam hui — nakli pillars chhod ke seedha udo!',
        params: { gravityScale: 0.62 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 170, z: -30, bonusSec: 6 },
        { x: 48, z: -124, bonusSec: 6 },
        { x: 14, z: -56, bonusSec: 6 },
        { x: 8, z: 4, bonusSec: 6 },
        { x: 2, z: 104, bonusSec: 6 },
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

  // ── ACT II: RULES BEND (Valley, Lv 4–6, Sector Saves ON) ──
  {
    id: 4,
    act: 2,
    map: 'valley',
    name: 'Portal Crossing',
    tier: 'EASY',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 175,
    courseStyle: 'Warp Portal · Seedha Jump',
    twistBadge: 'WARP PORTAL',
    twistTitle: 'Ghati Paar Karne Wala Portal',
    openingClue: 'Mustard Ridge ke end mein portal khulega — full speed mein ring ke andar ghus jao!',
    nextTeaser: 'Agla Stage: Jungle tower se ulta steering signal aa raha hai.',
    gripScale: 0.94,
    mudDrag: 1.09,
    hazardLevel: 4,
    spawn: { x: 0, z: 128, h: Math.PI * 0.56 },
    timeLimit: 205, // 3:25
    bounty: 1050,
    mission: { name: 'Warp Speed', desc: '115 km/h speed pakdo', minPeakKmh: 115 },
    damageMult: 1.00,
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
      { x: 148, z: 86, label: 'Ring Junction' },
    ],
    events: [
      {
        atCp: 2,
        type: 'portalOpen',
        accent: 'emerald',
        banner: 'WARP PORTAL KHUL GAYA!',
        clue: 'East Hamlet ke paas hara portal hai — seedha andar ghuso, North pahunchoge!',
        params: { speedBoostMult: 1.24 },
      },
      {
        atCp: 5,
        type: 'turboSurge',
        accent: 'cyan',
        banner: 'HYPER EXIT BOOST!',
        clue: 'Portal se nikle aur speed double! Speed rings jodte hue finish maaro.',
        params: { speedBoostMult: 1.32, gravityScale: 0.72 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 72, z: 156, bonusSec: 6 },
        { x: 150, z: 152, bonusSec: 6 },
        { x: 12, z: -112, bonusSec: 6 },
        { x: 14, z: -56, bonusSec: 6 },
        { x: 42, z: 78, bonusSec: 6 },
        { x: 112, z: 104, bonusSec: 6 },
      ],
      speedRings: [
        { x: 162, z: 150, radius: 6.2, boost: 1.35 },
        { x: 10, z: -60, radius: 6.2, boost: 1.38 },
        { x: 104, z: 108, radius: 6.0, boost: 1.35 },
      ],
      portals: [
        { x: 226, z: 62, toX: 0, toZ: -124, toHeading: Math.PI, radius: 7.5, boostExit: 18, label: 'RIFT TO SADDLE' },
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
    name: 'Mirror Pulse',
    tier: 'MEDIUM',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 195,
    courseStyle: 'Ulta Steering · Geela Jungle',
    twistBadge: 'SIGNAL SCRAMBLE',
    twistTitle: 'Beech-Beech Mein Ulta Steering',
    openingClue: 'Jungle tower signal bigaad raha hai — violet alert aate hi steering ulta hoga!',
    nextTeaser: 'Agla Stage: Thand 40 degree gir gayi. Rock Garden mein upar dekhte rehna.',
    gripScale: 0.91,
    mudDrag: 1.13,
    hazardLevel: 5,
    spawn: { x: 0, z: 128, h: -Math.PI * 0.48 },
    timeLimit: 225, // 3:45
    bounty: 1250,
    mission: { name: 'Steady Hands', desc: '15% se kam damage', maxDamagePct: 15 },
    damageMult: 1.10,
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
      { x: 18, z: -88, label: 'Signal Tower' },
    ],
    events: [
      {
        atCp: 2,
        type: 'scramble',
        accent: 'violet',
        banner: 'STEERING SCRAMBLE SHURU!',
        clue: 'Har thodi der mein 4s ke liye left-right ulta hoga! Warning beep sunna.',
        params: { scrambleIntervalSec: 11, scrambleWarnSec: 2.8, scrambleActiveSec: 4.2 },
      },
      {
        atCp: 7,
        type: 'scrambleOff',
        accent: 'emerald',
        banner: 'SIGNAL THEEK HO GAYA',
        clue: 'Tower jam hua — steering normal hai! Ab North tak full bhagao!',
        params: { speedBoostMult: 1.25 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -110, z: 150, bonusSec: 6 },
        { x: -176, z: 224, bonusSec: 6 },
        { x: -190, z: 100, bonusSec: 6 },
        { x: -42, z: 126, bonusSec: 6 },
        { x: 8, z: 2, bonusSec: 6 },
        { x: 14, z: -58, bonusSec: 6 },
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
    name: 'Glass Avalanche',
    tier: 'MEDIUM',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 215,
    courseStyle: 'Barf Phislan · Aasmani Patthar',
    twistBadge: 'ICE + BOULDERS',
    twistTitle: 'Barf Wali Sadak aur Girte Patthar',
    openingClue: 'Sard hawa se sadak barf ban gayi! Rock Garden mein laal golon se bach ke chalna.',
    nextTeaser: 'Agla Stage: Din gayab hone wala hai — headlights pe nazar rakho.',
    gripScale: 0.88,
    mudDrag: 1.17,
    hazardLevel: 6,
    spawn: { x: 182, z: 12, h: -Math.PI * 0.14 },
    timeLimit: 245, // 4:05
    bounty: 1450,
    mission: { name: 'Stone Dodger', desc: 'Ek bhi patthar na lage', maxBoulderHits: 0 },
    damageMult: 1.20,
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
      { x: 72, z: 122, label: 'Lower Terrace' },
    ],
    events: [
      {
        atCp: 1,
        type: 'iceFreeze',
        accent: 'cyan',
        banner: 'SADAK JAM GAYI · PHISLAN!',
        clue: 'Grip kam ho gayi! Halka steering lo aur aasman se girte pattharon se bacho.',
        params: { gripOverride: 0.56, boulderRateSec: 3.1 },
      },
      {
        atCp: 6,
        type: 'turboSurge',
        accent: 'amber',
        banner: 'AVALANCHE SE BHAGO!',
        clue: 'Crest ke peeche patthar tez gir rahe hain! Boost rings pakdo!',
        params: { speedBoostMult: 1.26, boulderRateSec: 2.3 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 176, z: -98, bonusSec: 6 },
        { x: 160, z: -216, bonusSec: 6 },
        { x: 44, z: -216, bonusSec: 6 },
        { x: 44, z: -124, bonusSec: 6 },
        { x: 170, z: -30, bonusSec: 6 },
        { x: 112, z: 104, bonusSec: 6 },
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

  // ── ACT III: THE VALLEY BREAKS (Valley, Lv 7–10, Sector Saves ON) ──
  {
    id: 7,
    act: 3,
    map: 'valley',
    name: 'Solar Eclipse',
    tier: 'HARD',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 240,
    courseStyle: 'Laal Grahan · Headlight Drive',
    twistBadge: 'SOLAR ECLIPSE',
    twistTitle: 'Poora Laal Surya Grahan',
    openingClue: 'Suraj 40% bujh chuka hai! Andhera hone se pehle chamakte rings pakad lo.',
    nextTeaser: 'Agla Stage: Tez hawa gaadi ko khai ki taraf dhakel rahi hai.',
    gripScale: 0.85,
    mudDrag: 1.21,
    hazardLevel: 7,
    spawn: { x: 0, z: -138, h: Math.PI * 0.16 },
    timeLimit: 270, // 4:30
    bounty: 1700,
    mission: { name: 'Eclipse Runner', desc: '4 Time Crystals uthao', minCrystals: 4 },
    damageMult: 1.28,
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
      { x: 0, z: 128, label: 'Dawn Village' },
    ],
    events: [
      {
        atCp: 2,
        type: 'eclipse',
        accent: 'red',
        banner: 'POORA SURYA GRAHAN!',
        clue: 'Laal raat chha gayi! Headlight aur gold beacon rings ka peechha karo.',
        params: { eclipseAmt: 0.88, fogMult: 1.55 },
      },
      {
        atCp: 9,
        type: 'goldenDawn',
        accent: 'amber',
        banner: 'ROSHNI WAPAS AA RAHI HAI',
        clue: 'Grahan khatam ho raha hai — mega boost leke seedha gaon bhaago!',
        params: { eclipseAmt: 0.12, fogMult: 0.9, speedBoostMult: 1.32 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 46, z: -216, bonusSec: 6 },
        { x: 162, z: -216, bonusSec: 6 },
        { x: 176, z: -98, bonusSec: 6 },
        { x: 44, z: -126, bonusSec: 6 },
        { x: -42, z: -120, bonusSec: 6 },
        { x: 12, z: -42, bonusSec: 6 },
        { x: 3, z: 78, bonusSec: 6 },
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
    name: 'Crosswind Abyss',
    tier: 'HARD',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 260,
    courseStyle: 'Tez Hawa · Khai Jumps',
    twistBadge: 'PHANTOM GALE',
    twistTitle: 'Sideways Aandhi aur Lambe Jumps',
    openingClue: 'Khai ke kinare tez hawa side mein dhakelegi — jump mein ulta steer karke balance rakho.',
    nextTeaser: 'Agla Stage: Ghadi khud-ba-khud tez bhaagne lagi hai!',
    gripScale: 0.82,
    mudDrag: 1.24,
    hazardLevel: 8,
    spawn: { x: 0, z: -138, h: -Math.PI * 0.62 },
    timeLimit: 290, // 4:50
    bounty: 1950,
    mission: { name: 'Gale Jumper', desc: '4 jumps maaro', minJumps: 4 },
    damageMult: 1.34,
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
        banner: 'TEZ AANDHI CHALU!',
        clue: 'Hawa east se west dhakel rahi hai! Kam gravity se jumps aur bade honge.',
        params: { windStrength: 6.2, gravityScale: 0.62, speedBoostMult: 1.24 },
      },
      {
        atCp: 8,
        type: 'wind',
        accent: 'red',
        banner: 'HAWA KI DISHA PALAT GAYI!',
        clue: 'Aandhi ulta chalne lagi — pines ke beech drift sambhal ke lena!',
        params: { windStrength: 8.0, windFlip: true, speedBoostMult: 1.30 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -168, z: -128, bonusSec: 6 },
        { x: -238, z: -64, bonusSec: 6 },
        { x: -242, z: 18, bonusSec: 6 },
        { x: -120, z: 100, bonusSec: 6 },
        { x: -176, z: 224, bonusSec: 6 },
        { x: -188, z: 100, bonusSec: 6 },
        { x: -42, z: 126, bonusSec: 6 },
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
    name: 'Chrono Core',
    tier: 'HARDER',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 280,
    courseStyle: 'Tez Ghadi · Crystal Chain',
    twistBadge: 'CLOCK OVERDRIVE',
    twistTitle: 'Tez Bhaagti Hui Ghadi',
    openingClue: 'Time real speed se tez ghat raha hai! Har emerald crystal uthao warna clock zero!',
    nextTeaser: 'Agla Stage: Saare raaz ek saath Valley Zero mein mil rahe hain.',
    gripScale: 0.79,
    mudDrag: 1.28,
    hazardLevel: 9,
    spawn: { x: -238, z: 56, h: Math.PI * 0.42 },
    timeLimit: 315, // 5:15
    bounty: 2250,
    mission: { name: 'Chrono Master', desc: '20s bacha ke finish', minTimeLeft: 20 },
    damageMult: 1.44,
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
        atCp: 3,
        type: 'clockOverdrive',
        accent: 'red',
        banner: 'GHADI TEZ · 1.38×',
        clue: 'Timer tez chal raha hai! Raaste mein har +8s crystal uthate chalo!',
        params: { clockRate: 1.38, speedBoostMult: 1.28 },
      },
      {
        atCp: 10,
        type: 'clockOverdrive',
        accent: 'amber',
        banner: 'OVERDRIVE · 1.52× + BOOST',
        clue: 'Core garam ho gaya! Speed rings maarte hue time se aage raho!',
        params: { clockRate: 1.52, speedBoostMult: 1.38, gravityScale: 0.72 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -190, z: 100, bonusSec: 8 },
        { x: -182, z: 184, bonusSec: 8 },
        { x: -42, z: 126, bonusSec: 8 },
        { x: 74, z: 156, bonusSec: 8 },
        { x: 150, z: 152, bonusSec: 8 },
        { x: 214, z: 104, bonusSec: 8 },
        { x: 170, z: -30, bonusSec: 8 },
        { x: 122, z: -94, bonusSec: 8 },
        { x: 44, z: -124, bonusSec: 8 },
        { x: 14, z: -58, bonusSec: 8 },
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
    name: 'Valley Zero',
    tier: 'HARDER',
    hardcore: false,
    sectorStep: 4,
    targetPlaySec: 305,
    courseStyle: 'Valley Boss · 4-Phase Rift',
    twistBadge: 'RIFT CONVERGENCE',
    twistTitle: 'Valley Zero — 4-Phase Boss',
    openingClue: 'Saare twists ek saath aa gaye! Ye boss stage jeeto aur Dense Forest kholo.',
    nextTeaser: 'Dense Forest Khul Gaya: Yahan ka keechad tumhara har tyre mark yaad rakhta hai!',
    gripScale: 0.76,
    mudDrag: 1.32,
    hazardLevel: 10,
    spawn: { x: 0, z: 128, h: 0 },
    timeLimit: 340, // 5:40
    bounty: 3200,
    mission: { name: 'Rift Breaker', desc: '25% se kam damage', maxDamagePct: 25 },
    damageMult: 1.54,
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
      { x: 158, z: -74, label: 'Forest Rift Gate' },
    ],
    events: [
      {
        atCp: 2,
        type: 'gravity',
        accent: 'cyan',
        banner: 'PHASE 1 · MOON GRAVITY',
        clue: 'Gravity kam ho gayi — Snow Temple tak tezi se udo!',
        params: { gravityScale: 0.50, speedBoostMult: 1.24 },
      },
      {
        atCp: 5,
        type: 'eclipse',
        accent: 'red',
        banner: 'PHASE 2 · GRAHAN + PORTAL',
        clue: 'Aasman laal ho gaya! Hamlet Portal mein ghus ke Valley ke paar jao!',
        params: { eclipseAmt: 0.78, fogMult: 1.45, gravityScale: 0.85 },
      },
      {
        atCp: 10,
        type: 'mirage',
        accent: 'violet',
        banner: 'PHASE 3 · NAKLI PILLARS',
        clue: 'Khai pe nakli pillars aa gaye — top compass lock pe bharosa rakho!',
        params: { mirageActive: true, windStrength: 5.0 },
      },
      {
        atCp: 14,
        type: 'goldenDawn',
        accent: 'amber',
        banner: 'PHASE 4 · AAKHIRI SPRINT!',
        clue: 'Subah ho gayi! Full turbo maar ke Forest Rift Gate tod do!',
        params: { eclipseAmt: 0.0, fogMult: 0.85, windStrength: 0, speedBoostMult: 1.40, gravityScale: 0.92 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 12, z: -60, bonusSec: 7 },
        { x: 42, z: -206, bonusSec: 7 },
        { x: 162, z: -190, bonusSec: 7 },
        { x: 186, z: -56, bonusSec: 7 },
        { x: -196, z: 66, bonusSec: 7 },
        { x: -234, z: -42, bonusSec: 7 },
        { x: -42, z: -102, bonusSec: 7 },
        { x: 122, z: -92, bonusSec: 7 },
      ],
      speedRings: [
        { x: 168, z: -30, radius: 6.4, boost: 1.38 },
        { x: -232, z: -60, radius: 6.4, boost: 1.40 },
        { x: 120, z: -94, radius: 6.4, boost: 1.42 },
      ],
      portals: [
        { x: 224, z: 62, toX: -140, toZ: 74, toHeading: -Math.PI * 0.5, radius: 7.5, boostExit: 19, label: 'RIFT TO WEST' },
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

  // ── ACT IV: LIVING CANOPY (Dense Forest, Lv 11–14, Last Sector-Save Bracket) ──
  {
    id: 11,
    act: 4,
    map: 'forest',
    name: 'Whispering Roots',
    tier: 'MEDIUM',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 255,
    courseStyle: 'Zinda Keechad · Boost Pulse',
    twistBadge: 'LIVING BOG',
    twistTitle: 'Bhaari Keechad aur Achanak Boost',
    openingClue: 'Yahan ka keechad saans leta hai — kabhi bhaari pakdega, kabhi turbo phekkega!',
    nextTeaser: 'Agla Stage: Peeche ek hara toofan tumhara peecha kar raha hai!',
    gripScale: 0.90,
    mudDrag: 1.10,
    hazardLevel: 1,
    spawn: { x: 0, z: 166, h: 0 },
    timeLimit: 285, // 4:45
    bounty: 2100,
    mission: { name: 'Bog Rhythm', desc: 'Keechad mein mat phanso', maxMudStalls: 0 },
    damageMult: 1.22,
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
      { x: 92, z: -18, label: 'Rocky Rapids' },
    ],
    events: [
      {
        atCp: 2,
        type: 'livingBog',
        accent: 'emerald',
        banner: 'ZINDA KEECHAD CHALU!',
        clue: 'Keechad har 7s mein badlega — kabhi slow grip, kabhi turbo slingshot!',
        params: { livingBog: true, speedBoostMult: 1.22 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 18, z: 82, bonusSec: 7 },
        { x: -44, z: -36, bonusSec: 7 },
        { x: -116, z: 60, bonusSec: 7 },
        { x: -34, z: 160, bonusSec: 7 },
        { x: 102, z: 120, bonusSec: 7 },
        { x: 114, z: 2, bonusSec: 7 },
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
    name: 'Ghost Convoy',
    tier: 'HARD',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 275,
    courseStyle: 'Toofan Peeche · Tej Bhaago',
    twistBadge: 'STORM CHASE',
    twistTitle: 'Peeche Aata Zehreela Toofan',
    openingClue: 'Peeche ek toofan deewar aa rahi hai — ruke toh gaadi ki health tezi se giregi!',
    nextTeaser: 'Agla Stage: Jab chaaro tyre hawa mein honge, ghadi ruk jayegi.',
    gripScale: 0.87,
    mudDrag: 1.16,
    hazardLevel: 2,
    spawn: { x: -10, z: -42, h: -Math.PI * 0.48 },
    timeLimit: 305, // 5:05
    bounty: 2400,
    mission: { name: 'Outrun the Wall', desc: 'Toofan se door raho', noStormTouch: true },
    damageMult: 1.30,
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
      { x: -24, z: -92, label: 'Canopy Escape' },
    ],
    events: [
      {
        atCp: 1,
        type: 'stormWall',
        accent: 'red',
        banner: 'TOOFAN PEECHE AA RAHA HAI!',
        clue: 'Bilkul mat rukna! Hari toofan deewar lagatar tumhari taraf badh rahi hai.',
        params: { stormActive: true, stormSpeedMs: 13.5, stormDrainPerSec: 0.14 },
      },
      {
        atCp: 8,
        type: 'stormWall',
        accent: 'red',
        banner: 'TOOFAN AUR TEZ HO GAYA!',
        clue: 'Toofan speed badh gayi — north ridge pe boost rings zaroor pakdo!',
        params: { stormActive: true, stormSpeedMs: 17.5, stormDrainPerSec: 0.18, speedBoostMult: 1.28 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -116, z: 60, bonusSec: 7 },
        { x: 38, z: 158, bonusSec: 7 },
        { x: 135, z: 58, bonusSec: 7 },
        { x: 196, z: -38, bonusSec: 7 },
        { x: 78, z: -158, bonusSec: 7 },
        { x: -34, z: -120, bonusSec: 7 },
      ],
      speedRings: [
        { x: 134, z: 58, radius: 6.2, boost: 1.38 },
        { x: 80, z: -156, radius: 6.2, boost: 1.38 },
      ],
      portals: [],
      mirages: [],
      skyBoulderZones: [],
      stormWall: { startBehindM: 46, radius: 22, drainPerSec: 0.14 },
    },
  },
  {
    id: 13,
    act: 4,
    map: 'forest',
    name: 'Sky Canopy',
    tier: 'HARD',
    hardcore: false,
    sectorStep: 3,
    targetPlaySec: 290,
    courseStyle: 'Hawa Mein Time Slow · Mega Jump',
    twistBadge: 'AIR-FREEZE CLOCK',
    twistTitle: 'Jump Pe Ghadi Ruk Jayegi',
    openingClue: 'Jaise hi tyre zameen chhodenge, ghadi slow ho jayegi! Jitna udo, utna fayda.',
    nextTeaser: 'Agla Stage: Aakhiri Save Point stage! Stage 15 se koi save nahi milega.',
    gripScale: 0.84,
    mudDrag: 1.20,
    hazardLevel: 3,
    spawn: { x: 0, z: 166, h: 0 },
    timeLimit: 325, // 5:25
    bounty: 2700,
    mission: { name: 'Airborne Ace', desc: '135 km/h speed pakdo', minPeakKmh: 135 },
    damageMult: 1.38,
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
      { x: -178, z: 128, label: 'West Swamp' },
    ],
    events: [
      {
        atCp: 1,
        type: 'airFreeze',
        accent: 'cyan',
        banner: 'AIR FREEZE · HAVA MEIN TIME SLOW',
        clue: 'Gravity kam hui! Har jump pe ghadi 4 guna slow chalegi — udte raho!',
        params: { gravityScale: 0.44, airborneClockScale: 0.25, speedBoostMult: 1.30 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 18, z: 76, bonusSec: 7 },
        { x: -34, z: -120, bonusSec: 7 },
        { x: 80, z: -156, bonusSec: 7 },
        { x: 196, z: -38, bonusSec: 7 },
        { x: 142, z: 152, bonusSec: 7 },
        { x: -46, z: 204, bonusSec: 7 },
        { x: -142, z: 162, bonusSec: 7 },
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
    name: 'Twin Echoes',
    tier: 'HARDER',
    hardcore: false,
    sectorStep: 4,
    targetPlaySec: 310,
    courseStyle: 'Gayab Beacons · Nakli Pillars',
    twistBadge: 'SPLIT REALITY',
    twistTitle: 'Gayab Hote Beacons aur Nakli Rings',
    openingClue: 'Ye aakhiri Save Point stage hai! Beacons gayab honge — compass arrow follow karo.',
    nextTeaser: 'CHETAWANI: Stage 15 se HARDCORE shuru — beech mein koi save nahi milega!',
    gripScale: 0.81,
    mudDrag: 1.24,
    hazardLevel: 4,
    spawn: { x: 0, z: 166, h: 0 },
    timeLimit: 345, // 5:45
    bounty: 3000,
    mission: { name: 'Clear Sight', desc: 'Nakli pillar mat chhuna', maxDecoyHits: 0 },
    damageMult: 1.48,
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
      { x: 0, z: 166, label: 'Echo Finish' },
    ],
    events: [
      {
        atCp: 3,
        type: 'splitReality',
        accent: 'violet',
        banner: 'BEACONS GAYAB HO RAHE HAIN!',
        clue: 'Beacons blink hoke gayab honge aur nakli pillars niklenge — compass dekho!',
        params: { beaconPulse: true, beaconHideSec: 3.6, beaconShowSec: 4.5, mirageActive: true },
      },
      {
        atCp: 10,
        type: 'turboSurge',
        accent: 'cyan',
        banner: 'ECHO BREAK · TEZ SPRINT',
        clue: 'Race mat chhodna — aakhiri nakli pillars ke paar nikal jao!',
        params: { speedBoostMult: 1.32, beaconPulse: true, beaconHideSec: 2.8, beaconShowSec: 5.0 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 14, z: 54, bonusSec: 7 },
        { x: -94, z: -156, bonusSec: 7 },
        { x: -178, z: -78, bonusSec: 7 },
        { x: 40, z: -30, bonusSec: 7 },
        { x: 192, z: 62, bonusSec: 7 },
        { x: 58, z: 202, bonusSec: 7 },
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

  // ── ACT V: HARDCORE PROTOCOL (Dense Forest, Lv 15–20, NO Mid-Stage Saves!) ──
  {
    id: 15,
    act: 5,
    map: 'forest',
    name: 'No Return',
    tier: 'HARDER',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 320,
    courseStyle: 'HARDCORE · Gravity Ulta-Seedha',
    twistBadge: 'GRAVITY FLIP',
    twistTitle: 'Bhaari aur Halki Gravity Flip',
    openingClue: 'HARDCORE: Ab koi save point nahi! Har checkpoint pe gravity bhaari se halki hogi.',
    nextTeaser: 'Agla Stage: Kaale monsoon mein sirf bijli chamkegi — wahi tumhari roshni hai.',
    gripScale: 0.79,
    mudDrag: 1.28,
    hazardLevel: 5,
    spawn: { x: -44, z: -152, h: Math.PI * 0.48 },
    timeLimit: 350, // 5:50
    bounty: 3400,
    mission: { name: 'Heavy/Light', desc: '140 km/h speed pakdo', minPeakKmh: 140 },
    damageMult: 1.56,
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
        banner: 'GRAVITY FLIP-FLOP CHALU!',
        clue: 'Har gate pe 1.7× bhaari aur 0.45× halki gravity badlegi — sambhal ke!',
        params: { gravityFlipFlop: true, speedBoostMult: 1.28 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 80, z: -158, bonusSec: 7 },
        { x: 196, z: -38, bonusSec: 7 },
        { x: 102, z: 120, bonusSec: 7 },
        { x: -34, z: 158, bonusSec: 7 },
        { x: -118, z: 60, bonusSec: 7 },
        { x: 40, z: -30, bonusSec: 7 },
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
    name: 'Redwood Blackout',
    tier: 'EXTREME',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 335,
    courseStyle: 'HARDCORE · Andhera aur Bijli',
    twistBadge: 'BLACKOUT STORM',
    twistTitle: 'Kaala Monsoon aur Bijli Chamak',
    openingClue: 'HARDCORE: Toofan ne suraj dhak diya! Bijli chamakte hi mod dekh ke kaato.',
    nextTeaser: 'Agla Stage: 65 km/h se neeche gaye toh jungle tumhara time chura lega.',
    gripScale: 0.77,
    mudDrag: 1.32,
    hazardLevel: 6,
    spawn: { x: 178, z: 116, h: -Math.PI * 0.14 },
    timeLimit: 365, // 6:05
    bounty: 3800,
    mission: { name: 'Storm Eyes', desc: '20% se kam damage', maxDamagePct: 20 },
    damageMult: 1.66,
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
        banner: 'ANDHERA + TEZ HAWA!',
        clue: 'Bijli sirf pal bhar ke liye sadak dikhayegi! Side wind se gaadi sambhalo.',
        params: { eclipseAmt: 0.94, lightning: true, fogMult: 1.72, windStrength: 6.0, speedBoostMult: 1.24 },
      },
      {
        atCp: 12,
        type: 'goldenDawn',
        accent: 'amber',
        banner: 'TOOFAN THAM RAHA HAI',
        clue: 'Badal chhat rahe hain! Base Camp hote hue finish line maaro.',
        params: { eclipseAmt: 0.28, lightning: false, fogMult: 1.0, windStrength: 0, speedBoostMult: 1.36 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 190, z: 62, bonusSec: 7 },
        { x: 42, z: -30, bonusSec: 7 },
        { x: -124, z: -58, bonusSec: 7 },
        { x: -208, z: -34, bonusSec: 7 },
        { x: -138, z: 160, bonusSec: 7 },
        { x: 58, z: 200, bonusSec: 7 },
        { x: 38, z: 158, bonusSec: 7 },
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
    name: 'Time Thief',
    tier: 'EXTREME',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 345,
    courseStyle: 'HARDCORE · Speed Kam Toh Time Gaya',
    twistBadge: 'SPEED FLOOR',
    twistTitle: '65 km/h Se Kam Pe Time Drain',
    openingClue: 'HARDCORE: 65 km/h se neeche mat aana warna ghadi 2.2× tez kategi!',
    nextTeaser: 'Agla Stage: Portals aur ulte steering ka double jhatka aa raha hai.',
    gripScale: 0.75,
    mudDrag: 1.35,
    hazardLevel: 7,
    spawn: { x: -212, z: 22, h: Math.PI * 0.88 },
    timeLimit: 375, // 6:15
    bounty: 4200,
    mission: { name: 'Momentum King', desc: '6 Time Crystals uthao', minCrystals: 6 },
    damageMult: 1.72,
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
        banner: 'MIN SPEED SHRAAP · 65 KM/H',
        clue: '65 km/h se upar raho warna time 2.2× tez katega! Turbo rings pakdo.',
        params: { speedFloorKmh: 65, slowClockRate: 2.2, speedBoostMult: 1.32 },
      },
      {
        atCp: 10,
        type: 'speedFloor',
        accent: 'red',
        banner: 'AB MINIMUM 78 KM/H!',
        clue: 'Limit badh gayi! Race pedal poora dabaye rakho!',
        params: { speedFloorKmh: 78, slowClockRate: 2.4, speedBoostMult: 1.38 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -138, z: 160, bonusSec: 8 },
        { x: -46, z: 204, bonusSec: 8 },
        { x: 142, z: 152, bonusSec: 8 },
        { x: 196, z: -38, bonusSec: 8 },
        { x: 80, z: -158, bonusSec: 8 },
        { x: -94, z: -156, bonusSec: 8 },
        { x: -180, z: -78, bonusSec: 8 },
        { x: 14, z: 26, bonusSec: 8 },
        { x: 12, z: 112, bonusSec: 8 },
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
    name: 'Paradox Loop',
    tier: 'EXTREME',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 360,
    courseStyle: 'HARDCORE · Portals + Ulta Steer + Barf',
    twistBadge: 'PARADOX ARENA',
    twistTitle: 'Double Portal aur Ulta Steering',
    openingClue: 'HARDCORE: Har portal raasta palat dega, aur beech mein steering bhi ulta hoga!',
    nextTeaser: 'Agla Stage: Toofan deewar aur aasman se patthar dono ek saath!',
    gripScale: 0.73,
    mudDrag: 1.38,
    hazardLevel: 8,
    spawn: { x: 34, z: -168, h: -Math.PI * 0.52 },
    timeLimit: 390, // 6:30
    bounty: 4700,
    mission: { name: 'Paradox Survivor', desc: '20s bacha ke finish', minTimeLeft: 20 },
    damageMult: 1.78,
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
        banner: 'SCRAMBLE + WARP CHALU!',
        clue: 'West portal khula hai! Beech mein ulte steering ki warning pe dhyan rakhna.',
        params: { scrambleIntervalSec: 12, scrambleWarnSec: 3.0, scrambleActiveSec: 3.8, speedBoostMult: 1.30 },
      },
      {
        atCp: 8,
        type: 'iceFreeze',
        accent: 'cyan',
        banner: 'BARF WALA DALDAL · STEER NORMAL',
        clue: 'Steering theek ho gaya — par poora daldal ab barf ban chuka hai!',
        params: { scrambleActive: false, scrambleIntervalSec: 0, gripOverride: 0.56, speedBoostMult: 1.36 },
      },
      {
        atCp: 14,
        type: 'gravity',
        accent: 'emerald',
        banner: 'HALKI GAADI · AAKHIRI DAUD',
        clue: 'Moon gravity se Waterfall Arch paar full speed udo!',
        params: { gripOverride: null, gravityScale: 0.56, speedBoostMult: 1.40 },
      },
    ],
    anomalies: {
      crystals: [
        { x: -94, z: -156, bonusSec: 8 },
        { x: 196, z: -38, bonusSec: 8 },
        { x: 80, z: -156, bonusSec: 8 },
        { x: -138, z: 162, bonusSec: 8 },
        { x: 58, z: 202, bonusSec: 8 },
        { x: 114, z: 2, bonusSec: 8 },
        { x: 12, z: 112, bonusSec: 8 },
      ],
      speedRings: [
        { x: 192, z: 62, radius: 6.4, boost: 1.40 },
        { x: -46, z: 204, radius: 6.4, boost: 1.40 },
        { x: 14, z: 96, radius: 6.4, boost: 1.42 },
      ],
      portals: [
        { x: -200, z: -80, toX: 170, toZ: 108, toHeading: Math.PI * 0.14, radius: 7.5, boostExit: 19, label: 'WARP EAST' },
        { x: 30, z: -162, toX: -170, toZ: 120, toHeading: Math.PI * 0.72, radius: 7.5, boostExit: 19, label: 'WARP SWAMP' },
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
    name: 'Storm Breaker',
    tier: 'EXTREME',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 375,
    courseStyle: 'HARDCORE · Toofan + Patthar + Grahan',
    twistBadge: 'TRIPLE THREAT',
    twistTitle: 'Toofan, Grahan aur Aasmani Patthar',
    openingClue: 'HARDCORE: Har mod ke baad toofan tez hoga — girte pattharon se bachte hue bhaago!',
    nextTeaser: 'Aakhiri Stage: OMEGA HORIZON! Sab 6 phases paar karke subah dekho.',
    gripScale: 0.71,
    mudDrag: 1.41,
    hazardLevel: 9,
    spawn: { x: 178, z: 116, h: -Math.PI * 0.14 },
    timeLimit: 405, // 6:45
    bounty: 5300,
    mission: { name: 'Granite Ghost', desc: 'Ek bhi patthar na lage', maxBoulderHits: 0 },
    damageMult: 1.84,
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
      { x: 0, z: 166, label: 'Storm Exit' },
    ],
    events: [
      {
        atCp: 1,
        type: 'stormAndBoulders',
        accent: 'red',
        banner: 'TOOFAN + GIRTE PATTHAR!',
        clue: 'Toofan peeche hai aur upar se patthar gir rahe hain — bilkul mat ruko!',
        params: { stormActive: true, stormSpeedMs: 14.5, stormDrainPerSec: 0.16, boulderRateSec: 2.8, speedBoostMult: 1.32 },
      },
      {
        atCp: 8,
        type: 'eclipse',
        accent: 'red',
        banner: 'LAAL GRAHAN + TEZ TOOFAN',
        clue: 'Andhera badh gaya! Laal golon se bachte hue canyon cross karo!',
        params: { eclipseAmt: 0.82, fogMult: 1.5, stormSpeedMs: 17.5, boulderRateSec: 2.2, speedBoostMult: 1.38 },
      },
      {
        atCp: 15,
        type: 'goldenDawn',
        accent: 'amber',
        banner: 'AB KHULA RAASTA · FULL TURBO!',
        clue: 'Toofan peeche reh gaya! Base Camp se seedha finish line todo!',
        params: { eclipseAmt: 0.18, fogMult: 0.9, stormSpeedMs: 11, boulderRateSec: 0, speedBoostMult: 1.44 },
      },
    ],
    anomalies: {
      crystals: [
        { x: 196, z: -38, bonusSec: 8 },
        { x: 80, z: -158, bonusSec: 8 },
        { x: -34, z: -120, bonusSec: 8 },
        { x: -124, z: -58, bonusSec: 8 },
        { x: -208, z: -34, bonusSec: 8 },
        { x: -138, z: 160, bonusSec: 8 },
        { x: 58, z: 202, bonusSec: 8 },
        { x: 12, z: 112, bonusSec: 8 },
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
      stormWall: { startBehindM: 48, radius: 22, drainPerSec: 0.16 },
    },
  },
  {
    id: 20,
    act: 5,
    map: 'forest',
    name: 'Omega Horizon',
    tier: 'EXTREME',
    hardcore: true,
    sectorStep: 0,
    targetPlaySec: 400,
    courseStyle: 'FINAL BOSS · 6-Phase Marathon',
    twistBadge: 'OMEGA HORIZON',
    twistTitle: '6-Phase Aakhiri Raaz',
    openingClue: 'Beeso signals lock ho gaye! Paanch toofan paar karke naya savera dekho.',
    nextTeaser: 'Mubarak ho! Poora campaign jeet liya — ab har stage pe 3 stars aur clean run maaro!',
    gripScale: 0.70,
    mudDrag: 1.45,
    hazardLevel: 10,
    spawn: { x: 0, z: 166, h: 0 },
    timeLimit: 435, // 7:15 — epic but fair 6+ minute finale!
    bounty: 7500,
    mission: { name: 'Omega Legend', desc: '30% se kam damage · 25s bacha ke', maxDamagePct: 30, minTimeLeft: 25 },
    damageMult: 1.92,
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
      { x: 0, z: 166, label: 'OMEGA HORIZON' },
    ],
    events: [
      {
        atCp: 3,
        type: 'gravityFlipFlop',
        accent: 'cyan',
        banner: 'PHASE 2 · GRAVITY OVERDRIVE',
        clue: 'Har gate pe bhaari aur halki gravity paltegi — turbo rings jodte raho!',
        params: { gravityFlipFlop: true, clockRate: 1.18, speedBoostMult: 1.32 },
      },
      {
        atCp: 7,
        type: 'mirage',
        accent: 'violet',
        banner: 'PHASE 3 · NAKLI PILLAR + WARP',
        clue: 'Abyss Portal mein ghuso! East mein nakli pillars se bachna.',
        params: { gravityFlipFlop: false, gravityScale: 0.78, mirageActive: true, clockRate: 1.12, speedBoostMult: 1.34 },
      },
      {
        atCp: 12,
        type: 'blackout',
        accent: 'red',
        banner: 'PHASE 4 · ANDHERA + HAWA + BARF',
        clue: 'Bijli chamak rahi hai, sadak barf hai aur hawa tez — dhyan se chalao!',
        params: { eclipseAmt: 0.86, lightning: true, fogMult: 1.6, gripOverride: 0.60, windStrength: 6.0, speedBoostMult: 1.34 },
      },
      {
        atCp: 16,
        type: 'omegaStorm',
        accent: 'red',
        banner: 'PHASE 5 · TOOFAN + MIN SPEED',
        clue: 'Aakhiri toofan! 68 km/h se upar raho aur scramble beep sunte rehna!',
        params: {
          stormActive: true,
          stormSpeedMs: 15.5,
          stormDrainPerSec: 0.14,
          speedFloorKmh: 68,
          slowClockRate: 1.85,
          scrambleIntervalSec: 13,
          scrambleWarnSec: 3.2,
          scrambleActiveSec: 3.5,
          gripOverride: null,
          windStrength: 3.5,
          speedBoostMult: 1.40,
        },
      },
      {
        atCp: 20,
        type: 'goldenDawn',
        accent: 'amber',
        banner: 'PHASE 6 · NAYA SAVERA!',
        clue: 'Saari mushkilein khatam! Mega boost leke seedha Omega Horizon paar karo!',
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
        { x: 16, z: 82, bonusSec: 8 },
        { x: -34, z: -120, bonusSec: 8 },
        { x: -94, z: -156, bonusSec: 8 },
        { x: 196, z: -38, bonusSec: 8 },
        { x: 80, z: -156, bonusSec: 8 },
        { x: -98, z: -6, bonusSec: 8 },
        { x: -138, z: 162, bonusSec: 8 },
        { x: -46, z: 204, bonusSec: 8 },
        { x: 58, z: 202, bonusSec: 8 },
        { x: 38, z: 158, bonusSec: 8 },
      ],
      speedRings: [
        { x: 16, z: 32, radius: 6.5, boost: 1.40 },
        { x: 194, z: 62, radius: 6.5, boost: 1.42 },
        { x: 80, z: -156, radius: 6.5, boost: 1.42 },
        { x: -46, z: 204, radius: 6.5, boost: 1.44 },
        { x: 40, z: 158, radius: 6.5, boost: 1.50 },
      ],
      portals: [
        { x: -200, z: -80, toX: 170, toZ: 108, toHeading: Math.PI * 0.14, radius: 7.5, boostExit: 20, label: 'OMEGA WARP' },
      ],
      mirages: [
        { x: 152, z: -26, forCp: 10 },
        { x: 84, z: -128, forCp: 11 },
        { x: -116, z: 60, forCp: 15 },
      ],
      skyBoulderZones: [
        { x: 186, z: -102, radius: 34 },
      ],
      stormWall: { startBehindM: 52, radius: 22, drainPerSec: 0.14 },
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
  if (ratio >= 0.34 && carDamage < 0.38) return 3;
  if (ratio >= 0.16 && carDamage < 0.68) return 2;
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
