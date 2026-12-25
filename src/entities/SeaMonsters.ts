import * as THREE from 'three';
import { MonsterAIState, MonsterType } from '../types/game';
import { TextureBundle } from '../rendering/ProceduralTextures';
import { PirateShip } from './PirateShip';
import { ParticleSystem } from '../rendering/ParticleSystem';
import { SoundEngine } from '../audio/SoundEngine';
import { ModelLoader } from '../assets/ModelLoader';

export const MONSTER_NAMES: Record<MonsterType, string> = {
  kraken: 'Abyssal Kraken',
  anglerfish: 'Giant Anglerfish',
  serpent: 'Abyssal Sea Serpent',
  shark: 'Ancient Shark',
  leviathan: 'Ghost Leviathan',
};

export interface MonsterDeathEvent {
  voyageId: string;
  monsterId: number;
  type: MonsterType;
  position: THREE.Vector3;
}

export interface SeaMonster {
  id: number;
  voyageId: string;
  type: MonsterType;
  name: string;
  state: MonsterAIState;
  stateTimer: number;
  root: THREE.Group;
  position: THREE.Vector3;
  targetShip: PirateShip;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  age: number;
  hitFlash: number;
  staggerTimer: number;
  dead: boolean;
  grabbing: boolean;
  segments: THREE.Object3D[];
  tentacles: THREE.Object3D[][];
  serpentMesh?: THREE.Mesh;
  serpentBasePos?: Float32Array;
  bodyMaterials: THREE.MeshPhysicalMaterial[];
  clonedMaterials?: THREE.MeshStandardMaterial[];
  lureLight?: THREE.PointLight;
  mixer?: THREE.AnimationMixer;
  actions?: Record<string, THREE.AnimationAction>;
  activeClipName?: string;
  modelId?: string;
  lodLevel?: 'hero' | 'lod1' | 'procedural';
  glbScene?: THREE.Group;
  proceduralGroup?: THREE.Group;
  armGripBones?: THREE.Object3D[];
  gripBlend?: number;
}

let nextMonsterId = 1;

export class SeaMonsterManager {
  public monsters: SeaMonster[] = [];
  public deathEvents: MonsterDeathEvent[] = [];
  public currentVoyageId = '';
  private scene: THREE.Scene;
  private textures: TextureBundle;
  private modelLoader?: ModelLoader;
  private getGraphicsPreset: () => string;

  constructor(
    scene: THREE.Scene,
    textures: TextureBundle,
    modelLoader?: ModelLoader,
    getGraphicsPreset: () => string = () => 'high'
  ) {
    this.scene = scene;
    this.textures = textures;
    this.modelLoader = modelLoader;
    this.getGraphicsPreset = getGraphicsPreset;
  }

  public clear(voyageId = ''): void {
    for (const m of this.monsters) {
      this.scene.remove(m.root);
      this.disposeMonster(m);
    }
    this.monsters = [];
    this.deathEvents = [];
    this.currentVoyageId = voyageId;
  }

