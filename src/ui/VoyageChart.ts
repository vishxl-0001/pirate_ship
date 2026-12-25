import { Vec2 } from '../types/game';
import { ReefCollider } from '../missions/DrownedBellMission';

export interface VoyageChartState {
  levelName: string;
  worldX: number;
  worldZ: number;
  compassHeadingDeg: number;
  compassBearingDeg: number;
  remainingDistance: number;
  finishLineA: Vec2;
  finishLineB: Vec2;
  destinationPos: Vec2;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  customPin: Vec2 | null;
  escorts: Vec2[];
  treasures: Array<{ x: number; z: number; color: string }>;
  threats: Array<{ x: number; z: number; isBoss: boolean }>;
  colliders: ReefCollider[];
  bossRequiredRemaining: boolean;
}

/**
 * Interactive North-Up Voyage Chart opened from the Heading-Up Minimap Orb.
 * Supports pan, two-finger pinch/wheel zoom, recenter, and tap-to-place custom cyan pin.
 */
export class VoyageChart {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private statusEl: HTMLElement;
  private visible = false;

  private panX = 0;
  private panZ = 0;
  private zoom = 1.0;
  private lastState: VoyageChartState | null = null;
  private activePointers = new Map<number, { x: number; y: number; startX: number; startY: number; moved: boolean }>();
  private prevPinchDist: number | null = null;

