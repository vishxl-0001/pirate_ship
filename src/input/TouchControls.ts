import { CameraMode, WeaponSlotHUD, WeaponType } from '../types/game';
import { GameSettings } from '../state/GameState';

export type SailDetent = 'stop' | 'half' | 'full' | 'rev';

export interface TouchControlCallbacks {
  onFirePress: () => void;
  onTargetCycle: () => void;
  onSelectWeapon: (w: WeaponType) => void;
  onBoost: () => void;
  onCycleCamera: () => void;
  onRecenterCamera: () => void;
  onLookDrag: (normDx: number, normDy: number) => void;
  onPinchZoom: (normDelta: number) => void;
  onTapWorld: (clientX: number, clientY: number) => void;
  onSailDetent: (detent: SailDetent) => void;
  onUIFeedback: (kind: 'tick' | 'invalid') => void;
}

export function applyHelmCurve(rawX: number, deadZone: number, exponent: number): number {
  const absX = Math.abs(rawX);
  if (absX <= deadZone) return 0;
  const u = Math.max(0, Math.min(1, (absX - deadZone) / Math.max(0.01, 1 - deadZone)));
  return Math.sign(rawX) * Math.pow(u, exponent);
}

const WEAPON_LABELS: Record<string, string> = {
  cannon: 'Cannons',
  harpoon: 'Harpoon',
  depth_charge: 'Depth Bomb',
  stormfire: 'Stormfire',
  krakenbreaker: 'Krakenbreaker',
};

export class TouchControls {
  public readonly lookSurface: HTMLElement;
  public readonly root: HTMLElement;
  public readonly trayEl: HTMLElement;

  public helmSteer = 0; // -1..1 curved
  public rawHelmX = 0; // -1..1 normalized displacement
  public helmPointerId: number | null = null;
  public sailDetent: SailDetent = 'full';
  public fireHeld = false;
  public activeLookPointers = new Map<number, { x: number; y: number; startX: number; startY: number; dragging: boolean }>();
  private prevPinchDist: number | null = null;

  private helmPad!: HTMLElement;
  private helmKnob!: HTMLElement;
  private fireBtn!: HTMLButtonElement;
  private targetBtn!: HTMLButtonElement;
  private wepBtn!: HTMLButtonElement;
  private boostBtn!: HTMLButtonElement;
  private camBtn!: HTMLButtonElement;
  private recenterBtn!: HTMLButtonElement;
  private sailBtns: Record<SailDetent, HTMLButtonElement>;
  private trayOpen = false;
  private lastTapFeedback = 0;

  constructor(
    container: HTMLElement,
    private getSettings: () => GameSettings,
    private callbacks: TouchControlCallbacks
  ) {
    // 1. Free-ocean look / tap-to-target / pinch-zoom surface
    this.lookSurface = document.createElement('div');
    this.lookSurface.id = 'touch-look-surface';
    container.appendChild(this.lookSurface);

    // 2. Two-thumb controls overlay
    this.root = document.createElement('div');
    this.root.id = 'touch-controls';
    this.root.innerHTML = `
      <div class="tc-cluster tc-left">
        <div class="helm-pad" id="tc-helm-pad" aria-label="Ship Helm">
          <div class="helm-knob" id="tc-helm-knob">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <circle cx="12" cy="12" r="7"/>
              <circle cx="12" cy="12" r="2"/>
              <path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>
            </svg>
          </div>
        </div>
        <div class="sail-lever-group" id="tc-sail-group">
          <button class="sail-detent-btn active" data-sail="full">FULL</button>
          <button class="sail-detent-btn" data-sail="half">HALF</button>
          <button class="sail-detent-btn" data-sail="stop">STOP</button>
          <button class="sail-detent-btn" data-sail="rev">REV</button>
        </div>
      </div>

      <div class="tc-cluster tc-right">
        <button class="touch-action-btn" id="tc-recenter" title="Recenter Camera">
          <span>CTR</span>
        </button>
        <button class="touch-action-btn" id="tc-cam" title="Switch Camera">
          <span id="tc-cam-lbl">STERN</span>
        </button>
        <button class="touch-action-btn" id="tc-boost" title="Full Sail Boost">
          <span>SAIL+</span>
        </button>
        <button class="touch-action-btn" id="tc-wep" title="Select Weapon">
          <span id="tc-wep-lbl">GUN</span>
        </button>
        <button class="touch-action-btn" id="tc-target" title="Lock Target">
          <span>LOCK</span>
        </button>
        <button class="touch-action-btn fire-btn" id="tc-fire" title="Fire Selected Weapon">
          <span>FIRE</span>
        </button>
      </div>
    `;
    container.appendChild(this.root);

    // 3. Weapon selection tray (choosing never fires)
    this.trayEl = document.createElement('div');
    this.trayEl.className = 'touch-weapon-tray';
    container.appendChild(this.trayEl);

    this.helmPad = this.root.querySelector('#tc-helm-pad')!;
    this.helmKnob = this.root.querySelector('#tc-helm-knob')!;
    this.fireBtn = this.root.querySelector('#tc-fire')!;
    this.targetBtn = this.root.querySelector('#tc-target')!;
    this.wepBtn = this.root.querySelector('#tc-wep')!;
    this.boostBtn = this.root.querySelector('#tc-boost')!;
    this.camBtn = this.root.querySelector('#tc-cam')!;
    this.recenterBtn = this.root.querySelector('#tc-recenter')!;

    this.sailBtns = {
      full: this.root.querySelector('[data-sail="full"]')!,
      half: this.root.querySelector('[data-sail="half"]')!,
      stop: this.root.querySelector('[data-sail="stop"]')!,
      rev: this.root.querySelector('[data-sail="rev"]')!,
    };

    this.bindEvents();
  }

