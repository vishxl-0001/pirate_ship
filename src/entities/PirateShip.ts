import * as THREE from 'three';
import { TextureBundle } from '../rendering/ProceduralTextures';
import { sampleOceanHeight } from '../world/OceanMath';
import { WakeSystem } from './WakeSystem';
import { ShipCustomization } from '../state/GameState';
import { NavigationSystem } from '../navigation/NavigationSystem';

export interface ShipConfig {
  id: string;
  name: string;
  isFlagship: boolean;
  scale: number;
  offsetX: number;
  offsetZ: number;
  maxHp: number;
}

interface AnimatedSail {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  width: number;
  height: number;
}

/**
 * Generates a true multi-station lofted 3D galleon hull with tumblehome,
 * sheer curve, sharp cutwater bow, and overhanging stern transom.
 */
function createLoftedGalleonHullGeometry(): THREE.BufferGeometry {
  // Stations from stern (-9.2) to bow (+10.8)
  const stations = [
    { x: -9.2, halfW: 2.35, keelY: -1.3, deckY: 3.65, bilgeW: 1.55 }, // Stern transom
    { x: -7.5, halfW: 2.85, keelY: -1.8, deckY: 3.35, bilgeW: 2.35 },
    { x: -5.2, halfW: 3.10, keelY: -2.15, deckY: 2.75, bilgeW: 2.95 },
    { x: -2.5, halfW: 3.22, keelY: -2.30, deckY: 2.15, bilgeW: 3.25 },
    { x: 0.2, halfW: 3.25, keelY: -2.35, deckY: 2.00, bilgeW: 3.32 }, // Midships
    { x: 3.0, halfW: 3.05, keelY: -2.25, deckY: 2.12, bilgeW: 3.05 },
    { x: 5.5, halfW: 2.60, keelY: -2.05, deckY: 2.35, bilgeW: 2.40 },
    { x: 7.8, halfW: 1.75, keelY: -1.70, deckY: 2.70, bilgeW: 1.35 },
    { x: 9.6, halfW: 0.72, keelY: -1.10, deckY: 3.05, bilgeW: 0.42 },
    { x: 10.9, halfW: 0.08, keelY: -0.25, deckY: 3.30, bilgeW: 0.04 }, // Cutwater stem
  ];

  // Cross-section profile points (port gunwale -> keel -> starboard gunwale)
  const ringPts = 13;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const u = s / (stations.length - 1);

    // 13 points around the hull cross-section
    const profile: [number, number][] = [
      [st.deckY + 0.55, -st.halfW * 0.94], // Port bulwark top
      [st.deckY, -st.halfW],               // Port deck edge
      [st.deckY * 0.45, -st.bilgeW],       // Port tumblehome
      [st.keelY * 0.55, -st.bilgeW * 0.72],// Port bilge
      [st.keelY * 0.92, -st.bilgeW * 0.28],
      [st.keelY, -0.14],                   // Port keel
      [st.keelY - 0.15, 0],                // Keel center
      [st.keelY, 0.14],                    // Starboard keel
      [st.keelY * 0.92, st.bilgeW * 0.28],
      [st.keelY * 0.55, st.bilgeW * 0.72], // Starboard bilge
      [st.deckY * 0.45, st.bilgeW],        // Starboard tumblehome
      [st.deckY, st.halfW],                // Starboard deck edge
      [st.deckY + 0.55, st.halfW * 0.94],  // Starboard bulwark top
    ];

    for (let r = 0; r < ringPts; r++) {
      const [py, pz] = profile[r];
      positions.push(st.x, py, pz);
      uvs.push(u * 2.0, r / (ringPts - 1));
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    for (let r = 0; r < ringPts - 1; r++) {
      const a = s * ringPts + r;
      const b = a + 1;
      const c = (s + 1) * ringPts + r;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Cap stern transom
  const sternCenterIdx = positions.length / 3;
  positions.push(-9.3, 1.5, 0);
  uvs.push(0, 0.5);
  for (let r = 0; r < ringPts - 1; r++) {
    indices.push(sternCenterIdx, r, r + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export class PirateShip {
  public readonly id: string;
  public name: string;
  public readonly isFlagship: boolean;
  public scale: number;
  public readonly root = new THREE.Group();
  public readonly hullGroup = new THREE.Group();
  public readonly wake: WakeSystem;

  public hp: number;
  public maxHp: number;
  public captured = false;
  public sunk = false;
  public sinkProgress = 0;

  public position = new THREE.Vector3();
  public heading = 0; // 0..2PI radians
  public speed = 13.5;
  public velX = 0;
  public velZ = 0;
  public targetThrottle = 0.72; // 0..1 (or -0.25 reverse)
  public speedUpgradeMult = 1.0;
  public maxSpeedStat = 19.5;
  public turnSpeedStat = 0.85;
  public accelMultStat = 1.0;
  public targetOffsetX: number;
  public targetOffsetZ: number;
  public steerVelocity = 0;
  private velocityHeading = 0;

  private sails: AnimatedSail[] = [];
  private flagMesh!: THREE.Mesh;
  private flagBasePos!: Float32Array;
  private cannons: THREE.Mesh[] = [];
  private cannonRecoil = 0;
  private lanternLight?: THREE.PointLight;
  private woodMat!: THREE.MeshPhysicalMaterial;
  private sailMat!: THREE.MeshPhysicalMaterial;
  private windowGlowMat!: THREE.MeshStandardMaterial;
  private figureheadGroup = new THREE.Group();
  private silhouetteGroup = new THREE.Group();

  public readonly sockets = {
    bow: new THREE.Object3D(),
    stern: new THREE.Object3D(),
    bowSpray: new THREE.Object3D(),
    sternPort: new THREE.Object3D(),
    sternStarboard: new THREE.Object3D(),
    helm: new THREE.Object3D(),
    flag: new THREE.Object3D(),
    figurehead: new THREE.Object3D(),
    launcher: new THREE.Object3D(),
    krakenbreaker: new THREE.Object3D(),
    harpoon: new THREE.Object3D(),
    gunMuzzlePort: new THREE.Object3D(),
    gunMuzzleStarboard: new THREE.Object3D(),
    gripPort: new THREE.Object3D(),
    gripStarboard: new THREE.Object3D(),
    gripStern: new THREE.Object3D(),
    cannonMuzzles: [] as THREE.Object3D[],
  };

  public getSocketWorldPosition(socket: THREE.Object3D, out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return socket.getWorldPosition(out);
  }

  public getLocalAxes(): { forward: THREE.Vector3; right: THREE.Vector3 } {
    this.root.updateMatrixWorld(true);
    const forward = new THREE.Vector3(1, 0, 0).transformDirection(this.hullGroup.matrixWorld).normalize();
    const right = new THREE.Vector3(0, 0, 1).transformDirection(this.hullGroup.matrixWorld).normalize();
    return { forward, right };
  }

  constructor(
    scene: THREE.Scene,
    config: ShipConfig,
    textures: TextureBundle,
    wakeMaxPoints: number
  ) {
    this.id = config.id;
    this.name = config.name;
    this.isFlagship = config.isFlagship;
    this.scale = config.scale;
    this.hp = config.maxHp;
    this.maxHp = config.maxHp;
    this.targetOffsetX = config.offsetX;
    this.targetOffsetZ = config.offsetZ;

    this.root.add(this.hullGroup);
    this.root.scale.setScalar(config.scale);
    this.buildGalleon(textures);
    scene.add(this.root);

    this.wake = new WakeSystem(scene, textures.foamTexture, wakeMaxPoints);
  }

  private buildGalleon(tex: TextureBundle): void {
    // Wet-varnished weathered oak hull material
    const woodMat = (this.woodMat = new THREE.MeshPhysicalMaterial({
      map: tex.woodDiffuse,
      normalMap: tex.woodNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: tex.woodRoughness,
      roughness: 0.72,
      metalness: 0.06,
      clearcoat: 0.38,
      clearcoatRoughness: 0.32,
    }));

    const darkTimberMat = new THREE.MeshStandardMaterial({
      color: 0x221710,
      normalMap: tex.woodNormal,
      roughness: 0.78,
      metalness: 0.06,
    });

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xb58e42,
      roughness: 0.32,
      metalness: 0.84,
    });

    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x22262b,
      roughness: 0.42,
      metalness: 0.88,
    });

    const sailMat = (this.sailMat = new THREE.MeshPhysicalMaterial({
      map: tex.sailDiffuse,
      alphaMap: tex.sailAlpha,
      alphaTest: 0.35,
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.35,
      sheenColor: new THREE.Color(0xdccbb0),
      side: THREE.DoubleSide,
    }));

    const windowGlowMat = (this.windowGlowMat = new THREE.MeshStandardMaterial({
      map: tex.sternWindowMap,
      emissiveMap: tex.sternWindowMap,
      color: 0xffd080,
      emissive: 0xd98028,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    }));

    // 1. Lofted Curved Hull
    const hullMesh = new THREE.Mesh(createLoftedGalleonHullGeometry(), woodMat);
    hullMesh.castShadow = true;
    hullMesh.receiveShadow = true;
    this.hullGroup.add(hullMesh);

    // Rubbing Wales (horizontal structural oak bands)
    for (const side of [-1, 1]) {
      for (const wy of [0.85, 1.75]) {
        const wale = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.22, 0.24), darkTimberMat);
        wale.position.set(-0.2, wy, side * 3.16);
        this.hullGroup.add(wale);
      }
    }

    // Keel, Stempost & Rudder
    const keel = new THREE.Mesh(new THREE.BoxGeometry(17.8, 1.1, 0.42), darkTimberMat);
    keel.position.set(0.1, -2.55, 0);
    this.hullGroup.add(keel);

    const rudder = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.8, 0.26), darkTimberMat);
    rudder.position.set(-9.6, -0.8, 0);
    this.hullGroup.add(rudder);

    // Planked Main Deck, Quarterdeck, Forecastle & Companionway Stairs
    const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.28, 5.5), woodMat);
    mainDeck.position.set(-0.4, 2.02, 0);
    mainDeck.receiveShadow = true;
    this.hullGroup.add(mainDeck);

    const quarterDeck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.45, 5.4), woodMat);
    quarterDeck.position.set(-6.3, 2.82, 0);
    quarterDeck.castShadow = true;
    quarterDeck.receiveShadow = true;
    this.hullGroup.add(quarterDeck);

    // Quarterdeck Stairs
    for (let st = 0; st < 5; st++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22, 1.6), darkTimberMat);
      step.position.set(-3.4 + st * 0.28, 3.35 - st * 0.26, 0);
      this.hullGroup.add(step);
    }

    // Balustrade railings along quarterdeck
    const railBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 5.4), darkTimberMat);
    railBar.position.set(-3.55, 4.15, 0);
    this.hullGroup.add(railBar);
    for (let b = -2.4; b <= 2.4; b += 0.6) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.72, 6), brassMat);
      post.position.set(-3.55, 3.8, b);
      this.hullGroup.add(post);
    }

    // Five Recessed Arched Mullioned Stern Windows + Carved Transom + Brass Compass Rose
    const sternFrame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.2, 5.1), darkTimberMat);
    sternFrame.position.set(-9.25, 3.05, 0);
    this.hullGroup.add(sternFrame);

    // Carved Architrave & Brass Compass Rose Emblem above windows (04-black-gale.png)
    const architrave = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 5.35), darkTimberMat);
    architrave.position.set(-9.28, 4.18, 0);
    this.hullGroup.add(architrave);

    const compassRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 16), brassMat);
    compassRing.rotation.y = Math.PI / 2;
    compassRing.position.set(-9.46, 4.7, 0);
    this.hullGroup.add(compassRing);
    for (let p = 0; p < 4; p++) {
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.78, 4), brassMat);
      point.rotation.x = (p * Math.PI) / 4;
      point.position.set(-9.46, 4.7, 0);
      this.hullGroup.add(point);
    }

    // 5 Recessed Diamond-Mullioned Windows + Pilasters + Support Corbels
    for (let i = -2; i <= 2; i++) {
      const wz = i * 0.92;
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.98, 0.62), windowGlowMat);
      win.position.set(-9.36, 3.08, wz);
      this.hullGroup.add(win);

      // Pilaster divider
      if (i < 2) {
        const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.25, 0.16), brassMat);
        pilaster.position.set(-9.38, 3.08, wz + 0.46);
        this.hullGroup.add(pilaster);
      }

      // Under-gallery support corbel
      const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.65, 0.18), darkTimberMat);
      corbel.position.set(-9.18, 1.72, wz);
      this.hullGroup.add(corbel);
    }

    // Caged Octagonal Brass Stern Lanterns
    for (const side of [-1, 1]) {
      const bracket = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.3, 6), ironMat);
      bracket.position.set(-9.25, 4.45, side * 2.22);
      this.hullGroup.add(bracket);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.36, 8), brassMat);
      cap.position.set(-9.25, 5.38, side * 2.22);
      this.hullGroup.add(cap);

      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.52, 8), windowGlowMat);
      lantern.position.set(-9.25, 5.05, side * 2.22);
      this.hullGroup.add(lantern);

      const cage = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.21, 0.54, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x26221c, wireframe: true })
      );
      cage.position.copy(lantern.position);
      this.hullGroup.add(cage);
    }

    // Quarterdeck Grate Hatch, Binnacle Pedestal, Wheel & Belaying Pin Racks
    const deckGrate = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.08, 1.5),
      new THREE.MeshStandardMaterial({ color: 0x1e150e, roughness: 0.85, wireframe: false })
    );
    deckGrate.position.set(-6.1, 3.58, 0);
    this.hullGroup.add(deckGrate);

    const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.95, 0.55), darkTimberMat);
    binnacle.position.set(-4.35, 3.95, 0);
    this.hullGroup.add(binnacle);

    // Attachment sockets
    this.sockets.bow.position.set(10.5, 2.8, 0);
    this.sockets.stern.position.set(-9.4, 2.8, 0);
    this.sockets.bowSpray.position.set(10.5, 0.2, 0);
    this.sockets.sternPort.position.set(-9.2, 0.2, -2.0);
    this.sockets.sternStarboard.position.set(-9.2, 0.2, 2.0);
    this.sockets.helm.position.set(-4.35, 4.35, 0);
    this.sockets.flag.position.set(0.2, 16.3, 0);
    this.sockets.figurehead.position.set(10.8, 2.35, 0);
    this.sockets.launcher.position.set(1.5, 4.5, 0);
    this.sockets.krakenbreaker.position.set(6.0, 3.8, 0);
    this.sockets.harpoon.position.set(8.6, 3.2, 0);
    this.sockets.gunMuzzlePort.position.set(0.4, 2.3, -3.2);
    this.sockets.gunMuzzleStarboard.position.set(0.4, 2.3, 3.2);
    this.sockets.gripPort.position.set(-0.5, 1.4, -3.1);
    this.sockets.gripStarboard.position.set(-0.5, 1.4, 3.1);
    this.sockets.gripStern.position.set(-9.0, 1.8, 0);
    this.hullGroup.add(
      this.sockets.bow,
      this.sockets.stern,
      this.sockets.bowSpray,
      this.sockets.sternPort,
      this.sockets.sternStarboard,
      this.sockets.helm,
      this.sockets.flag,
      this.sockets.figurehead,
      this.sockets.launcher,
      this.sockets.krakenbreaker,
      this.sockets.harpoon,
      this.sockets.gunMuzzlePort,
      this.sockets.gunMuzzleStarboard,
      this.sockets.gripPort,
      this.sockets.gripStarboard,
      this.sockets.gripStern
    );

    if (this.isFlagship) {
      this.lanternLight = new THREE.PointLight(0xffa048, 4.2, 26);
      this.lanternLight.position.set(-9.8, 4.8, 0);
      this.hullGroup.add(this.lanternLight);
    }

    // Ship's Wheel & Deck Props (Barrels, Capstan)
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.08, 8, 16), darkTimberMat);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(-4.35, 4.35, 0);
    this.hullGroup.add(wheel);

    const capstan = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.1, 10), darkTimberMat);
    capstan.position.set(2.4, 2.6, 0);
    this.hullGroup.add(capstan);

    for (const [bx, bz] of [[-1.5, 1.8], [-1.9, 1.4], [3.6, -1.7]]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.9, 10), woodMat);
      barrel.position.set(bx, 2.55, bz);
      this.hullGroup.add(barrel);
    }

    // Forecastle, Bowsprit & Brass Figurehead
    const forecastle = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.1, 4.1), woodMat);
    forecastle.position.set(6.2, 2.55, 0);
    this.hullGroup.add(forecastle);

    const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.28, 8.2, 10), darkTimberMat);
    bowsprit.rotation.z = -Math.PI / 2 + 0.32;
    bowsprit.position.set(11.8, 3.85, 0);
    bowsprit.castShadow = true;
    this.hullGroup.add(bowsprit);

    this.figureheadGroup.position.set(10.8, 2.35, 0);
    this.hullGroup.add(this.figureheadGroup);
    this.hullGroup.add(this.silhouetteGroup);
    this.rebuildFigurehead('brass_siren');

    // Carved stern knees & stepped gallery trim
    for (const side of [-1, 1]) {
      const knee = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.2, 0.28), brassMat);
      knee.position.set(-9.15, 2.3, side * 2.55);
      knee.rotation.z = -0.24;
      this.hullGroup.add(knee);
    }

    // 2. Metallic Cannons in Gunports with wooden carriages & raised port lids
    const cannonGeo = new THREE.CylinderGeometry(0.15, 0.22, 1.45, 10);
    cannonGeo.rotateX(Math.PI / 2);
    const carriageGeo = new THREE.BoxGeometry(0.7, 0.34, 0.85);
    const lidGeo = new THREE.BoxGeometry(0.72, 0.08, 0.52);
    for (let c = 0; c < 6; c++) {
      const cx = -2.6 + c * 1.85;
      for (const side of [-1, 1]) {
        const portFrame = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 0.16), darkTimberMat);
        portFrame.position.set(cx, 1.55, side * 3.05);
        this.hullGroup.add(portFrame);

        const lid = new THREE.Mesh(lidGeo, darkTimberMat);
        lid.position.set(cx, 1.92, side * 3.22);
        lid.rotation.x = side * 0.45;
        this.hullGroup.add(lid);

        const carriage = new THREE.Mesh(carriageGeo, woodMat);
        carriage.position.set(cx, 1.38, side * 2.45);
        this.hullGroup.add(carriage);

        const cannon = new THREE.Mesh(cannonGeo, ironMat);
        cannon.position.set(cx, 1.55, side * 2.95);
        this.hullGroup.add(cannon);
        this.cannons.push(cannon);
      }
    }

    // 3. Three Masts, Fighting Tops, Yardarms, Curved Sails & Woven Ratlines
    const mastConfigs = [
      { x: 5.2, height: 11.6, r: 0.25, sailW: 5.8, sailH: 4.6 },
      { x: 0.2, height: 14.8, r: 0.32, sailW: 7.2, sailH: 5.8 },
      { x: -5.4, height: 11.0, r: 0.23, sailW: 5.0, sailH: 4.0 },
    ];

    const ropeMat = new THREE.LineBasicMaterial({
      color: 0x3f3327,
      transparent: true,
      opacity: 0.78,
    });

    for (const m of mastConfigs) {
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(m.r * 0.6, m.r, m.height, 12),
        darkTimberMat
      );
      mast.position.set(m.x, 2.0 + m.height * 0.5, 0);
      mast.castShadow = true;
      this.hullGroup.add(mast);

      // Fighting Top (Crow's nest)
      const nest = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.62, 0.6, 12),
        darkTimberMat
      );
      nest.position.set(m.x, 2.0 + m.height * 0.72, 0);
      this.hullGroup.add(nest);

      const tiers = [
        { y: 2.0 + m.height * 0.50, w: m.sailW, h: m.sailH },
        { y: 2.0 + m.height * 0.82, w: m.sailW * 0.72, h: m.sailH * 0.62 },
      ];

      for (const tier of tiers) {
        const yard = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.12, tier.w * 1.16, 10),
          darkTimberMat
        );
        yard.rotation.x = Math.PI / 2;
        yard.position.set(m.x, tier.y + tier.h * 0.48, 0);
        this.hullGroup.add(yard);

        const sailGeo = new THREE.PlaneGeometry(tier.w, tier.h, 14, 10);
        sailGeo.rotateY(Math.PI / 2);
        const sailMesh = new THREE.Mesh(sailGeo, sailMat);
        sailMesh.position.set(m.x + 0.35, tier.y, 0);
        sailMesh.castShadow = true;
        sailMesh.receiveShadow = true;
        this.hullGroup.add(sailMesh);

        this.sails.push({
          mesh: sailMesh,
          basePositions: new Float32Array(sailGeo.attributes.position.array),
          width: tier.w,
          height: tier.h,
        });
      }

      // Woven Shrouds & Ratlines
      for (const side of [-1, 1]) {
        const topY = 2.0 + m.height * 0.72;
        const botY = 2.4;
        const botZ = side * 2.9;
        for (const dx of [-0.65, 0, 0.65]) {
          const pts = [new THREE.Vector3(m.x, topY, 0), new THREE.Vector3(m.x + dx, botY, botZ)];
          this.hullGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ropeMat));
        }
        // Horizontal ratline rungs
        for (let r = 1; r <= 7; r++) {
          const t = r / 8;
          const ry = THREE.MathUtils.lerp(botY, topY, t);
          const rz = THREE.MathUtils.lerp(botZ, 0, t);
          const rxSpan = THREE.MathUtils.lerp(0.65, 0.08, t);
          const pts = [
            new THREE.Vector3(m.x - rxSpan, ry, rz),
            new THREE.Vector3(m.x + rxSpan, ry, rz),
          ];
          this.hullGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ropeMat));
        }
      }
    }

    // Forestays & Bowsprit Jib
    const stayPts = [
      new THREE.Vector3(5.2, 13.0, 0),
      new THREE.Vector3(15.2, 5.1, 0),
      new THREE.Vector3(0.2, 16.5, 0),
      new THREE.Vector3(5.2, 13.0, 0),
    ];
    this.hullGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(stayPts), ropeMat));

    const jibGeo = new THREE.PlaneGeometry(6.8, 5.5, 8, 8);
    const jibPos = jibGeo.attributes.position;
    for (let i = 0; i < jibPos.count; i++) {
      const x = jibPos.getX(i);
      const y = jibPos.getY(i);
      if (y > 0) jibPos.setX(i, x * 0.25);
    }
    jibGeo.computeVertexNormals();
    const jib = new THREE.Mesh(jibGeo, sailMat);
    jib.position.set(10.0, 6.8, 0);
    jib.rotation.z = -0.35;
    this.hullGroup.add(jib);

    // 4. Fluttering Jolly Roger Flag
    const flagGeo = new THREE.PlaneGeometry(3.4, 2.0, 12, 5);
    const flagMat = new THREE.MeshStandardMaterial({
      map: tex.jollyRoger,
      side: THREE.DoubleSide,
      roughness: 0.85,
    });
    this.flagMesh = new THREE.Mesh(flagGeo, flagMat);
    this.flagMesh.position.set(0.2 - 1.7, 16.3, 0);
    this.hullGroup.add(this.flagMesh);
    this.flagBasePos = new Float32Array(flagGeo.attributes.position.array);
  }

  private rebuildFigurehead(kind: ShipCustomization['figurehead']): void {
    while (this.figureheadGroup.children.length > 0) {
      const c = this.figureheadGroup.children[0] as THREE.Mesh;
      c.geometry?.dispose();
      this.figureheadGroup.remove(c);
    }
    const color = kind === 'iron_kraken' ? 0x454d54 : kind === 'golden_dragon' ? 0xe6be68 : 0xb58e42;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.82 });

    if (kind === 'golden_dragon') {
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 1.8, 8), mat);
      neck.rotation.z = -0.95;
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.1, 6), mat);
      head.rotation.z = -1.45;
      head.position.set(0.95, 0.45, 0);
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 1.4), mat);
      wingL.position.set(-0.1, 0.25, 0);
      wingL.rotation.z = 0.4;
      this.figureheadGroup.add(neck, head, wingL);
    } else if (kind === 'iron_kraken') {
      const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.48, 10, 8), mat);
      mantle.scale.set(1.4, 0.85, 0.85);
      this.figureheadGroup.add(mantle);
      for (const s of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.6, 6), mat);
        arm.rotation.z = -1.25;
        arm.position.set(0.6, -0.15, s * 0.28);
        this.figureheadGroup.add(arm);
      }
    } else {
      // Brass Siren
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.35, 1.7, 8), mat);
      torso.rotation.z = -1.05;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), mat);
      head.position.set(0.85, 0.45, 0);
      this.figureheadGroup.add(torso, head);
    }
  }

  public setVesselSilhouette(shipId: string): void {
    while (this.silhouetteGroup.children.length > 0) {
      const child = this.silhouetteGroup.children.pop()!;
      if ((child as THREE.Mesh).isMesh) {
        (child as THREE.Mesh).geometry?.dispose();
        const mat = (child as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    }
    this.hullGroup.scale.set(1, 1, 1);

    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a3038, metalness: 0.85, roughness: 0.38 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc5a46d, metalness: 0.82, roughness: 0.32 });

    if (shipId === 'sea_wolf') {
      // Sleek narrow interceptor profile
      this.hullGroup.scale.set(1.06, 0.96, 0.86);
    } else if (shipId === 'iron_corsair') {
      // Armored ironclad bulwarks & ram prow
      const ram = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.4, 6), ironMat);
      ram.rotation.z = -Math.PI / 2;
      ram.position.set(11.6, 0.5, 0);
      this.silhouetteGroup.add(ram);
      for (const side of [-1, 1]) {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.9, 0.22), ironMat);
        plate.position.set(-0.2, 2.35, side * 3.18);
        this.silhouetteGroup.add(plate);
      }
    } else if (shipId === 'emerald_siren') {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.35, 3.2, 8), brassMat);
      spire.rotation.z = -Math.PI / 2 + 0.28;
      spire.position.set(12.2, 3.5, 0);
      this.silhouetteGroup.add(spire);
    } else if (shipId === 'leviathans_bane') {
      this.hullGroup.scale.set(1.08, 1.06, 1.08);
      const battery = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 2.2), ironMat);
      battery.position.set(1.5, 2.6, 0);
      this.silhouetteGroup.add(battery);
      const heavyRam = new THREE.Mesh(new THREE.ConeGeometry(1.0, 4.0, 8), brassMat);
      heavyRam.rotation.z = -Math.PI / 2;
      heavyRam.position.set(12.0, 0.8, 0);
      this.silhouetteGroup.add(heavyRam);
    }
  }

  public applyCustomization(custom: ShipCustomization): void {
    const sailColors = {
      canvas: 0xffffff,
      obsidian: 0x3b4048,
      crimson: 0x8f3336,
      emerald: 0x2d6b5e,
    };
    this.sailMat.color.setHex(sailColors[custom.sailColor]);

    const hullColors = {
      dark_oak: 0xffffff,
      ebony_tar: 0x62666e,
      gilded_royal: 0xd4b684,
    };
    this.woodMat.color.setHex(hullColors[custom.hullDesign]);

    const lanternColors = {
      amber: 0xd98028,
      abyssal_teal: 0x28a4b5,
      crimson: 0xc9383c,
    };
    const lc = lanternColors[custom.lanternStyle];
    this.windowGlowMat.emissive.setHex(lc);
    if (this.lanternLight) this.lanternLight.color.setHex(lc);

    this.rebuildFigurehead(custom.figurehead);
  }

  public resetNavigationState(x: number, z: number, headingRad: number, initialSpeed: number, maxHp: number): void {
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.captured = false;
    this.sunk = false;
    this.sinkProgress = 0;
    this.hullGroup.position.set(0, 0, 0);
    this.hullGroup.rotation.set(0, 0, 0);
    this.heading = NavigationSystem.wrapRadians(headingRad);
    this.velocityHeading = this.heading;
    this.steerVelocity = 0;
    this.targetThrottle = 0.72;
    this.speed = initialSpeed;
    this.velX = Math.cos(this.heading) * initialSpeed;
    this.velZ = -Math.sin(this.heading) * initialSpeed;
    this.position.set(x, 0, z);
    this.root.position.copy(this.position);
    this.root.rotation.y = this.heading;
    this.wake.reset(x, z);
  }

  public triggerCannonRecoil(): void {
    this.cannonRecoil = 1.0;
  }

  public takeDamage(amount: number): void {
    if (this.sunk) return;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) this.captured = true;
  }

  public update(
    time: number,
    dt: number,
    ampScale: number,
    windSpeed: number,
    steerInput: number,
    throttleInput: number,
    boostActive: boolean
  ): void {
    if (this.captured && !this.sunk) {
      this.sinkProgress = Math.min(1, this.sinkProgress + dt * 0.35);
      this.hullGroup.position.y -= dt * 3.8;
      this.hullGroup.rotation.z += dt * 0.28;
      this.hullGroup.rotation.x += dt * 0.16;
      if (this.sinkProgress >= 1) this.sunk = true;
    }

    if (this.isFlagship && !this.captured) {
      // Smooth adjustable sailing throttle (W increases, S reduces down to 0 or -0.25 reverse)
      if (throttleInput !== 0) {
        this.targetThrottle = THREE.MathUtils.clamp(
          this.targetThrottle + throttleInput * dt * 0.65,
          -0.25,
          1.0
        );
      }
      const maxSpeed = this.maxSpeedStat * this.speedUpgradeMult;
      const targetSpeed = boostActive ? maxSpeed * 1.45 : this.targetThrottle * maxSpeed;
      // Water resistance & heavy hull inertia
      const accelRate = (Math.abs(targetSpeed) > Math.abs(this.speed) ? 1.8 : 1.25) * this.accelMultStat;
      this.speed += (targetSpeed - this.speed) * Math.min(1, dt * accelRate);

      // Speed-dependent turning inertia (unrestricted 360-degree heading)
      const speedTurnFactor = 0.35 + 0.65 * Math.min(1, Math.abs(this.speed) / 14.0);
      const targetSteer = -steerInput * this.turnSpeedStat * speedTurnFactor;
      this.steerVelocity += (targetSteer - this.steerVelocity) * Math.min(1, dt * 3.6);
      this.heading = NavigationSystem.wrapRadians(this.heading + this.steerVelocity * dt);

      // Realistic leeway/drift: velocity vector lags behind bow heading during turns
      const hDiff = NavigationSystem.shortestAngleDiff(this.velocityHeading, this.heading);
      this.velocityHeading = NavigationSystem.wrapRadians(
        this.velocityHeading + hDiff * Math.min(1, dt * 2.4)
      );
    } else if (!this.captured) {
      const targetSpeed = boostActive ? 26 * this.speedUpgradeMult : this.speed;
      this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 2.0);
      this.velocityHeading = this.heading;
    } else {
      this.speed += (0 - this.speed) * Math.min(1, dt * 2.5);
      this.velocityHeading = this.heading;
    }

    const moveDirX = Math.cos(this.velocityHeading);
    const moveDirZ = -Math.sin(this.velocityHeading);
    this.velX = moveDirX * this.speed;
    this.velZ = moveDirZ * this.speed;
    this.position.x += this.velX * dt;
    this.position.z += this.velZ * dt;

    const dirX = Math.cos(this.heading);
    const dirZ = -Math.sin(this.heading);

    // 4-point Gerstner buoyancy
    const halfL = 7.8 * this.scale;
    const halfW = 2.8 * this.scale;
    const hBow = sampleOceanHeight(this.position.x + dirX * halfL, this.position.z + dirZ * halfL, time, ampScale);
    const hStern = sampleOceanHeight(this.position.x - dirX * halfL, this.position.z - dirZ * halfL, time, ampScale);
    const perpX = -dirZ;
    const perpZ = dirX;
    const hPort = sampleOceanHeight(this.position.x + perpX * halfW, this.position.z + perpZ * halfW, time, ampScale);
    const hStarboard = sampleOceanHeight(this.position.x - perpX * halfW, this.position.z - perpZ * halfW, time, ampScale);

    const avgY = (hBow + hStern + hPort + hStarboard) * 0.25;
    const targetPitch = Math.atan2(hBow - hStern, halfL * 2) * 0.85;
    const targetRoll = Math.atan2(hPort - hStarboard, halfW * 2) * 0.85 + this.steerVelocity * 0.22;

    this.position.y += (avgY - 0.35 * this.scale - this.position.y) * Math.min(1, dt * 6.0);
    this.root.position.copy(this.position);

    if (!this.captured) {
      this.root.rotation.y = this.heading;
      this.hullGroup.rotation.z += (targetPitch - this.hullGroup.rotation.z) * Math.min(1, dt * 4.0);
      this.hullGroup.rotation.x += (targetRoll - this.hullGroup.rotation.x) * Math.min(1, dt * 4.0);
    }

    // Wind-inflated curved sails with wrinkles & flutter
    const windBillow = 0.8 + windSpeed * 0.55;
    for (let s = 0; s < this.sails.length; s++) {
      const sail = this.sails[s];
      const pos = sail.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const base = sail.basePositions;
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3];
        const by = base[i * 3 + 1];
        const bz = base[i * 3 + 2];
        const u = Math.abs(bz) / (sail.width * 0.5);
        const v = Math.abs(by) / (sail.height * 0.5);
        const belly = (1 - u * u * 0.72) * (1 - v * v * 0.52) * 1.35 * windBillow;
        const wrinkle = Math.sin(by * 2.2 + bz * 1.5) * 0.08;
        const flutter = Math.sin(time * (3.6 + windSpeed * 2.6) + by * 1.4 + bz * 0.9 + s) * 0.14 * windBillow;
        pos.setXYZ(i, bx + belly + wrinkle + flutter, by, bz);
      }
      pos.needsUpdate = true;
    }

    // Flag flutter
    const fPos = this.flagMesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fPos.count; i++) {
      const bx = this.flagBasePos[i * 3];
      const by = this.flagBasePos[i * 3 + 1];
      const distFromPole = Math.max(0, 1.7 - bx);
      const wave = Math.sin(time * (6.5 + windSpeed * 4.5) + bx * 2.6) * 0.17 * distFromPole;
      fPos.setXYZ(i, bx, by, wave);
    }
    fPos.needsUpdate = true;

    if (this.cannonRecoil > 0) {
      this.cannonRecoil = Math.max(0, this.cannonRecoil - dt * 4.5);
      for (let i = 0; i < this.cannons.length; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        this.cannons[i].position.z = side * (2.95 - this.cannonRecoil * 0.45);
      }
    }

    this.wake.update(this.position.x, this.position.z, this.heading, this.speed, time, dt, ampScale, this.scale);
  }
}
