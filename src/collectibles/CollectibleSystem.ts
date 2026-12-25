import * as THREE from 'three';
import { COLLECTIBLE_CATALOG, CollectibleRarity, CollectibleType } from '../config/collectibles';
import { sampleOceanHeight } from '../world/OceanMath';
import { EconomyManager } from '../economy/EconomyManager';
import { ParticleSystem } from '../rendering/ParticleSystem';
import { SoundEngine } from '../audio/SoundEngine';

export interface CollectibleEntity {
  id: string;
  voyageId: string;
  type: CollectibleType;
  rarity: CollectibleRarity;
  root: THREE.Group;
  lidGroup?: THREE.Group;
  position: THREE.Vector3;
  collectionRadius: number;
  goldValue: number;
  emeraldValue: number;
  relicValue: number;
  hiddenUntilNear: boolean;
  revealed: boolean;
  collecting: boolean;
  collectProgress: number;
  collected: boolean;
}

export function createCollectibleMesh(type: CollectibleType): {
  root: THREE.Group;
  lidGroup?: THREE.Group;
} {
  const root = new THREE.Group();
  let lidGroup: THREE.Group | undefined;

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd9b15f,
    metalness: 0.9,
    roughness: 0.22,
    emissive: 0x3b2a08,
    emissiveIntensity: 0.25,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xb58e42,
    metalness: 0.85,
    roughness: 0.3,
  });

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x452d1c,
    roughness: 0.82,
    metalness: 0.06,
  });

  if (type === 'gold_doubloon') {
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.22, 20), goldMat);
    coin.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.12, 8, 20), goldMat);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), brassMat);
    star.scale.set(1, 1, 0.35);
    root.add(coin, rim, star);
  } else if (type === 'gold_ingot') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.75, 1.1), goldMat);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.25, 0.82), goldMat);
    top.position.y = 0.45;
    root.add(base, top);
  } else if (type === 'emerald') {
    const emMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d8f66,
      emissive: 0x0b4a33,
      emissiveIntensity: 0.45,
      roughness: 0.08,
      metalness: 0.1,
      clearcoat: 1.0,
      transmission: 0.35,
      ior: 1.58,
    });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1.25, 0), emMat);
    gem.scale.set(0.85, 1.35, 0.85);
    root.add(gem);
  } else if (type === 'treasure_chest') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.25, 1.65), woodMat);
    body.position.y = 0.6;
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.45, 0.18), brassMat);
    lock.position.set(0, 1.05, 0.86);
    const goldPile = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), goldMat);
    goldPile.scale.set(1.1, 0.45, 0.65);
    goldPile.position.y = 1.15;

    lidGroup = new THREE.Group();
    lidGroup.position.set(0, 1.22, -0.82);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 2.52, 12, 1, false, 0, Math.PI), woodMat);
    lid.rotation.z = Math.PI / 2;
    lid.position.set(0, 0, 0.82);
    const bandL = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.08, 6, 12, Math.PI), brassMat);
    bandL.rotation.y = Math.PI / 2;
    bandL.position.set(-1.1, 0, 0.82);
    const bandR = bandL.clone();
    bandR.position.x = 1.1;
    lidGroup.add(lid, bandL, bandR);

    root.add(body, lock, goldPile, lidGroup);
  } else if (type === 'ancient_relic') {
    const outer = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.16, 10, 24), brassMat);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.1, 8, 20), goldMat);
    inner.rotation.y = Math.PI / 3;
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x7ef2ff,
      emissive: 0x287c89,
      emissiveIntensity: 1.4,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), coreMat);
    root.add(outer, inner, core);
  } else if (type === 'ship_blueprint') {
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xe6d6b8, roughness: 0.88 });
    const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 2.4, 14), paperMat);
    scroll.rotation.z = Math.PI / 2;
    const sealMat = new THREE.MeshStandardMaterial({ color: 0xa83e40, roughness: 0.5 });
    const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 12), sealMat);
    seal.position.set(0, 0.34, 0);
    root.add(scroll, seal);
  } else {
    // kraken_pearl
    const pearlMat = new THREE.MeshPhysicalMaterial({
      color: 0xc9f4ff,
      emissive: 0x287c89,
      emissiveIntensity: 0.9,
      roughness: 0.08,
      clearcoat: 1.0,
    });
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(1.15, 20, 16), pearlMat);
    const clawMat = new THREE.MeshStandardMaterial({ color: 0x2c2430, roughness: 0.6 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.5, 6), clawMat);
      prong.position.set(Math.cos(a) * 0.85, -0.35, Math.sin(a) * 0.85);
      prong.rotation.z = Math.cos(a) * 0.45;
      prong.rotation.x = -Math.sin(a) * 0.45;
      root.add(prong);
    }
    root.add(pearl);
  }

  return { root, lidGroup };
}

export interface PickupEvent {
  type: CollectibleType;
  name: string;
  gold: number;
  emeralds: number;
  relics: number;
  newlyUnlockedAchievements: string[];
}

export class CollectibleSystem {
  public entities: CollectibleEntity[] = [];
  private collectedIds = new Set<string>();

  constructor(private scene: THREE.Scene) {}

  public clear(): void {
    for (const e of this.entities) {
      this.scene.remove(e.root);
      this.disposeEntity(e);
    }
    this.entities = [];
    this.collectedIds.clear();
  }

