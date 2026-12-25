import './style.css';
import * as THREE from 'three';
import { GRAPHICS_PRESETS } from './config/graphics';
import { getLevelConfig, TOTAL_CAMPAIGN_LEVELS } from './config/levels';
import { CameraMode, LevelConfig, ScreenMode, WeaponType } from './types/game';
import { createProceduralTextures } from './rendering/ProceduralTextures';
import { ModelLoader } from './assets/ModelLoader';
import { PostProcessingPipeline } from './rendering/PostProcessing';
import { SoundEngine } from './audio/SoundEngine';
import { OceanSystem } from './world/OceanSystem';
import { SkyWeatherSystem } from './world/SkyWeatherSystem';
import { PirateShip } from './entities/PirateShip';
import { CameraController } from './camera/CameraController';
import { ParticleSystem } from './rendering/ParticleSystem';
import { SeaMonsterManager } from './entities/SeaMonsters';
import { CombatSystem } from './combat/CombatSystem';
import { GameStateManager } from './state/GameState';
import { EconomyManager, ACHIEVEMENTS } from './economy/EconomyManager';
import { InventoryManager } from './inventory/InventoryManager';
import { CollectibleSystem } from './collectibles/CollectibleSystem';
import { TreasureSpawner } from './collectibles/TreasureSpawner';
import { DrownedBellMission } from './missions/DrownedBellMission';
import { COLLECTIBLE_CATALOG, RARITY_COLORS } from './config/collectibles';
import { NavigationSystem } from './navigation/NavigationSystem';
import { MainMenu } from './ui/MainMenu';
import { WorldMap } from './ui/WorldMap';
import { TreasuryScreen } from './ui/Treasury';
import { Shipyard } from './ui/Shipyard';
import { HUD } from './ui/HUD';
import { PauseSettingsModal } from './ui/SettingsModal';
import { EndScreens } from './ui/EndScreens';
import { CinematicOverlay } from './ui/CinematicOverlay';
import { DebugOverlay } from './ui/DebugOverlay';
import { TouchControls, SailDetent } from './input/TouchControls';
import { VoyageChart } from './ui/VoyageChart';

class AbyssalWatchGame {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private cameraCtrl: CameraController;
  private postProc: PostProcessingPipeline;
  private sound = new SoundEngine();
  private state = new GameStateManager();
  private economy = new EconomyManager(this.state);
  private inventory = new InventoryManager(this.state);
  private modelLoader = new ModelLoader();
  private textures = createProceduralTextures();

  private settings = GRAPHICS_PRESETS[this.state.data.settings.graphicsPreset];

  private ocean: OceanSystem;
  private skyWeather: SkyWeatherSystem;
  private particles: ParticleSystem;
  private monsterMgr: SeaMonsterManager;
  private collectibles: CollectibleSystem;
  private drownedBell: DrownedBellMission;
  private combat: CombatSystem;
  private nav = new NavigationSystem();
  private destBeaconGroup = new THREE.Group();
  private destBuoys: THREE.Mesh[] = [];
  private destBeams: THREE.Mesh[] = [];

  private mainMenu: MainMenu;
  private worldMap: WorldMap;
  private treasury: TreasuryScreen;
  private shipyard: Shipyard;
  private hud: HUD;
  private pauseModal: PauseSettingsModal;
  private endScreens: EndScreens;
  private cinematicOverlay: CinematicOverlay;
  private debugOverlay: DebugOverlay;
  private touchControls: TouchControls;
  private voyageChart: VoyageChart;
  private batteryAccumDt = 0;

  private fleet: PirateShip[] = [];
  private flagship!: PirateShip;

  private screenMode: ScreenMode = 'main_menu';
  private levelConfig: LevelConfig = getLevelConfig(1);
  private currentVoyageId = '';
  private voyageFinalized = false;
  private simTime = 0;
  private voyageElapsedSec = 0;
  private spawnTimer = 2.0;
  private bossSpawned = false;
  private bossEntityId: number | null = null;
  private bossDefeated = false;
  private rawFrameTimeMs = 16.67;
  private enemiesDefeated = 0;
  private sinkingTimer = -1;
  private defeatCause = '';
  private victoryDelayTimer = -1;
  private spaceConsumedByIntro = false;
  private lastHoldFullToastTime = -10;
  private settledOutcome: {
    voyageId: string;
    kind: 'victory' | 'defeat';
    distanceMeters: number;
    elapsedSec: number;
    survived: number;
    lost: number;
    enemiesDefeated: number;
    bossDefeated: boolean;
    cargoGold: number;
  } | null = null;

