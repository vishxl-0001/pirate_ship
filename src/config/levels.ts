import { LevelConfig, MonsterType, WeatherType } from '../types/game';

export interface OceanRegion {
  id: number;
  name: string;
  subtitle: string;
  levelStart: number;
  levelEnd: number;
  themeColor: string;
}

export const OCEAN_REGIONS: OceanRegion[] = [
  { id: 1, name: 'Shattered Shoals', subtitle: 'Reef-choked outer passages', levelStart: 1, levelEnd: 20, themeColor: '#287C89' },
  { id: 2, name: "Kraken's Trench", subtitle: 'Bottomless abyssal rift', levelStart: 21, levelEnd: 40, themeColor: '#316278' },
  { id: 3, name: 'Siren Straits', subtitle: 'Fog-bound haunted waters', levelStart: 41, levelEnd: 60, themeColor: '#4A6F6E' },
  { id: 4, name: 'Obsidian Sea', subtitle: 'Volcanic ash & lightning', levelStart: 61, levelEnd: 80, themeColor: '#5B4F6B' },
  { id: 5, name: 'Tempest Reach', subtitle: 'Perpetual hurricane belt', levelStart: 81, levelEnd: 100, themeColor: '#7A5442' },
  { id: 6, name: 'The Sunless Deep', subtitle: 'Domain of the Ghost Leviathan', levelStart: 101, levelEnd: 120, themeColor: '#8B3538' },
];

const VOYAGE_PREFIXES = [
  'Broken Reef', 'Blackwater Drift', 'Deadman’s Wake', 'Corsair’s Run',
  'Sunken Bastion', 'Grey Squall', 'Serpent’s Pass', 'Iron Sound',
  'Lantern Watch', 'Abyssal Gate', 'Maelstrom Edge', 'Leviathan’s Maw',
];

const ALL_MONSTERS: MonsterType[] = ['anglerfish', 'serpent', 'shark', 'kraken'];

const WEATHER_PROGRESSION: WeatherType[][] = [
  ['cloudy', 'heavy_wind', 'rain'],
  ['heavy_wind', 'fog', 'thunderstorm'],
  ['thunderstorm', 'electrical_storm', 'hurricane'],
  ['fog', 'rain', 'thunderstorm'],
  ['calm', 'cloudy', 'heavy_wind', 'electrical_storm'],
];

function buildNavData(dist: number, startHeadingRad = 0) {
  const destX = Math.cos(startHeadingRad) * dist;
  const destZ = -Math.sin(startHeadingRad) * dist;
  const pad = Math.max(450, dist * 0.65);
  return {
    startPosition: { x: 0, z: 0 },
    startHeadingRad,
    destinationPosition: { x: destX, z: destZ },
    arrivalRadius: 32,
    finishLineWidth: 90,
    navigationBounds: {
      minX: Math.min(0, destX) - pad,
      maxX: Math.max(0, destX) + pad,
      minZ: Math.min(0, destZ) - pad,
      maxZ: Math.max(0, destZ) + pad,
    },
  };
}

