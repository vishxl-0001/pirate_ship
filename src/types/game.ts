export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';

export type CameraMode = 'rear' | 'side' | 'tactical';

export type WeatherType =
  | 'calm'
  | 'cloudy'
  | 'heavy_wind'
  | 'fog'
  | 'rain'
  | 'thunderstorm'
  | 'electrical_storm'
  | 'hurricane';

export type MonsterType =
  | 'kraken'
  | 'anglerfish'
  | 'serpent'
  | 'shark'
  | 'leviathan';

export type MonsterAIState =
  | 'idle'
  | 'swimming'
  | 'searching'
  | 'approaching'
  | 'telegraphing'
  | 'attacking'
  | 'recoiling'
  | 'retreating'
  | 'defeated';

export type WeaponType =
  | 'cannon'
  | 'harpoon'
  | 'depth_charge'
  | 'stormfire'
  | 'krakenbreaker'
  | 'boost';

export type ScreenMode =
  | 'main_menu'
  | 'world_map'
  | 'treasury'
  | 'shipyard'
  | 'playing'
  | 'paused'
  | 'victory'
  | 'game_over';

export interface GraphicsSettings {
  preset: GraphicsPreset;
  pixelRatio: number;
  oceanSegments: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  maxParticles: number;
  rainCount: number;
  godRaysEnabled: boolean;
  wakeMaxPoints: number;
  adaptiveResolution: boolean;
}

export interface WeatherParams {
  type: WeatherType;
  label: string;
  waveAmplitude: number;
  waveSteepness: number;
  windSpeed: number;
  fogDensity: number;
  rainIntensity: number;
  lightningFrequency: number;
  skyDarkness: number;
  sunElevation: number;
  isWarning: boolean;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface LevelConfig {
  id: number;
  name: string;
  regionId: number;
  regionName: string;
  startPosition: Vec2;
  startHeadingRad: number;
  destinationPosition: Vec2;
  arrivalRadius: number;
  finishLineWidth: number;
  navigationBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  requiredDistanceMeters: number;
  enemyTypes: MonsterType[];
  spawnIntervalSeconds: number;
  creatureHealthMultiplier: number;
  creatureSpeedMultiplier: number;
  weatherSequence: WeatherType[];
  waveIntensity: number;
  difficulty: 'Moderate' | 'Perilous' | 'Treacherous' | 'Abyssal';
  rewardGold: number;
  hasBossEncounter: boolean;
  bossType?: MonsterType;
  unlockRequirement: number;
}

export interface ShipStatus {
  id: string;
  name: string;
  isFlagship: boolean;
  hp: number;
  maxHp: number;
  captured: boolean;
  sunk: boolean;
}

export interface RadarBlip {
  id: number;
  dx: number; // relative to flagship X
  dz: number; // relative to flagship Z
  type: MonsterType;
  state: MonsterAIState;
  isTarget: boolean;
}

export interface TargetHUDInfo {
  id: number;
  name: string;
  hp: number;
  maxHp: number;
  distanceMeters: number;
  state: MonsterAIState;
  screenX: number; // 0..1
  screenY: number; // 0..1
  visible: boolean;
}

export interface WeaponSlotHUD {
  type: WeaponType;
  label: string;
  key: string;
  cooldownFrac: number; // 0 = ready, 0..1 = remaining
  ammo: number | null; // null = unlimited
  maxAmmo: number | null;
  selected: boolean;
  disabled: boolean;
}

export interface GameHUDState {
  levelId: number;
  levelName: string;
  regionName: string;
  distanceMeters: number; // Remaining or traveled? Wait: let's provide both explicitly!
  totalDistanceTraveled: number;
  remainingObjectiveDistance: number;
  requiredDistanceMeters: number;
  destinationBearingDeg: number;
  headingDeg: number;
  compassHeadingDeg: number;
  compassBearingDeg: number;
  signedTurnDeg: number;
  customPin: Vec2 | null;
  projectedDest?: { screenX: number; screenY: number; inFront: boolean; distanceMeters: number };
  worldX: number;
  worldZ: number;
  destinationX: number;
  destinationZ: number;
  escortPositions: Vec2[];
  fleet: ShipStatus[];
  cameraMode: CameraMode;
  weather: WeatherType;
  weatherLabel: string;
  weatherWarning: boolean;
  shipSpeedKnots: number;
  windAngleDeg: number;
  boostCooldownFrac: number;
  boostActive: boolean;
  weapons: WeaponSlotHUD[];
  radarBlips: RadarBlip[];
  flagshipHeading: number;
  target: TargetHUDInfo | null;
  gold: number;
  cargoGold: number;
  cargoEmeralds: number;
  cargoRelics: number;
  treasureBlips: { x: number; z: number; color: string }[];
  bossRequiredRemaining: boolean;
}
