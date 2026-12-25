import * as THREE from 'three';
import { sampleOceanHeight } from '../world/OceanMath';

interface WakeSample {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  age: number;
  speedNorm: number;
}

const WAKE_VERTEX = /* glsl */ `
  attribute float aAge;
  attribute float aSpeed;
  varying float vAge;
  varying float vSpeed;
  varying vec2 vUv;

  void main() {
    vAge = aAge;
    vSpeed = aSpeed;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WAKE_FRAGMENT = /* glsl */ `
  uniform sampler2D uFoamMap;
  uniform float uTime;
  varying float vAge;
  varying float vSpeed;
  varying vec2 vUv;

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
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.1;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // V-shaped Kelvin wake arms + central stern boil
    float cross = abs(vUv.x - 0.5) * 2.0; // 0 at center, 1 at edges
    float vArm = smoothstep(0.96, 0.62, cross) * smoothstep(0.25, 0.72, cross);
    float sternBoil = exp(-cross * cross * 3.8) * (1.0 - smoothstep(0.0, 0.55, vAge));
    float shape = max(vArm * 0.9, sternBoil);

    // Swirling turbulent aerated foam
    vec2 flowUV = vec2(vUv.x * 3.5, vUv.y * 12.0 - uTime * 0.65);
    float turb = fbm(flowUV + vec2(sin(vUv.y * 14.0) * 0.25, 0.0));
    float tex = texture2D(uFoamMap, flowUV * 1.4).a;

    float lifeFade = pow(1.0 - clamp(vAge, 0.0, 1.0), 1.35);
    float edgeBreak = smoothstep(0.24, 0.68, turb * 0.65 + tex * 0.55);
    float alpha = shape * edgeBreak * lifeFade * clamp(vSpeed, 0.35, 1.2) * 0.88;

    if (alpha < 0.015) discard;
    vec3 col = mix(vec3(0.68, 0.82, 0.86), vec3(0.92, 0.97, 0.98), edgeBreak);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Persistent, curved V-shaped Kelvin & stern-turbulence wake following
 * each ship's historical world-space path.
 */
export class WakeSystem {
  public readonly mesh: THREE.Mesh;
  private samples: WakeSample[] = [];
  private maxPoints: number;
  private positions: Float32Array;
  private uvs: Float32Array;
  private ages: Float32Array;
  private speeds: Float32Array;
  private geometry: THREE.BufferGeometry;
  private material: THREE.ShaderMaterial;
  private lastSampleX = 0;
  private lastSampleZ = 0;
  private initialized = false;

  constructor(scene: THREE.Scene, foamTexture: THREE.Texture, maxPoints = 95) {
    this.maxPoints = maxPoints;
    const vertCount = maxPoints * 2;
    this.positions = new Float32Array(vertCount * 3);
    this.uvs = new Float32Array(vertCount * 2);
    this.ages = new Float32Array(vertCount);
    this.speeds = new Float32Array(vertCount);

    const indices: number[] = [];
    for (let i = 0; i < maxPoints - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2));
    this.geometry.setAttribute('aAge', new THREE.BufferAttribute(this.ages, 1));
    this.geometry.setAttribute('aSpeed', new THREE.BufferAttribute(this.speeds, 1));
    this.geometry.setIndex(indices);

    this.material = new THREE.ShaderMaterial({
      vertexShader: WAKE_VERTEX,
      fragmentShader: WAKE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uFoamMap: { value: foamTexture },
        uTime: { value: 0 },
      },
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  public reset(x: number, z: number): void {
    this.samples = [];
    this.lastSampleX = x;
    this.lastSampleZ = z;
    this.initialized = true;
    this.positions.fill(0);
    this.ages.fill(1);
    this.speeds.fill(0);
  }

  public update(
    x: number,
    z: number,
    headingRad: number,
    shipSpeed: number,
    time: number,
    dt: number,
    ampScale: number,
    scale = 1.0
  ): void {
    this.material.uniforms.uTime.value = time;

    if (!this.initialized) this.reset(x, z);

    const dirX = Math.cos(headingRad);
    const dirZ = -Math.sin(headingRad);

    // Start near midship/bow so V-wake wraps around the hull
    const emitX = x + dirX * 2.5 * scale;
    const emitZ = z + dirZ * 2.5 * scale;

    const dx = emitX - this.lastSampleX;
    const dz = emitZ - this.lastSampleZ;
    if (dx * dx + dz * dz > 1.1) {
      this.samples.unshift({
        x: emitX,
        z: emitZ,
        dirX,
        dirZ,
        age: 0,
        speedNorm: shipSpeed / 14.0,
      });
      if (this.samples.length > this.maxPoints) this.samples.pop();
      this.lastSampleX = emitX;
      this.lastSampleZ = emitZ;
    }

    for (let i = 0; i < this.samples.length; i++) {
      this.samples[i].age += dt * 0.19;
    }

    const count = this.samples.length;
    for (let i = 0; i < this.maxPoints; i++) {
      const s = i < count ? this.samples[i] : this.samples[count - 1];
      if (!s) continue;

      const t = i / Math.max(1, this.maxPoints - 1);
      const halfWidth = (2.8 + t * 13.5) * scale;
      const perpX = -s.dirZ;
      const perpZ = s.dirX;

      const lx = s.x + perpX * halfWidth;
      const lz = s.z + perpZ * halfWidth;
      const rx = s.x - perpX * halfWidth;
      const rz = s.z - perpZ * halfWidth;

      const ly = sampleOceanHeight(lx, lz, time, ampScale) + 0.14;
      const ry = sampleOceanHeight(rx, rz, time, ampScale) + 0.14;

      const vi = i * 2;
      this.positions[vi * 3] = lx;
      this.positions[vi * 3 + 1] = ly;
      this.positions[vi * 3 + 2] = lz;

      this.positions[(vi + 1) * 3] = rx;
      this.positions[(vi + 1) * 3 + 1] = ry;
      this.positions[(vi + 1) * 3 + 2] = rz;

      this.uvs[vi * 2] = 0;
      this.uvs[vi * 2 + 1] = t;
      this.uvs[(vi + 1) * 2] = 1;
      this.uvs[(vi + 1) * 2 + 1] = t;

      const ageVal = i < count ? Math.min(1, s.age) : 1;
      this.ages[vi] = ageVal;
      this.ages[vi + 1] = ageVal;
      this.speeds[vi] = s.speedNorm;
      this.speeds[vi + 1] = s.speedNorm;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.uv.needsUpdate = true;
    this.geometry.attributes.aAge.needsUpdate = true;
    this.geometry.attributes.aSpeed.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
