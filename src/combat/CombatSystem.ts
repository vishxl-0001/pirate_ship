import * as THREE from 'three';
import { TargetHUDInfo, WeaponSlotHUD, WeaponType } from '../types/game';
import { PirateShip } from '../entities/PirateShip';
import { SeaMonster, SeaMonsterManager } from '../entities/SeaMonsters';
import { ParticleSystem } from '../rendering/ParticleSystem';
import { SoundEngine } from '../audio/SoundEngine';
import { CameraController } from '../camera/CameraController';
import { sampleOceanHeight } from '../world/OceanMath';
import { GameStateManager } from '../state/GameState';

interface Projectile {
  kind: 'cannonball' | 'harpoon' | 'depth_charge' | 'stormfire' | 'krakenbreaker';
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  target?: SeaMonster;
  age: number;
  maxAge: number;
  damage: number;
  stagger: number;
  enteredWater: boolean;
}

interface Shockwave {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxScale: number;
}

export class CombatSystem {
  private scene: THREE.Scene;
  private projectiles: Projectile[] = [];
  private shockwaves: Shockwave[] = [];

  public selectedWeapon: WeaponType = 'cannon';
  public lockedTargetId: number | null = null;
  public shotsFired = 0;
  public shotsHit = 0;

  private cooldownRemaining: Record<WeaponType, number> = {
    cannon: 0,
    harpoon: 0,
    depth_charge: 0,
    stormfire: 0,
    krakenbreaker: 0,
    boost: 0,
  };

  private readonly cooldownMax: Record<WeaponType, number> = {
    cannon: 1.35,
    harpoon: 0.75,
    depth_charge: 3.2,
    stormfire: 4.5,
    krakenbreaker: 9.0,
    boost: 7.0,
  };

  public stormfireAmmo = 4;
  public stormfireMaxAmmo = 4;
  public krakenbreakerAmmo = 2;
  public krakenbreakerMaxAmmo = 2;
  public boostActiveTime = 0;

