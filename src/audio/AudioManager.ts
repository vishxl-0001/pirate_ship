import * as THREE from 'three';
import { CameraMode, MonsterType, WeatherType } from '../types/game';
import { GameSettings } from '../state/GameState';

export type MusicIntensityState = 1 | 2 | 3 | 4 | 5;

/**
 * Centralized AAA Web Audio Engine:
 * - 6 independent volume buses (Master, Music, Ambience, Combat, Creatures, UI)
 * - Master DynamicsCompressorNode to prevent clipping
 * - 3D Spatial AudioListener + PannerNodes for world-space monsters & ships
 * - Camera-mode underwater low-pass filtering (Surface <-> Abyss Cutaway <-> Submerged)
 * - 5-state adaptive horror soundtrack & layered ocean/weather ambience
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private initialized = false;
  private paused = false;

  // Buses
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private combatGain: GainNode | null = null;
  private creaturesGain: GainNode | null = null;
  private uiGain: GainNode | null = null;

  // Underwater / Camera-mode filter on world buses
  private worldFilter: BiquadFilterNode | null = null;

  // Persistent ambient & adaptive music nodes
  private oceanFilter: BiquadFilterNode | null = null;
  private oceanGainNode: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGainNode: GainNode | null = null;
  private rainGainNode: GainNode | null = null;
  private droneGainNode: GainNode | null = null;
  private tensionGainNode: GainNode | null = null;
  private bossDroneGainNode: GainNode | null = null;

  private musicState: MusicIntensityState = 1;
  private nextCreakTimer = 4.0;
  private nextBubbleTimer = 1.5;
  private nextHeartbeatTimer = 0.8;
  private nextPercussionTimer = 0.5;
  private activeCreatureVoices = 0;
  private readonly maxCreatureVoices = 8;

  // Preloaded real WAV audio buffers
  private oceanAmbienceBuffer: AudioBuffer | null = null;
  private monsterRoarBuffer: AudioBuffer | null = null;
  private krakenGripBuffer: AudioBuffer | null = null;
  private squallThunderBuffer: AudioBuffer | null = null;
  private optionalDepartureBuffers: Partial<Record<'anchor' | 'creak' | 'sail' | 'rope' | 'horn' | 'waves', AudioBuffer>> = {};
  private realOceanStarted = false;

  private settingsSnapshot = {
    master: 0.78,
    music: 0.65,
    ambience: 0.75,
    combat: 0.85,
    creatures: 0.85,
    ui: 0.6,
    muted: false,
    reduceHorror: false,
  };

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended' && !this.paused) {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.25;
      this.compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.compressor);

      this.worldFilter = this.ctx.createBiquadFilter();
      this.worldFilter.type = 'lowpass';
      this.worldFilter.frequency.value = 18000;
      this.worldFilter.Q.value = 0.7;
      this.worldFilter.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.masterGain);

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.connect(this.worldFilter);

      this.combatGain = this.ctx.createGain();
      this.combatGain.connect(this.worldFilter);

      this.creaturesGain = this.ctx.createGain();
      this.creaturesGain.connect(this.worldFilter);

      this.uiGain = this.ctx.createGain();
      this.uiGain.connect(this.masterGain);

      this.applySettingsToNodes();
      this.buildPersistentAmbienceAndScore();
      this.preloadAudioAssets();
      this.initialized = true;
    } catch {
      // Web Audio unavailable
    }
  }

  public applySettings(s: GameSettings): void {
    this.settingsSnapshot = {
      master: s.masterVolume,
      music: s.musicVolume,
      ambience: s.ambienceVolume,
      combat: s.combatVolume,
      creatures: s.creaturesVolume,
      ui: s.uiVolume,
      muted: s.muted,
      reduceHorror: s.reduceHorrorSounds,
    };
    this.applySettingsToNodes();
  }

  private applySettingsToNodes(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const st = this.settingsSnapshot;
    if (this.masterGain) this.masterGain.gain.setTargetAtTime(st.muted ? 0 : st.master, t, 0.05);
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(st.music, t, 0.08);
    if (this.ambienceGain) this.ambienceGain.gain.setTargetAtTime(st.ambience, t, 0.08);
    if (this.combatGain) this.combatGain.gain.setTargetAtTime(st.combat, t, 0.08);
    if (this.creaturesGain) {
      const horrorScale = st.reduceHorror ? 0.45 : 1.0;
      this.creaturesGain.gain.setTargetAtTime(st.creatures * horrorScale, t, 0.08);
    }
    if (this.uiGain) this.uiGain.gain.setTargetAtTime(st.ui, t, 0.05);
  }

  public setPaused(pause: boolean): void {
    this.paused = pause;
    if (!this.ctx) return;
    if (pause) {
      this.ctx.suspend().catch(() => {});
    } else {
      this.ctx.resume().catch(() => {});
    }
  }

  public getMusicState(): MusicIntensityState {
    return this.musicState;
  }

  public updateStormIntensity(_stormLevel: number): void {
    // Handled smoothly inside update() via weather crossfades
  }

  public isMuted(): boolean {
    return this.settingsSnapshot.muted;
  }

  private async preloadAudioAssets(): Promise<void> {
    if (!this.ctx) return;
    try {
      const [oceanRes, roarRes, gripRes, thunderRes] = await Promise.all([
        fetch('./audio/ocean-ambience.wav'),
        fetch('./audio/monster-roar.wav'),
        fetch('./audio/kraken-grip.wav').catch(() => null),
        fetch('./audio/squall-thunder.wav').catch(() => null),
      ]);
      if (oceanRes.ok) {
        const arr = await oceanRes.arrayBuffer();
        this.oceanAmbienceBuffer = await this.ctx.decodeAudioData(arr);
        this.startRealOceanLoop();
      }
      if (roarRes.ok) {
        const arr = await roarRes.arrayBuffer();
        this.monsterRoarBuffer = await this.ctx.decodeAudioData(arr);
      }
      if (gripRes && gripRes.ok) {
        const arr = await gripRes.arrayBuffer();
        this.krakenGripBuffer = await this.ctx.decodeAudioData(arr);
      }
      if (thunderRes && thunderRes.ok) {
        const arr = await thunderRes.arrayBuffer();
        this.squallThunderBuffer = await this.ctx.decodeAudioData(arr);
      }

      // Optional recorded departure/hull WAV assets (if supplied in public/audio/)
      const optionalFiles: Array<[keyof typeof this.optionalDepartureBuffers, string]> = [
        ['anchor', './audio/anchor-chain.wav'],
        ['creak', './audio/hull-creak.wav'],
        ['sail', './audio/sail-raise.wav'],
        ['rope', './audio/rope-tension.wav'],
        ['horn', './audio/departure-horn.wav'],
        ['waves', './audio/hull-waves.wav'],
      ];
      await Promise.all(
        optionalFiles.map(async ([key, url]) => {
          try {
            const res = await fetch(url);
            if (res.ok && this.ctx) {
              this.optionalDepartureBuffers[key] = await this.ctx.decodeAudioData(await res.arrayBuffer());
            }
          } catch {
            // Optional asset not present; fallback to procedural audio
          }
        })
      );
    } catch {
      // Fallback to procedural ambience if offline/unavailable
    }
  }

  private startRealOceanLoop(): void {
    if (!this.ctx || !this.ambienceGain || !this.oceanAmbienceBuffer || this.realOceanStarted) return;
    this.realOceanStarted = true;

    const src = this.ctx.createBufferSource();
    src.buffer = this.oceanAmbienceBuffer;
    src.loop = true;

    const realGain = this.ctx.createGain();
    realGain.gain.setValueAtTime(0.001, this.ctx.currentTime);
    realGain.gain.linearRampToValueAtTime(0.55, this.ctx.currentTime + 1.5);

    src.connect(realGain);
    realGain.connect(this.ambienceGain);
    src.start();

    // Fade down the synthetic brown-noise ocean fallback smoothly
    if (this.oceanGainNode) {
      this.oceanGainNode.gain.setTargetAtTime(0.04, this.ctx.currentTime, 0.8);
    }
  }

  private createNoiseBuffer(seconds = 4): AudioBuffer {
    const sr = this.ctx!.sampleRate;
    const len = sr * seconds;
    const buf = this.ctx!.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      data[i] = (last + 0.025 * w) / 1.025;
      last = data[i];
      data[i] *= 2.6;
    }
    return buf;
  }

  private buildPersistentAmbienceAndScore(): void {
    if (!this.ctx || !this.ambienceGain || !this.musicGain) return;
    const noiseBuf = this.createNoiseBuffer(4);

    // 1. Ocean swell & abyssal rumble
    const oceanSrc = this.ctx.createBufferSource();
    oceanSrc.buffer = noiseBuf;
    oceanSrc.loop = true;
    this.oceanFilter = this.ctx.createBiquadFilter();
    this.oceanFilter.type = 'lowpass';
    this.oceanFilter.frequency.value = 340;
    this.oceanGainNode = this.ctx.createGain();
    this.oceanGainNode.gain.value = 0.28;
    oceanSrc.connect(this.oceanFilter);
    this.oceanFilter.connect(this.oceanGainNode);
    this.oceanGainNode.connect(this.ambienceGain);
    oceanSrc.start();

    // 2. Rigging wind
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 620;
    this.windFilter.Q.value = 2.2;
    this.windGainNode = this.ctx.createGain();
    this.windGainNode.gain.value = 0.08;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGainNode);
    this.windGainNode.connect(this.ambienceGain);
    windSrc.start();

    // 3. Rain on sails & deck
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1800;
    this.rainGainNode = this.ctx.createGain();
    this.rainGainNode.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGainNode);
    this.rainGainNode.connect(this.ambienceGain);
    rainSrc.start();

    // 4. Adaptive Horror Soundtrack Layers (State 1..5)
    // Exploration low drone (D2 + A2)
    const droneOsc1 = this.ctx.createOscillator();
    droneOsc1.type = 'sine';
    droneOsc1.frequency.value = 73.42; // D2
    const droneOsc2 = this.ctx.createOscillator();
    droneOsc2.type = 'triangle';
    droneOsc2.frequency.value = 110.0; // A2
    const droneFilter = this.ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 220;
    this.droneGainNode = this.ctx.createGain();
    this.droneGainNode.gain.value = 0.14;
    droneOsc1.connect(droneFilter);
    droneOsc2.connect(droneFilter);
    droneFilter.connect(this.droneGainNode);
    this.droneGainNode.connect(this.musicGain);
    droneOsc1.start();
    droneOsc2.start();

    // Suspicion / Danger dissonant layer (F2 + Eb2 subtle detune)
    const tensOsc = this.ctx.createOscillator();
    tensOsc.type = 'sawtooth';
    tensOsc.frequency.value = 77.78; // Eb2
    const tensFilter = this.ctx.createBiquadFilter();
    tensFilter.type = 'lowpass';
    tensFilter.frequency.value = 190;
    this.tensionGainNode = this.ctx.createGain();
    this.tensionGainNode.gain.value = 0;
    tensOsc.connect(tensFilter);
    tensFilter.connect(this.tensionGainNode);
    this.tensionGainNode.connect(this.musicGain);
    tensOsc.start();

    // Boss Encounter deep brassy drone
    const bossOsc = this.ctx.createOscillator();
    bossOsc.type = 'sawtooth';
    bossOsc.frequency.value = 55.0; // A1
    const bossFilter = this.ctx.createBiquadFilter();
    bossFilter.type = 'lowpass';
    bossFilter.frequency.value = 260;
    this.bossDroneGainNode = this.ctx.createGain();
    this.bossDroneGainNode.gain.value = 0;
    bossOsc.connect(bossFilter);
    bossFilter.connect(this.bossDroneGainNode);
    this.bossDroneGainNode.connect(this.musicGain);
    bossOsc.start();
  }

  /**
   * Updates 3D AudioListener, camera-mode underwater muffling, weather layers,
   * and 5-state adaptive horror soundtrack every frame.
   */
  public update(
    dt: number,
    camera: THREE.Camera,
    cameraMode: CameraMode,
    weatherType: WeatherType,
    rainIntensity: number,
    windSpeed: number,
    nearestMonsterDist: number,
    hasActiveBoss: boolean,
    isSubmergedGameOver: boolean
  ): void {
    if (!this.ctx || !this.initialized || this.paused) return;
    const now = this.ctx.currentTime;

    // 1. Sync 3D AudioListener with Three.js Camera
    const listener = this.ctx.listener;
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    if (listener.positionX) {
      listener.positionX.setValueAtTime(camera.position.x, now);
      listener.positionY.setValueAtTime(camera.position.y, now);
      listener.positionZ.setValueAtTime(camera.position.z, now);
      listener.forwardX.setValueAtTime(fwd.x, now);
      listener.forwardY.setValueAtTime(fwd.y, now);
      listener.forwardZ.setValueAtTime(fwd.z, now);
      listener.upX.setValueAtTime(camera.up.x, now);
      listener.upY.setValueAtTime(camera.up.y, now);
      listener.upZ.setValueAtTime(camera.up.z, now);
    }

    // 2. Underwater / Camera-Mode World Filter
    if (this.worldFilter) {
      const targetCutoff = isSubmergedGameOver
        ? 260
        : cameraMode === 'side'
        ? 720
        : cameraMode === 'tactical'
        ? 6500
        : 18000;
      this.worldFilter.frequency.setTargetAtTime(targetCutoff, now, 0.25);
    }

    // 3. Weather Crossfade
    const stormFactor =
      weatherType === 'hurricane'
        ? 1.0
        : weatherType === 'thunderstorm' || weatherType === 'electrical_storm'
        ? 0.8
        : weatherType === 'rain' || weatherType === 'heavy_wind'
        ? 0.5
        : 0.15;

    this.oceanGainNode?.gain.setTargetAtTime(0.2 + stormFactor * 0.26, now, 0.4);
    this.oceanFilter?.frequency.setTargetAtTime(280 + stormFactor * 420, now, 0.4);
    this.windGainNode?.gain.setTargetAtTime(0.03 + windSpeed * 0.09, now, 0.35);
    this.windFilter?.frequency.setTargetAtTime(420 + windSpeed * 380, now, 0.35);
    this.rainGainNode?.gain.setTargetAtTime(rainIntensity * 0.22, now, 0.3);

    // 4. Creaking Wood & Abyssal Bubbles
    this.nextCreakTimer -= dt;
    if (this.nextCreakTimer <= 0) {
      this.nextCreakTimer = 3.5 + Math.random() * 6.0;
      this.playHullCreak();
    }

    this.nextBubbleTimer -= dt;
    if (this.nextBubbleTimer <= 0) {
      this.nextBubbleTimer = cameraMode === 'side' ? 0.35 + Math.random() * 0.5 : 1.4 + Math.random() * 2.0;
      this.playAbyssBubble();
    }

    // 5. 5-State Adaptive Horror Soundtrack
    let desiredState: MusicIntensityState = 1;
    if (hasActiveBoss && nearestMonsterDist < 120) desiredState = 5;
    else if (nearestMonsterDist < 26) desiredState = 4;
    else if (nearestMonsterDist < 52) desiredState = 3;
    else if (nearestMonsterDist < 85) desiredState = 2;

    this.musicState = desiredState;
    const horrorScale = this.settingsSnapshot.reduceHorror ? 0.35 : 1.0;

    this.droneGainNode?.gain.setTargetAtTime(
      desiredState === 1 ? 0.14 : 0.09,
      now,
      0.6
    );
    this.tensionGainNode?.gain.setTargetAtTime(
      desiredState >= 2 ? (0.04 + (desiredState - 2) * 0.035) * horrorScale : 0,
      now,
      0.5
    );
    this.bossDroneGainNode?.gain.setTargetAtTime(
      desiredState === 5 ? 0.18 * horrorScale : 0,
      now,
      0.6
    );

    // Heartbeat pulse in Danger / Combat (States 3..5)
    if (desiredState >= 3 && !this.settingsSnapshot.reduceHorror) {
      this.nextHeartbeatTimer -= dt;
      if (this.nextHeartbeatTimer <= 0) {
        this.nextHeartbeatTimer = desiredState >= 4 ? 0.65 : 1.05;
        this.playHeartbeat();
      }
    }

    // Dark percussion pulse in Combat / Boss (States 4..5)
    if (desiredState >= 4) {
      this.nextPercussionTimer -= dt;
      if (this.nextPercussionTimer <= 0) {
        this.nextPercussionTimer = desiredState === 5 ? 0.5 : 0.75;
        this.playWarDrum(desiredState === 5);
      }
    }
  }

  private createSpatialPanner(pos?: THREE.Vector3): AudioNode | null {
    if (!this.ctx || !this.creaturesGain) return null;
    if (!pos) return this.creaturesGain;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 18;
    panner.maxDistance = 180;
    panner.rolloffFactor = 1.25;
    panner.positionX.value = pos.x;
    panner.positionY.value = pos.y;
    panner.positionZ.value = pos.z;
    panner.connect(this.creaturesGain);
    return panner;
  }

  // --- Environmental Micro-Sounds ---
  private playHullCreak(): void {
    if (!this.ctx || !this.ambienceGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    const base = 75 + Math.random() * 40;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.linearRampToValueAtTime(base * 0.72, now + 0.45);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 180;
    f.Q.value = 4;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(f);
    f.connect(g);
    g.connect(this.ambienceGain);
    osc.start(now);
    osc.stop(now + 0.55);
  }

  private playAbyssBubble(): void {
    if (!this.ctx || !this.ambienceGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const startF = 240 + Math.random() * 260;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * 1.9, now + 0.09);
    g.gain.setValueAtTime(0.03, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.ambienceGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  private playHeartbeat(): void {
    if (!this.ctx || !this.musicGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    for (const offset of [0, 0.16]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(58, now + offset);
      osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.14);
      g.gain.setValueAtTime(offset === 0 ? 0.16 : 0.1, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.15);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.16);
    }
  }

  private playWarDrum(heavy: boolean): void {
    if (!this.ctx || !this.musicGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 88 : 105, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
    g.gain.setValueAtTime(heavy ? 0.18 : 0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  // --- Species-Specific 3D Monster Sounds ---
  public playMonsterSound(
    type: MonsterType,
    event: 'approach' | 'attack' | 'hit' | 'defeat',
    worldPos?: THREE.Vector3
  ): void {
    if (!this.ctx || !this.creaturesGain || this.settingsSnapshot.muted) return;
    if (this.activeCreatureVoices >= this.maxCreatureVoices) return;

    const dest = this.createSpatialPanner(worldPos);
    if (!dest) return;

    // Use real recorded underwater creature roar for Kraken, Leviathan, and major attacks
    if (
      this.monsterRoarBuffer &&
      (type === 'kraken' || type === 'leviathan' || event === 'attack' || event === 'approach')
    ) {
      this.activeCreatureVoices++;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.monsterRoarBuffer;
      const baseRate =
        type === 'leviathan' ? 0.68 : type === 'kraken' ? 0.92 : type === 'shark' ? 1.15 : 1.05;
      src.playbackRate.value = baseRate * (0.94 + Math.random() * 0.12);

      const g = this.ctx.createGain();
      const vol = event === 'attack' ? 0.72 : event === 'hit' ? 0.4 : 0.55;
      g.gain.setValueAtTime(0.01, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.01, now + Math.min(3.5, this.monsterRoarBuffer.duration / src.playbackRate.value));

      src.connect(g);
      g.connect(dest);
      src.start(now);
      src.onended = () => {
        this.activeCreatureVoices = Math.max(0, this.activeCreatureVoices - 1);
      };
      return;
    }

    this.activeCreatureVoices++;
    const now = this.ctx.currentTime;
    const pitchJitter = 0.9 + Math.random() * 0.2;
    const dur = event === 'defeat' ? 1.4 : event === 'attack' ? 0.95 : 0.75;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    if (type === 'anglerfish') {
      osc.type = 'square';
      const base = (event === 'attack' ? 280 : 190) * pitchJitter;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 0.45, now + dur);
      filter.type = 'bandpass';
      filter.frequency.value = 650;
    } else if (type === 'serpent') {
      osc.type = 'sawtooth';
      const base = 155 * pitchJitter;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.linearRampToValueAtTime(base * 0.6, now + dur);
      filter.type = 'bandpass';
      filter.frequency.value = 480;
    } else if (type === 'leviathan') {
      osc.type = 'sawtooth';
      const base = 52 * pitchJitter;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.linearRampToValueAtTime(28, now + dur * 1.3);
      filter.type = 'lowpass';
      filter.frequency.value = 210;
    } else {
      // Kraken & Shark
      osc.type = 'sawtooth';
      const base = (type === 'kraken' ? 88 : 115) * pitchJitter;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 0.48, now + dur);
      filter.type = 'lowpass';
      filter.frequency.value = 340;
    }

    const peak = event === 'attack' ? 0.36 : event === 'hit' ? 0.22 : 0.26;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + dur + 0.05);
    osc.onended = () => {
      this.activeCreatureVoices = Math.max(0, this.activeCreatureVoices - 1);
    };
  }

  public playMonsterRoar(worldPos?: THREE.Vector3): void {
    this.playMonsterSound('kraken', 'approach', worldPos);
  }

  // --- Weapons & Combat SFX ---
  public playCannon(): void {
    if (!this.ctx || !this.combatGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.48);
    g.gain.setValueAtTime(0.68, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(g);
    g.connect(this.combatGain);
    osc.start(now);
    osc.stop(now + 0.55);
  }

  public playHarpoon(): void {
    if (!this.ctx || !this.combatGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(560, now);
    osc.frequency.exponentialRampToValueAtTime(175, now + 0.18);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.combatGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playDepthCharge(): void {
    if (!this.ctx || !this.combatGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(22, now + 0.8);
    f.type = 'lowpass';
    f.frequency.value = 210;
    g.gain.setValueAtTime(0.85, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    osc.connect(f);
    f.connect(g);
    g.connect(this.combatGain);
    osc.start(now);
    osc.stop(now + 0.9);
  }

  public playStormfire(): void {
    if (!this.ctx || !this.combatGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.28);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(g);
    g.connect(this.combatGain);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playKrakenbreaker(): void {
    if (!this.ctx || !this.combatGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(85, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.32);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.95);
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    osc.connect(g);
    g.connect(this.combatGain);
    osc.start(now);
    osc.stop(now + 1.05);
  }

  public playKrakenGrip(worldPos?: THREE.Vector3): void {
    if (!this.ctx || !this.creaturesGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const targetNode = (worldPos ? this.createSpatialPanner(worldPos) : null) || this.creaturesGain;
    if (this.krakenGripBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.krakenGripBuffer;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.75, now);
      src.connect(g);
      g.connect(targetNode);
      src.start(now);
      return;
    }
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.45);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(g);
    g.connect(targetNode);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playWreckBell(worldPos?: THREE.Vector3, volumeScale = 1.0): void {
    if (!this.ctx || !this.ambienceGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const targetNode = (worldPos ? this.createSpatialPanner(worldPos) : null) || this.ambienceGain;
    const partials = [
      { freq: 311.13, gain: 0.22 * volumeScale, dur: 3.4 },
      { freq: 622.25, gain: 0.11 * volumeScale, dur: 2.2 },
      { freq: 933.0, gain: 0.06 * volumeScale, dur: 1.5 },
    ];
    for (const p of partials) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(p.gain, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, now + p.dur);
      osc.connect(g);
      g.connect(targetNode);
      osc.start(now);
      osc.stop(now + p.dur + 0.05);
    }
  }

  public playThunder(delaySec = 0): void {
    if (!this.ctx || !this.ambienceGain || this.settingsSnapshot.muted) return;
    const startAt = this.ctx.currentTime + Math.max(0, delaySec);
    if (this.squallThunderBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.squallThunderBuffer;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.55, startAt);
      src.connect(g);
      g.connect(this.ambienceGain);
      src.start(startAt);
      return;
    }
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(60, startAt);
    osc.frequency.linearRampToValueAtTime(30, startAt + 1.5);
    g.gain.setValueAtTime(0.01, startAt);
    g.gain.linearRampToValueAtTime(0.3, startAt + 0.16);
    g.gain.exponentialRampToValueAtTime(0.001, startAt + 1.65);
    osc.connect(g);
    g.connect(this.ambienceGain);
    osc.start(startAt);
    osc.stop(startAt + 1.7);
  }

  // --- Camera, Transitions & UI SFX ---
  public playCameraWhoosh(toUnderwater: boolean): void {
    if (!this.ctx || !this.uiGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(toUnderwater ? 380 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(toUnderwater ? 90 : 340, now + 0.35);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.uiGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playShipSinkingCrash(): void {
    if (!this.ctx || !this.combatGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 1.4);
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    osc.connect(g);
    g.connect(this.combatGain);
    osc.start(now);
    osc.stop(now + 1.55);
  }

  public playUIClick(): void {
    if (!this.ctx || !this.uiGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(310, now + 0.06);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.uiGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playUIInvalid(): void {
    if (!this.ctx || !this.uiGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.setValueAtTime(120, now + 0.07);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.uiGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playCoinPickup(): void {
    if (!this.ctx || !this.uiGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    [987.77, 1318.51].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.05);
      g.gain.setValueAtTime(0.14, now + i * 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.05 + 0.14);
      osc.connect(g);
      g.connect(this.uiGain!);
      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 0.15);
    });
  }

  public playEmeraldPickup(): void {
    if (!this.ctx || !this.uiGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    [659.25, 987.77, 1567.98].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.06);
      g.gain.setValueAtTime(0.16, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.25);
      osc.connect(g);
      g.connect(this.uiGain!);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.27);
    });
  }

  public playChestOpen(): void {
    if (!this.ctx || !this.uiGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.linearRampToValueAtTime(220, now + 0.18);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.uiGain);
    osc.start(now);
    osc.stop(now + 0.24);
    setTimeout(() => this.playEmeraldPickup(), 110);
  }

  public playRelicPickup(): void {
    if (!this.ctx || !this.uiGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.07);
      g.gain.setValueAtTime(0.15, now + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.35);
      osc.connect(g);
      g.connect(this.uiGain!);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.38);
    });
  }

  public playUnlockPurchase(): void {
    if (!this.ctx || !this.uiGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    [392, 523.25, 783.99].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.06);
      g.gain.setValueAtTime(0.16, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.22);
      osc.connect(g);
      g.connect(this.uiGain!);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.25);
    });
  }

  public playAchievement(): void {
    this.playRelicPickup();
  }

  public playDepartureSequence(): void {
    if (!this.ctx || !this.ambienceGain || !this.musicGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;

    // Play real recorded departure buffers if available, else procedural synth cues
    const playOpt = (buf: AudioBuffer | undefined, delay: number, gainVal: number, bus: GainNode) => {
      if (!buf || !this.ctx) return false;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = gainVal;
      src.connect(g);
      g.connect(bus);
      src.start(now + delay);
      return true;
    };

    if (!playOpt(this.optionalDepartureBuffers.anchor, 0, 0.35, this.ambienceGain)) {
      for (let i = 0; i < 6; i++) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(420 + (i % 2) * 90, now + i * 0.11);
        g.gain.setValueAtTime(0.06, now + i * 0.11);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.08);
        osc.connect(g);
        g.connect(this.ambienceGain);
        osc.start(now + i * 0.11);
        osc.stop(now + i * 0.11 + 0.09);
      }
    }

    playOpt(this.optionalDepartureBuffers.creak, 0.15, 0.3, this.ambienceGain);
    playOpt(this.optionalDepartureBuffers.sail, 0.25, 0.3, this.ambienceGain);
    playOpt(this.optionalDepartureBuffers.rope, 0.35, 0.25, this.ambienceGain);
    playOpt(this.optionalDepartureBuffers.waves, 0.45, 0.35, this.ambienceGain);

    if (!playOpt(this.optionalDepartureBuffers.horn, 0.3, 0.45, this.musicGain)) {
      const horn = this.ctx.createOscillator();
      const hornFilter = this.ctx.createBiquadFilter();
      const hornGain = this.ctx.createGain();
      horn.type = 'sawtooth';
      horn.frequency.setValueAtTime(98.0, now + 0.3);
      horn.frequency.linearRampToValueAtTime(92.5, now + 1.9);
      hornFilter.type = 'lowpass';
      hornFilter.frequency.value = 320;
      hornGain.gain.setValueAtTime(0.001, now + 0.3);
      hornGain.gain.linearRampToValueAtTime(0.18, now + 0.55);
      hornGain.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
      horn.connect(hornFilter);
      hornFilter.connect(hornGain);
      hornGain.connect(this.musicGain);
      horn.start(now + 0.3);
      horn.stop(now + 2.05);
    }
  }

  public playVictory(): void {
    if (!this.ctx || !this.musicGain || this.settingsSnapshot.muted) return;
    const now = this.ctx.currentTime;
    [293.66, 369.99, 440.0, 587.33].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      g.gain.setValueAtTime(0.2, now + idx * 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.9);
      osc.connect(g);
      g.connect(this.musicGain!);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.95);
    });
  }
}
