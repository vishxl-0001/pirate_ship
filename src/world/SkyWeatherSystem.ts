import * as THREE from 'three';
import { GraphicsSettings, WeatherParams, WeatherType } from '../types/game';
import { SoundEngine } from '../audio/SoundEngine';

export const WEATHER_PRESETS: Record<WeatherType, WeatherParams> = {
  calm: {
    type: 'calm',
    label: 'Calm Seas',
    waveAmplitude: 0.65,
    waveSteepness: 0.65,
    windSpeed: 0.5,
    fogDensity: 0.0020,
    rainIntensity: 0,
    lightningFrequency: 0,
    skyDarkness: 0.18,
    sunElevation: 0.40,
    isWarning: false,
  },
  cloudy: {
    type: 'cloudy',
    label: 'Overcast Swell',
    waveAmplitude: 0.92,
    waveSteepness: 0.88,
    windSpeed: 0.85,
    fogDensity: 0.0030,
    rainIntensity: 0,
    lightningFrequency: 0,
    skyDarkness: 0.45,
    sunElevation: 0.30,
    isWarning: false,
  },
  heavy_wind: {
    type: 'heavy_wind',
    label: 'Gale Winds',
    waveAmplitude: 1.25,
    waveSteepness: 1.1,
    windSpeed: 1.35,
    fogDensity: 0.0038,
    rainIntensity: 0.15,
    lightningFrequency: 0,
    skyDarkness: 0.58,
    sunElevation: 0.24,
    isWarning: true,
  },
  fog: {
    type: 'fog',
    label: 'Abyssal Fog',
    waveAmplitude: 0.85,
    waveSteepness: 0.8,
    windSpeed: 0.65,
    fogDensity: 0.0082,
    rainIntensity: 0.1,
    lightningFrequency: 0,
    skyDarkness: 0.62,
    sunElevation: 0.2,
    isWarning: true,
  },
  rain: {
    type: 'rain',
    label: 'Squall Rain',
    waveAmplitude: 1.3,
    waveSteepness: 1.15,
    windSpeed: 1.25,
    fogDensity: 0.0050,
    rainIntensity: 0.72,
    lightningFrequency: 0.05,
    skyDarkness: 0.72,
    sunElevation: 0.18,
    isWarning: true,
  },
  thunderstorm: {
    type: 'thunderstorm',
    label: 'Thunderstorm',
    waveAmplitude: 1.55,
    waveSteepness: 1.3,
    windSpeed: 1.5,
    fogDensity: 0.0062,
    rainIntensity: 0.9,
    lightningFrequency: 0.22,
    skyDarkness: 0.84,
    sunElevation: 0.15,
    isWarning: true,
  },
  electrical_storm: {
    type: 'electrical_storm',
    label: 'Electrical Storm',
    waveAmplitude: 1.7,
    waveSteepness: 1.35,
    windSpeed: 1.65,
    fogDensity: 0.0068,
    rainIntensity: 0.85,
    lightningFrequency: 0.45,
    skyDarkness: 0.88,
    sunElevation: 0.12,
    isWarning: true,
  },
  hurricane: {
    type: 'hurricane',
    label: 'Violent Hurricane',
    waveAmplitude: 2.0,
    waveSteepness: 1.48,
    windSpeed: 2.0,
    fogDensity: 0.0080,
    rainIntensity: 1.0,
    lightningFrequency: 0.55,
    skyDarkness: 0.92,
    sunElevation: 0.10,
    isWarning: true,
  },
};

