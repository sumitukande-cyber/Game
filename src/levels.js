/**
 * 20-Level Two-Era Rally Campaign for Kashmir Rally.
 * Pure data + scoring/formatting helpers (zero Three.js dependencies — unit-tested with node:test).
 *
 * Era 1 — Himalayan Valley (Levels 1–10):
 *   1-3  : SIMPLE   (wide gravel roads, generous timers, low crash multiplier)
 *   4-6  : HARD     (terraces, jungle twists, boulder weaving, tighter timers)
 *   7-8  : HARDER   (steep snow ascents, high-speed canyon drops, heavier fog)
 *   9-10 : EXTREME  (cross-mountain gauntlets, strict timers, Level 10 = 3:20 / 200s!)
 *
 * Era 2 — Dense Forest (Levels 11–20, unlocked after completing Level 10):
 *   11-13 : EASY    (muddy canopy trails, fern bends, shallow jungle stream ford)
 *   14-17 : MEDIUM  (root climbs, mud-pit switchbacks, waterfall arch canyon, monsoon bog)
 *   18-20 : EXTREME (redwood ridge gauntlet, deep rainforest chaos, full forest finale)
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

export const LEVEL_TIERS = {
  SIMPLE: { label: 'SIMPLE', color: '#35d07f' },
  EASY: { label: 'EASY', color: '#4ad66d' },
  MEDIUM: { label: 'MEDIUM', color: '#f2b92e' },
  HARD: { label: 'HARD', color: '#f2b92e' },
  HARDER: { label: 'HARDER', color: '#f07b2d' },
  EXTREME: { label: 'EXTREME', color: '#e03e2d' },
};

export const LEVELS = [
  // ── ERA 1: HIMALAYAN VALLEY (1–10) — Aligned to designed Valley Road Network (R0–R5) ──
  {
    id: 1,
    map: 'valley',
    name: 'Village Warmup',
    tier: 'SIMPLE',
    courseStyle: 'Wide Gravel · Clear Chevrons',
    gripScale: 1.00,
    mudDrag: 1.00,
    hazardLevel: 1,
    spawn: { x: 0, z: 128, h: 0 },
    timeLimit: 70,
    bounty: 450,
    mission: { name: 'Clean Start', desc: '≤ 10% rock damage', maxDamagePct: 10 },
    damageMult: 0.75,
    fogScale: 1.08,
    sunTint: 0xffd59c,
    checkpoints: [
      { x: 4, z: 78, label: 'Village Exit' },
      { x: 6, z: 30, label: 'River Ford' },
      { x: 10, z: -28, label: 'Valley Meadow' },
      { x: 18, z: -88, label: 'North Basin' },
    ],
  },
  {
    id: 2,
    map: 'valley',
    name: 'River Ford Splash',
    tier: 'SIMPLE',
    courseStyle: 'Shallow Ford · Banked Turns',
    gripScale: 0.98,
    mudDrag: 1.03,
    hazardLevel: 2,
    spawn: { x: 0, z: 128, h: 0 },
    timeLimit: 78,
    bounty: 550,
    mission: { name: 'Sure Footing', desc: 'Zero recoveries allowed', maxRecoveries: 0 },
    damageMult: 0.85,
    fogScale: 1.04,
    sunTint: 0xffce8f,
    checkpoints: [
      { x: 4, z: 78, label: 'Lower Trail' },
      { x: 6, z: 30, label: 'River Ford' },
      { x: 72, z: 122, label: 'East Approach' },
      { x: 148, z: 86, label: 'East Junction' },
      { x: 182, z: 12, label: 'East Bank' },
    ],
  },
  {
    id: 3,
    map: 'valley',
    name: 'Blue Lake Run',
    tier: 'SIMPLE',
    courseStyle: 'Fast Corniche · Crest Jumps',
    gripScale: 0.96,
    mudDrag: 1.06,
    hazardLevel: 3,
    spawn: { x: 148, z: 86, h: Math.PI * 0.12 },
    timeLimit: 88,
    bounty: 650,
    mission: { name: 'Corniche Sprint', desc: 'Reach 85 km/h peak speed', minPeakKmh: 85 },
    damageMult: 0.95,
    fogScale: 1.0,
    sunTint: 0xffc882,
    checkpoints: [
      { x: 182, z: 12, label: 'Valley East' },
      { x: 158, z: -74, label: 'Lake Turnoff' },
      { x: 88, z: -112, label: 'Blue Lake Shore' },
      { x: 0, z: -138, label: 'North Saddle' },
      { x: 18, z: -88, label: 'Basin Gate' },
      { x: 10, z: -28, label: 'Meadow Straight' },
    ],
  },
  {
    id: 4,
    map: 'valley',
    name: 'Terrace Zig-Zag',
    tier: 'HARD',
    courseStyle: 'Stepped Terraces · Chicane Gates',
    gripScale: 0.93,
    mudDrag: 1.10,
    hazardLevel: 4,
    spawn: { x: 0, z: 128, h: Math.PI * 0.56 },
    timeLimit: 86,
    bounty: 800,
    mission: { name: 'Pristine Chassis', desc: '≤ 5% rock damage', maxDamagePct: 5 },
    damageMult: 1.08,
    fogScale: 0.96,
    sunTint: 0xffbd75,
    checkpoints: [
      { x: 44, z: 146, label: 'Terrace Gate' },
      { x: 102, z: 166, label: 'Mustard Ridge' },
      { x: 198, z: 136, label: 'Hamlet Bend' },
      { x: 232, z: 72, label: 'East Hamlet' },
      { x: 148, z: 86, label: 'Ring Junction' },
      { x: 72, z: 122, label: 'Lower Terrace' },
      { x: 0, z: 128, label: 'Village Square' },
    ],
  },
  {
    id: 5,
    map: 'valley',
    name: 'Deep Jungle Trail',
    tier: 'HARD',
    courseStyle: 'Log Slalom · Wet Pine Shade',
    gripScale: 0.90,
    mudDrag: 1.14,
    hazardLevel: 5,
    spawn: { x: 0, z: 128, h: -Math.PI * 0.48 },
    timeLimit: 92,
    bounty: 950,
    mission: { name: 'Light on Brakes', desc: 'Total brake time ≤ 8s', maxBrakeSec: 8 },
    damageMult: 1.15,
    fogScale: 0.90,
    sunTint: 0xf4ae6c,
    checkpoints: [
      { x: -86, z: 124, label: 'Forest Gate' },
      { x: -134, z: 178, label: 'Pine Bend' },
      { x: -144, z: 242, label: 'Deep Jungle' },
      { x: -206, z: 206, label: 'Moss Hollow' },
      { x: -224, z: 128, label: 'Log Outpost' },
      { x: -152, z: 74, label: 'West Junction' },
      { x: -86, z: 124, label: 'Trail Return' },
    ],
  },
  {
    id: 6,
    map: 'valley',
    name: 'Rock Garden Scramble',
    tier: 'HARD',
    courseStyle: 'Boulder Chicanes · Loose Shale',
    gripScale: 0.87,
    mudDrag: 1.18,
    hazardLevel: 6,
    spawn: { x: 182, z: 12, h: -Math.PI * 0.14 },
    timeLimit: 92,
    bounty: 1100,
    mission: { name: 'Rock Garden Ghost', desc: 'Zero rock or cliff hits', maxRockHits: 0 },
    damageMult: 1.24,
    fogScale: 0.88,
    sunTint: 0xffb36a,
    checkpoints: [
      { x: 158, z: -74, label: 'Boulder Mouth' },
      { x: 194, z: -124, label: 'Rock Garden' },
      { x: 186, z: -184, label: 'Slate Switchback' },
      { x: 132, z: -248, label: 'Temple Approach' },
      { x: 72, z: -238, label: 'High Crest' },
      { x: 18, z: -196, label: 'Snow Descent' },
      { x: 0, z: -138, label: 'North Saddle' },
    ],
  },
  {
    id: 7,
    map: 'valley',
    name: 'Snow Temple Ascent',
    tier: 'HARDER',
    courseStyle: 'Slick Frost Climb · Rockfalls',
    gripScale: 0.84,
    mudDrag: 1.22,
    hazardLevel: 7,
    spawn: { x: 0, z: -138, h: Math.PI * 0.16 },
    timeLimit: 96,
    bounty: 1250,
    mission: { name: 'Ice Momentum', desc: 'Finish with ≥ 18s left', minTimeLeft: 18 },
    damageMult: 1.32,
    fogScale: 0.82,
    sunTint: 0xeeb598,
    checkpoints: [
      { x: 18, z: -196, label: 'Snow Line' },
      { x: 72, z: -238, label: 'Glacier Crest' },
      { x: 132, z: -248, label: 'Snow Temple' },
      { x: 186, z: -184, label: 'East Pass' },
      { x: 194, z: -124, label: 'Rock Descent' },
      { x: 158, z: -74, label: 'Lake Junction' },
      { x: 88, z: -112, label: 'Lake Overlook' },
    ],
  },
  {
    id: 8,
    map: 'valley',
    name: 'Canyon Drop Dash',
    tier: 'HARDER',
    courseStyle: 'Gorge Ramps · Cliff Hairpins',
    gripScale: 0.82,
    mudDrag: 1.25,
    hazardLevel: 8,
    spawn: { x: 0, z: -138, h: -Math.PI * 0.62 },
    timeLimit: 98,
    bounty: 1400,
    mission: { name: 'Rim Jumper', desc: 'Land 2 jumps & ≤ 15% dmg', minJumps: 2, maxDamagePct: 15 },
    damageMult: 1.40,
    fogScale: 0.80,
    sunTint: 0xe89a6e,
    checkpoints: [
      { x: -86, z: -104, label: 'North Gorge' },
      { x: -124, z: -148, label: 'High Prayer Gate' },
      { x: -212, z: -108, label: 'Canyon Rim' },
      { x: -250, z: -18, label: 'West Cliff' },
      { x: -238, z: 56, label: 'Waterfall Vista' },
      { x: -152, z: 74, label: 'Lower Junction' },
      { x: -86, z: 124, label: 'Village Return' },
    ],
  },
  {
    id: 9,
    map: 'valley',
    name: 'Iron Ridge Gauntlet',
    tier: 'EXTREME',
    courseStyle: 'Dual Chicanes · Low Traction',
    gripScale: 0.79,
    mudDrag: 1.28,
    hazardLevel: 9,
    spawn: { x: -238, z: 56, h: Math.PI * 0.42 },
    timeLimit: 118,
    bounty: 1650,
    mission: { name: 'Ironman Ridge', desc: 'Zero recovers & ≤ 10% dmg', maxRecoveries: 0, maxDamagePct: 10 },
    damageMult: 1.55,
    fogScale: 0.76,
    sunTint: 0xe08256,
    checkpoints: [
      { x: -152, z: 74, label: 'West Gate' },
      { x: -224, z: 128, label: 'Log Outpost' },
      { x: -144, z: 242, label: 'Deep Jungle' },
      { x: -86, z: 124, label: 'Forest Exit' },
      { x: 0, z: 128, label: 'Village Square' },
      { x: 102, z: 166, label: 'Mustard Ridge' },
      { x: 232, z: 72, label: 'East Hamlet' },
      { x: 182, z: 12, label: 'Valley East' },
      { x: 158, z: -74, label: 'Lake Junction' },
      { x: 88, z: -112, label: 'Blue Lake' },
    ],
  },
  {
    id: 10,
    map: 'valley',
    name: 'Himalayan Summit Crown',
    tier: 'EXTREME',
    courseStyle: 'Grand Valley Gauntlet · Dusk Storm',
    gripScale: 0.76,
    mudDrag: 1.32,
    hazardLevel: 10,
    spawn: { x: 0, z: 128, h: 0 },
    timeLimit: 200, // 3 minutes 20 seconds
    bounty: 2400,
    mission: { name: 'Summit Master', desc: '≥ 25s left & ≤ 20% dmg', minTimeLeft: 25, maxDamagePct: 20 },
    damageMult: 1.72,
    fogScale: 0.72,
    sunTint: 0xd9734c,
    checkpoints: [
      { x: 6, z: 30, label: 'River Ford' },
      { x: 0, z: -138, label: 'North Saddle' },
      { x: 132, z: -248, label: 'Snow Temple' },
      { x: 194, z: -124, label: 'Rock Garden' },
      { x: 148, z: 86, label: 'East Junction' },
      { x: 232, z: 72, label: 'East Hamlet' },
      { x: 102, z: 166, label: 'Mustard Terrace' },
      { x: 0, z: 128, label: 'Village Pass' },
      { x: -144, z: 242, label: 'Deep Jungle' },
      { x: -238, z: 56, label: 'Waterfall Cliff' },
      { x: -124, z: -148, label: 'High Prayer Gate' },
      { x: 88, z: -112, label: 'Blue Lake Finish' },
    ],
  },

  // ── ERA 2: DENSE FOREST (11–20) — Aligned to designed Dense Forest Network (F0–F5) ──
  {
    id: 11,
    map: 'forest',
    name: 'Canopy Mud Entry',
    tier: 'EASY',
    courseStyle: 'Redwood Nave · Guided Ruts',
    gripScale: 0.94,
    mudDrag: 1.04,
    hazardLevel: 1,
    spawn: { x: 0, z: 166, h: 0 },
    timeLimit: 105,
    bounty: 1350,
    mission: { name: 'Bog Flow', desc: 'Zero full stalls in mud', maxMudStalls: 0 },
    damageMult: 1.15,
    fogScale: 0.90,
    sunTint: 0xf4dfad,
    checkpoints: [
      { x: 16, z: 112, label: 'Mud Entry Dip' },
      { x: 22, z: 54, label: 'Redwood Bend' },
      { x: 8, z: -2, label: 'Stream Crossing' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: -24, z: -92, label: 'North Canopy' },
    ],
  },
  {
    id: 12,
    map: 'forest',
    name: 'Fern Trail Winding',
    tier: 'EASY',
    courseStyle: 'Fern Curves · Timber Rails',
    gripScale: 0.92,
    mudDrag: 1.08,
    hazardLevel: 2,
    spawn: { x: -10, z: -42, h: -Math.PI * 0.48 },
    timeLimit: 115,
    bounty: 1550,
    mission: { name: 'Canopy Precision', desc: 'Zero recovers & ≤ 8% dmg', maxRecoveries: 0, maxDamagePct: 8 },
    damageMult: 1.24,
    fogScale: 0.88,
    sunTint: 0xf2dba4,
    checkpoints: [
      { x: -78, z: -32, label: 'Vine Tunnel' },
      { x: -118, z: 22, label: 'Buttress Curve' },
      { x: -116, z: 98, label: 'Mud Hollow' },
      { x: -68, z: 152, label: 'Fern Flats' },
      { x: 0, z: 166, label: 'Base Camp' },
    ],
  },
  {
    id: 13,
    map: 'forest',
    name: 'Liana Stream Ford',
    tier: 'EASY',
    courseStyle: 'Boulder Rapids · Slick Banks',
    gripScale: 0.90,
    mudDrag: 1.12,
    hazardLevel: 3,
    spawn: { x: 0, z: 166, h: Math.PI * 0.44 },
    timeLimit: 120,
    bounty: 1750,
    mission: { name: 'Rapids Rocket', desc: 'Reach 115 km/h peak speed', minPeakKmh: 115 },
    damageMult: 1.32,
    fogScale: 0.85,
    sunTint: 0xeed599,
    checkpoints: [
      { x: 74, z: 148, label: 'Rooted Bend' },
      { x: 132, z: 92, label: 'East Mud Bend' },
      { x: 138, z: 22, label: 'Rapids Fork' },
      { x: 92, z: -18, label: 'Rocky Rapids' },
      { x: 38, z: -32, label: 'Cascade Mist' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
    ],
  },
  {
    id: 14,
    map: 'forest',
    name: 'Root Hollow Climb',
    tier: 'MEDIUM',
    courseStyle: 'Fallen Trunk Slalom · Steep Roots',
    gripScale: 0.87,
    mudDrag: 1.16,
    hazardLevel: 4,
    spawn: { x: 0, z: 166, h: 0 },
    timeLimit: 132,
    bounty: 1950,
    mission: { name: 'Root Untouched', desc: 'Zero rock or cliff hits', maxRockHits: 0 },
    damageMult: 1.42,
    fogScale: 0.82,
    sunTint: 0xe8cc8c,
    checkpoints: [
      { x: 16, z: 112, label: 'Mud Entry' },
      { x: 8, z: -2, label: 'Stream Ford' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: -44, z: -152, label: 'North Saddle' },
      { x: -144, z: -162, label: 'Canopy Crest' },
      { x: -206, z: -90, label: 'Timber Drop' },
      { x: -158, z: -68, label: 'West Spur' },
    ],
  },
  {
    id: 15,
    map: 'forest',
    name: 'Mud Pit Switchbacks',
    tier: 'MEDIUM',
    courseStyle: 'Deep Rut Bowls · Bog Chicane',
    gripScale: 0.84,
    mudDrag: 1.22,
    hazardLevel: 5,
    spawn: { x: -44, z: -152, h: Math.PI * 0.48 },
    timeLimit: 138,
    bounty: 2200,
    mission: { name: 'Bog Blitz', desc: '≥ 20s left & ≤ 10% dmg', minTimeLeft: 20, maxDamagePct: 10 },
    damageMult: 1.52,
    fogScale: 0.80,
    sunTint: 0xe2c482,
    checkpoints: [
      { x: 34, z: -168, label: 'North Bog Trench' },
      { x: 124, z: -146, label: 'Slick Turn' },
      { x: 186, z: -86, label: 'Deep Rut Pit' },
      { x: 204, z: 10, label: 'Bamboo Bend' },
      { x: 138, z: 22, label: 'Rapids Connector' },
      { x: 132, z: 92, label: 'East Mud Bend' },
      { x: 74, z: 148, label: 'Lower Trail' },
    ],
  },
  {
    id: 16,
    map: 'forest',
    name: 'Waterfall Arch Passage',
    tier: 'MEDIUM',
    courseStyle: 'Arch Canyon · River Boulders',
    gripScale: 0.82,
    mudDrag: 1.25,
    hazardLevel: 6,
    spawn: { x: 178, z: 116, h: -Math.PI * 0.14 },
    timeLimit: 142,
    bounty: 2450,
    mission: { name: 'Arch Momentum', desc: 'Brake ≤ 6s & ≤ 5% dmg', maxBrakeSec: 6, maxDamagePct: 5 },
    damageMult: 1.62,
    fogScale: 0.78,
    sunTint: 0xdcc082,
    checkpoints: [
      { x: 204, z: 10, label: 'East Fork' },
      { x: 138, z: 22, label: 'Rapids Gate' },
      { x: 92, z: -18, label: 'Stream Wash' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: -92, z: -48, label: 'West Arch Exit' },
      { x: -158, z: -68, label: 'Fern Gorge' },
      { x: -206, z: -90, label: 'Rain Shelf' },
      { x: -212, z: 22, label: 'West Canyon' },
    ],
  },
  {
    id: 17,
    map: 'forest',
    name: 'Monsoon Bog Crossing',
    tier: 'MEDIUM',
    courseStyle: 'Flooded Corduroy · Monsoon Mist',
    gripScale: 0.79,
    mudDrag: 1.30,
    hazardLevel: 7,
    spawn: { x: -212, z: 22, h: Math.PI * 0.88 },
    timeLimit: 148,
    bounty: 2750,
    mission: { name: 'Monsoon Sprint', desc: 'Hit 130 km/h & zero recovers', minPeakKmh: 130, maxRecoveries: 0 },
    damageMult: 1.72,
    fogScale: 0.76,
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
    ],
  },
  {
    id: 18,
    map: 'forest',
    name: 'Redwood Ridge Gauntlet',
    tier: 'EXTREME',
    courseStyle: 'Narrow Alleys · Log Jumps',
    gripScale: 0.77,
    mudDrag: 1.35,
    hazardLevel: 8,
    spawn: { x: 34, z: -168, h: -Math.PI * 0.52 },
    timeLimit: 158,
    bounty: 3100,
    mission: { name: 'Redwood Razor', desc: 'Zero rock hits & zero recovers', maxRockHits: 0, maxRecoveries: 0 },
    damageMult: 1.84,
    fogScale: 0.73,
    sunTint: 0xcab07d,
    checkpoints: [
      { x: -44, z: -152, label: 'North Saddle' },
      { x: -144, z: -162, label: 'Giant Trunks' },
      { x: -206, z: -90, label: 'West Drop' },
      { x: -212, z: 22, label: 'Rain Canyon' },
      { x: -178, z: 128, label: 'Swamp Hairpin' },
      { x: -98, z: 194, label: 'Bog Floor' },
      { x: 10, z: 214, label: 'Deep Trench' },
      { x: 108, z: 188, label: 'Root Maze' },
      { x: 178, z: 116, label: 'East Ascent' },
    ],
  },
  {
    id: 19,
    map: 'forest',
    name: 'Deep Rainforest Chaos',
    tier: 'EXTREME',
    courseStyle: 'Boulder Canyon · Heavy Rain',
    gripScale: 0.74,
    mudDrag: 1.40,
    hazardLevel: 9,
    spawn: { x: 178, z: 116, h: -Math.PI * 0.14 },
    timeLimit: 168,
    bounty: 3500,
    mission: { name: 'Chaos Surge', desc: '150 km/h, ≥25s left & ≤10% dmg', minPeakKmh: 150, minTimeLeft: 25, maxDamagePct: 10 },
    damageMult: 1.96,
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
      { x: 92, z: -18, label: 'Rapids Run' },
      { x: 132, z: 92, label: 'Mud Bend' },
      { x: 0, z: 166, label: 'Base Camp Finish' },
    ],
  },
  {
    id: 20,
    map: 'forest',
    name: 'Emerald Abyss Finale',
    tier: 'EXTREME',
    courseStyle: 'Full Rainforest Circuit · Apex Chaos',
    gripScale: 0.72,
    mudDrag: 1.45,
    hazardLevel: 10,
    spawn: { x: 0, z: 166, h: 0 },
    timeLimit: 205, // 3 minutes 25 seconds — tough but fair finale
    bounty: 4200,
    mission: { name: 'Legend of Kashmir', desc: '0 rec, ≤5% dmg & ≥30s left', maxRecoveries: 0, maxDamagePct: 5, minTimeLeft: 30 },
    damageMult: 2.10,
    fogScale: 0.66,
    sunTint: 0xbda478,
    checkpoints: [
      { x: 16, z: 112, label: 'Mud Entry' },
      { x: -10, z: -42, label: 'Waterfall Arch' },
      { x: -44, z: -152, label: 'North Saddle' },
      { x: -144, z: -162, label: 'Redwood Peak' },
      { x: -206, z: -90, label: 'West Abyss' },
      { x: -212, z: 22, label: 'Rain Canyon' },
      { x: -178, z: 128, label: 'Monsoon Swamp' },
      { x: 10, z: 214, label: 'Bog Trench' },
      { x: 178, z: 116, label: 'East Washout' },
      { x: 204, z: 10, label: 'Boulder Rapids' },
      { x: 186, z: -86, label: 'Slick Switchback' },
      { x: 34, z: -168, label: 'Abyss Finish' },
    ],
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
  };
}

export function getLevelById(id) {
  return LEVELS.find((l) => l.id === id) || LEVELS[0];
}

export function getLevelsForMap(mapId) {
  return LEVELS.filter((l) => (l.map || 'valley') === mapId);
}

// Temporarily unlock all maps, levels (1–20), and vehicles for testing
export const TESTING_UNLOCK_ALL = true;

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
 * Ensures zero checkpoints overlap ANY solid world element (houses, temples, trees,
 * rocks, fences, crates, barrels, cairns, terrace walls, cliffs, fallen logs).
 * Mutates checkpoint x/z in place using a deterministic expanding spiral search
 * picking the nearest clear spot (preferring proximity to the road if roadDistAt is provided).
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

  const isClear = (cx, cz) => {
    if (Math.abs(cx) > maxBound || Math.abs(cz) > maxBound) return false;
    for (let i = 0; i < obsList.length; i++) {
      const o = obsList[i];
      const need = o.r + margin;
      const dx = cx - o.x;
      const dz = cz - o.z;
      if (dx * dx + dz * dz < need * need) return false;
    }
    return true;
  };

  let relocatedCount = 0;
  for (const lv of levels) {
    for (const cp of lv.checkpoints) {
      if (isClear(cp.x, cp.z)) continue;
      let best = null;
      let bestScore = Infinity;
      for (let rad = 2; rad <= 30; rad += 2) {
        for (let k = 0; k < 20; k++) {
          const ang = (k / 20) * Math.PI * 2;
          const nx = cp.x + Math.cos(ang) * rad;
          const nz = cp.z + Math.sin(ang) * rad;
          if (!isClear(nx, nz)) continue;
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
        cp.x = Math.round(best.x * 10) / 10;
        cp.z = Math.round(best.z * 10) / 10;
        relocatedCount++;
      }
    }
  }
  return relocatedCount;
}

export function computeStars(level, timeLeft, carDamage = 0) {
  const ratio = timeLeft / Math.max(1, level.timeLimit);
  if (ratio >= 0.42 && carDamage < 0.35) return 3;
  if (ratio >= 0.22 && carDamage < 0.65) return 2;
  return 1;
}

export function formatTime(sec) {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

const STORAGE_KEY = 'kashmir_rally_progress_v1';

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

export function replaceLevelProgress(nextData) {
  const clean = {};
  if (nextData && typeof nextData === 'object') {
    for (const [k, v] of Object.entries(nextData)) {
      if (!/^\d{1,3}$/.test(String(k)) || !v || typeof v !== 'object') continue;
      clean[k] = {
        stars: Math.max(0, Math.min(3, Math.floor(Number(v.stars) || 0))),
        bestTime: Math.max(0, Number(v.bestTime) || 0),
      };
    }
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage quota errors safely
  }
  return clean;
}