export const DEMO_LEVELS: LevelConfig[] = [
  {
    id: 1,
    name: 'Shattered Shoals',
    regionId: 1,
    regionName: 'Shattered Shoals',
    ...buildNavData(420, 0),
    requiredDistanceMeters: 420,
    enemyTypes: ['anglerfish', 'serpent', 'kraken'],
    spawnIntervalSeconds: 7.5,
    creatureHealthMultiplier: 1.0,
    creatureSpeedMultiplier: 0.95,
    weatherSequence: ['cloudy', 'heavy_wind', 'rain'],
    waveIntensity: 0.9,
    difficulty: 'Moderate',
    rewardGold: 180,
    hasBossEncounter: false,
    unlockRequirement: 0,
  },
  {
    id: 2,
    name: "Kraken's Trench",
    regionId: 1,
    regionName: 'Shattered Shoals',
    ...buildNavData(620, 0.25),
    requiredDistanceMeters: 620,
    enemyTypes: ['anglerfish', 'serpent', 'kraken', 'shark'],
    spawnIntervalSeconds: 6.2,
    creatureHealthMultiplier: 1.2,
    creatureSpeedMultiplier: 1.08,
    weatherSequence: ['heavy_wind', 'fog', 'thunderstorm'],
    waveIntensity: 1.18,
    difficulty: 'Perilous',
    rewardGold: 260,
    hasBossEncounter: true,
    bossType: 'kraken',
    unlockRequirement: 1,
  },
  {
    id: 3,
    name: 'Abyssal Maelstrom',
    regionId: 1,
    regionName: 'Shattered Shoals',
    ...buildNavData(820, -0.3),
    requiredDistanceMeters: 820,
    enemyTypes: ['kraken', 'anglerfish', 'serpent', 'shark'],
    spawnIntervalSeconds: 5.2,
    creatureHealthMultiplier: 1.4,
    creatureSpeedMultiplier: 1.18,
    weatherSequence: ['thunderstorm', 'electrical_storm', 'hurricane'],
    waveIntensity: 1.45,
    difficulty: 'Abyssal',
    rewardGold: 420,
    hasBossEncounter: true,
    bossType: 'leviathan',
    unlockRequirement: 2,
  },
];

export const TOTAL_CAMPAIGN_LEVELS = 120;

export function getLevelConfig(levelId: number): LevelConfig {
  const clamped = Math.max(1, Math.min(TOTAL_CAMPAIGN_LEVELS, levelId));
  const demo = DEMO_LEVELS.find((l) => l.id === clamped);
  if (demo) return demo;

  const region = OCEAN_REGIONS.find((r) => clamped >= r.levelStart && clamped <= r.levelEnd) || OCEAN_REGIONS[0];
  const localIdx = clamped - region.levelStart;
  const prefix = VOYAGE_PREFIXES[localIdx % VOYAGE_PREFIXES.length];
  const weatherIndex = (clamped - 1) % WEATHER_PROGRESSION.length;
  const enemyPoolCount = Math.min(ALL_MONSTERS.length, 2 + Math.floor(clamped / 5));

  const difficulty: LevelConfig['difficulty'] =
    clamped < 25 ? 'Moderate' : clamped < 60 ? 'Perilous' : clamped < 95 ? 'Treacherous' : 'Abyssal';

  const hasBoss = clamped % 5 === 0;
  // Smooth, non-regressing campaign distance (Level 1=420, 2=620, 3=820, 4+=850..2650m)
  const dist = 850 + Math.min(1800, (clamped - 4) * 45);
  const startHeading = ((clamped * 0.47) % (Math.PI * 2));

  return {
    id: clamped,
    name: `${prefix} ${Math.floor(localIdx / VOYAGE_PREFIXES.length) > 0 ? 'II' : ''}`.trim(),
    regionId: region.id,
    regionName: region.name,
    ...buildNavData(dist, startHeading),
    requiredDistanceMeters: dist,
    enemyTypes: ALL_MONSTERS.slice(0, enemyPoolCount),
    spawnIntervalSeconds: Math.max(2.6, 7.2 - clamped * 0.038),
    creatureHealthMultiplier: 1 + (clamped - 1) * 0.08,
    creatureSpeedMultiplier: Math.min(1.9, 1 + (clamped - 1) * 0.015),
    weatherSequence: WEATHER_PROGRESSION[weatherIndex],
    waveIntensity: Math.min(2.1, 0.9 + (clamped % 5) * 0.25),
    difficulty,
    rewardGold: 180 + clamped * 18 + (hasBoss ? 150 : 0),
    hasBossEncounter: hasBoss,
    bossType: clamped % 10 === 0 ? 'leviathan' : 'kraken',
    unlockRequirement: clamped - 1,
  };
}