const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform float uCloudCover;
  uniform float uLightning;

  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 6; i++) {
      v += a * noise(p);
      p = rot * p * 2.03;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);
    vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.58));

    // Mie forward scattering & warm storm sun-break
    float sunAmt = max(dot(dir, uSunDir), 0.0);
    sky += vec3(0.98, 0.78, 0.48) * pow(sunAmt, 10.0) * (1.0 - uCloudCover * 0.55) * 0.75;
    sky += vec3(1.0, 0.92, 0.78) * pow(sunAmt, 200.0) * (1.0 - uCloudCover * 0.75);

    // Layered storm clouds with directional self-shadowing
    if (dir.y > -0.02) {
      vec2 cloudUV = dir.xz / (max(0.02, dir.y) + 0.14) * 0.95 + vec2(uTime * 0.014, uTime * 0.007);
      float c = fbm(cloudUV);
      float cSun = fbm(cloudUV + uSunDir.xz * 0.14);
      float density = smoothstep(0.42 - uCloudCover * 0.24, 0.80, c);
      float selfShadow = clamp((c - cSun) * 2.8 + 0.55, 0.0, 1.0);

      vec3 darkBase = vec3(0.09, 0.12, 0.16);
      vec3 sunlitTop = mix(vec3(0.76, 0.74, 0.70), vec3(0.46, 0.50, 0.55), uCloudCover);
      // Silver lining near the sun
      sunlitTop += vec3(1.0, 0.82, 0.55) * pow(sunAmt, 6.0) * (1.0 - density * 0.65) * 0.85;

      vec3 cloudCol = mix(darkBase, sunlitTop, selfShadow);
      cloudCol += vec3(0.55, 0.72, 0.95) * uLightning * (0.4 + selfShadow * 0.6);

      float horizonFade = smoothstep(-0.01, 0.16, dir.y);
      sky = mix(sky, cloudCol, density * horizonFade * 0.94);
    }

    // Distant lightning glow
    sky += vec3(0.42, 0.56, 0.80) * uLightning * 0.55;

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export class SkyWeatherSystem {
  public readonly skyMesh: THREE.Mesh;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly fillLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly lightningLight: THREE.PointLight;
  public readonly fogColor = new THREE.Color(0x1f2e3b);
  public readonly skyTopColor = new THREE.Color(0x101c2a);
  public readonly skyHorizonColor = new THREE.Color(0x3a4d5c);
  public readonly sunDir = new THREE.Vector3(0.65, 0.35, -0.5).normalize();
  public readonly sunColor = new THREE.Color(0xffdda8);

  public currentParams: WeatherParams = { ...WEATHER_PRESETS.cloudy };
  private targetType: WeatherType = 'cloudy';
  public lightningIntensity = 0;
  private nextLightningTimer = 4;

  private rainPoints: THREE.Points;
  private rainGeo: THREE.BufferGeometry;
  private rainCount: number;
  private rainMat: THREE.PointsMaterial;

  private islandsGroup: THREE.Group;
  private islands: THREE.Mesh[] = [];

  private lightningBolt: THREE.Line;
  private lightningBoltMat: THREE.LineBasicMaterial;

  private pmremGenerator: THREE.PMREMGenerator;
  private envScene = new THREE.Scene();
  private envSkyMesh: THREE.Mesh;
  private envTimer = 99;

  constructor(
    private mainScene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    settings: GraphicsSettings
  ) {
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();

    const skyGeo = new THREE.SphereGeometry(520, 36, 24);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDir },
        uTopColor: { value: this.skyTopColor },
        uHorizonColor: { value: this.skyHorizonColor },
        uCloudCover: { value: 0.55 },
        uLightning: { value: 0 },
      },
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.frustumCulled = false;
    mainScene.add(this.skyMesh);

    this.envSkyMesh = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), skyMat);
    this.envScene.add(this.envSkyMesh);

    // Rich 3-point maritime lighting so wood grain, sails & deck details remain legible
    this.hemiLight = new THREE.HemisphereLight(0x7c97ad, 0x162933, 1.05);
    mainScene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe1b5, 2.5);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(120);
    this.sunLight.castShadow = settings.shadowsEnabled;
    this.sunLight.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    mainScene.add(this.sunLight);
    mainScene.add(this.sunLight.target);

    // Cool sky bounce fill from opposite side so stern/shadows aren't pitch black
    this.fillLight = new THREE.DirectionalLight(0x6b8da8, 0.75);
    this.fillLight.position.set(-60, 35, 50);
    mainScene.add(this.fillLight);

    this.lightningLight = new THREE.PointLight(0xaad0ff, 0, 320);
    mainScene.add(this.lightningLight);

    const boltGeo = new THREE.BufferGeometry();
    boltGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
    this.lightningBoltMat = new THREE.LineBasicMaterial({
      color: 0xd9ecff,
      transparent: true,
      opacity: 0,
    });
    this.lightningBolt = new THREE.Line(boltGeo, this.lightningBoltMat);
    this.lightningBolt.frustumCulled = false;
    mainScene.add(this.lightningBolt);

    this.rainCount = settings.rainCount;
    this.rainGeo = new THREE.BufferGeometry();
    const rainPos = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 140;
      rainPos[i * 3 + 1] = Math.random() * 55;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    this.rainMat = new THREE.PointsMaterial({
      color: 0xb7ccd9,
      size: 0.32,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(this.rainGeo, this.rainMat);
    this.rainPoints.frustumCulled = false;
    mainScene.add(this.rainPoints);

    // Irregular eroded basalt cliffs + shoreline boulders + coastal lighthouse landmark
    this.islandsGroup = new THREE.Group();
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x1e2429,
      roughness: 0.92,
      metalness: 0.05,
    });
    const wetRockMat = new THREE.MeshStandardMaterial({
      color: 0x101518,
      roughness: 0.35,
      metalness: 0.1,
    });

    for (let i = 0; i < 8; i++) {
      const cliff = new THREE.Group();
      const baseR = 14 + Math.random() * 14;
      const tiers = 3;
      for (let t = 0; t < tiers; t++) {
        const rTop = baseR * (0.72 - t * 0.18);
        const rBot = baseR * (1.0 - t * 0.22);
        const h = 8 + Math.random() * 10;
        const geo = new THREE.CylinderGeometry(rTop, rBot, h, 9, 3);
        const p = geo.attributes.position;
        for (let v = 0; v < p.count; v++) {
          p.setX(v, p.getX(v) + (Math.random() - 0.5) * 3.8);
          p.setZ(v, p.getZ(v) + (Math.random() - 0.5) * 3.8);
          p.setY(v, p.getY(v) + (Math.random() - 0.5) * 1.4);
        }
        geo.computeVertexNormals();
        const tierMesh = new THREE.Mesh(geo, t === 0 ? wetRockMat : rockMat);
        tierMesh.position.y = t * 6.5 - 2;
        cliff.add(tierMesh);
      }

      // Coastal Lighthouse on the first cliff landmark
      if (i === 0) {
        const tower = new THREE.Mesh(
          new THREE.CylinderGeometry(1.4, 2.2, 16, 10),
          new THREE.MeshStandardMaterial({ color: 0xc2b8a8, roughness: 0.85 })
        );
        tower.position.set(0, 18, 0);
        const lantern = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.1, 2.2, 8),
          new THREE.MeshStandardMaterial({ color: 0xffd27d, emissive: 0xffa63b, emissiveIntensity: 2.5 })
        );
        lantern.position.set(0, 27, 0);
        cliff.add(tower, lantern);
      }

      const side = i % 2 === 0 ? 1 : -1;
      cliff.position.set(
        60 + i * 55 + Math.random() * 40,
        0,
        side * (95 + Math.random() * 95)
      );
      this.islands.push(cliff as unknown as THREE.Mesh);
      this.islandsGroup.add(cliff);
    }
    mainScene.add(this.islandsGroup);
  }

  public setTargetWeather(type: WeatherType): void {
    this.targetType = type;
  }

  public setQuality(settings: GraphicsSettings): void {
    this.sunLight.castShadow = settings.shadowsEnabled;
    if (this.sunLight.shadow.mapSize.width !== settings.shadowMapSize) {
      this.sunLight.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.rainCount = settings.rainCount;
    const rainPos = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 140;
      rainPos[i * 3 + 1] = Math.random() * 55;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  }

  public update(
    time: number,
    dt: number,
    fleetCenter: THREE.Vector3,
    waveIntensityMult: number,
    sound: SoundEngine
  ): void {
    const target = WEATHER_PRESETS[this.targetType];
    const blend = Math.min(1, dt * 0.35);

    this.currentParams.type = target.type;
    this.currentParams.label = target.label;
    this.currentParams.isWarning = target.isWarning;
    this.currentParams.waveAmplitude += (target.waveAmplitude * waveIntensityMult - this.currentParams.waveAmplitude) * blend;
    this.currentParams.waveSteepness += (target.waveSteepness - this.currentParams.waveSteepness) * blend;
    this.currentParams.windSpeed += (target.windSpeed - this.currentParams.windSpeed) * blend;
    this.currentParams.fogDensity += (target.fogDensity - this.currentParams.fogDensity) * blend;
    this.currentParams.rainIntensity += (target.rainIntensity - this.currentParams.rainIntensity) * blend;
    this.currentParams.lightningFrequency += (target.lightningFrequency - this.currentParams.lightningFrequency) * blend;
    this.currentParams.skyDarkness += (target.skyDarkness - this.currentParams.skyDarkness) * blend;
    this.currentParams.sunElevation += (target.sunElevation - this.currentParams.sunElevation) * blend;

    sound.updateStormIntensity(this.currentParams.skyDarkness);

    const dark = this.currentParams.skyDarkness;
    this.skyTopColor.setRGB(
      THREE.MathUtils.lerp(0.14, 0.04, dark),
      THREE.MathUtils.lerp(0.28, 0.07, dark),
      THREE.MathUtils.lerp(0.45, 0.11, dark)
    );
    this.skyHorizonColor.setRGB(
      THREE.MathUtils.lerp(0.52, 0.17, dark),
      THREE.MathUtils.lerp(0.62, 0.22, dark),
      THREE.MathUtils.lerp(0.68, 0.27, dark)
    );
    this.fogColor.copy(this.skyHorizonColor).multiplyScalar(0.88);
    this.sunColor.setRGB(
      THREE.MathUtils.lerp(1.0, 0.65, dark),
      THREE.MathUtils.lerp(0.88, 0.70, dark),
      THREE.MathUtils.lerp(0.68, 0.76, dark)
    );

    this.sunDir.set(0.65, this.currentParams.sunElevation, -0.45).normalize();
    this.sunLight.position.copy(fleetCenter).addScaledVector(this.sunDir, 110);
    this.sunLight.target.position.copy(fleetCenter);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.color.copy(this.sunColor);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.7, 1.15, dark);
    this.hemiLight.intensity = THREE.MathUtils.lerp(1.15, 0.65, dark);

    this.lightningIntensity = Math.max(0, this.lightningIntensity - dt * 3.8);
    if (this.currentParams.lightningFrequency > 0.02) {
      this.nextLightningTimer -= dt;
      if (this.nextLightningTimer <= 0) {
        this.lightningIntensity = 1.0;
        this.nextLightningTimer = (1.5 + Math.random() * 5.0) / Math.max(0.2, this.currentParams.lightningFrequency);
        const bx = fleetCenter.x + 80 + Math.random() * 140;
        const bz = fleetCenter.z + (Math.random() - 0.5) * 180;
        this.lightningLight.position.set(bx, 55, bz);
        this.triggerBolt(bx, bz);
        const distToBolt = Math.hypot(bx - fleetCenter.x, bz - fleetCenter.z);
        sound.playThunder(distToBolt / 340);
      }
    }
    this.lightningLight.intensity = this.lightningIntensity * 5.5;
    this.lightningBoltMat.opacity = this.lightningIntensity;

    this.skyMesh.position.copy(fleetCenter);
    const skyU = (this.skyMesh.material as THREE.ShaderMaterial).uniforms;
    skyU.uTime.value = time;
    skyU.uCloudCover.value = THREE.MathUtils.lerp(0.28, 0.94, dark);
    skyU.uLightning.value = this.lightningIntensity;

    // Periodically bake PMREM environment map for PBR reflections on wet wood, brass & monsters
    this.envTimer += dt;
    if (this.envTimer > 4.0) {
      this.envTimer = 0;
      const rt = this.pmremGenerator.fromScene(this.envScene, 0.04);
      if (this.mainScene.environment) this.mainScene.environment.dispose();
      this.mainScene.environment = rt.texture;
    }

    this.rainPoints.position.set(fleetCenter.x, 0, fleetCenter.z);
    this.rainMat.opacity = this.currentParams.rainIntensity * 0.52;
    if (this.currentParams.rainIntensity > 0.02) {
      const arr = this.rainGeo.attributes.position.array as Float32Array;
      const windX = -this.currentParams.windSpeed * 14;
      for (let i = 0; i < this.rainCount; i++) {
        arr[i * 3] += windX * dt;
        arr[i * 3 + 1] -= 48 * dt;
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3 + 1] = 52;
          arr[i * 3] = (Math.random() - 0.5) * 140;
        }
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    }

    for (const isl of this.islands) {
      const dx = isl.position.x - fleetCenter.x;
      const dz = isl.position.z - fleetCenter.z;
      if (dx * dx + dz * dz > 310 * 310) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 160 + Math.random() * 110;
        isl.position.x = fleetCenter.x + Math.cos(ang) * dist;
        isl.position.z = fleetCenter.z + Math.sin(ang) * dist;
      }
    }
  }

  private triggerBolt(bx: number, bz: number): void {
    const pos = this.lightningBolt.geometry.attributes.position as THREE.BufferAttribute;
    let x = bx;
    let z = bz;
    for (let i = 0; i < 12; i++) {
      const y = 72 - i * 6.5;
      pos.setXYZ(i, x, y, z);
      x += (Math.random() - 0.5) * 9;
      z += (Math.random() - 0.5) * 9;
    }
    pos.needsUpdate = true;
  }
}