  private keys = new Set<string>();
  private lastFrameTime = performance.now();
  private fpsSamples: number[] = [];
  private isDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  constructor() {
    const app = document.getElementById('app')!;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(this.settings.pixelRatio * this.state.data.settings.resolutionScale);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.settings.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    app.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.cameraCtrl = new CameraController(window.innerWidth / window.innerHeight);
    this.postProc = new PostProcessingPipeline(
      this.renderer,
      this.scene,
      this.cameraCtrl.camera,
      this.settings
    );

    this.ocean = new OceanSystem(this.scene, this.settings);
    this.skyWeather = new SkyWeatherSystem(this.scene, this.renderer, this.settings);
    this.particles = new ParticleSystem(this.scene, this.textures.softParticle, this.settings.maxParticles);
    this.monsterMgr = new SeaMonsterManager(
      this.scene,
      this.textures,
      this.modelLoader,
      () => this.state.data.settings.graphicsPreset
    );
    this.collectibles = new CollectibleSystem(this.scene);
    this.drownedBell = new DrownedBellMission(this.scene);
    this.combat = new CombatSystem(this.scene);

    // Build all screens
    this.mainMenu = new MainMenu(app, this.state, this.sound, {
      onContinue: () => this.startVoyage(this.state.data.currentLevel),
      onNewCampaign: () => {
        this.state.resetCampaign();
        this.startVoyage(1);
      },
      onOpenWorldMap: () => this.setScreen('world_map'),
      onOpenTreasury: () => this.setScreen('treasury'),
      onOpenShipyard: () => this.setScreen('shipyard'),
      onOpenSettings: () => this.pauseModal.open(false, 'settings'),
    });

    this.worldMap = new WorldMap(
      app,
      this.state,
      this.sound,
      (levelId) => this.startVoyage(levelId),
      () => this.setScreen('main_menu')
    );

    this.treasury = new TreasuryScreen(
      app,
      this.state,
      this.inventory,
      this.sound,
      () => this.setScreen('main_menu')
    );

    this.shipyard = new Shipyard(
      app,
      this.state,
      this.economy,
      this.sound,
      () => this.applyFleetCustomization(),
      () => this.setScreen('main_menu')
    );

    this.hud = new HUD(app, {
      onSelectCamera: (mode) => this.setCameraMode(mode),
      onSelectWeapon: (w) => this.handleWeaponSelectOrFire(w),
      onTogglePause: () => this.togglePause(),
      onOpenChart: () => this.openVoyageChart(),
    });

    this.touchControls = new TouchControls(app, () => this.state.data.settings, {
      onFirePress: () => {
        if (this.screenMode !== 'playing' || this.sinkingTimer >= 0 || this.victoryDelayTimer >= 0) return;
        this.combat.fireSelectedWeapon(
          this.flagship,
          this.monsterMgr.monsters,
          this.particles,
          this.sound,
          this.cameraCtrl,
          this.state
        );
      },
      onTargetCycle: () => {
        if (this.screenMode !== 'playing') return;
        this.combat.cycleTarget(this.flagship.position, this.monsterMgr.monsters);
      },
      onSelectWeapon: (w) => {
        this.combat.selectedWeapon = w;
      },
      onBoost: () => {
        if (this.screenMode !== 'playing') return;
        this.combat.activateBoost(this.flagship, this.state);
      },
      onCycleCamera: () => {
        if (this.screenMode !== 'playing') return;
        this.cameraCtrl.cycleMode(this.ocean, this.getFleetCenter().z);
      },
      onRecenterCamera: () => {
        this.cameraCtrl.recenter();
      },
      onLookDrag: (normDx, normDy) => {
        if (this.screenMode === 'shipyard') {
          this.cameraCtrl.adjustOrbit(normDx * window.innerWidth * 0.5, normDy * window.innerHeight * 0.5);
          return;
        }
        if (this.screenMode !== 'playing') return;
        const s = this.state.data.settings;
        const mult = this.combat.lockedTargetId !== null ? s.aimingSensitivity : 1.0;
        this.cameraCtrl.adjustLookNormalized(
          normDx * mult,
          normDy * mult,
          s.horizontalLookDeg,
          s.verticalLookDeg,
          s.invertY
        );
      },
      onPinchZoom: (normDelta) => {
        if (this.screenMode === 'playing' || this.screenMode === 'shipyard') {
          this.cameraCtrl.adjustPinchZoom(normDelta);
        }
      },
      onTapWorld: (clientX, clientY) => {
        if (this.screenMode !== 'playing') return;
        this.tryTapTargetCreature(clientX, clientY);
      },
      onSailDetent: (detent: SailDetent) => {
        const map: Record<SailDetent, number> = { full: 1.0, half: 0.5, stop: 0.0, rev: -0.25 };
        this.flagship.targetThrottle = map[detent];
      },
      onUIFeedback: (kind) => {
        if (kind === 'invalid') this.sound.playUIInvalid();
        else this.sound.playUIClick();
      },
    });

    this.voyageChart = new VoyageChart(
      app,
      () => {
        if (this.screenMode === 'paused') {
          this.sound.setPaused(false);
          this.screenMode = 'playing';
          const s = this.state.data.settings;
          this.hud.setVisible(true, s.hudScale, s.highContrastText, s.mirroredControls);
          this.touchControls.setVisible(true, this.isTouchUIActive());
        }
      },
      (x, z) => this.nav.setCustomPin(x, z),
      () => this.nav.clearCustomPin()
    );

    this.pauseModal = new PauseSettingsModal(app, this.state, this.sound, {
      onResume: () => this.togglePause(),
      onRestart: () => {
        this.pauseModal.close();
        this.startVoyage(this.levelConfig.id);
      },
      onReturnToMap: () => {
        this.pauseModal.close();
        this.setScreen('world_map');
      },
      onSettingsChanged: () => this.applySettings(),
    });

    this.endScreens = new EndScreens(app, this.sound, {
      onNextVoyage: () => {
        this.endScreens.hide();
        this.startVoyage(Math.min(TOTAL_CAMPAIGN_LEVELS, this.levelConfig.id + 1));
      },
      onRetryVoyage: () => {
        this.endScreens.hide();
        this.startVoyage(this.levelConfig.id);
      },
      onReturnToMap: () => {
        this.endScreens.hide();
        this.setScreen('world_map');
      },
      onVisitShipyard: () => {
        this.endScreens.hide();
        this.setScreen('shipyard');
      },
      onViewTreasury: () => {
        this.endScreens.hide();
        this.setScreen('treasury');
      },
    });

    this.cinematicOverlay = new CinematicOverlay(app);
    this.debugOverlay = new DebugOverlay(app);

    // Destination Twin-Buoy & Light Beacon in 3D world
    const buoyGeo = new THREE.CylinderGeometry(1.1, 1.4, 5.5, 8);
    const buoyMat = new THREE.MeshStandardMaterial({ color: 0xc5a46d, emissive: 0xc5a46d, emissiveIntensity: 0.7 });
    const beamGeo = new THREE.CylinderGeometry(0.45, 1.8, 70, 12, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xc5a46d, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const buoy = new THREE.Mesh(buoyGeo, buoyMat);
      buoy.position.set(0, 2.0, side * 45);
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(0, 35, side * 45);
      this.destBuoys.push(buoy);
      this.destBeams.push(beam);
      this.destBeaconGroup.add(buoy, beam);
    }
    this.scene.add(this.destBeaconGroup);

    this.setupFleet();
    this.applySettings();
    this.applyFleetCustomization();
    this.setScreen('main_menu');
    this.bindInputs();

    // Preload local GLB hero & LOD1 assets
    void Promise.all([
      this.modelLoader.tryLoadGLB('black_gale', './models/black_gale.glb'),
      this.modelLoader.tryLoadGLB('kraken', './models/kraken.glb'),
      this.modelLoader.tryLoadGLB('kraken_lod1', './models/kraken_lod1.glb'),
    ]);

    window.addEventListener('resize', () => {
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.cameraCtrl.resize(window.innerWidth / window.innerHeight);
      this.postProc.resize(window.innerWidth, window.innerHeight, this.renderer.getPixelRatio());
      this.syncTouchUIMode();
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchControls.resetAllHolds();
      if (this.screenMode === 'playing') this.togglePause();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.keys.clear();
        this.touchControls.resetAllHolds();
        if (this.screenMode === 'playing') this.togglePause();
      }
    });

    window.addEventListener('orientationchange', () => {
      this.keys.clear();
      this.touchControls.resetAllHolds();
      this.syncTouchUIMode();
    });