  constructor(
    container: HTMLElement,
    private onClose: () => void,
    private onSetPin: (x: number, z: number) => void,
    private onClearPin: () => void
  ) {
    this.root = document.createElement('div');
    this.root.className = 'voyage-chart-sheet';
    this.root.innerHTML = `
      <div class="vc-header">
        <div>
          <div style="font-size:10px; letter-spacing:0.2em; color:#c5a46d; text-transform:uppercase;">NORTH-UP VOYAGE CHART</div>
          <div id="vc-title" style="font-family:var(--font-display); font-size:18px; color:#f2e8d5;">CHARTED WATERS</div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="nautical-btn" id="vc-recenter" style="padding:8px 12px; font-size:11px;">Recenter</button>
          <button class="nautical-btn" id="vc-clear-pin" style="padding:8px 12px; font-size:11px;">Clear Pin</button>
          <button class="nautical-btn primary" id="vc-close" style="padding:8px 14px; font-size:11px;">Resume</button>
        </div>
      </div>
      <div class="vc-canvas-wrap">
        <canvas class="vc-canvas" id="vc-canvas"></canvas>
      </div>
      <div class="vc-footer">
        <span id="vc-status">Tap open water to drop a cyan waypoint pin. Drag to pan, pinch/scroll to zoom.</span>
        <span>N 000° &bull; E 090° &bull; S 180° &bull; W 270°</span>
      </div>
    `;
    container.appendChild(this.root);

    this.canvas = this.root.querySelector('#vc-canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    this.statusEl = this.root.querySelector('#vc-status')!;

    this.root.querySelector('#vc-close')!.addEventListener('click', () => this.close());
    this.root.querySelector('#vc-recenter')!.addEventListener('click', () => {
      if (this.lastState) {
        this.panX = this.lastState.worldX;
        this.panZ = this.lastState.worldZ;
        this.zoom = 1.0;
        this.draw();
      }
    });
    this.root.querySelector('#vc-clear-pin')!.addEventListener('click', () => {
      this.onClearPin();
      if (this.lastState) {
        this.lastState.customPin = null;
        this.draw();
      }
    });

    this.bindCanvasEvents();
  }

  public isOpen(): boolean {
    return this.visible;
  }

  public open(state: VoyageChartState): void {
    this.lastState = state;
    this.panX = (state.worldX + state.destinationPos.x) * 0.5;
    this.panZ = (state.worldZ + state.destinationPos.z) * 0.5;
    this.zoom = 1.0;
    this.visible = true;
    this.root.classList.add('visible');
    const titleEl = this.root.querySelector('#vc-title');
    if (titleEl) titleEl.textContent = state.levelName.toUpperCase();
    this.draw();
  }

  public close(): void {
    if (!this.visible) return;
    this.visible = false;
    this.activePointers.clear();
    this.prevPinchDist = null;
    this.root.classList.remove('visible');
    this.onClose();
  }

  private getScalePxPerMeter(): number {
    if (!this.lastState) return 0.5;
    const spanX = Math.max(400, this.lastState.bounds.maxX - this.lastState.bounds.minX);
    const spanZ = Math.max(400, this.lastState.bounds.maxZ - this.lastState.bounds.minZ);
    const base = Math.min(this.canvas.width / spanX, this.canvas.height / spanZ) * 1.15;
    return base * this.zoom;
  }

  private screenToWorld(clientX: number, clientY: number): { x: number; z: number } {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / Math.max(1, rect.width);
    const cx = (clientX - rect.left) * dpr;
    const cy = (clientY - rect.top) * dpr;
    const s = this.getScalePxPerMeter();
    return {
      x: this.panX + (cx - this.canvas.width * 0.5) / s,
      z: this.panZ + (cy - this.canvas.height * 0.5) / s,
    };
  }

  private worldToScreen(wx: number, wz: number): { x: number; y: number } {
    const s = this.getScalePxPerMeter();
    return {
      x: this.canvas.width * 0.5 + (wx - this.panX) * s,
      y: this.canvas.height * 0.5 + (wz - this.panZ) * s,
    };
  }

  private bindCanvasEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      this.activePointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      });
      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        this.prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const ptr = this.activePointers.get(e.pointerId);
      if (!ptr) return;
      e.preventDefault();
      const dx = e.clientX - ptr.x;
      const dy = e.clientY - ptr.y;
      ptr.x = e.clientX;
      ptr.y = e.clientY;

      if (this.activePointers.size >= 2) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (this.prevPinchDist !== null && this.prevPinchDist > 1) {
          this.zoom = Math.max(0.5, Math.min(3.5, this.zoom * (dist / this.prevPinchDist)));
        }
        this.prevPinchDist = dist;
        for (const p of this.activePointers.values()) p.moved = true;
        this.draw();
        return;
      }

      if (Math.hypot(e.clientX - ptr.startX, e.clientY - ptr.startY) >= 8) {
        ptr.moved = true;
      }
      if (ptr.moved) {
        const rect = this.canvas.getBoundingClientRect();
        const dpr = this.canvas.width / Math.max(1, rect.width);
        const s = this.getScalePxPerMeter();
        this.panX -= (dx * dpr) / s;
        this.panZ -= (dy * dpr) / s;
        this.draw();
      }
    });

    const up = (e: PointerEvent) => {
      const ptr = this.activePointers.get(e.pointerId);
      if (!ptr) return;
      const wasPinch = this.activePointers.size >= 2 || this.prevPinchDist !== null;
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.prevPinchDist = null;
      }
      if (!ptr.moved && !wasPinch && e.type === 'pointerup' && this.lastState) {
        const w = this.screenToWorld(e.clientX, e.clientY);
        const b = this.lastState.bounds;
        const outOfChart = w.x < b.minX || w.x > b.maxX || w.z < b.minZ || w.z > b.maxZ;
        const onReef = this.lastState.colliders.some((c) => Math.hypot(w.x - c.x, w.z - c.z) < c.radius + 7);
        if (outOfChart || onReef) {
          this.statusEl.textContent = 'Invalid waypoint: reef or uncharted waters.';
          return;
        }
        this.lastState.customPin = w;
        this.onSetPin(w.x, w.z);
        this.statusEl.textContent = `Cyan waypoint pinned at (${Math.round(w.x)}, ${Math.round(w.z)}).`;
        this.draw();
      }
    };
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom = Math.max(0.5, Math.min(3.5, this.zoom * (e.deltaY > 0 ? 0.9 : 1.1)));
        this.draw();
      },
      { passive: false }
    );
  }

  public draw(): void {
    if (!this.visible || !this.lastState) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width));
    const h = Math.max(220, Math.round(rect.height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const ctx = this.ctx;
    const st = this.lastState;
    ctx.clearRect(0, 0, w, h);

    // Chart grid
    ctx.strokeStyle = 'rgba(197, 164, 109, 0.12)';
    ctx.lineWidth = 1;
    for (let gx = Math.floor(st.bounds.minX / 100) * 100; gx <= st.bounds.maxX; gx += 100) {
      const p = this.worldToScreen(gx, 0);
      ctx.beginPath();
      ctx.moveTo(p.x, 0);
      ctx.lineTo(p.x, h);
      ctx.stroke();
    }
    for (let gz = Math.floor(st.bounds.minZ / 100) * 100; gz <= st.bounds.maxZ; gz += 100) {
      const p = this.worldToScreen(0, gz);
      ctx.beginPath();
      ctx.moveTo(0, p.y);
      ctx.lineTo(w, p.y);
      ctx.stroke();
    }

    // Reef colliders
    const scale = this.getScalePxPerMeter();
    for (const c of st.colliders) {
      const p = this.worldToScreen(c.x, c.z);
      ctx.fillStyle = 'rgba(56, 46, 38, 0.85)';
      ctx.strokeStyle = '#c5a46d';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(5, c.radius * scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Finish line & twin buoys
    const pA = this.worldToScreen(st.finishLineA.x, st.finishLineA.z);
    const pB = this.worldToScreen(st.finishLineB.x, st.finishLineB.z);
    ctx.strokeStyle = st.bossRequiredRemaining ? '#d15c46' : '#c5a46d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.stroke();
    for (const pt of [pA, pB]) {
      ctx.fillStyle = '#c5a46d';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Revealed treasures
    for (const t of st.treasures) {
      const pt = this.worldToScreen(t.x, t.z);
      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Live threats (coral silhouette)
    for (const th of st.threats) {
      const pt = this.worldToScreen(th.x, th.z);
      ctx.fillStyle = th.isBoss ? '#ff6450' : '#e07b67';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, th.isBoss ? 7 : 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Custom cyan pin
    if (st.customPin) {
      const pin = this.worldToScreen(st.customPin.x, st.customPin.z);
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#5eead4';
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Escorts (teal)
    for (const es of st.escorts) {
      const pe = this.worldToScreen(es.x, es.z);
      ctx.fillStyle = '#47b58c';
      ctx.beginPath();
      ctx.arc(pe.x, pe.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Flagship (ivory bow oriented by compassHeadingDeg where 0=North=-Y on canvas)
    const pf = this.worldToScreen(st.worldX, st.worldZ);
    ctx.save();
    ctx.translate(pf.x, pf.y);
    ctx.rotate((st.compassHeadingDeg * Math.PI) / 180);
    ctx.fillStyle = '#f2e8d5';
    ctx.strokeStyle = '#08151d';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