  private cannonGeo = new THREE.SphereGeometry(0.45, 8, 8);
  private cannonMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, metalness: 0.85, roughness: 0.3 });
  private harpoonGeo = new THREE.ConeGeometry(0.24, 2.7, 6);
  private harpoonMat = new THREE.MeshStandardMaterial({
    color: 0xd0dce5,
    emissive: 0x287c89,
    emissiveIntensity: 0.75,
    metalness: 0.75,
    roughness: 0.25,
  });
  private chargeGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.15, 10);
  private chargeMat = new THREE.MeshStandardMaterial({
    color: 0x4f3622,
    emissive: 0xa83e40,
    emissiveIntensity: 0.55,
    roughness: 0.7,
  });
  private stormfireGeo = new THREE.ConeGeometry(0.38, 2.4, 8);
  private stormfireMat = new THREE.MeshStandardMaterial({
    color: 0xc5a46d,
    emissive: 0xff7b29,
    emissiveIntensity: 1.4,
    metalness: 0.8,
    roughness: 0.25,
  });
  private krakenbreakerGeo = new THREE.OctahedronGeometry(0.95, 1);
  private krakenbreakerMat = new THREE.MeshStandardMaterial({
    color: 0x7ef2ff,
    emissive: 0x429b78,
    emissiveIntensity: 2.2,
    metalness: 0.4,
    roughness: 0.15,
  });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.harpoonGeo.rotateX(Math.PI / 2);
    this.stormfireGeo.rotateX(Math.PI / 2);
  }

  public resetForVoyage(state: GameStateManager): void {
    this.clear();
    const bonuses = state.getGameplayBonuses();
    this.stormfireMaxAmmo = bonuses.missileMaxAmmo;
    this.stormfireAmmo = this.stormfireMaxAmmo;
    this.krakenbreakerMaxAmmo = 2;
    this.krakenbreakerAmmo = this.krakenbreakerMaxAmmo;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.lockedTargetId = null;
    this.boostActiveTime = 0;
    for (const k of Object.keys(this.cooldownRemaining) as WeaponType[]) {
      this.cooldownRemaining[k] = 0;
    }
  }

  public getAccuracyPercent(): number {
    if (this.shotsFired === 0) return 100;
    return Math.min(100, Math.round((this.shotsHit / this.shotsFired) * 100));
  }

  public cycleTarget(flagshipPos: THREE.Vector3, monsters: SeaMonster[]): void {
    const alive = monsters
      .filter((m) => !m.dead && m.position.distanceTo(flagshipPos) < 130)
      .sort((a, b) => a.position.distanceToSquared(flagshipPos) - b.position.distanceToSquared(flagshipPos));
    if (alive.length === 0) {
      this.lockedTargetId = null;
      return;
    }
    const idx = alive.findIndex((m) => m.id === this.lockedTargetId);
    this.lockedTargetId = alive[(idx + 1) % alive.length].id;
  }

  public clearTarget(): void {
    this.lockedTargetId = null;
  }

  public getLockedTarget(flagshipPos: THREE.Vector3, monsters: SeaMonster[]): SeaMonster | null {
    if (this.lockedTargetId !== null) {
      const found = monsters.find((m) => m.id === this.lockedTargetId && !m.dead);
      if (found) return found;
      this.lockedTargetId = null;
    }
    return this.findNearestMonster(flagshipPos, monsters, 105);
  }

  public getTargetHUDInfo(
    camera: THREE.Camera,
    flagshipPos: THREE.Vector3,
    monsters: SeaMonster[]
  ): TargetHUDInfo | null {
    if (this.lockedTargetId === null) return null;
    const m = monsters.find((mon) => mon.id === this.lockedTargetId && !mon.dead);
    if (!m) {
      this.lockedTargetId = null;
      return null;
    }
    const proj = m.position.clone().project(camera);
    const visible = proj.z < 1 && proj.x >= -1.1 && proj.x <= 1.1 && proj.y >= -1.1 && proj.y <= 1.1;
    return {
      id: m.id,
      name: m.name,
      hp: Math.max(0, m.hp),
      maxHp: m.maxHp,
      distanceMeters: Math.round(m.position.distanceTo(flagshipPos)),
      state: m.state,
      screenX: (proj.x + 1) * 0.5,
      screenY: (1 - proj.y) * 0.5,
      visible,
    };
  }

  public getWeaponsHUD(state: GameStateManager): WeaponSlotHUD[] {
    const reloadMult = state.getGameplayBonuses().reloadMult;
    return [
      {
        type: 'cannon',
        label: 'Cannons',
        key: 'SPACE',
        cooldownFrac: this.cooldownRemaining.cannon / (this.cooldownMax.cannon * reloadMult),
        ammo: null,
        maxAmmo: null,
        selected: this.selectedWeapon === 'cannon',
        disabled: false,
      },
      {
        type: 'harpoon',
        label: 'Harpoon',
        key: 'E / RMB',
        cooldownFrac: this.cooldownRemaining.harpoon / (this.cooldownMax.harpoon * reloadMult),
        ammo: null,
        maxAmmo: null,
        selected: this.selectedWeapon === 'harpoon',
        disabled: false,
      },
      {
        type: 'depth_charge',
        label: 'Depth Bomb',
        key: 'Q / F',
        cooldownFrac: this.cooldownRemaining.depth_charge / (this.cooldownMax.depth_charge * reloadMult),
        ammo: null,
        maxAmmo: null,
        selected: this.selectedWeapon === 'depth_charge',
        disabled: false,
      },
      {
        type: 'stormfire',
        label: 'Stormfire',
        key: 'R',
        cooldownFrac: this.cooldownRemaining.stormfire / (this.cooldownMax.stormfire * reloadMult),
        ammo: this.stormfireAmmo,
        maxAmmo: this.stormfireMaxAmmo,
        selected: this.selectedWeapon === 'stormfire',
        disabled: this.stormfireAmmo <= 0,
      },
      {
        type: 'krakenbreaker',
        label: 'Krakenbreaker',
        key: 'T',
        cooldownFrac: this.cooldownRemaining.krakenbreaker / (this.cooldownMax.krakenbreaker * reloadMult),
        ammo: this.krakenbreakerAmmo,
        maxAmmo: this.krakenbreakerMaxAmmo,
        selected: this.selectedWeapon === 'krakenbreaker',
        disabled: !state.data.krakenbreakerUnlocked || this.krakenbreakerAmmo <= 0,
      },
    ];
  }

  public getBoostCooldownFrac(): number {
    return this.cooldownRemaining.boost / this.cooldownMax.boost;
  }

  public fireSelectedWeapon(
    flagship: PirateShip,
    monsters: SeaMonster[],
    particles: ParticleSystem,
    sound: SoundEngine,
    cameraCtrl: CameraController,
    state: GameStateManager
  ): void {
    switch (this.selectedWeapon) {
      case 'cannon':
        this.fireCannon(flagship, monsters, particles, sound, cameraCtrl, state);
        break;
      case 'harpoon':
        this.fireHarpoon(flagship, monsters, sound, state);
        break;
      case 'depth_charge':
        this.dropDepthCharge(flagship, sound, state);
        break;
      case 'stormfire':
        this.fireStormfire(flagship, monsters, particles, sound, cameraCtrl, state);
        break;
      case 'krakenbreaker':
        this.fireKrakenbreaker(flagship, monsters, particles, sound, cameraCtrl, state);
        break;
    }
  }

  public fireCannon(
    flagship: PirateShip,
    monsters: SeaMonster[],
    particles: ParticleSystem,
    sound: SoundEngine,
    cameraCtrl: CameraController,
    state: GameStateManager
  ): void {
    if (this.cooldownRemaining.cannon > 0 || flagship.captured) return;
    const bonuses = state.getGameplayBonuses();
    this.cooldownRemaining.cannon = this.cooldownMax.cannon * bonuses.reloadMult;
    this.selectedWeapon = 'cannon';
    this.shotsFired++;

    flagship.triggerCannonRecoil();
    sound.playCannon();
    cameraCtrl.addShake(0.45 * state.data.settings.screenShakeIntensity);

    const target = this.getLockedTarget(flagship.position, monsters);
    const { forward, right } = flagship.getLocalAxes();
    const origin = flagship.getSocketWorldPosition(flagship.sockets.gunMuzzleStarboard);

    const dir = target
      ? target.position.clone().sub(origin).normalize()
      : new THREE.Vector3(forward.x, -0.18, forward.z).normalize();

    particles.emitCannonBlast(origin.x, origin.y, origin.z, dir.x, dir.z);

    const muzzles = [
      flagship.getSocketWorldPosition(flagship.sockets.gunMuzzlePort),
      flagship.getSocketWorldPosition(flagship.sockets.gunMuzzleStarboard),
    ];
    for (let i = 0; i < 2; i++) {
      const offset = i === 0 ? -0.08 : 0.08;
      const mOrigin = muzzles[i];
      const mesh = new THREE.Mesh(this.cannonGeo, this.cannonMat);
      mesh.position.copy(mOrigin);
      this.scene.add(mesh);

      const v = dir.clone().multiplyScalar(58);
      v.y += 6.5;
      v.addScaledVector(right, offset * 18);
      this.projectiles.push({
        kind: 'cannonball',
        mesh,
        pos: mesh.position,
        vel: v,
        age: 0,
        maxAge: 2.8,
        damage: 42 * bonuses.cannonDamageMult,
        stagger: 0.4,
        enteredWater: false,
      });
    }
  }

  public fireHarpoon(
    flagship: PirateShip,
    monsters: SeaMonster[],
    sound: SoundEngine,
    state: GameStateManager
  ): void {
    if (this.cooldownRemaining.harpoon > 0 || flagship.captured) return;
    const bonuses = state.getGameplayBonuses();
    this.cooldownRemaining.harpoon = this.cooldownMax.harpoon * bonuses.reloadMult;
    this.selectedWeapon = 'harpoon';
    this.shotsFired++;
    sound.playHarpoon();

    const { forward } = flagship.getLocalAxes();
    const origin = flagship.getSocketWorldPosition(flagship.sockets.harpoon);
    const target = this.getLockedTarget(flagship.position, monsters);
    const dir = target
      ? target.position.clone().sub(origin).normalize()
      : new THREE.Vector3(forward.x, -0.55, forward.z).normalize();

    const mesh = new THREE.Mesh(this.harpoonGeo, this.harpoonMat);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().add(dir));
    this.scene.add(mesh);

    this.projectiles.push({
      kind: 'harpoon',
      mesh,
      pos: mesh.position,
      vel: dir.multiplyScalar(70),
      age: 0,
      maxAge: 2.2,
      damage: 48 * bonuses.harpoonDamageMult,
      stagger: 1.2,
      enteredWater: false,
    });
  }

  public dropDepthCharge(
    flagship: PirateShip,
    sound: SoundEngine,
    state: GameStateManager
  ): void {
    if (this.cooldownRemaining.depth_charge > 0 || flagship.captured) return;
    const bonuses = state.getGameplayBonuses();
    this.cooldownRemaining.depth_charge = this.cooldownMax.depth_charge * bonuses.reloadMult;
    this.selectedWeapon = 'depth_charge';
    this.shotsFired++;
    sound.playHarpoon();

    const origin = flagship.getSocketWorldPosition(flagship.sockets.stern);
    const mesh = new THREE.Mesh(this.chargeGeo, this.chargeMat);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.projectiles.push({
      kind: 'depth_charge',
      mesh,
      pos: mesh.position,
      vel: new THREE.Vector3(flagship.velX * 0.2, -10.5, flagship.velZ * 0.2),
      age: 0,
      maxAge: 1.55,
      damage: 115,
      stagger: 1.4,
      enteredWater: false,
    });
  }

  public fireStormfire(
    flagship: PirateShip,
    monsters: SeaMonster[],
    particles: ParticleSystem,
    sound: SoundEngine,
    cameraCtrl: CameraController,
    state: GameStateManager
  ): void {
    if (this.cooldownRemaining.stormfire > 0 || this.stormfireAmmo <= 0 || flagship.captured) return;
    const bonuses = state.getGameplayBonuses();
    this.cooldownRemaining.stormfire = this.cooldownMax.stormfire * bonuses.reloadMult;
    this.stormfireAmmo--;
    this.selectedWeapon = 'stormfire';
    this.shotsFired++;

    sound.playStormfire();
    cameraCtrl.addShake(0.55 * state.data.settings.screenShakeIntensity);

    const { forward } = flagship.getLocalAxes();
    const origin = flagship.getSocketWorldPosition(flagship.sockets.launcher);
    const target = this.getLockedTarget(flagship.position, monsters);
    if (target) this.lockedTargetId = target.id;

    particles.emitCannonBlast(origin.x, origin.y, origin.z, forward.x * 0.4, forward.z * 0.4);

    const mesh = new THREE.Mesh(this.stormfireGeo, this.stormfireMat);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.projectiles.push({
      kind: 'stormfire',
      mesh,
      pos: mesh.position,
      vel: new THREE.Vector3(forward.x * 32, 16, forward.z * 32),
      target: target || undefined,
      age: 0,
      maxAge: 3.6,
      damage: 155,
      stagger: 1.8,
      enteredWater: false,
    });
  }

  public fireKrakenbreaker(
    flagship: PirateShip,
    monsters: SeaMonster[],
    particles: ParticleSystem,
    sound: SoundEngine,
    cameraCtrl: CameraController,
    state: GameStateManager
  ): void {
    if (
      !state.data.krakenbreakerUnlocked ||
      this.cooldownRemaining.krakenbreaker > 0 ||
      this.krakenbreakerAmmo <= 0 ||
      flagship.captured
    ) {
      return;
    }
    const bonuses = state.getGameplayBonuses();
    this.cooldownRemaining.krakenbreaker = this.cooldownMax.krakenbreaker * bonuses.reloadMult;
    this.krakenbreakerAmmo--;
    this.selectedWeapon = 'krakenbreaker';
    this.shotsFired++;

    sound.playKrakenbreaker();
    cameraCtrl.addShake(1.1 * state.data.settings.screenShakeIntensity);

    const { forward } = flagship.getLocalAxes();
    const origin = flagship.getSocketWorldPosition(flagship.sockets.krakenbreaker);
    const target = this.getLockedTarget(flagship.position, monsters);
    const dir = target
      ? target.position.clone().sub(origin).normalize()
      : new THREE.Vector3(forward.x, -0.35, forward.z).normalize();

    particles.emitUnderwaterExplosion(origin.x, origin.y, origin.z);

    const mesh = new THREE.Mesh(this.krakenbreakerGeo, this.krakenbreakerMat);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.projectiles.push({
      kind: 'krakenbreaker',
      mesh,
      pos: mesh.position,
      vel: dir.multiplyScalar(54),
      target: target || undefined,
      age: 0,
      maxAge: 3.2,
      damage: 290,
      stagger: 3.2,
      enteredWater: false,
    });
  }

  public activateBoost(flagship: PirateShip, state: GameStateManager): void {
    if (this.cooldownRemaining.boost > 0 || flagship.captured) return;
    this.cooldownRemaining.boost = this.cooldownMax.boost;
    this.boostActiveTime = state.getGameplayBonuses().boostDuration;
  }

  private findNearestMonster(
    origin: THREE.Vector3,
    monsters: SeaMonster[],
    maxRange: number
  ): SeaMonster | null {
    let best: SeaMonster | null = null;
    let bestDistSq = maxRange * maxRange;
    for (const m of monsters) {
      if (m.dead) continue;
      const d2 = origin.distanceToSquared(m.position);
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        best = m;
      }
    }
    return best;
  }

  private spawnShockwave(x: number, y: number, z: number, color = 0x7ef2ff, maxScale = 14): void {
    const geo = new THREE.RingGeometry(0.8, 2.2, 24);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.x = Math.PI / 2;
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, age: 0, maxAge: 0.65, maxScale });
  }

  public update(
    time: number,
    dt: number,
    ampScale: number,
    monsterMgr: SeaMonsterManager,
    particles: ParticleSystem,
    sound: SoundEngine,
    cameraCtrl: CameraController,
    shakeMult = 1.0
  ): { kills: number } {
    let kills = 0;

    for (const key of Object.keys(this.cooldownRemaining) as WeaponType[]) {
      this.cooldownRemaining[key] = Math.max(0, this.cooldownRemaining[key] - dt);
    }
    this.boostActiveTime = Math.max(0, this.boostActiveTime - dt);

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;

      if (p.kind === 'cannonball') {
        p.vel.y -= 18 * dt;
      } else if (p.kind === 'harpoon') {
        particles.emitBubbles(p.pos.x, p.pos.y, p.pos.z, 2);
      } else if (p.kind === 'depth_charge') {
        p.mesh.rotation.x += dt * 4;
        particles.emitBubbles(p.pos.x, p.pos.y, p.pos.z, 2);
      } else if (p.kind === 'stormfire') {
        if (p.target && !p.target.dead) {
          const desired = p.target.position.clone().sub(p.pos).normalize().multiplyScalar(56);
          p.vel.lerp(desired, Math.min(1, dt * 4.2));
        } else {
          p.vel.y -= 12 * dt;
        }
        p.mesh.lookAt(p.pos.clone().add(p.vel));
        particles.spawn(p.pos.x, p.pos.y, p.pos.z, 0, 1.2, 0, 0xff9b42, 0.35, 0.5);
      } else if (p.kind === 'krakenbreaker') {
        p.mesh.rotation.y += dt * 6;
        p.mesh.rotation.x += dt * 4;
        particles.emitBubbles(p.pos.x, p.pos.y, p.pos.z, 3);
      }

      p.pos.addScaledVector(p.vel, dt);

      const waterY = sampleOceanHeight(p.pos.x, p.pos.z, time, ampScale);
      if (!p.enteredWater && p.pos.y <= waterY) {
        p.enteredWater = true;
        particles.emitSplash(p.pos.x, waterY, p.pos.z, 12, 0.85);
      }

      let remove = false;
      for (const m of monsterMgr.monsters) {
        if (m.dead) continue;
        if (p.pos.distanceTo(m.position) < m.radius + 2.0) {
          this.shotsHit++;
          if (p.kind === 'depth_charge' || p.kind === 'krakenbreaker') {
            kills += this.detonateAoE(
              p,
              p.kind === 'krakenbreaker' ? 32 : 26,
              p.kind === 'krakenbreaker' ? 0x429b78 : 0x7ef2ff,
              monsterMgr,
              particles,
              sound,
              cameraCtrl,
              shakeMult
            );
          } else {
            if (p.kind === 'stormfire') {
              this.spawnShockwave(p.pos.x, p.pos.y, p.pos.z, 0xff9b42, 10);
              sound.playDepthCharge();
              cameraCtrl.addShake(0.65 * shakeMult);
            }
            if (monsterMgr.damageMonster(m, p.damage, p.stagger, particles, sound)) {
              kills++;
            }
          }
          remove = true;
          break;
        }
      }

      if (!remove && p.age >= p.maxAge) {
        if (p.kind === 'depth_charge' || p.kind === 'krakenbreaker') {
          kills += this.detonateAoE(
            p,
            26,
            p.kind === 'krakenbreaker' ? 0x429b78 : 0x7ef2ff,
            monsterMgr,
            particles,
            sound,
            cameraCtrl,
            shakeMult
          );
        }
        remove = true;
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      const t = s.age / s.maxAge;
      s.mesh.scale.setScalar(1 + t * s.maxScale);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.8;
      if (s.age >= s.maxAge) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      }
    }

    return { kills };
  }

  private detonateAoE(
    p: Projectile,
    radius: number,
    color: number,
    monsterMgr: SeaMonsterManager,
    particles: ParticleSystem,
    sound: SoundEngine,
    cameraCtrl: CameraController,
    shakeMult: number
  ): number {
    let kills = 0;
    sound.playDepthCharge();
    cameraCtrl.addShake(1.0 * shakeMult);
    particles.emitUnderwaterExplosion(p.pos.x, p.pos.y, p.pos.z);
    this.spawnShockwave(p.pos.x, p.pos.y, p.pos.z, color, radius * 0.6);

    for (const m of monsterMgr.monsters) {
      if (m.dead) continue;
      if (m.position.distanceTo(p.pos) < radius) {
        this.shotsHit++;
        if (monsterMgr.damageMonster(m, p.damage, p.stagger, particles, sound)) {
          kills++;
        }
      }
    }
    return kills;
  }

  public clear(): void {
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
    for (const s of this.shockwaves) {
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
    }
    this.shockwaves = [];
  }
}
