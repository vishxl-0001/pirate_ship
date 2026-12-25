import * as THREE from 'three';
import { CameraMode } from '../types/game';
import { OceanSystem } from '../world/OceanSystem';
import { sampleOceanHeight } from '../world/OceanMath';

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'rear';

  private currentPos = new THREE.Vector3(-34, 14, 5);
  private currentLook = new THREE.Vector3(16, 4.5, 0);
  private desiredPos = new THREE.Vector3();
  private desiredLook = new THREE.Vector3();
  private shakeIntensity = 0;
  private currentFov = 54;

  // Adjustable zoom & orbit offset for Rear/Aerial cameras
  private zoomFactor = 1.0;
  private orbitYaw = 0;
  private orbitPitch = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(54, aspect, 0.5, 1100);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  public adjustZoom(deltaY: number): void {
    this.zoomFactor = THREE.MathUtils.clamp(this.zoomFactor + deltaY * 0.0008, 0.65, 1.75);
  }

  public adjustOrbit(dx: number, dy: number): void {
    this.orbitYaw = THREE.MathUtils.clamp(this.orbitYaw - dx * 0.004, -1.2, 1.2);
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.003, -0.25, 0.45);
  }

  public setMode(mode: CameraMode, ocean: OceanSystem, fleetCenterZ: number): void {
    this.mode = mode;
    if (mode === 'side') {
      ocean.setCutaway(true, fleetCenterZ + 18);
    } else {
      ocean.setCutaway(false, 9999);
    }
  }

  public cycleMode(ocean: OceanSystem, fleetCenterZ: number): CameraMode {
    const order: CameraMode[] = ['rear', 'side', 'tactical'];
    const next = order[(order.indexOf(this.mode) + 1) % order.length];
    this.setMode(next, ocean, fleetCenterZ);
    return next;
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(2.5, this.shakeIntensity + amount);
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public updateMenuShowcase(
    time: number,
    dt: number,
    flagshipPos: THREE.Vector3,
    ocean: OceanSystem
  ): void {
    ocean.setCutaway(false, 9999);
    const angle = 2.45 + Math.sin(time * 0.14) * 0.25;
    this.desiredPos.set(
      flagshipPos.x + Math.cos(angle) * 30,
      9.5 + Math.sin(time * 0.3) * 1.2,
      flagshipPos.z + Math.sin(angle) * 30
    );
    this.desiredLook.set(flagshipPos.x + 2, 5.5, flagshipPos.z - 2);
    const smooth = 1 - Math.exp(-dt * 2.5);
    this.currentPos.lerp(this.desiredPos, smooth);
    this.currentLook.lerp(this.desiredLook, smooth);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  public updateShipyardOrbit(
    dt: number,
    flagshipPos: THREE.Vector3,
    ocean: OceanSystem
  ): void {
    ocean.setCutaway(false, 9999);
    const angle = 0.8 + this.orbitYaw * 2.5;
    const dist = 26 * this.zoomFactor;
    this.desiredPos.set(
      flagshipPos.x + Math.cos(angle) * dist,
      9.0 + this.orbitPitch * 16,
      flagshipPos.z + Math.sin(angle) * dist
    );
    this.desiredLook.set(flagshipPos.x, 4.5, flagshipPos.z);
    const smooth = 1 - Math.exp(-dt * 5.0);
    this.currentPos.lerp(this.desiredPos, smooth);
    this.currentLook.lerp(this.desiredLook, smooth);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  public update(
    time: number,
    dt: number,
    flagshipPos: THREE.Vector3,
    flagshipHeading: number,
    fleetCenter: THREE.Vector3,
    ampScale: number,
    boostActive: boolean,
    ocean: OceanSystem
  ): void {
    const dirX = Math.cos(flagshipHeading + this.orbitYaw);
    const dirZ = -Math.sin(flagshipHeading + this.orbitYaw);

    const waveBob = sampleOceanHeight(flagshipPos.x, flagshipPos.z, time, ampScale) * 0.25;
    let targetFov = 54;

    if (this.mode === 'rear') {
      // Camera 1: Match 01-stern.png framing (stern low near center, masthead & both escorts visible, wake foreground)
      const dist = 29 * this.zoomFactor;
      const height = (11.2 + this.orbitPitch * 18) * this.zoomFactor;
      this.desiredPos.set(
        flagshipPos.x - dirX * dist,
        height + waveBob * 0.5,
        flagshipPos.z - dirZ * dist
      );
      this.desiredLook.set(
        flagshipPos.x + Math.cos(flagshipHeading) * 22,
        6.8 + waveBob * 0.2,
        flagshipPos.z - Math.sin(flagshipHeading) * 22
      );
      targetFov = boostActive ? 62 : 56;
      ocean.setCutawayPlane(false, 0, 9999, 0, 1);
    } else if (this.mode === 'side') {
      // Camera 2: Side-View Ocean Cross-Section aligned perpendicular to fleet heading
      const fwdX = Math.cos(flagshipHeading);
      const fwdZ = -Math.sin(flagshipHeading);
      const sideNormX = -fwdZ; // Starboard outward normal
      const sideNormZ = fwdX;
      const camDist = 64 * this.zoomFactor;
      this.desiredPos.set(
        fleetCenter.x + fwdX * 3 + sideNormX * camDist,
        -5.8,
        fleetCenter.z + fwdZ * 3 + sideNormZ * camDist
      );
      this.desiredLook.set(
        fleetCenter.x + fwdX * 5,
        -6.5,
        fleetCenter.z + fwdZ * 5
      );
      targetFov = 50;
      ocean.setCutawayPlane(
        true,
        fleetCenter.x + sideNormX * 18,
        fleetCenter.z + sideNormZ * 18,
        sideNormX,
        sideNormZ
      );
    } else {
      // Camera 3: Cinematic Aerial Drone View oriented with fleet heading
      const fwdX = Math.cos(flagshipHeading);
      const fwdZ = -Math.sin(flagshipHeading);
      const sideX = -fwdZ;
      const sideZ = fwdX;
      const dist = this.zoomFactor;
      this.desiredPos.set(
        fleetCenter.x - fwdX * 24 * dist + sideX * 26 * dist,
        46 * dist,
        fleetCenter.z - fwdZ * 24 * dist + sideZ * 26 * dist
      );
      this.desiredLook.set(
        fleetCenter.x + fwdX * 12,
        0,
        fleetCenter.z + fwdZ * 12
      );
      targetFov = 50;
      ocean.setCutawayPlane(false, 0, 9999, 0, 1);
    }

    const smooth = 1 - Math.exp(-dt * 4.2);
    this.currentPos.lerp(this.desiredPos, smooth);
    this.currentLook.lerp(this.desiredLook, smooth);

    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 5);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
    const sx = (Math.random() - 0.5) * this.shakeIntensity;
    const sy = (Math.random() - 0.5) * this.shakeIntensity;

    this.camera.position.set(this.currentPos.x + sx, this.currentPos.y + sy, this.currentPos.z);
    this.camera.lookAt(this.currentLook);
  }
}
