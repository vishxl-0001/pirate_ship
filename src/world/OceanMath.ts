import * as THREE from 'three';

export interface WaveComponent {
  dirX: number;
  dirZ: number;
  wavelength: number;
  amplitude: number;
  steepness: number;
  speed: number;
}

/**
 * 6 layered Gerstner wave components shared identically between
 * the GLSL ocean vertex shader and CPU buoyancy physics.
 */
export const GERSTNER_WAVES: WaveComponent[] = [
  { dirX: 0.92, dirZ: 0.39, wavelength: 46.0, amplitude: 1.15, steepness: 0.42, speed: 1.05 },
  { dirX: 0.72, dirZ: -0.69, wavelength: 31.0, amplitude: 0.75, steepness: 0.38, speed: 1.25 },
  { dirX: 0.34, dirZ: 0.94, wavelength: 19.0, amplitude: 0.42, steepness: 0.34, speed: 1.45 },
  { dirX: -0.48, dirZ: 0.87, wavelength: 13.5, amplitude: 0.24, steepness: 0.30, speed: 1.65 },
  { dirX: 0.97, dirZ: -0.22, wavelength: 8.2, amplitude: 0.14, steepness: 0.25, speed: 1.9 },
  { dirX: -0.82, dirZ: -0.57, wavelength: 5.5, amplitude: 0.08, steepness: 0.2, speed: 2.2 },
];

const _tmpNormal = new THREE.Vector3();

/**
 * Evaluates Gerstner wave height and surface normal at world (x, z) at time t.
 * `ampScale` is driven by the live weather system.
 */
export function sampleOceanSurface(
  x: number,
  z: number,
  time: number,
  ampScale: number,
  steepScale: number,
  outNormal?: THREE.Vector3
): number {
  let y = 0;
  let nx = 0;
  let ny = 1;
  let nz = 0;

  for (let i = 0; i < GERSTNER_WAVES.length; i++) {
    const w = GERSTNER_WAVES[i];
    const k = (Math.PI * 2) / w.wavelength;
    const c = Math.sqrt(9.8 / k) * w.speed;
    const a = w.amplitude * ampScale;
    const q = Math.min(0.85, w.steepness * steepScale);
    const f = k * (w.dirX * x + w.dirZ * z - c * time);
    const sinF = Math.sin(f);
    const cosF = Math.cos(f);

    y += a * sinF;

    if (outNormal) {
      const wa = k * a;
      nx -= w.dirX * wa * cosF;
      ny -= q * wa * sinF;
      nz -= w.dirZ * wa * cosF;
    }
  }

  if (outNormal) {
    outNormal.set(nx, ny, nz).normalize();
  }
  return y;
}

export function sampleOceanHeight(x: number, z: number, time: number, ampScale: number): number {
  return sampleOceanSurface(x, z, time, ampScale, 1.0, undefined);
}

export function sampleOceanNormal(
  x: number,
  z: number,
  time: number,
  ampScale: number,
  steepScale: number
): THREE.Vector3 {
  sampleOceanSurface(x, z, time, ampScale, steepScale, _tmpNormal);
  return _tmpNormal;
}
