import * as THREE from 'three';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  age: number;
  maxAge: number;
  gravity: number;
}

/**
 * Pooled particle emitter for splashes, cannon smoke, muzzle flashes,
 * underwater bubbles, and depth-charge explosions.
 */
export class ParticleSystem {
  private pool: Particle[] = [];
  private maxParticles: number;
  private geometry: THREE.BufferGeometry;
  private positions: Float32Array;
  private colors: Float32Array;
  private points: THREE.Points;

  constructor(scene: THREE.Scene, spriteTexture: THREE.Texture, maxParticles = 900) {
    this.maxParticles = maxParticles;
    this.positions = new Float32Array(maxParticles * 3);
    this.colors = new Float32Array(maxParticles * 3);

    for (let i = 0; i < maxParticles; i++) {
      this.pool.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        color: new THREE.Color(1, 1, 1),
        age: 0,
        maxAge: 1,
        gravity: -9.8,
      });
      this.positions[i * 3 + 1] = -999;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 2.2,
      map: spriteTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.points = new THREE.Points(this.geometry, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    maxAge = 1.0,
    gravity = -9.8
  ): void {
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.pool[i];
      if (!p.active) {
        p.active = true;
        p.pos.set(x, y, z);
        p.vel.set(vx, vy, vz);
        p.color.setHex(colorHex);
        p.age = 0;
        p.maxAge = maxAge;
        p.gravity = gravity;
        return;
      }
    }
  }

  public emitSplash(x: number, y: number, z: number, count = 18, power = 1.0): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = (1.5 + Math.random() * 4.5) * power;
      this.spawn(
        x + (Math.random() - 0.5) * 1.5,
        y,
        z + (Math.random() - 0.5) * 1.5,
        Math.cos(angle) * spd,
        (5.5 + Math.random() * 7.5) * power,
        Math.sin(angle) * spd,
        0xdcf0f7,
        0.7 + Math.random() * 0.5,
        -15.0
      );
    }
  }

  public emitCannonBlast(x: number, y: number, z: number, dirX: number, dirZ: number): void {
    for (let i = 0; i < 14; i++) {
      const isFlash = i < 4;
      this.spawn(
        x,
        y,
        z,
        dirX * (4 + Math.random() * 6) + (Math.random() - 0.5) * 3,
        1.2 + Math.random() * 2.5,
        dirZ * (4 + Math.random() * 6) + (Math.random() - 0.5) * 3,
        isFlash ? 0xffae42 : 0x7a8086,
        isFlash ? 0.25 : 1.1,
        1.2
      );
    }
  }

  public emitBubbles(x: number, y: number, z: number, count = 5): void {
    for (let i = 0; i < count; i++) {
      this.spawn(
        x + (Math.random() - 0.5) * 1.2,
        y + (Math.random() - 0.5) * 1.2,
        z + (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * 1.5,
        2.5 + Math.random() * 3.0,
        (Math.random() - 0.5) * 1.5,
        0x8be9f5,
        0.9 + Math.random() * 0.6,
        2.5
      );
    }
  }

  public emitUnderwaterExplosion(x: number, y: number, z: number): void {
    for (let i = 0; i < 36; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const spd = 6 + Math.random() * 11;
      this.spawn(
        x,
        y,
        z,
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.cos(phi) * spd + 3,
        Math.sin(phi) * Math.sin(theta) * spd,
        i < 12 ? 0xff9f40 : 0x9cf0ff,
        0.8 + Math.random() * 0.7,
        2.0
      );
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.pool[i];
      if (!p.active) {
        this.positions[i * 3 + 1] = -999;
        continue;
      }

      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.positions[i * 3 + 1] = -999;
        continue;
      }

      p.vel.y += p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);

      const fade = 1 - p.age / p.maxAge;
      this.positions[i * 3] = p.pos.x;
      this.positions[i * 3 + 1] = p.pos.y;
      this.positions[i * 3 + 2] = p.pos.z;

      this.colors[i * 3] = p.color.r * fade;
      this.colors[i * 3 + 1] = p.color.g * fade;
      this.colors[i * 3 + 2] = p.color.b * fade;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
  }
}