  private haptic(ms = 12): void {
    const s = this.getSettings();
    if (s.hapticsEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore blocked vibration
      }
    }
  }

  private bindEvents(): void {
    // --- Left Brass Helm Stick (isolated pointer capture) ---
    const updateHelmFromClientX = (clientX: number) => {
      const rect = this.helmPad.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const maxTravel = Math.max(24, rect.width * 0.38);
      const raw = Math.max(-1, Math.min(1, (clientX - cx) / maxTravel));
      this.rawHelmX = raw;
      const s = this.getSettings();
      this.helmSteer = applyHelmCurve(raw, s.helmDeadZone, s.helmExponent);
      const px = raw * maxTravel;
      this.helmKnob.style.transform = `translate3d(${px.toFixed(1)}px, 0, 0)`;
    };

    this.helmPad.addEventListener('pointerdown', (e) => {
      if (this.helmPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.helmPointerId = e.pointerId;
      try {
        this.helmPad.setPointerCapture(e.pointerId);
      } catch {
        // Ignore in synthetic tests without active pointer
      }
      updateHelmFromClientX(e.clientX);
      this.haptic(8);
    });

    this.helmPad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.helmPointerId) return;
      e.preventDefault();
      updateHelmFromClientX(e.clientX);
    });

    const releaseHelm = (e: PointerEvent) => {
      if (e.pointerId !== this.helmPointerId) return;
      this.helmPointerId = null;
      this.rawHelmX = 0;
      this.helmSteer = 0;
      this.helmKnob.style.transform = 'translate3d(0px, 0, 0)';
    };
    this.helmPad.addEventListener('pointerup', releaseHelm);
    this.helmPad.addEventListener('pointercancel', releaseHelm);
    this.helmPad.addEventListener('lostpointercapture', releaseHelm);

    // --- Sail Detent Buttons ---
    (Object.keys(this.sailBtns) as SailDetent[]).forEach((d) => {
      this.sailBtns[d].addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.setSailDetent(d);
        this.callbacks.onSailDetent(d);
        this.callbacks.onUIFeedback('tick');
        this.haptic(10);
      });
    });

    // --- Action Buttons ---
    this.fireBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        this.fireBtn.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      this.fireHeld = true;
      this.callbacks.onFirePress();
      this.haptic(16);
    });
    const releaseFire = (e: PointerEvent) => {
      if (e.pointerId === undefined || this.fireHeld) {
        this.fireHeld = false;
      }
    };
    this.fireBtn.addEventListener('pointerup', releaseFire);
    this.fireBtn.addEventListener('pointercancel', releaseFire);
    this.fireBtn.addEventListener('lostpointercapture', releaseFire);

    this.targetBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onTargetCycle();
      this.callbacks.onUIFeedback('tick');
      this.haptic(10);
    });

    this.wepBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.trayOpen = !this.trayOpen;
      this.trayEl.classList.toggle('visible', this.trayOpen);
      this.callbacks.onUIFeedback('tick');
    });

    this.boostBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onBoost();
      this.haptic(14);
    });

    this.camBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onCycleCamera();
      this.callbacks.onUIFeedback('tick');
    });

    this.recenterBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onRecenterCamera();
      this.callbacks.onUIFeedback('tick');
    });

    // --- Free-Ocean Look, Tap-to-Target & Two-Finger Pinch ---
    this.lookSurface.addEventListener('pointerdown', (e) => {
      if (e.pointerId === this.helmPointerId) return;
      e.preventDefault();
      try {
        this.lookSurface.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      this.activeLookPointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        dragging: false,
      });
      if (this.activeLookPointers.size === 2) {
        const pts = Array.from(this.activeLookPointers.values());
        this.prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      }
    });

    this.lookSurface.addEventListener('pointermove', (e) => {
      const ptr = this.activeLookPointers.get(e.pointerId);
      if (!ptr) return;
      e.preventDefault();

      const dx = e.clientX - ptr.x;
      const dy = e.clientY - ptr.y;
      ptr.x = e.clientX;
      ptr.y = e.clientY;

      if (this.activeLookPointers.size >= 2) {
        const pts = Array.from(this.activeLookPointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (this.prevPinchDist !== null) {
          const minDim = Math.max(240, Math.min(window.innerWidth, window.innerHeight));
          const normDelta = (this.prevPinchDist - dist) / minDim;
          this.callbacks.onPinchZoom(normDelta);
        }
        this.prevPinchDist = dist;
        ptr.dragging = true;
        return;
      }

      if (!ptr.dragging) {
        if (Math.hypot(e.clientX - ptr.startX, e.clientY - ptr.startY) >= 8) {
          ptr.dragging = true;
        }
      }
      if (ptr.dragging) {
        const vw = Math.max(320, window.innerWidth);
        const vh = Math.max(240, window.innerHeight);
        this.callbacks.onLookDrag(dx / vw, dy / vh);
      }
    });

    const releaseLook = (e: PointerEvent) => {
      const ptr = this.activeLookPointers.get(e.pointerId);
      if (!ptr) return;
      this.activeLookPointers.delete(e.pointerId);

      // Rebase pinch origin cleanly when one finger leaves
      if (this.activeLookPointers.size < 2) {
        this.prevPinchDist = null;
      }
      if (!ptr.dragging && e.type === 'pointerup') {
        const now = performance.now();
        if (now - this.lastTapFeedback > 80) {
          this.lastTapFeedback = now;
          this.callbacks.onTapWorld(e.clientX, e.clientY);
        }
      }
    };
    this.lookSurface.addEventListener('pointerup', releaseLook);
    this.lookSurface.addEventListener('pointercancel', releaseLook);
    this.lookSurface.addEventListener('lostpointercapture', releaseLook);
  }

  public setSailDetent(detent: SailDetent): void {
    this.sailDetent = detent;
    (Object.keys(this.sailBtns) as SailDetent[]).forEach((d) => {
      this.sailBtns[d].classList.toggle('active', d === detent);
    });
  }

  public resetAllHolds(): void {
    this.helmPointerId = null;
    this.rawHelmX = 0;
    this.helmSteer = 0;
    this.helmKnob.style.transform = 'translate3d(0px, 0, 0)';
    this.fireHeld = false;
    this.activeLookPointers.clear();
    this.prevPinchDist = null;
    this.closeTray();
  }

  public closeTray(): void {
    this.trayOpen = false;
    this.trayEl.classList.remove('visible');
  }

  public setVisible(visible: boolean, touchMode: boolean): void {
    this.root.classList.toggle('visible', visible && touchMode);
    if (!visible) {
      this.resetAllHolds();
    }
  }

  public update(weapons: WeaponSlotHUD[], camMode: CameraMode, boostCooldownFrac: number): void {
    const camLabels: Record<CameraMode, string> = { rear: 'STERN', side: 'ABYSS', tactical: 'AERIAL' };
    const camLblEl = this.camBtn.querySelector('#tc-cam-lbl');
    if (camLblEl) camLblEl.textContent = camLabels[camMode];

    const sel = weapons.find((w) => w.selected) || weapons[0];
    if (sel) {
      const wepLbl = this.wepBtn.querySelector('#tc-wep-lbl');
      if (wepLbl) wepLbl.textContent = (WEAPON_LABELS[sel.type] || sel.label).slice(0, 5).toUpperCase();
      this.fireBtn.classList.toggle('disabled', sel.disabled || sel.cooldownFrac > 0);
    }
    this.boostBtn.classList.toggle('disabled', boostCooldownFrac > 0);

    // Update weapon tray rows only when open
    if (this.trayOpen) {
      if (this.trayEl.children.length !== weapons.length) {
        this.trayEl.innerHTML = weapons
          .map(
            (w) => `
            <button class="tray-weapon-row" data-tray-wep="${w.type}">
              <span><strong>${WEAPON_LABELS[w.type] || w.label}</strong></span>
              <span class="tray-meta" style="color:#c5a46d;"></span>
            </button>
          `
          )
          .join('');
        this.trayEl.querySelectorAll('[data-tray-wep]').forEach((btn) => {
          btn.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            const type = btn.getAttribute('data-tray-wep') as WeaponType;
            const info = weapons.find((ww) => ww.type === type);
            if (info?.disabled && info.ammo === 0) {
              this.callbacks.onUIFeedback('invalid');
              return;
            }
            this.callbacks.onSelectWeapon(type);
            this.callbacks.onUIFeedback('tick');
            this.closeTray();
          });
        });
      }
      for (let i = 0; i < weapons.length; i++) {
        const w = weapons[i];
        const row = this.trayEl.children[i] as HTMLElement | undefined;
        if (!row) continue;
        row.classList.toggle('selected', w.selected);
        row.classList.toggle('locked', w.disabled);
        const meta = row.querySelector('.tray-meta');
        if (meta) {
          if (w.ammo === 0) meta.textContent = 'EMPTY';
          else if (w.disabled) meta.textContent = 'LOCKED';
          else if (w.cooldownFrac > 0) meta.textContent = 'RELOAD';
          else meta.textContent = w.ammo !== null ? `x${w.ammo}` : 'READY';
        }
      }
    }
  }
}
