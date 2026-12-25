import * as THREE from 'three';
import { LevelConfig } from '../types/game';
import { PirateShip } from '../entities/PirateShip';
import { CollectibleSystem } from '../collectibles/CollectibleSystem';
import { SoundEngine } from '../audio/SoundEngine';
import { ParticleSystem } from '../rendering/ParticleSystem';

export interface ReefCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface DrownedBellState {
  bellCut: boolean;
  shadowTriggered: boolean;
  bossWarningIssued: boolean;
  squallTriggered: boolean;
  bellCooldown: number;
  contactDamageCooldown: number;
}

/**
 * Authored Level 2 mission ("The Drowned Bell") with course-local anchors (s, u),
 * persistent reef colliders, wreck & hanging bronze bell, lighthouse beacon, and local cross-current.
 */
export class DrownedBellMission {
  public readonly group = new THREE.Group();
  public readonly colliders: ReefCollider[] = [];
  public active = false;
  public state: DrownedBellState = {
    bellCut: false,
    shadowTriggered: false,
    bossWarningIssued: false,
    squallTriggered: false,
    bellCooldown: 1.5,
    contactDamageCooldown: 0,
  };

  private start = new THREE.Vector2();
  private forward = new THREE.Vector2(1, 0);
  private right = new THREE.Vector2(0, 1);
  private courseLength = 620;

