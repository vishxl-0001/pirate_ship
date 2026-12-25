import { LevelConfig, Vec2 } from '../types/game';

/**
 * Dedicated world-space 360-degree NavigationSystem.
 * Tracks true world position, heading (0..359 deg), total distance traveled,
 * remaining objective distance, bearing to destination, and valid finish-line crossing.
 */
export class NavigationSystem {
  public worldX = 0;
  public worldZ = 0;
  public prevWorldX = 0;
  public prevWorldZ = 0;
  public headingRad = 0;
  public headingDeg = 0;
  public speed = 0;
  public totalDistanceTraveled = 0;

  public startPos: Vec2 = { x: 0, z: 0 };
  public destinationPos: Vec2 = { x: 420, z: 0 };
  public arrivalRadius = 32;
  public finishLineWidth = 90;
  public finishNormal: Vec2 = { x: 1, z: 0 };
  public finishLineA: Vec2 = { x: 420, z: -45 };
  public finishLineB: Vec2 = { x: 420, z: 45 };
  public bounds = { minX: -500, maxX: 900, minZ: -500, maxZ: 500 };

  public remainingDistance = 420;
  public bearingDeg = 0;
  public compassHeadingDeg = 90;
  public compassBearingDeg = 90;
  public signedTurnDeg = 0;
  public customPin: Vec2 | null = null;
  public outOfBounds = false;
  private lastTurnSign = 1;

  public resetForLevel(level: LevelConfig): void {
    this.startPos = { ...level.startPosition };
    this.destinationPos = { ...level.destinationPosition };
    this.arrivalRadius = level.arrivalRadius;
    this.finishLineWidth = level.finishLineWidth;
    this.bounds = { ...level.navigationBounds };

    this.worldX = this.startPos.x;
    this.worldZ = this.startPos.z;
    this.prevWorldX = this.startPos.x;
    this.prevWorldZ = this.startPos.z;
    this.headingRad = NavigationSystem.wrapRadians(level.startHeadingRad);
    this.headingDeg = NavigationSystem.radToDeg360(this.headingRad);
    this.speed = 0;
    this.totalDistanceTraveled = 0;
    this.customPin = null;
    this.outOfBounds = false;
    this.lastTurnSign = 1;

    const dx = this.destinationPos.x - this.startPos.x;
    const dz = this.destinationPos.z - this.startPos.z;
    const len = Math.max(0.001, Math.hypot(dx, dz));
    this.finishNormal = { x: dx / len, z: dz / len };

    const perpX = -this.finishNormal.z;
    const perpZ = this.finishNormal.x;
    const halfW = this.finishLineWidth * 0.5;
    this.finishLineA = {
      x: this.destinationPos.x + perpX * halfW,
      z: this.destinationPos.z + perpZ * halfW,
    };
    this.finishLineB = {
      x: this.destinationPos.x - perpX * halfW,
      z: this.destinationPos.z - perpZ * halfW,
    };

    this.remainingDistance = len;
    this.bearingDeg = this.computeBearingDeg();
    this.updateCompassMetrics();
  }

  public setCustomPin(x: number, z: number): void {
    this.customPin = { x, z };
    this.updateCompassMetrics();
  }

  public clearCustomPin(): void {
    this.customPin = null;
    this.updateCompassMetrics();
  }

  public update(x: number, z: number, headingRad: number, speed: number): void {
    this.prevWorldX = this.worldX;
    this.prevWorldZ = this.worldZ;
    this.worldX = x;
    this.worldZ = z;
    this.headingRad = NavigationSystem.wrapRadians(headingRad);
    this.headingDeg = NavigationSystem.radToDeg360(this.headingRad);
    this.speed = speed;

    const stepDist = Math.hypot(this.worldX - this.prevWorldX, this.worldZ - this.prevWorldZ);
    this.totalDistanceTraveled += stepDist;

    if (this.customPin && Math.hypot(this.customPin.x - x, this.customPin.z - z) < 28) {
      this.customPin = null;
    }

    this.remainingDistance = Math.hypot(
      this.destinationPos.x - this.worldX,
      this.destinationPos.z - this.worldZ
    );
    this.bearingDeg = this.computeBearingDeg();
    this.updateCompassMetrics();

    this.outOfBounds =
      this.worldX < this.bounds.minX ||
      this.worldX > this.bounds.maxX ||
      this.worldZ < this.bounds.minZ ||
      this.worldZ > this.bounds.maxZ;
  }