    requestAnimationFrame((t) => this.loop(t));
  }

  private setupFleet(): void {
    const configs = [
      { id: 'flagship', name: 'Black Gale', isFlagship: true, scale: 1.08, offsetX: 0, offsetZ: 0, maxHp: 100 },
      { id: 'escort_n', name: 'Sea Wolf', isFlagship: false, scale: 0.78, offsetX: 20, offsetZ: -22, maxHp: 100 },
      { id: 'escort_s', name: 'Iron Wake', isFlagship: false, scale: 0.78, offsetX: -14, offsetZ: 21, maxHp: 100 },
    ];
    for (const cfg of configs) {
      const ship = new PirateShip(this.scene, cfg, this.textures, this.settings.wakeMaxPoints);
      this.fleet.push(ship);
      if (cfg.isFlagship) this.flagship = ship;
    }
  }

  private applyFleetCustomization(): void {
    const bonuses = this.state.getGameplayBonuses();
    for (const ship of this.fleet) {
      ship.applyCustomization(this.state.data.customization);
      if (ship.isFlagship) {
        ship.name = bonuses.shipDef.name;
        ship.scale = bonuses.shipDef.scale;
        ship.maxHp = bonuses.flagshipMaxHp;
        ship.hp = Math.min(ship.hp, ship.maxHp);
        ship.root.scale.setScalar(bonuses.shipDef.scale);
        ship.setVesselSilhouette(bonuses.shipDef.id);
      }
    }
  }

  private isTouchUIActive(): boolean {
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      window.innerWidth <= 960
    );
  }

  private syncTouchUIMode(): void {
    const touchActive = this.isTouchUIActive();
    document.body.classList.toggle('touch-ui', touchActive);
    document.body.classList.toggle('playing-active', this.screenMode === 'playing');
    this.touchControls.setVisible(this.screenMode === 'playing', touchActive);
  }

  private openVoyageChart(): void {
    if (this.screenMode !== 'playing') return;
    this.keys.clear();
    this.touchControls.resetAllHolds();
    this.screenMode = 'paused';
    this.sound.setPaused(true);
    this.touchControls.setVisible(false, this.isTouchUIActive());
    this.voyageChart.open({
      levelName: this.levelConfig.name,
      worldX: this.nav.worldX,
      worldZ: this.nav.worldZ,
      compassHeadingDeg: this.nav.compassHeadingDeg,
      compassBearingDeg: this.nav.compassBearingDeg,
      remainingDistance: this.nav.remainingDistance,
      finishLineA: this.nav.finishLineA,
      finishLineB: this.nav.finishLineB,
      destinationPos: this.nav.destinationPos,
      bounds: this.nav.bounds,
      customPin: this.nav.customPin,
      escorts: this.fleet.filter((s) => !s.isFlagship && !s.sunk).map((s) => ({ x: s.position.x, z: s.position.z })),
      treasures: this.collectibles.entities
        .filter((e) => !e.collected && e.revealed)
        .map((e) => ({ x: e.position.x, z: e.position.z, color: COLLECTIBLE_CATALOG[e.type].colorHex })),
      threats: this.monsterMgr.monsters
        .filter((m) => !m.dead)
        .map((m) => ({ x: m.position.x, z: m.position.z, isBoss: m.id === this.bossEntityId })),
      colliders: this.drownedBell.active ? this.drownedBell.colliders : [],
      bossRequiredRemaining: this.levelConfig.hasBossEncounter && !this.bossDefeated,
    });
  }

  private tryTapTargetCreature(clientX: number, clientY: number): void {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    let bestId: number | null = null;
    let bestDist = 56;
    const proj = new THREE.Vector3();
    for (const m of this.monsterMgr.monsters) {
      if (m.dead) continue;
      proj.copy(m.position).project(this.cameraCtrl.camera);
      if (proj.z > 1) continue;
      const sx = (proj.x * 0.5 + 0.5) * vw;
      const sy = (-proj.y * 0.5 + 0.5) * vh;
      const d = Math.hypot(sx - clientX, sy - clientY);
      if (d < bestDist) {
        bestDist = d;
        bestId = m.id;
      }
    }
    if (bestId !== null) {
      this.combat.lockedTargetId = bestId;
      this.sound.playUIClick();
    }
  }

  private applySettings(): void {
    const s = this.state.data.settings;
    this.settings = GRAPHICS_PRESETS[s.graphicsPreset];
    const perfScale = s.performanceMode === 'battery' ? Math.min(0.8, s.resolutionScale) : s.resolutionScale;
    const pr = this.settings.pixelRatio * perfScale;
    this.renderer.setPixelRatio(pr);
    this.renderer.shadowMap.enabled = s.shadowQuality !== 'off' && this.settings.shadowsEnabled;
    this.ocean.setQuality(this.settings);
    this.skyWeather.setQuality(this.settings);
    this.postProc.setQuality(this.settings);
    this.sound.applySettings(s);
    document.documentElement.style.setProperty('--ctrl-scale', String(s.controlScale));
    this.syncTouchUIMode();
    if (this.screenMode === 'playing') {
      this.hud.setVisible(true, s.hudScale, s.highContrastText, s.mirroredControls);
    }
  }

  private setScreen(mode: ScreenMode): void {
    this.screenMode = mode;
    this.mainMenu.setVisible(mode === 'main_menu');
    this.worldMap.setVisible(mode === 'world_map');
    this.treasury.setVisible(mode === 'treasury');
    this.shipyard.setVisible(mode === 'shipyard');
    const s = this.state.data.settings;
    this.hud.setVisible(mode === 'playing', s.hudScale, s.highContrastText, s.mirroredControls);
    this.syncTouchUIMode();

    if (mode === 'main_menu' || mode === 'world_map') {
      this.sound.setPaused(false);
    }
    if (mode === 'main_menu') {
      this.destBeaconGroup.visible = false;
      this.skyWeather.setTargetWeather('cloudy');
      this.resetShipsForShowcase();
    } else if (mode === 'shipyard') {
      this.destBeaconGroup.visible = false;
      this.skyWeather.setTargetWeather('calm');
      this.resetShipsForShowcase();
    }
  }

  private resetShipsForShowcase(): void {
    this.monsterMgr.clear();
    this.combat.clear();
    for (const ship of this.fleet) {
      ship.captured = false;
      ship.sunk = false;
      ship.sinkProgress = 0;
      ship.hullGroup.position.set(0, 0, 0);
      ship.hullGroup.rotation.set(0, 0, 0);
      ship.heading = 0;
      ship.position.set(ship.targetOffsetX, 0, ship.targetOffsetZ);
      ship.wake.reset(ship.position.x, ship.position.z);
    }
  }

  private startVoyage(levelId: number): void {
    this.cinematicOverlay.cancelIntro();
    this.levelConfig = getLevelConfig(levelId);
    this.currentVoyageId = this.state.createVoyageId(levelId);
    this.voyageFinalized = false;
    this.settledOutcome = null;
    this.spaceConsumedByIntro = false;
    this.lastHoldFullToastTime = -10;
    this.state.data.currentLevel = levelId;
    this.state.save();

    this.nav.resetForLevel(this.levelConfig);
    this.keys.clear();
    this.voyageElapsedSec = 0;
    this.spawnTimer = 2.0;
    this.bossSpawned = false;
    this.bossEntityId = null;
    this.bossDefeated = false;
    this.enemiesDefeated = 0;
    this.sinkingTimer = -1;
    this.victoryDelayTimer = -1;
    this.defeatCause = '';

    this.monsterMgr.clear(this.currentVoyageId);
    this.collectibles.clear();
    this.economy.resetCargo();
    this.combat.resetForVoyage(this.state);
    this.applyFleetCustomization();

    const bonuses = this.state.getGameplayBonuses();
    const h = this.levelConfig.startHeadingRad;
    const cosH = Math.cos(h);
    const sinH = Math.sin(h);

    for (const ship of this.fleet) {
      const maxHp = ship.isFlagship ? bonuses.flagshipMaxHp : bonuses.escortMaxHp;
      if (ship.isFlagship) {
        ship.maxSpeedStat = bonuses.shipDef.maxSpeed;
        ship.turnSpeedStat = bonuses.turnSpeed;
        ship.accelMultStat = bonuses.accelMult;
        ship.speedUpgradeMult = 1 + (this.state.data.upgrades.shipSpeed || 0) * 0.07;
      } else {
        ship.speedUpgradeMult = bonuses.speedMult;
      }

      // Local-space formation placement rotated to startHeadingRad
      const wx = this.levelConfig.startPosition.x + cosH * ship.targetOffsetX - sinH * ship.targetOffsetZ;
      const wz = this.levelConfig.startPosition.z - sinH * ship.targetOffsetX - cosH * ship.targetOffsetZ;
      ship.resetNavigationState(wx, wz, h, 13.5 * bonuses.speedMult, maxHp);
    }

    // Position 3D destination buoys directly at NavigationSystem.finishLineA & finishLineB
    this.destBeaconGroup.visible = true;
    this.destBeaconGroup.position.set(0, 0, 0);
    this.destBeaconGroup.rotation.set(0, 0, 0);
    if (this.destBuoys.length === 2 && this.destBeams.length === 2) {
      this.destBuoys[0].position.set(this.nav.finishLineA.x, 2.0, this.nav.finishLineA.z);
      this.destBeams[0].position.set(this.nav.finishLineA.x, 35.0, this.nav.finishLineA.z);
      this.destBuoys[1].position.set(this.nav.finishLineB.x, 2.0, this.nav.finishLineB.z);
      this.destBeams[1].position.set(this.nav.finishLineB.x, 35.0, this.nav.finishLineB.z);
    }

    this.skyWeather.setTargetWeather(this.levelConfig.weatherSequence[0]);
    this.setCameraMode('rear');
    this.setScreen('playing');

    this.sound.unlock();
    this.sound.setPaused(false);
    this.sound.playDepartureSequence();

    // Spawn deterministic seeded ocean treasures (Safe, Dangerous & Hidden routes)
    TreasureSpawner.populateForLevel(this.levelConfig, this.currentVoyageId, this.collectibles);
    this.drownedBell.setup(this.levelConfig, this.currentVoyageId, this.collectibles);

    // Initial deep-water encounter for immediate atmosphere (suppressed on Level 2 Drowned Bell so Kraken reveal is earned)
    if (this.levelConfig.id !== 2) {
      const m1 = this.monsterMgr.spawnMonster('kraken', this.fleet[1], 1.0, 0.65, this.sound);
      m1.position.y = -24;
    }
    const m2 = this.monsterMgr.spawnMonster('anglerfish', this.flagship, 1.0, 0.65, this.sound);
    m2.position.y = -23;

    const introTitle = this.levelConfig.id === 2 ? `${this.levelConfig.name}: The Drowned Bell` : this.levelConfig.name;
    this.cinematicOverlay.showLevelIntro(
      this.levelConfig.regionName,
      this.levelConfig.id,
      introTitle
    );
  }

  private handleWeaponSelectOrFire(weapon: WeaponType): void {
    this.combat.selectedWeapon = weapon;
    this.combat.fireSelectedWeapon(
      this.flagship,
      this.monsterMgr.monsters,
      this.particles,
      this.sound,
      this.cameraCtrl,
      this.state
    );
  }

  private setCameraMode(mode: CameraMode): void {
    const prev = this.cameraCtrl.mode;
    const center = this.getFleetCenter();
    this.cameraCtrl.setMode(mode, this.ocean, center.z);
    if (prev !== mode) {
      this.sound.playCameraWhoosh(mode === 'side');
    }
  }

  private togglePause(): void {
    if (this.voyageChart.isOpen()) {
      this.voyageChart.close();
      return;
    }
    if (this.screenMode === 'playing') {
      this.keys.clear();
      this.touchControls.resetAllHolds();
      this.screenMode = 'paused';
      this.sound.setPaused(true);
      this.syncTouchUIMode();
      this.pauseModal.open(true, 'pause');
    } else if (this.screenMode === 'paused') {
      this.pauseModal.close();
      this.sound.setPaused(false);
      this.screenMode = 'playing';
      this.syncTouchUIMode();
    }
  }

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      this.sound.unlock();
      const code = e.code;
      this.keys.add(code);

      if (code === 'F4' && import.meta.env.DEV) {
        e.preventDefault();
        this.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mat = (obj as THREE.Mesh).material;
            if (Array.isArray(mat)) {
              mat.forEach((m) => {
                if ('wireframe' in m) {
                  (m as THREE.MeshStandardMaterial).wireframe = !(m as THREE.MeshStandardMaterial).wireframe;
                }
              });
            }
            else if (mat && 'wireframe' in mat) (mat as THREE.MeshStandardMaterial).wireframe = !(mat as THREE.MeshStandardMaterial).wireframe;
          }
        });
        return;
      }

      if (code === 'Escape' || code === 'KeyP') {
        if (this.screenMode === 'playing' || this.screenMode === 'paused') {
          this.togglePause();
        }
        return;
      }

      if (this.screenMode !== 'playing') return;

      if (this.cinematicOverlay.isIntroActive() && code === 'Space') {
        e.preventDefault();
        this.cinematicOverlay.skipIntro();
        this.spaceConsumedByIntro = true;
        return;
      }

      if (this.sinkingTimer >= 0 || this.victoryDelayTimer >= 0 || this.voyageFinalized) {
        return;
      }

      if (code === 'Digit1') this.setCameraMode('rear');
      else if (code === 'Digit2') this.setCameraMode('side');
      else if (code === 'Digit3') this.setCameraMode('tactical');
      else if (code === 'KeyV') this.cameraCtrl.cycleMode(this.ocean, this.getFleetCenter().z);
      else if (code === 'Tab') {
        e.preventDefault();
        this.combat.cycleTarget(this.flagship.position, this.monsterMgr.monsters);
      } else if (code === 'KeyX' || code === 'KeyC') {
        this.combat.clearTarget();
      } else if (code === 'Space') {
        e.preventDefault();
        if (this.spaceConsumedByIntro || e.repeat) return;
        this.combat.fireCannon(this.flagship, this.monsterMgr.monsters, this.particles, this.sound, this.cameraCtrl, this.state);
      } else if (code === 'KeyE') {
        this.combat.fireHarpoon(this.flagship, this.monsterMgr.monsters, this.sound, this.state);
      } else if (code === 'KeyQ' || code === 'KeyF') {
        this.combat.dropDepthCharge(this.flagship, this.sound, this.state);
      } else if (code === 'KeyR') {
        this.combat.fireStormfire(this.flagship, this.monsterMgr.monsters, this.particles, this.sound, this.cameraCtrl, this.state);
      } else if (code === 'KeyT') {
        this.combat.fireKrakenbreaker(this.flagship, this.monsterMgr.monsters, this.particles, this.sound, this.cameraCtrl, this.state);
      } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
        this.combat.activateBoost(this.flagship, this.state);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') {
        this.spaceConsumedByIntro = false;
      }
    });

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', (e) => {
      this.sound.unlock();
      if (this.screenMode === 'shipyard' || (this.screenMode === 'playing' && (e.button === 1 || (e.button === 0 && e.altKey)))) {
        this.isDragging = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        return;
      }
      if (this.screenMode !== 'playing') return;
      if (e.button === 0) {
        this.combat.fireSelectedWeapon(
          this.flagship,
          this.monsterMgr.monsters,
          this.particles,
          this.sound,
          this.cameraCtrl,
          this.state
        );
      } else if (e.button === 2) {
        this.combat.fireHarpoon(this.flagship, this.monsterMgr.monsters, this.sound, this.state);
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isDragging) return;
      const sens = this.state.data.settings.cameraSensitivity;
      this.cameraCtrl.adjustOrbit((e.clientX - this.lastMouseX) * sens, (e.clientY - this.lastMouseY) * sens);
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });

    window.addEventListener('mouseup', () => {
      this.isDragging = false;
    });

    canvas.addEventListener('wheel', (e) => this.cameraCtrl.adjustZoom(e.deltaY), { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private getFleetCenter(): THREE.Vector3 {
    const c = new THREE.Vector3();
    for (const s of this.fleet) c.add(s.position);
    return c.divideScalar(this.fleet.length);
  }

  private updateAdaptiveResolution(dt: number): void {
    if (!this.settings.adaptiveResolution || dt <= 0) return;
    this.fpsSamples.push(1 / dt);
    if (this.fpsSamples.length < 45) return;

    const avgFps = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
    this.fpsSamples = [];
    const targetPR = this.settings.pixelRatio * this.state.data.settings.resolutionScale;
    const currentPR = this.renderer.getPixelRatio();
    if (avgFps < 40 && currentPR > 0.7) {
      const next = Math.max(0.7, currentPR - 0.12);
      this.renderer.setPixelRatio(next);
      this.postProc.resize(window.innerWidth, window.innerHeight, next);
    } else if (avgFps > 56 && currentPR < targetPR) {
      const next = Math.min(targetPR, currentPR + 0.08);
      this.renderer.setPixelRatio(next);
      this.postProc.resize(window.innerWidth, window.innerHeight, next);
    }
  }

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));
    const rawDt = Math.max(0.0001, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (this.state.data.settings.performanceMode === 'battery') {
      this.batteryAccumDt += rawDt;
      if (this.batteryAccumDt < 1 / 31) return;
      this.rawFrameTimeMs = this.batteryAccumDt * 1000;
      var dt = Math.min(0.05, this.batteryAccumDt);
      this.batteryAccumDt = 0;
    } else {
      this.rawFrameTimeMs = rawDt * 1000;
      var dt = Math.min(0.05, rawDt);
    }

    if (this.screenMode === 'main_menu' || this.screenMode === 'world_map') {
      this.stepShowcase(dt, false);
    } else if (this.screenMode === 'shipyard') {
      this.stepShowcase(dt, true);
    } else if (this.screenMode === 'playing') {
      this.stepGameplay(dt);
      this.updateAdaptiveResolution(dt);
      this.updateHUD();
    }

    this.postProc.render(this.renderer, this.scene, this.cameraCtrl.camera);
  }

  private stepShowcase(dt: number, isShipyard: boolean): void {
    this.simTime += dt;
    const wParams = this.skyWeather.currentParams;
    for (const ship of this.fleet) {
      ship.root.visible = isShipyard ? ship.isFlagship : true;
      ship.wake.mesh.visible = isShipyard ? ship.isFlagship : true;
      ship.update(this.simTime, dt, isShipyard ? 0.25 : wParams.waveAmplitude, wParams.windSpeed, 0, 0, false);
    }
    const fleetCenter = this.getFleetCenter();
    this.skyWeather.update(this.simTime, dt, fleetCenter, 1.0, this.sound);
    this.ocean.update(
      this.simTime,
      dt,
      fleetCenter,
      this.fleet.map((s) => s.position),
      isShipyard ? 0.25 : wParams.waveAmplitude,
      wParams.waveSteepness,
      wParams.skyDarkness,
      this.skyWeather.fogColor,
      wParams.fogDensity,
      this.skyWeather.sunDir,
      this.skyWeather.sunColor,
      this.skyWeather.skyTopColor,
      this.skyWeather.skyHorizonColor,
      this.skyWeather.lightningIntensity
    );
    if (isShipyard) {
      this.cameraCtrl.updateShipyardOrbit(dt, this.flagship.position, this.ocean);
    } else {
      this.cameraCtrl.updateMenuShowcase(this.simTime, dt, this.flagship.position, this.ocean);
    }
    this.sound.update(
      dt,
      this.cameraCtrl.camera,
      'rear',
      wParams.type,
      wParams.rainIntensity,
      wParams.windSpeed,
      999,
      false,
      false
    );
  }

  private stepGameplay(dt: number): void {
    this.simTime += dt;
    this.voyageElapsedSec += dt;

    for (const ship of this.fleet) {
      ship.root.visible = true;
      ship.wake.mesh.visible = true;
    }

    const keySteer =
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? -1 : 0) +
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);
    const steer = Math.abs(this.touchControls.helmSteer) > 0.001 ? this.touchControls.helmSteer : keySteer;
    const throttle =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) +
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? -1 : 0);

    if (
      this.state.data.settings.holdToRepeatFire &&
      this.touchControls.fireHeld &&
      this.sinkingTimer < 0 &&
      this.victoryDelayTimer < 0 &&
      (this.combat.selectedWeapon === 'cannon' ||
        this.combat.selectedWeapon === 'harpoon' ||
        this.combat.selectedWeapon === 'depth_charge')
    ) {
      this.combat.fireSelectedWeapon(
        this.flagship,
        this.monsterMgr.monsters,
        this.particles,
        this.sound,
        this.cameraCtrl,
        this.state
      );
    }

    const wParams = this.skyWeather.currentParams;
    const boostActive = this.combat.boostActiveTime > 0;

    this.flagship.update(
      this.simTime,
      dt,
      wParams.waveAmplitude,
      wParams.windSpeed,
      steer,
      throttle,
      boostActive
    );

    // Local-space 360-degree fleet formation + soft separation
    const fCos = Math.cos(this.flagship.heading);
    const fSin = Math.sin(this.flagship.heading);
    for (const ship of this.fleet) {
      if (!ship.isFlagship && !ship.captured && !ship.sunk) {
        const desiredX = this.flagship.position.x + fCos * ship.targetOffsetX - fSin * ship.targetOffsetZ;
        const desiredZ = this.flagship.position.z - fSin * ship.targetOffsetX - fCos * ship.targetOffsetZ;

        // Shortest-angle turn toward flagship heading
        const hDiff = NavigationSystem.shortestAngleDiff(ship.heading, this.flagship.heading);
        ship.heading = NavigationSystem.wrapRadians(ship.heading + hDiff * Math.min(1, dt * 2.4));

        // Soft separation from other ships to avoid overlap
        let sepX = 0;
        let sepZ = 0;
        for (const other of this.fleet) {
          if (other === ship || other.sunk) continue;
          const ox = ship.position.x - other.position.x;
          const oz = ship.position.z - other.position.z;
          const od = Math.hypot(ox, oz);
          if (od > 0.01 && od < 16) {
            const push = (16 - od) * 1.2;
            sepX += (ox / od) * push;
            sepZ += (oz / od) * push;
          }
        }

        ship.position.x += (desiredX - ship.position.x + sepX) * Math.min(1, dt * 1.6);
        ship.position.z += (desiredZ - ship.position.z + sepZ) * Math.min(1, dt * 1.6);
        ship.speed = this.flagship.speed;
        ship.update(this.simTime, dt, wParams.waveAmplitude, wParams.windSpeed, 0, 0, boostActive);
      } else if (!ship.isFlagship) {
        ship.update(this.simTime, dt, wParams.waveAmplitude, wParams.windSpeed, 0, 0, false);
      }

      if (!ship.captured && Math.random() < dt * (2.5 + wParams.waveAmplitude * 2.2)) {
        const bowX = ship.position.x + Math.cos(ship.heading) * 9.5 * ship.scale;
        const bowZ = ship.position.z - Math.sin(ship.heading) * 9.5 * ship.scale;
        const wy = this.ocean.getHeightAt(bowX, bowZ, this.simTime, wParams.waveAmplitude);
        this.particles.emitSplash(bowX, wy, bowZ, 3, 0.5);
      }
    }

    // Resolve Level 2 Drowned Bell reef collisions, bell cues & cross-current BEFORE final navigation update
    this.drownedBell.update(
      this.simTime,
      dt,
      this.flagship,
      this.fleet,
      this.sound,
      this.particles,
      (msg, col) => this.hud.showPickupToast(msg, col)
    );

    // Update NavigationSystem with true world coordinates & enforce ocean bounds
    this.nav.update(
      this.flagship.position.x,
      this.flagship.position.z,
      this.flagship.heading,
      this.flagship.speed
    );

    if (this.nav.outOfBounds && !this.flagship.captured) {
      // Gentle current & rudder guidance back toward charted region center
      const centerX = (this.nav.bounds.minX + this.nav.bounds.maxX) * 0.5;
      const centerZ = (this.nav.bounds.minZ + this.nav.bounds.maxZ) * 0.5;
      const toCenterRad = Math.atan2(-(centerZ - this.flagship.position.z), centerX - this.flagship.position.x);
      const diff = NavigationSystem.shortestAngleDiff(this.flagship.heading, toCenterRad);
      this.flagship.heading = NavigationSystem.wrapRadians(this.flagship.heading + diff * Math.min(1, dt * 1.4));
      this.flagship.position.x += Math.cos(toCenterRad) * 6.0 * dt;
      this.flagship.position.z += -Math.sin(toCenterRad) * 6.0 * dt;
    }

    // Handle Victory sequence (presentation only; simulation outcome already frozen)
    if (this.victoryDelayTimer >= 0) {
      this.victoryDelayTimer -= dt;
      const fleetCenter = this.getFleetCenter();
      this.skyWeather.update(this.simTime, dt, fleetCenter, this.levelConfig.waveIntensity, this.sound);
      this.ocean.update(
        this.simTime,
        dt,
        fleetCenter,
        this.fleet.map((s) => s.position),
        wParams.waveAmplitude,
        wParams.waveSteepness,
        wParams.skyDarkness,
        this.skyWeather.fogColor,
        wParams.fogDensity,
        this.skyWeather.sunDir,
        this.skyWeather.sunColor,
        this.skyWeather.skyTopColor,
        this.skyWeather.skyHorizonColor,
        this.skyWeather.lightningIntensity
      );
      this.particles.update(dt);
      this.cameraCtrl.update(
        this.simTime,
        dt,
        this.flagship.position,
        this.flagship.heading,
        fleetCenter,
        wParams.waveAmplitude,
        boostActive,
        this.ocean
      );
      this.sound.update(
        dt,
        this.cameraCtrl.camera,
        this.cameraCtrl.mode,
        wParams.type,
        wParams.rainIntensity,
        wParams.windSpeed,
        999,
        false,
        false
      );
      this.cinematicOverlay.update(dt, 0, null);
      if (this.victoryDelayTimer <= 0) {
        this.triggerVictoryScreen();
      }
      return;
    }

    // Update destination buoy water height from ocean
    if (this.destBuoys.length === 2) {
      for (const buoy of this.destBuoys) {
        const wy = this.ocean.getHeightAt(buoy.position.x, buoy.position.z, this.simTime, wParams.waveAmplitude);
        buoy.position.y = wy + 1.8;
      }
    }

    // Handle Cinematic Sinking Sequence before Game Over
    if (this.sinkingTimer >= 0) {
      this.sinkingTimer -= dt;
      if (Math.random() < dt * 12) {
        this.particles.emitBubbles(this.flagship.position.x, this.flagship.position.y, this.flagship.position.z, 4);
      }
      if (this.sinkingTimer <= 0) {
        this.triggerDefeatScreen();
      }
    } else {
      const progress = Math.max(
        0,
        Math.min(
          0.999,
          1 - this.nav.remainingDistance / Math.max(1, this.levelConfig.requiredDistanceMeters)
        )
      );
      const seq = this.levelConfig.weatherSequence;
      this.skyWeather.setTargetWeather(seq[Math.floor(progress * seq.length)]);

      const bossRequiredMet = !this.levelConfig.hasBossEncounter || this.bossDefeated;
      if (
        !this.flagship.captured &&
        !this.flagship.sunk &&
        bossRequiredMet &&
        this.nav.hasReachedDestination()
      ) {
        const survived = this.fleet.filter((s) => !s.captured && !s.sunk).length;
        this.settledOutcome = {
          voyageId: this.currentVoyageId,
          kind: 'victory',
          distanceMeters: this.nav.totalDistanceTraveled,
          elapsedSec: this.voyageElapsedSec,
          survived,
          lost: this.fleet.length - survived,
          enemiesDefeated: this.enemiesDefeated,
          bossDefeated: this.bossDefeated,
          cargoGold: this.economy.cargo.gold,
        };
        this.victoryDelayTimer = 1.1;
        this.sound.playVictory();
        return;
      }

      // Monster Spawning
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = this.levelConfig.spawnIntervalSeconds;
        const aliveShips = this.fleet.filter((s) => !s.captured && !s.sunk);
        if (aliveShips.length > 0) {
          const targetShip = aliveShips[Math.floor(Math.random() * aliveShips.length)];
          const pool = this.levelConfig.enemyTypes;
          const type = pool[Math.floor(Math.random() * pool.length)];
          this.monsterMgr.spawnMonster(
            type,
            targetShip,
            this.levelConfig.creatureHealthMultiplier,
            this.levelConfig.creatureSpeedMultiplier,
            this.sound
          );
        }
      }

      if (this.levelConfig.hasBossEncounter && !this.bossSpawned && progress > 0.62) {
        this.bossSpawned = true;
        const bossMonster = this.monsterMgr.spawnMonster(
          this.levelConfig.bossType || 'kraken',
          this.flagship,
          this.levelConfig.creatureHealthMultiplier * 1.35,
          this.levelConfig.creatureSpeedMultiplier,
          this.sound
        );
        this.bossEntityId = bossMonster.id;
      }
    }

    const { capturedShip } = this.monsterMgr.update(this.simTime, dt, this.particles, this.sound);
    if (capturedShip && this.sinkingTimer < 0 && !this.settledOutcome) {
      this.cameraCtrl.addShake(1.6 * this.state.data.settings.screenShakeIntensity);
      this.sound.playShipSinkingCrash();
      if (capturedShip.isFlagship) {
        this.sinkingTimer = 2.6;
        this.defeatCause = `${capturedShip.name} (Flagship) was dragged beneath the waves.`;
      } else if (!this.fleet.some((s) => !s.captured && !s.sunk)) {
        this.sinkingTimer = 2.6;
        this.defeatCause = 'All vessels in the fleet were lost to the abyss.';
      }
      if (this.sinkingTimer >= 0) {
        const survived = this.fleet.filter((s) => !s.captured && !s.sunk).length;
        this.settledOutcome = {
          voyageId: this.currentVoyageId,
          kind: 'defeat',
          distanceMeters: this.nav.totalDistanceTraveled,
          elapsedSec: this.voyageElapsedSec,
          survived,
          lost: this.fleet.length - survived,
          enemiesDefeated: this.enemiesDefeated,
          bossDefeated: this.bossDefeated,
          cargoGold: this.economy.cargo.gold,
        };
      }
    }

    const endingFrozen = this.sinkingTimer >= 0 || this.victoryDelayTimer >= 0 || this.voyageFinalized;
    if (!endingFrozen) {
      const { kills } = this.combat.update(
        this.simTime,
        dt,
        wParams.waveAmplitude,
        this.monsterMgr,
        this.particles,
        this.sound,
        this.cameraCtrl,
        this.state.data.settings.screenShakeIntensity
      );
      this.enemiesDefeated += kills;

      // Update 3D Ocean Collectibles & Magnet Pickup (with Hold capacity enforcement)
      const bonuses = this.state.getGameplayBonuses();
      const pickups = this.collectibles.update(
        this.simTime,
        dt,
        wParams.waveAmplitude,
        this.flagship.position,
        bonuses.collectionRadiusBonus,
        this.economy,
        this.particles,
        this.sound,
        bonuses.cargoCapacity,
        () => {
          if (this.simTime - this.lastHoldFullToastTime > 3.5) {
            this.lastHoldFullToastTime = this.simTime;
            this.hud.showPickupToast(`HOLD FULL (${bonuses.cargoCapacity} GOLD CAP)`, '#d15c46');
          }
        }
      );
      for (const p of pickups) {
        const col = RARITY_COLORS[COLLECTIBLE_CATALOG[p.type].rarity];
        const msg =
          p.emeralds > 0
            ? `${p.name.toUpperCase()} (+${p.emeralds} EMERALD)`
            : p.relics > 0
            ? `${p.name.toUpperCase()} (+${p.relics} RELIC)`
            : `+${p.gold} GOLD (${p.name})`;
        this.hud.showPickupToast(msg, col);
        for (const achId of p.newlyUnlockedAchievements) {
          const ach = ACHIEVEMENTS.find((a) => a.id === achId);
          if (ach) {
            this.sound.playAchievement();
            this.hud.showPickupToast(`ACHIEVEMENT: ${ach.name.toUpperCase()}`, '#429b78');
          }
        }
      }
    }

    // Spatial 3D Audio + 5-State Horror Soundtrack + Cinematic Overlay
    let nearestDist = 999;
    let dangerIntensity = 0;
    let activeBoss: { name: string; hp: number; maxHp: number } | null = null;
    for (const m of this.monsterMgr.monsters) {
      if (m.dead) continue;
      const d = m.position.distanceTo(this.flagship.position);
      if (d < nearestDist) nearestDist = d;
      if (m.state === 'telegraphing' || m.state === 'attacking') {
        dangerIntensity = Math.max(dangerIntensity, Math.max(0.2, 1 - d / 50));
      }
      if (m.id === this.bossEntityId) {
        activeBoss = { name: m.name, hp: Math.max(0, m.hp), maxHp: m.maxHp };
      }
    }

    this.sound.update(
      dt,
      this.cameraCtrl.camera,
      this.cameraCtrl.mode,
      wParams.type,
      wParams.rainIntensity,
      wParams.windSpeed,
      nearestDist,
      activeBoss !== null,
      this.sinkingTimer >= 0
    );
    this.cinematicOverlay.update(dt, dangerIntensity, activeBoss);

    const fleetCenter = this.getFleetCenter();
    this.skyWeather.update(this.simTime, dt, fleetCenter, this.levelConfig.waveIntensity, this.sound);
    this.ocean.update(
      this.simTime,
      dt,
      fleetCenter,
      this.fleet.map((s) => s.position),
      wParams.waveAmplitude,
      wParams.waveSteepness,
      wParams.skyDarkness,
      this.skyWeather.fogColor,
      wParams.fogDensity,
      this.skyWeather.sunDir,
      this.skyWeather.sunColor,
      this.skyWeather.skyTopColor,
      this.skyWeather.skyHorizonColor,
      this.skyWeather.lightningIntensity
    );
    this.particles.update(dt);
    this.cameraCtrl.update(
      this.simTime,
      dt,
      this.flagship.position,
      this.flagship.heading,
      fleetCenter,
      wParams.waveAmplitude,
      boostActive,
      this.ocean,
      this.state.data.settings.cameraReturnMode,
      this.state.data.settings.reducedMotion
    );

    // Consume genuine lethal death events from SeaMonsterManager (no missing-entity shortcut)
    while (this.monsterMgr.deathEvents.length > 0) {
      const ev = this.monsterMgr.deathEvents.shift()!;
      if (
        this.bossSpawned &&
        !this.bossDefeated &&
        this.bossEntityId !== null &&
        ev.voyageId === this.currentVoyageId &&
        ev.monsterId === this.bossEntityId
      ) {
        this.bossDefeated = true;
        this.collectibles.spawn(
          `${this.currentVoyageId}_boss_pearl`,
          this.currentVoyageId,
          'kraken_pearl',
          ev.position.x,
          ev.position.z,
          false
        );
      }
    }

    this.debugOverlay.update(this.renderer, this.scene, {
      fps: this.rawFrameTimeMs > 0 ? 1000 / this.rawFrameTimeMs : 0,
      frameTimeMs: this.rawFrameTimeMs,
      worldX: this.nav.worldX,
      worldZ: this.nav.worldZ,
      headingDeg: this.nav.headingDeg,
      speed: this.nav.speed,
      destX: this.nav.destinationPos.x,
      destZ: this.nav.destinationPos.z,
      remainingDist: this.nav.remainingDistance,
      totalTraveled: this.nav.totalDistanceTraveled,
    });
  }

  private triggerVictoryScreen(): void {
    if (this.voyageFinalized) return;
    this.voyageFinalized = true;
    this.screenMode = 'victory';
    this.hud.setVisible(false);
    const out = this.settledOutcome;
    const survived = out ? out.survived : this.fleet.filter((s) => !s.captured && !s.sunk).length;
    const dist = out ? out.distanceMeters : this.nav.totalDistanceTraveled;
    const elapsed = out ? out.elapsedSec : this.voyageElapsedSec;
    const kills = out ? out.enemiesDefeated : this.enemiesDefeated;
    const bossDone = out ? out.bossDefeated : this.bossDefeated;
    const cargoGold = out ? out.cargoGold : this.economy.cargo.gold;
    const stars = survived === 3 ? 3 : survived >= 2 ? 2 : 1;
    const score = kills * 100 + survived * 500 + cargoGold;

    const tx = this.economy.finalizeVoyageVictory(
      this.currentVoyageId,
      this.levelConfig.id,
      stars,
      elapsed,
      score,
      this.levelConfig.rewardGold,
      kills,
      bossDone,
      survived === this.fleet.length
    );

    this.endScreens.showVictory({
      levelId: this.levelConfig.id,
      levelName: this.levelConfig.name,
      distanceMeters: dist,
      enemiesDefeated: kills,
      shipsSurvived: survived,
      totalShips: this.fleet.length,
      elapsedSec: elapsed,
      goldEarned: tx.totalGoldCredited,
      cargoGold: tx.cargoGold,
      emeraldsCollected: tx.emeraldsCredited,
      relicsCollected: tx.relicsCredited,
      accuracyPercent: this.combat.getAccuracyPercent(),
      stars,
    });
  }

  private triggerDefeatScreen(): void {
    if (this.voyageFinalized) return;
    this.voyageFinalized = true;
    this.screenMode = 'game_over';
    this.hud.setVisible(false);
    const out = this.settledOutcome;
    const lost = out ? out.lost : this.fleet.filter((s) => s.captured || s.sunk).length;
    const dist = out ? out.distanceMeters : this.nav.totalDistanceTraveled;
    const kills = out ? out.enemiesDefeated : this.enemiesDefeated;
    const salvage = this.economy.finalizeVoyageDefeat(this.currentVoyageId, this.levelConfig.id);
    this.endScreens.showDefeat({
      levelId: this.levelConfig.id,
      levelName: this.levelConfig.name,
      distanceCompleted: dist,
      requiredDistance: this.levelConfig.requiredDistanceMeters,
      enemiesDefeated: kills,
      shipsLost: lost,
      salvagedGold: salvage.salvagedGold,
      lostGold: salvage.lostGold,
      lostEmeralds: salvage.lostEmeralds,
      lostRelics: salvage.lostRelics,
      causeOfDefeat: this.defeatCause || 'The abyss claimed your flagship.',
    });
  }

  private updateHUD(): void {
    const targetInfo = this.combat.getTargetHUDInfo(
      this.cameraCtrl.camera,
      this.flagship.position,
      this.monsterMgr.monsters
    );
    const radarBlips = this.monsterMgr.monsters
      .filter((m) => !m.dead)
      .map((m) => ({
        id: m.id,
        dx: m.position.x - this.flagship.position.x,
        dz: m.position.z - this.flagship.position.z,
        type: m.type,
        state: m.state,
        isTarget: m.id === this.combat.lockedTargetId,
      }));

    const destWorld = new THREE.Vector3(this.nav.destinationPos.x, 3.0, this.nav.destinationPos.z);
    const destProj = destWorld.clone().project(this.cameraCtrl.camera);
    const weaponsHUD = this.combat.getWeaponsHUD(this.state);
    this.touchControls.update(weaponsHUD, this.cameraCtrl.mode, this.combat.getBoostCooldownFrac());

    this.hud.update({
      levelId: this.levelConfig.id,
      levelName: this.levelConfig.name,
      regionName: this.levelConfig.regionName,
      distanceMeters: this.nav.totalDistanceTraveled,
      totalDistanceTraveled: this.nav.totalDistanceTraveled,
      remainingObjectiveDistance: this.nav.remainingDistance,
      requiredDistanceMeters: this.levelConfig.requiredDistanceMeters,
      destinationBearingDeg: this.nav.bearingDeg,
      headingDeg: this.nav.headingDeg,
      compassHeadingDeg: this.nav.compassHeadingDeg,
      compassBearingDeg: this.nav.compassBearingDeg,
      signedTurnDeg: this.nav.signedTurnDeg,
      customPin: this.nav.customPin,
      projectedDest: {
        screenX: destProj.x * 0.5 + 0.5,
        screenY: -destProj.y * 0.5 + 0.5,
        inFront: destProj.z < 1,
        distanceMeters: this.nav.remainingDistance,
      },
      worldX: this.nav.worldX,
      worldZ: this.nav.worldZ,
      destinationX: this.nav.destinationPos.x,
      destinationZ: this.nav.destinationPos.z,
      escortPositions: this.fleet.filter((s) => !s.isFlagship && !s.sunk).map((s) => ({ x: s.position.x, z: s.position.z })),
      fleet: this.fleet.map((s) => ({
        id: s.id,
        name: s.name,
        isFlagship: s.isFlagship,
        hp: s.hp,
        maxHp: s.maxHp,
        captured: s.captured,
        sunk: s.sunk,
      })),
      cameraMode: this.cameraCtrl.mode,
      weather: this.skyWeather.currentParams.type,
      weatherLabel: this.skyWeather.currentParams.label,
      weatherWarning: this.skyWeather.currentParams.isWarning,
      shipSpeedKnots: Math.abs(this.flagship.speed) * (3600 / 1852),
      windAngleDeg: ((Math.round((Math.atan2(this.skyWeather.sunDir.z, this.skyWeather.sunDir.x) * 180) / Math.PI + 215) % 360) + 360) % 360,
      boostCooldownFrac: this.combat.getBoostCooldownFrac(),
      boostActive: this.combat.boostActiveTime > 0,
      weapons: this.combat.getWeaponsHUD(this.state),
      radarBlips,
      flagshipHeading: this.flagship.heading,
      target: targetInfo,
      gold: this.state.data.gold,
      cargoGold: this.economy.cargo.gold,
      cargoEmeralds: this.economy.cargo.emeralds,
      cargoRelics: this.economy.cargo.relics,
      treasureBlips: this.collectibles.entities
        .filter((e) => !e.collected && e.revealed)
        .map((e) => ({ x: e.position.x, z: e.position.z, color: COLLECTIBLE_CATALOG[e.type].colorHex })),
      bossRequiredRemaining: this.levelConfig.hasBossEncounter && !this.bossDefeated,
    });
  }
}

new AbyssalWatchGame();