  private bellPivot?: THREE.Group;
  private bellPos = new THREE.Vector3();
  private lighthouseBeam?: THREE.Mesh;
  private shadowMesh?: THREE.Mesh;
  private currentOrigin = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    this.group.visible = false;
    this.scene.add(this.group);
  }

  public courseToWorld(s: number, u: number): THREE.Vector3 {
    const wx = this.start.x + this.forward.x * (s * this.courseLength) + this.right.x * u;
    const wz = this.start.y + this.forward.y * (s * this.courseLength) + this.right.y * u;
    return new THREE.Vector3(wx, 0, wz);
  }

  public setup(level: LevelConfig, voyageId: string, collectibles: CollectibleSystem): void {
    this.clear();
    if (level.id !== 2) {
      this.active = false;
      this.group.visible = false;
      return;
    }

    this.active = true;
    this.group.visible = true;
    this.start.set(level.startPosition.x, level.startPosition.z);
    const dx = level.destinationPosition.x - level.startPosition.x;
    const dz = level.destinationPosition.z - level.startPosition.z;
    this.courseLength = Math.max(1, Math.hypot(dx, dz));
    this.forward.set(dx / this.courseLength, dz / this.courseLength);
    this.right.set(-this.forward.y, this.forward.x);

    const rockMat = new THREE.MeshStandardMaterial({ color: 0x1e282d, roughness: 0.92, metalness: 0.05 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x2a1d14, roughness: 0.85, metalness: 0.05 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xc5a46d, roughness: 0.32, metalness: 0.85 });

    // 1. Dividing reef chain between safer lane (u = -50) and wreck channel (u = +65)
    const reefSpecs: Array<{ s: number; u: number; r: number; h: number }> = [
      { s: 0.22, u: 8, r: 12, h: 9 },
      { s: 0.30, u: 12, r: 15, h: 13 },
      { s: 0.40, u: 14, r: 14, h: 11 },
      { s: 0.50, u: 10, r: 16, h: 14 },
      { s: 0.58, u: 6, r: 11, h: 8 },
    ];
    reefSpecs.forEach((spec, idx) => {
      const wp = this.courseToWorld(spec.s, spec.u);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(spec.r, 1), rockMat);
      rock.scale.set(1.15, spec.h / spec.r, 0.95);
      rock.position.set(wp.x, spec.h * 0.25 - 1.5, wp.z);
      rock.rotation.y = idx * 1.1;
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);
      this.colliders.push({ id: `reef_${idx}`, x: wp.x, z: wp.z, radius: spec.r * 0.95 });
    });

    // 2. Wreck ribs, tilted mast & hanging bronze bell at (s = 0.45, u = +65)
    const wreckCenter = this.courseToWorld(0.45, 65);
    const wreckGroup = new THREE.Group();
    wreckGroup.position.set(wreckCenter.x, 0, wreckCenter.z);
    wreckGroup.rotation.y = Math.atan2(-this.forward.y, this.forward.x) + 0.35;

    for (let r = 0; r < 5; r++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.32, 6, 12, Math.PI * 0.85), woodMat);
      rib.position.set(-6 + r * 3.0, 0.5, 0);
      rib.rotation.y = Math.PI / 2;
      rib.rotation.x = 0.25;
      wreckGroup.add(rib);
    }

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 16, 8), woodMat);
    mast.position.set(1.5, 5.5, 0.5);
    mast.rotation.z = -0.42;
    wreckGroup.add(mast);

    this.bellPivot = new THREE.Group();
    this.bellPivot.position.set(4.5, 8.2, 0.5);
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.35, 12), bronzeMat);
    bell.position.y = -1.2;
    this.bellPivot.add(bell);
    wreckGroup.add(this.bellPivot);
    this.bellPos.copy(wreckCenter).setY(7.0);
    this.group.add(wreckGroup);

    // 3. Persistent Lighthouse at (s = 0.92, u = -18)
    const lhPos = this.courseToWorld(0.92, -18);
    const lhRock = new THREE.Mesh(new THREE.CylinderGeometry(11, 14, 7, 8), rockMat);
    lhRock.position.set(lhPos.x, 1.5, lhPos.z);
    this.group.add(lhRock);
    this.colliders.push({ id: 'lighthouse_rock', x: lhPos.x, z: lhPos.z, radius: 12 });

    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 4.0, 26, 12),
      new THREE.MeshStandardMaterial({ color: 0xc8c0b0, roughness: 0.85 })
    );
    tower.position.set(lhPos.x, 16, lhPos.z);
    this.group.add(tower);

    const lantern = new THREE.Mesh(
      new THREE.SphereGeometry(1.7, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xffdf9a, emissive: 0xffc055, emissiveIntensity: 3.0 })
    );
    lantern.position.set(lhPos.x, 29.8, lhPos.z);
    this.group.add(lantern);

    const beamGeo = new THREE.ConeGeometry(9, 75, 16, 1, true);
    beamGeo.translate(0, -37.5, 0);
    beamGeo.rotateX(Math.PI / 2);
    this.lighthouseBeam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ color: 0xffe4a8, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide })
    );
    this.lighthouseBeam.position.copy(lantern.position);
    this.group.add(this.lighthouseBeam);

    // 4. Traveling underwater shadow for 55-75% reveal
    this.shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(14, 18),
      new THREE.MeshBasicMaterial({ color: 0x03090e, transparent: true, opacity: 0.0, depthWrite: false })
    );
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.group.add(this.shadowMesh);

    this.currentOrigin.copy(this.courseToWorld(0.45, 55));

    // 5. Seeded route treasures (safe lane broken coin arc vs wreck lane chest & emerald)
    const safeArc: Array<[number, number]> = [
      [0.18, -46],
      [0.24, -52],
      [0.30, -54],
      [0.36, -50],
      [0.42, -45],
    ];
    safeArc.forEach(([s, u], idx) => {
      const p = this.courseToWorld(s, u);
      collectibles.spawn(`${voyageId}_db_safe_coin_${idx}`, voyageId, 'gold_doubloon', p.x, p.z, false);
    });

    const chestPos = this.courseToWorld(0.44, 58);
    collectibles.spawn(`${voyageId}_db_wreck_chest`, voyageId, 'treasure_chest', chestPos.x, chestPos.z, false);

    const emPos = this.courseToWorld(0.48, 70);
    collectibles.spawn(`${voyageId}_db_wreck_emerald`, voyageId, 'emerald', emPos.x, emPos.z, false);
  }

  public clear(): void {
    this.colliders.length = 0;
    while (this.group.children.length > 0) {
      const child = this.group.children.pop()!;
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry?.dispose();
          const m = (obj as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
          else m?.dispose();
        }
      });
    }
    this.bellPivot = undefined;
    this.lighthouseBeam = undefined;
    this.shadowMesh = undefined;
    this.state = {
      bellCut: false,
      shadowTriggered: false,
      bossWarningIssued: false,
      squallTriggered: false,
      bellCooldown: 1.5,
      contactDamageCooldown: 0,
    };
  }

  public getCourseProgress(shipPos: THREE.Vector3): { s: number; u: number } {
    const dx = shipPos.x - this.start.x;
    const dz = shipPos.z - this.start.y;
    const s = (dx * this.forward.x + dz * this.forward.y) / this.courseLength;
    const u = dx * this.right.x + dz * this.right.y;
    return { s, u };
  }

  public update(
    time: number,
    dt: number,
    flagship: PirateShip,
    fleet: PirateShip[],
    sound: SoundEngine,
    particles: ParticleSystem,
    onBanner?: (text: string, color: string) => void
  ): void {
    if (!this.active) return;

    if (this.lighthouseBeam) {
      this.lighthouseBeam.rotation.y = time * 0.65;
    }

    const { s, u } = this.getCourseProgress(flagship.position);

    // Hanging bronze bell rings along wreck lane until s >= 0.56
    if (this.bellPivot) {
      if (s < 0.56) {
        this.bellPivot.rotation.z = Math.sin(time * 2.4) * 0.25;
        this.state.bellCooldown -= dt;
        const distToBell = flagship.position.distanceTo(this.bellPos);
        if (this.state.bellCooldown <= 0 && distToBell < 260) {
          this.state.bellCooldown = 4.2;
          const vol = Math.max(0.2, 1 - distToBell / 260);
          sound.playWreckBell(this.bellPos, vol);
        }
      } else {
        this.bellPivot.rotation.z *= Math.max(0, 1 - dt * 4);
        if (!this.state.bellCut) {
          this.state.bellCut = true;
          onBanner?.('THE DROWNED BELL FALLS SILENT...', '#c5a46d');
        }
      }
    }

    // Cross-current in wreck channel (s=0.35..0.55, u=+25..+85) gently pulls toward reef
    if (s >= 0.35 && s <= 0.55 && u >= 25 && u <= 85 && !flagship.captured) {
      flagship.position.x -= this.right.x * 2.2 * dt;
      flagship.position.z -= this.right.y * 2.2 * dt;
      if (Math.random() < dt * 6) {
        particles.emitSplash(flagship.position.x, flagship.position.y + 0.5, flagship.position.z, 2, 0.35);
      }
    }

    // 55-75%: traveling shadow across the wake before boss reveal
    if (this.shadowMesh) {
      if (s >= 0.54 && s < 0.64) {
        if (!this.state.shadowTriggered) {
          this.state.shadowTriggered = true;
          onBanner?.('A MASSIVE SHADOW CROSSES THE WAKE', '#d15c46');
        }
        const t = (s - 0.54) / 0.1;
        const sx = flagship.position.x - this.forward.x * 16 + this.right.x * (-28 + t * 56);
        const sz = flagship.position.z - this.forward.y * 16 + this.right.y * (-28 + t * 56);
        this.shadowMesh.position.set(sx, -1.5, sz);
        (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.42;
        if (Math.random() < dt * 10) {
          particles.emitBubbles(sx, -2.5, sz, 3);
        }
      } else {
        (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.0;
      }
    }

    // Resolve reef collisions for all ships with glancing deflection & cooldown
    this.state.contactDamageCooldown = Math.max(0, this.state.contactDamageCooldown - dt);
    for (const ship of fleet) {
      if (ship.sunk) continue;
      const hullR = 5.5 * ship.scale;
      for (const col of this.colliders) {
        const dx = ship.position.x - col.x;
        const dz = ship.position.z - col.z;
        const dist = Math.hypot(dx, dz);
        const minD = hullR + col.radius;
        if (dist < minD && dist > 0.001) {
          const nx = dx / dist;
          const nz = dz / dist;
          ship.position.x = col.x + nx * minD;
          ship.position.z = col.z + nz * minD;
          ship.speed *= 0.72;
          if (ship.isFlagship && this.state.contactDamageCooldown <= 0) {
            this.state.contactDamageCooldown = 1.5;
            ship.takeDamage(8);
            particles.emitSplash(ship.position.x, ship.position.y + 1, ship.position.z, 12, 0.8);
            onBanner?.('REEF IMPACT — STEER CLEAR OF THE SHOALS', '#d15c46');
          }
        }
      }
    }
  }
}