  private updateCompassMetrics(): void {
    // North = 000, East = 090, South = 180, West = 270 (world +X = East, -Z = North)
    const hDeg = (((90 - (this.headingRad * 180) / Math.PI) % 360) + 360) % 360;
    this.compassHeadingDeg = hDeg;
    const target = this.customPin || this.destinationPos;
    const rawBrg = (Math.atan2(target.x - this.worldX, this.worldZ - target.z) * 180) / Math.PI;
    this.compassBearingDeg = ((rawBrg % 360) + 360) % 360;

    let diff = ((this.compassBearingDeg - hDeg + 540) % 360) - 180;
    // Hysteresis near +-180 deg to avoid left/right flicker
    if (Math.abs(diff) > 172) {
      diff = this.lastTurnSign * Math.abs(diff);
    } else if (Math.abs(diff) > 4) {
      this.lastTurnSign = diff >= 0 ? 1 : -1;
    }
    this.signedTurnDeg = diff;
  }

  private computeBearingDeg(): number {
    const dx = this.destinationPos.x - this.worldX;
    const dz = this.destinationPos.z - this.worldZ;
    // Heading 0 = +X, +90 = -Z (North on chart)
    const rad = Math.atan2(-dz, dx);
    return NavigationSystem.radToDeg360(rad);
  }

  /**
   * Strict geometrically valid finish-line crossing:
   * Requires segment (prevPos -> currPos) to intersect (finishLineA -> finishLineB)
   * with actual movement vector having positive dot product along finishNormal.
   */
  public hasReachedDestination(): boolean {
    const moveX = this.worldX - this.prevWorldX;
    const moveZ = this.worldZ - this.prevWorldZ;
    const dotForward = moveX * this.finishNormal.x + moveZ * this.finishNormal.z;
    if (dotForward <= 1e-6) return false;

    return this.segmentsIntersect(
      this.prevWorldX,
      this.prevWorldZ,
      this.worldX,
      this.worldZ,
      this.finishLineA.x,
      this.finishLineA.z,
      this.finishLineB.x,
      this.finishLineB.z
    );
  }

  private segmentsIntersect(
    p0x: number,
    p0z: number,
    p1x: number,
    p1z: number,
    q0x: number,
    q0z: number,
    q1x: number,
    q1z: number
  ): boolean {
    const s1x = p1x - p0x;
    const s1z = p1z - p0z;
    const s2x = q1x - q0x;
    const s2z = q1z - q0z;
    const denom = -s2x * s1z + s1x * s2z;
    if (Math.abs(denom) < 1e-6) return false;
    const s = (-s1z * (p0x - q0x) + s1x * (p0z - q0z)) / denom;
    const t = (s2x * (p0z - q0z) - s2z * (p0x - q0x)) / denom;
    return s >= 0 && s <= 1 && t >= 0 && t <= 1;
  }

  public static wrapRadians(rad: number): number {
    const twoPi = Math.PI * 2;
    return ((rad % twoPi) + twoPi) % twoPi;
  }

  public static radToDeg360(rad: number): number {
    const deg = (NavigationSystem.wrapRadians(rad) * 180) / Math.PI;
    return Math.round(deg) % 360;
  }

  public static shortestAngleDiff(from: number, to: number): number {
    const twoPi = Math.PI * 2;
    let diff = ((to - from + Math.PI) % twoPi) - Math.PI;
    if (diff < -Math.PI) diff += twoPi;
    return diff;
  }
}