  private disposeMonster(m: SeaMonster): void {
    if (m.mixer) {
      m.mixer.stopAllAction();
      m.mixer.uncacheRoot(m.glbScene || m.root);
    }
    m.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (!mesh.geometry?.userData?.sharedGLBGeometry) {
          mesh.geometry?.dispose();
        }
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((mat) => mat.dispose());
        } else if (mesh.material) {
          mesh.material.dispose();
        }
      }
    });
  }

  private attachKrakenGLB(m: SeaMonster, modelId: 'kraken' | 'kraken_lod1'): boolean {
    if (!this.modelLoader) return false;
    const inst = this.modelLoader.createSkinnedClone(modelId);
    if (!inst) return false;

    const prevTime =
      m.activeClipName && m.actions?.[m.activeClipName] ? m.actions[m.activeClipName].time : 0;
    const prevClip = m.activeClipName || 'Swim';

    // Remove previous GLB scene if switching LOD
    if (m.glbScene) {
      m.mixer?.stopAllAction();
      m.mixer?.uncacheRoot(m.glbScene);
      m.glbScene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material;
          if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
          else if (mat) mat.dispose();
        }
      });
      m.root.remove(m.glbScene);
    }

    // Remove procedural fallback meshes when GLB is attached
    if (m.proceduralGroup) {
      m.proceduralGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) mesh.material.forEach((mm) => mm.dispose());
          else if (mesh.material) mesh.material.dispose();
        }
      });
      m.root.remove(m.proceduralGroup);
      m.proceduralGroup = undefined;
      m.tentacles = [];
    }

    // Bellkeeper GLB is authored in meters facing +Z; normalize root scale to 1.0 (avoid double 1.35x)
    m.root.scale.setScalar(1.0);
    m.glbScene = inst.scene;
    m.clonedMaterials = inst.materials;
    m.modelId = modelId;
    m.lodLevel = modelId === 'kraken' ? 'hero' : 'lod1';
    m.root.add(inst.scene);

    const mixer = new THREE.AnimationMixer(inst.scene);
    const actions: Record<string, THREE.AnimationAction> = {};
    for (const clip of inst.animations) {
      const action = mixer.clipAction(clip);
      if (clip.name === 'Swim') {
        action.setLoop(THREE.LoopRepeat, Infinity);
      } else if (clip.name === 'Reach') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      actions[clip.name] = action;
    }

    const armGripBones: THREE.Object3D[] = [];
    inst.scene.traverse((obj) => {
      if (/^Arm0[0-7]_0[789]$/.test(obj.name)) {
        armGripBones.push(obj);
      }
    });

    m.mixer = mixer;
    m.actions = actions;
    m.armGripBones = armGripBones;

    const startAction = actions[prevClip] || actions['Swim'];
    if (startAction) {
      startAction.reset();
      startAction.time = prevTime % Math.max(0.01, startAction.getClip().duration);
      startAction.play();
      m.activeClipName = startAction.getClip().name;
    }
    return true;
  }

  private setKrakenClip(m: SeaMonster, targetName: 'Swim' | 'Warning' | 'Reach' | 'Stagger'): void {
    if (!m.actions || m.activeClipName === targetName) return;
    const next = m.actions[targetName];
    if (!next) return;
    const prev = m.activeClipName ? m.actions[m.activeClipName] : undefined;
    next.reset().play();
    if (prev && prev !== next) {
      prev.crossFadeTo(next, 0.22, false);
    }
    m.activeClipName = targetName;
  }

  public getAttachmentDiagnostics() {
    return this.monsters.map((m) => {
      const report = m.modelId ? this.modelLoader?.getReport(m.modelId) : undefined;
      const activeAction = m.activeClipName && m.actions ? m.actions[m.activeClipName] : undefined;
      return {
        monsterId: m.id,
        type: m.type,
        modelId: m.modelId || 'procedural',
        lodLevel: m.lodLevel || 'procedural',
        sha256: report?.sha256 || null,
        url: report?.url || null,
        meshCount: report?.meshCount || 0,
        triangleCount: report?.triangleCount || 0,
        boneCount: report?.boneCount || 0,
        clipNames: report?.clipNames || [],
        activeClip: m.activeClipName || null,
        activeActionTime: activeAction ? Number(activeAction.time.toFixed(3)) : 0,
        fallback: !m.glbScene,
      };
    });
  }

  public spawnMonster(
    type: MonsterType,
    targetShip: PirateShip,
    healthMult: number,
    speedMult: number,
    sound: SoundEngine
  ): SeaMonster {
    const root = new THREE.Group();
    const segments: THREE.Object3D[] = [];
    const tentacles: THREE.Object3D[][] = [];
    const bodyMaterials: THREE.MeshPhysicalMaterial[] = [];

    const isBoss = type === 'leviathan';
    const scale = isBoss ? 2.1 : type === 'kraken' ? 1.35 : 1.05;

    const skinMat = new THREE.MeshPhysicalMaterial({
      map: type === 'kraken' ? this.textures.krakenSkin : this.textures.monsterSkin,
      normalMap: type === 'kraken' ? this.textures.krakenNormal : this.textures.monsterNormal,
      normalScale: new THREE.Vector2(1.5, 1.5),
      color:
        type === 'kraken'
          ? 0xffffff
          : isBoss
          ? 0x1d3448
          : type === 'anglerfish'
          ? 0x263e42
          : type === 'serpent'
          ? 0x1b423c
          : 0x2d3944,
      roughness: 0.32,
      metalness: 0.06,
      clearcoat: 0.78,
      clearcoatRoughness: 0.2,
    });
    bodyMaterials.push(skinMat);

    const glowMat = new THREE.MeshStandardMaterial({
      color: isBoss ? 0x7ef2ff : 0xaef7d0,
      emissive: type === 'anglerfish' ? 0xd9ff66 : isBoss ? 0x2ec7e6 : 0x3ef0d0,
      emissiveIntensity: 2.8,
      roughness: 0.2,
    });

    const eyeMat = new THREE.MeshStandardMaterial({
      map: this.textures.krakenEye,
      emissiveMap: this.textures.krakenEye,
      emissive: 0xffaa33,
      emissiveIntensity: 0.95,
      roughness: 0.15,
    });

    let lureLight: THREE.PointLight | undefined;
    let serpentMesh: THREE.Mesh | undefined;
    let serpentBasePos: Float32Array | undefined;
    let proceduralGroup: THREE.Group | undefined;

    const krakenNeedsProcedural = type === 'kraken' && !this.modelLoader?.isLoaded('kraken') && !this.modelLoader?.isLoaded('kraken_lod1');

    if ((type === 'kraken' && krakenNeedsProcedural) || isBoss) {
      const targetParent = type === 'kraken' ? (proceduralGroup = new THREE.Group()) : root;
      if (proceduralGroup) root.add(proceduralGroup);

      const mantle = new THREE.Mesh(new THREE.SphereGeometry(2.9, 20, 16), skinMat);
      mantle.scale.set(0.95, 1.65, 0.95);
      mantle.position.y = 1.6;
      targetParent.add(mantle);

      if (isBoss) {
        // Bioluminescent Leviathan crown ridges & lateral photophores
        for (let r = 0; r < 6; r++) {
          const rib = new THREE.Mesh(new THREE.TorusGeometry(2.4 - r * 0.22, 0.12, 8, 18), glowMat);
          rib.rotation.x = Math.PI / 2;
          rib.position.y = -0.2 + r * 0.9;
          targetParent.add(rib);
        }
      }

      const collar = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.52, 10, 18), skinMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.2;
      targetParent.add(collar);

      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 12), eyeMat);
        eye.position.set(side * 1.45, 1.1, 2.05);
        targetParent.add(eye);
      }

      const suckerMat = new THREE.MeshStandardMaterial({ color: 0xd9c2b2, roughness: 0.45 });
      const tentacleCount = isBoss ? 10 : 8;
      for (let t = 0; t < tentacleCount; t++) {
        const angle = (t / tentacleCount) * Math.PI * 2;
        const tPivot = new THREE.Group();
        tPivot.position.set(Math.cos(angle) * 1.9, 0.1, Math.sin(angle) * 1.9);
        tPivot.rotation.y = -angle;
        targetParent.add(tPivot);

        // Smooth continuous tapered arm + paired rows of concave cream suckers (05-kraken.png)
        const segs: THREE.Object3D[] = [];
        let parent: THREE.Object3D = tPivot;
        for (let s = 0; s < 8; s++) {
          const rTop = Math.max(0.08, 0.72 - s * 0.085);
          const rBot = Math.max(0.11, 0.78 - s * 0.085);
          const segMesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 1.95, 12), skinMat);
          segMesh.position.y = 0.95;

          // Paired concave sucker rings decreasing toward tip
          for (const pairSide of [-0.38, 0.38]) {
            const suckerRing = new THREE.Mesh(
              new THREE.TorusGeometry(rTop * 0.34, rTop * 0.12, 6, 10),
              suckerMat
            );
            suckerRing.position.set(pairSide * rTop, 0.95, rTop * 0.92);
            segMesh.add(suckerRing);
          }

          const joint = new THREE.Group();
          if (s > 0) joint.position.y = 1.82;
          joint.add(segMesh);
          parent.add(joint);
          segs.push(joint);
          parent = joint;
        }
        tentacles.push(segs);
      }
    } else if (type === 'anglerfish') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(2.8, 20, 16), skinMat);
      body.scale.set(1.3, 1.05, 0.95);
      root.add(body);

      for (let sp = 0; sp < 5; sp++) {
        const spine = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.4, 5), skinMat);
        spine.position.set(-0.5 - sp * 0.7, 2.2 - sp * 0.18, 0);
        spine.rotation.z = 0.45;
        root.add(spine);
      }

      // Pectoral fins
      for (const side of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.4, 4), skinMat);
        fin.position.set(0.2, -0.6, side * 2.5);
        fin.rotation.x = side * 1.1;
        root.add(fin);
        segments.push(fin);
      }

      const toothMat = new THREE.MeshStandardMaterial({ color: 0xebe3cd, roughness: 0.35 });
      for (let i = 0; i < 12; i++) {
        const a = -1.0 + (i / 11) * 2.0;
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.85, 5), toothMat);
        tooth.position.set(2.65, Math.sin(a) * 1.15, Math.cos(a) * 1.1 - 0.2);
        tooth.rotation.z = -Math.PI / 2;
        root.add(tooth);
      }

      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 4.0, 8), skinMat);
      stalk.position.set(1.85, 2.7, 0);
      stalk.rotation.z = -0.68;
      root.add(stalk);

      const lure = new THREE.Mesh(new THREE.SphereGeometry(0.58, 12, 12), glowMat);
      lure.position.set(3.25, 4.25, 0);
      root.add(lure);

      lureLight = new THREE.PointLight(0xd9ff66, 4.8, 30);
      lureLight.position.copy(lure.position);
      root.add(lureLight);

      const tail = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.6, 8), skinMat);
      tail.rotation.z = Math.PI / 2;
      tail.position.set(-3.4, 0, 0);
      root.add(tail);
      segments.push(tail);
    } else if (type === 'serpent') {
      // Continuous sculpted serpentine tube (no detached spheres!)
      const curvePts: THREE.Vector3[] = [];
      for (let i = 0; i <= 14; i++) {
        curvePts.push(new THREE.Vector3(0, -i * 1.25, 0));
      }
      const curve = new THREE.CatmullRomCurve3(curvePts);
      const tubeGeo = new THREE.TubeGeometry(curve, 42, 1.05, 12, false);
      // Taper tail radius smoothly
      const pos = tubeGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const t = Math.min(1, Math.max(0, -y / 17.5));
        const taper = 1.0 - t * 0.78;
        pos.setX(i, pos.getX(i) * taper);
        pos.setZ(i, pos.getZ(i) * taper);
      }
      tubeGeo.computeVertexNormals();
      serpentMesh = new THREE.Mesh(tubeGeo, skinMat);
      serpentBasePos = new Float32Array(pos.array);
      root.add(serpentMesh);

      // Serpent head & glowing eyes
      const head = new THREE.Mesh(new THREE.ConeGeometry(1.45, 3.2, 8), skinMat);
      head.position.set(0, 1.1, 0);
      root.add(head);
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), eyeMat);
        eye.position.set(side * 0.72, 0.9, 0.85);
        root.add(eye);
      }
    } else {
      // Ancient Shark
      const body = new THREE.Mesh(new THREE.ConeGeometry(1.9, 8.5, 14), skinMat);
      body.rotation.x = Math.PI / 2;
      root.add(body);
      const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.68, 2.7, 5), skinMat);
      dorsal.position.set(0, 1.65, -0.4);
      dorsal.rotation.x = -0.35;
      root.add(dorsal);
      for (const side of [-1, 1]) {
        const pec = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.6, 4), skinMat);
        pec.position.set(side * 1.6, -0.5, 0.6);
        pec.rotation.z = side * 1.25;
        root.add(pec);
      }
      const tail = new THREE.Mesh(new THREE.ConeGeometry(1.35, 2.8, 5), skinMat);
      tail.position.set(0, 0, -4.6);
      tail.rotation.x = -Math.PI / 2;
      root.add(tail);
      segments.push(tail);
    }

    root.scale.setScalar(scale);

    // Spawn from varied flanking/ahead angles relative to target ship's heading and deep water
    const relAngle = (Math.random() - 0.5) * Math.PI * 1.4;
    const worldAngle = targetShip.heading + relAngle;
    const dist = 34 + Math.random() * 28;
    const spawnX = targetShip.position.x + Math.cos(worldAngle) * dist;
    const spawnZ = targetShip.position.z - Math.sin(worldAngle) * dist;
    const spawnY = -27 - Math.random() * 6;
    root.position.set(spawnX, spawnY, spawnZ);
    this.scene.add(root);

    const baseHp = isBoss ? 360 : type === 'kraken' ? 130 : type === 'shark' ? 90 : 75;
    const baseSpeed = isBoss ? 5.6 : type === 'shark' ? 8.6 : type === 'serpent' ? 7.8 : 6.2;

    const monster: SeaMonster = {
      id: nextMonsterId++,
      voyageId: this.currentVoyageId,
      type,
      name: MONSTER_NAMES[type],
      state: 'swimming',
      stateTimer: 1.5,
      root,
      position: root.position,
      targetShip,
      hp: baseHp * healthMult,
      maxHp: baseHp * healthMult,
      speed: baseSpeed * speedMult,
      radius: 3.9 * scale,
      age: 0,
      hitFlash: 0,
      staggerTimer: 0,
      dead: false,
      grabbing: false,
      segments,
      tentacles,
      serpentMesh,
      serpentBasePos,
      bodyMaterials,
      lureLight,
      proceduralGroup,
      lodLevel: 'procedural',
      gripBlend: 0,
    };

    if (type === 'kraken') {
      const preferLod1 = this.getGraphicsPreset() === 'low' || dist > 58;
      const tryOrder: ('kraken' | 'kraken_lod1')[] = preferLod1
        ? ['kraken_lod1', 'kraken']
        : ['kraken', 'kraken_lod1'];
      for (const key of tryOrder) {
        if (this.attachKrakenGLB(monster, key)) break;
      }
    }

    this.monsters.push(monster);
    if (isBoss || type === 'kraken') sound.playMonsterSound(type, 'approach', monster.position);
    return monster;
  }

  public damageMonster(
    m: SeaMonster,
    amount: number,
    staggerSec: number,
    particles: ParticleSystem,
    sound?: SoundEngine
  ): boolean {
    if (m.dead) return false;
    m.hp -= amount;
    m.hitFlash = 1.0;

    if (staggerSec > 0) {
      m.staggerTimer = Math.max(m.staggerTimer, staggerSec);
      m.state = 'recoiling';
      m.stateTimer = staggerSec;
    }

    m.position.y = Math.max(-31, m.position.y - 1.5);
    particles.emitBubbles(m.position.x, m.position.y, m.position.z, 12);

    if (m.hp <= 0) {
      m.dead = true;
      m.state = 'defeated';
      this.deathEvents.push({
        voyageId: m.voyageId,
        monsterId: m.id,
        type: m.type,
        position: m.position.clone(),
      });
      sound?.playMonsterSound(m.type, 'defeat', m.position);
      particles.emitUnderwaterExplosion(m.position.x, m.position.y, m.position.z);
      return true;
    }
    sound?.playMonsterSound(m.type, 'hit', m.position);
    return false;
  }

  public update(
    time: number,
    dt: number,
    particles: ParticleSystem,
    sound: SoundEngine
  ): { capturedShip: PirateShip | null } {
    let capturedShip: PirateShip | null = null;

    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];
      m.age += dt;
      if (m.mixer) m.mixer.update(dt);

      if (m.dead || m.state === 'defeated') {
        m.position.y -= dt * 7.0;
        m.root.rotation.z += dt * 1.1;
        if (m.position.y < -38) {
          this.scene.remove(m.root);
          this.disposeMonster(m);
          this.monsters.splice(i, 1);
        }
        continue;
      }

      if (m.hitFlash > 0) {
        m.hitFlash = Math.max(0, m.hitFlash - dt * 5);
        for (const mat of m.bodyMaterials) {
          mat.emissive.setHex(0xff3b2f);
          mat.emissiveIntensity = m.hitFlash * 1.4;
        }
        if (m.clonedMaterials) {
          for (const mat of m.clonedMaterials) {
            mat.emissive.setHex(0xff3b2f);
            mat.emissiveIntensity = m.hitFlash * 1.1;
          }
        }
      }

      const ship = m.targetShip;
      const dx = ship.position.x - m.position.x;
      const dy = ship.position.y - 1.0 - m.position.y;
      const dz = ship.position.z - m.position.z;
      const horizDist = Math.sqrt(dx * dx + dz * dz);
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

      // Kraken GLB LOD hysteresis & clip state binding
      if (m.type === 'kraken' && this.modelLoader) {
        const isLow = this.getGraphicsPreset() === 'low';
        if (m.lodLevel === 'procedural') {
          const key = isLow || horizDist > 58 ? 'kraken_lod1' : 'kraken';
          if (this.modelLoader.isLoaded(key)) this.attachKrakenGLB(m, key);
          else if (this.modelLoader.isLoaded('kraken_lod1')) this.attachKrakenGLB(m, 'kraken_lod1');
          else if (this.modelLoader.isLoaded('kraken')) this.attachKrakenGLB(m, 'kraken');
        } else if (!isLow) {
          if (m.lodLevel === 'lod1' && horizDist < 52 && this.modelLoader.isLoaded('kraken')) {
            this.attachKrakenGLB(m, 'kraken');
          } else if (m.lodLevel === 'hero' && horizDist > 72 && this.modelLoader.isLoaded('kraken_lod1')) {
            this.attachKrakenGLB(m, 'kraken_lod1');
          }
        } else if (m.lodLevel === 'hero' && this.modelLoader.isLoaded('kraken_lod1')) {
          this.attachKrakenGLB(m, 'kraken_lod1');
        }

        if (m.actions) {
          if (m.state === 'recoiling' || m.state === 'retreating') {
            this.setKrakenClip(m, 'Stagger');
          } else if (m.grabbing || m.state === 'attacking') {
            this.setKrakenClip(m, 'Reach');
          } else if (m.state === 'telegraphing') {
            this.setKrakenClip(m, 'Warning');
          } else {
            this.setKrakenClip(m, 'Swim');
          }
        }
      }

      // 9-State AI Machine
      m.stateTimer -= dt;
      if (m.state === 'recoiling') {
        m.grabbing = false;
        m.position.y = Math.max(-30, m.position.y - dt * 4.5);
        if (m.stateTimer <= 0) m.state = 'approaching';
      } else if (m.state === 'retreating') {
        // Temporary attack recovery so player has fair breathing room
        m.grabbing = false;
        m.position.y = Math.max(-24, m.position.y - dt * 5.5);
        m.position.x += ship.velX * 0.4 * dt;
        m.position.z += ship.velZ * 0.4 * dt;
        if (m.stateTimer <= 0) {
          m.state = 'swimming';
          m.stateTimer = 2.0;
        }
      } else if (!m.grabbing) {
        if (m.state === 'swimming' || m.state === 'searching') {
          m.position.x += ship.velX * 0.65 * dt + Math.cos(time * 1.2 + m.id) * 3.5 * dt;
          m.position.z += ship.velZ * 0.65 * dt + Math.sin(time * 1.4 + m.id) * 4.5 * dt;
          m.position.y += (-14 - m.position.y) * dt * 0.8;
          if (m.stateTimer <= 0) {
            m.state = 'approaching';
            m.stateTimer = 4.0;
          }
        } else if (m.state === 'approaching') {
          const weave = Math.sin(time * 2.0 + m.id) * 2.2;
          if (dist > 0.1) {
            m.position.x += (dx / dist) * m.speed * dt + ship.velX * 0.55 * dt;
            m.position.y += (dy / dist) * m.speed * 0.65 * dt;
            m.position.z += ((dz + weave) / dist) * m.speed * dt + ship.velZ * 0.55 * dt;
          }
          if (horizDist < 22 && m.position.y > -12) {
            m.state = 'telegraphing';
            m.stateTimer = 2.0;
            sound.playMonsterSound(m.type, 'approach', m.position);
          }
        } else if (m.state === 'telegraphing') {
          m.position.x += ship.velX * 0.88 * dt + dx * 0.5 * dt;
          m.position.z += ship.velZ * 0.88 * dt + dz * 0.5 * dt;
          if (Math.random() < dt * 16) {
            particles.emitBubbles(m.position.x, m.position.y + 2.0, m.position.z, 3);
          }
          if (m.stateTimer <= 0) {
            m.state = 'attacking';
            sound.playMonsterSound(m.type, 'attack', m.position);
          }
        } else if (m.state === 'attacking') {
          if (dist > 0.1) {
            m.position.x += (dx / dist) * m.speed * 1.35 * dt + ship.velX * 0.65 * dt;
            m.position.y += (dy / dist) * m.speed * 1.25 * dt;
            m.position.z += (dz / dist) * m.speed * 1.35 * dt + ship.velZ * 0.65 * dt;
          }
          if (dist < 6.4 * ship.scale && !ship.captured) {
            const baseDmg =
              m.type === 'leviathan'
                ? 45
                : m.type === 'kraken'
                ? 32
                : m.type === 'shark'
                ? 28
                : m.type === 'serpent'
                ? 22
                : 18;
            ship.takeDamage(baseDmg);
            particles.emitSplash(ship.position.x, ship.position.y + 1, ship.position.z, 32, 1.4);
            sound.playMonsterSound(m.type, 'attack', m.position);

            if (ship.captured) {
              m.grabbing = true;
              capturedShip = ship;
              sound.playKrakenGrip(m.position);
            } else if (m.type === 'kraken' || m.type === 'leviathan') {
              // Capture grapple attempt: holds briefly unless staggered, then retreats
              m.grabbing = true;
              m.stateTimer = 1.6;
              sound.playKrakenGrip(m.position);
            } else {
              m.state = 'retreating';
              m.stateTimer = 2.6;
            }
          }
        }

        m.root.lookAt(ship.position.x, ship.position.y, ship.position.z);
      } else {
        m.position.lerp(ship.position, Math.min(1, dt * 4));
        if (!ship.captured && m.stateTimer <= 0) {
          m.grabbing = false;
          m.state = 'retreating';
          m.stateTimer = 2.8;
        }
      }

      // Hull-grip arm endpoint solver for Bellkeeper Kraken GLB
      if (m.armGripBones && m.armGripBones.length > 0) {
        const targetBlend = m.grabbing ? 1 : 0;
        m.gripBlend = (m.gripBlend || 0) + (targetBlend - (m.gripBlend || 0)) * Math.min(1, dt * 6);
        if (m.gripBlend > 0.02) {
          const sockets = [
            ship.getSocketWorldPosition(ship.sockets.gripPort),
            ship.getSocketWorldPosition(ship.sockets.gripStarboard),
            ship.getSocketWorldPosition(ship.sockets.gripStern),
          ];
          const boneWorld = new THREE.Vector3();
          for (let b = 0; b < m.armGripBones.length; b++) {
            const bone = m.armGripBones[b];
            const targetSocket = sockets[b % sockets.length];
            bone.getWorldPosition(boneWorld);
            const dxS = targetSocket.x - boneWorld.x;
            const dzS = targetSocket.z - boneWorld.z;
            bone.rotation.x += Math.sin(time * 5 + b) * 0.12 * m.gripBlend;
            bone.rotation.z += Math.max(-0.5, Math.min(0.5, (dxS + dzS) * 0.04)) * m.gripBlend;
          }
        }
      }

      // Procedural Creature Animations
      if (m.tentacles.length > 0) {
        for (let t = 0; t < m.tentacles.length; t++) {
          const segs = m.tentacles[t];
          for (let s = 0; s < segs.length; s++) {
            const curl = m.grabbing ? 0.35 : m.state === 'telegraphing' ? 0.28 : 0.18;
            segs[s].rotation.z = Math.sin(time * 3.4 + t * 0.9 + s * 0.55) * 0.28 + curl;
            segs[s].rotation.x = Math.cos(time * 2.6 + t * 1.1 + s * 0.45) * 0.2;
          }
        }
      }

      if (m.serpentMesh && m.serpentBasePos) {
        const pos = m.serpentMesh.geometry.attributes.position as THREE.BufferAttribute;
        const base = m.serpentBasePos;
        for (let v = 0; v < pos.count; v++) {
          const bx = base[v * 3];
          const by = base[v * 3 + 1];
          const bz = base[v * 3 + 2];
          const wave = Math.sin(time * 4.5 + by * 0.42) * Math.min(1.6, -by * 0.12);
          pos.setXYZ(v, bx + wave, by, bz);
        }
        pos.needsUpdate = true;
      } else if (m.segments.length > 0) {
        m.segments[m.segments.length - 1].rotation.y = Math.sin(time * 6.0) * 0.45;
      }
    }

    return { capturedShip };
  }
}