  private disposeEntity(e: CollectibleEntity): void {
    e.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else mesh.material?.dispose();
      }
    });
  }

  public spawn(
    id: string,
    voyageId: string,
    type: CollectibleType,
    x: number,
    z: number,
    hiddenUntilNear = false
  ): CollectibleEntity {
    const def = COLLECTIBLE_CATALOG[type];
    const { root, lidGroup } = createCollectibleMesh(type);
    root.position.set(x, 1.2, z);
    root.scale.setScalar(1.25);
    this.scene.add(root);

    const entity: CollectibleEntity = {
      id,
      voyageId,
      type,
      rarity: def.rarity,
      root,
      lidGroup,
      position: root.position,
      collectionRadius: def.collectionRadius,
      goldValue: def.goldValue,
      emeraldValue: def.emeraldValue,
      relicValue: def.relicValue,
      hiddenUntilNear,
      revealed: !hiddenUntilNear,
      collecting: false,
      collectProgress: 0,
      collected: false,
    };
    this.entities.push(entity);
    return entity;
  }

  /**
   * Direct proximity/idempotency collection helper (also testable without Three.js render loop).
   */
  public tryCollectEntity(
    e: CollectibleEntity,
    economy: EconomyManager,
    particles: ParticleSystem,
    sound: SoundEngine,
    maxGoldCapacity?: number
  ): PickupEvent | null {
    if (e.collected || this.collectedIds.has(e.id)) {
      return null;
    }

    const res = economy.addCargoPickup(e.id, e.type, e.goldValue, e.emeraldValue, e.relicValue, maxGoldCapacity);
    if (!res.accepted) {
      e.collecting = false;
      e.collectProgress = 0;
      e.root.scale.setScalar(1.25);
      if (e.lidGroup) e.lidGroup.rotation.x = 0;
      return null;
    }
    this.collectedIds.add(e.id);
    e.collected = true;

    const def = COLLECTIBLE_CATALOG[e.type];
    const burstColor =
      e.type === 'emerald'
        ? 0x429b78
        : e.type === 'kraken_pearl' || e.type === 'ancient_relic'
        ? 0x7ef2ff
        : 0xe6c98e;

    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      particles.spawn(
        e.position.x,
        e.position.y + 0.5,
        e.position.z,
        Math.cos(a) * 5.5,
        4 + Math.random() * 4,
        Math.sin(a) * 5.5,
        burstColor,
        0.7,
        -9.8
      );
    }

    if (e.type === 'emerald') sound.playEmeraldPickup();
    else if (e.type === 'treasure_chest') sound.playChestOpen();
    else if (e.type === 'ancient_relic' || e.type === 'ship_blueprint' || e.type === 'kraken_pearl') {
      sound.playRelicPickup();
    } else {
      sound.playCoinPickup();
    }

    return {
      type: e.type,
      name: def.name,
      gold: e.goldValue,
      emeralds: e.emeraldValue,
      relics: e.relicValue,
      newlyUnlockedAchievements: res.newlyUnlockedAchievements,
    };
  }

  public update(
    time: number,
    dt: number,
    ampScale: number,
    flagshipPos: THREE.Vector3,
    radiusBonus: number,
    economy: EconomyManager,
    particles: ParticleSystem,
    sound: SoundEngine,
    maxGoldCapacity?: number,
    onHoldFull?: () => void
  ): PickupEvent[] {
    const pickups: PickupEvent[] = [];

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      if (e.collected) {
        this.scene.remove(e.root);
        this.disposeEntity(e);
        this.entities.splice(i, 1);
        continue;
      }

      const dx = flagshipPos.x - e.position.x;
      const dz = flagshipPos.z - e.position.z;
      const horizDist = Math.hypot(dx, dz);

      if (!e.revealed && horizDist < 135) {
        e.revealed = true;
      }

      const effectiveRadius = e.collectionRadius + radiusBonus;
      const wouldOverflow =
        e.goldValue > 0 &&
        typeof maxGoldCapacity === 'number' &&
        economy.cargo.gold + e.goldValue > maxGoldCapacity;

      if (!e.collecting) {
        const waveY = sampleOceanHeight(e.position.x, e.position.z, time, ampScale);
        e.position.y = waveY + 1.35 + Math.sin(time * 2.4 + i) * 0.25;
        e.root.rotation.y += dt * (e.type === 'treasure_chest' ? 0.45 : 1.6);

        if (horizDist <= effectiveRadius) {
          if (wouldOverflow) {
            onHoldFull?.();
          } else {
            e.collecting = true;
          }
        }
      } else {
        e.collectProgress += dt * 3.8;
        if (e.lidGroup) {
          e.lidGroup.rotation.x = -Math.min(1.4, e.collectProgress * 1.6);
        }
        e.position.lerp(
          new THREE.Vector3(flagshipPos.x, flagshipPos.y + 3.0, flagshipPos.z),
          Math.min(1, dt * 11)
        );
        e.root.scale.setScalar(Math.max(0.2, 1.25 * (1 - e.collectProgress * 0.6)));

        if (e.collectProgress >= 0.45 || horizDist < 4.5) {
          const ev = this.tryCollectEntity(e, economy, particles, sound, maxGoldCapacity);
          if (ev) pickups.push(ev);
          else if (wouldOverflow) onHoldFull?.();
        }
      }
    }

    return pickups;
  }
}
