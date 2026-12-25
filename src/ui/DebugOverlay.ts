/// <reference types="vite/client" />
import * as THREE from 'three';

export interface DebugTelemetry {
  fps: number;
  frameTimeMs: number;
  worldX: number;
  worldZ: number;
  headingDeg: number;
  speed: number;
  destX: number;
  destZ: number;
  remainingDist: number;
  totalTraveled: number;
  activeObjects: number;
  drawCalls: number;
  triangles: number;
}

/**
 * Development-only diagnostic overlay (disabled in production builds).
 * Toggle visibility in dev with F3.
 */
export class DebugOverlay {
  private el: HTMLElement | null = null;
  private visible = false;

  constructor(container: HTMLElement) {
    if (!import.meta.env.DEV) return;
    this.el = document.createElement('div');
    this.el.id = 'dev-debug-overlay';
    this.el.style.cssText = `
      position: fixed; top: 120px; left: 18px; z-index: 50;
      display: none; pointer-events: none;
      background: rgba(8, 16, 22, 0.86); border: 1px solid rgba(197,164,109,0.5);
      color: #cfe8d5; font-family: monospace; font-size: 11px; line-height: 1.45;
      padding: 8px 12px; border-radius: 3px; white-space: pre;
    `;
    container.appendChild(this.el);

    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') {
        e.preventDefault();
        this.toggle();
      }
    });
  }

  public toggle(): void {
    if (!this.el) return;
    this.visible = !this.visible;
    this.el.style.display = this.visible ? 'block' : 'none';
  }

  public update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, data: Omit<DebugTelemetry, 'activeObjects' | 'drawCalls' | 'triangles'>): void {
    if (!this.el || !this.visible) return;
    const info = renderer.info;
    this.el.textContent = [
      `[DEV DIAGNOSTICS - F3]`,
      `FPS: ${data.fps.toFixed(1)} (${data.frameTimeMs.toFixed(1)} ms)`,
      `Pos: (${data.worldX.toFixed(1)}, ${data.worldZ.toFixed(1)})`,
      `Heading: ${data.headingDeg}° | Speed: ${data.speed.toFixed(2)} m/s`,
      `Dest: (${data.destX.toFixed(1)}, ${data.destZ.toFixed(1)})`,
      `Remaining: ${data.remainingDist.toFixed(1)} m | Traveled: ${data.totalTraveled.toFixed(1)} m`,
      `Scene Objects: ${scene.children.length}`,
      `Draw Calls: ${info.render.calls} | Triangles: ${info.render.triangles}`,
    ].join('\n');
  }
}
