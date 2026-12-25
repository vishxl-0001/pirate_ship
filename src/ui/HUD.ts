import { CameraMode, GameHUDState, WeaponType } from '../types/game';

export interface HUDCallbacks {
  onSelectCamera: (mode: CameraMode) => void;
  onSelectWeapon: (weapon: WeaponType) => void;
  onTogglePause: () => void;
  onOpenChart?: () => void;
}

const WEAPON_SVGS: Record<string, string> = {
  cannon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#f2e8d5" stroke-width="1.6"><path d="M4 13h11l4-3v5l-4-1H4z" fill="#c5a46d" opacity="0.85"/><circle cx="7" cy="17" r="2.5"/></svg>`,
  harpoon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#f2e8d5" stroke-width="1.7"><path d="M4 20L19 5M19 5l-5 1M19 5l-1 5" stroke="#7ef2ff"/></svg>`,
  depth_charge: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#f2e8d5" stroke-width="1.6"><rect x="7" y="5" width="10" height="14" rx="2" fill="#6e3f28"/><path d="M7 9h10M7 15h10" stroke="#c5a46d"/></svg>`,
  stormfire: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#f2e8d5" stroke-width="1.6"><path d="M5 19l9-9 4-5-5 4-9 9z" fill="#c5a46d"/><circle cx="6" cy="18" r="2" fill="#ff7b29" stroke="none"/></svg>`,
  krakenbreaker: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#7ef2ff" stroke-width="1.6"><polygon points="12,3 19,12 12,21 5,12" fill="rgba(66,155,120,0.45)"/></svg>`,
};

export class HUD {
  private root: HTMLElement;
  private fleetEl!: HTMLElement;
  private titleEl!: HTMLElement;
  private fillEl!: HTMLElement;
  private markerEl!: HTMLElement;
  private distEl!: HTMLElement;
  private weatherEl!: HTMLElement;
  private radarEl!: HTMLElement;
  private weaponsEl!: HTMLElement;
  private speedEl!: HTMLElement;
  private windEl!: HTMLElement;
  private boostBarEl!: HTMLElement;
  private reticleEl!: HTMLElement;
  private compassCanvas!: HTMLCanvasElement;
  private compassCtx!: CanvasRenderingContext2D;
  private navInstrEl!: HTMLElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private destMarkerEl!: HTMLElement;
  private escortsExpanded = false;
  private lastInstrTime = 0;
  private lastInstrText = 'STRAIGHT AHEAD';
  private camBtns: Record<CameraMode, HTMLButtonElement>;

  constructor(container: HTMLElement, private callbacks: HUDCallbacks) {
    this.root = document.createElement('div');
    this.root.id = 'hud';

    this.root.innerHTML = `
      <div class="hud-top-left hud-interactive" id="hud-top-left">
        <div id="hud-fleet" style="display:flex; flex-direction:column; gap:5px;"></div>
        <div id="hud-cargo" style="margin-top:2px; padding-top:4px; border-top:1px solid rgba(197,164,109,0.22); display:flex; gap:10px; font-size:11px;">
          <span style="color:#c5a46d;">Cargo: <strong id="hud-c-gold">0</strong>G</span>
          <span style="color:#429b78;"><strong id="hud-c-em">0</strong>E</span>
          <span style="color:#9c78c4;"><strong id="hud-c-rel">0</strong>R</span>
        </div>
      </div>
      <div id="hud-toast" style="position:fixed; top:135px; right:22px; z-index:18; pointer-events:none; display:flex; flex-direction:column; gap:6px; align-items:flex-end;"></div>

      <div class="hud-top-center">
        <div class="compass-ribbon-wrap">
          <canvas class="compass-canvas" id="hud-compass-canvas" width="290" height="26"></canvas>
          <div class="nav-instruction" id="hud-nav-instr">STRAIGHT AHEAD</div>
        </div>
        <div class="voyage-title" id="hud-title">LEVEL 01 — SHATTERED SHOALS</div>
        <div class="voyage-track">
          <div class="voyage-fill" id="hud-fill"></div>
          <div class="voyage-marker" id="hud-marker"></div>
        </div>
        <div class="voyage-dist" id="hud-dist">0.00 km / 1.00 km</div>
      </div>

      <div class="hud-top-right hud-interactive">
        <div class="weather-badge" id="hud-weather">OVERCAST SWELL</div>
        <button class="cam-icon-btn active" data-cam="rear" title="Stern View [1]">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 17h16M6 17l2-7h8l2 7M12 4v6"/></svg>
        </button>
        <button class="cam-icon-btn" data-cam="side" title="Abyss Cross-Section View [2]">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 10q5-3 10 0t10 0"/><path d="M4 16q4 2 8 0t8 0" opacity="0.6"/><circle cx="12" cy="17" r="2"/></svg>
        </button>
        <button class="cam-icon-btn" data-cam="tactical" title="Tactical Aerial View [3]">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/></svg>
        </button>
        <button class="minimap-orb-btn" id="hud-minimap-orb" title="Open Full Voyage Chart">
          <canvas id="hud-minimap-canvas" width="132" height="132"></canvas>
          <span class="minimap-orb-tag">CHART</span>
        </button>
        <button class="pause-icon-btn" id="hud-pause" title="Pause & Settings [Esc]">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>
        </button>
      </div>

      <div class="dest-edge-marker" id="hud-dest-marker"></div>

      <div class="hud-bottom-left">
        <div class="radar-ring" id="hud-radar" title="Abyssal Threat Radar (Tab to Lock)"></div>
      </div>

      <div class="hud-bottom-center" id="hud-weapons"></div>

      <div class="hud-bottom-right">
        <div style="display:flex; justify-content:space-between; font-size:11px;">
          <span style="color:#c5a46d;">HEADING / BRG</span>
          <span id="hud-heading" style="font-weight:600;">000° / 000°</span>
        </div>
        <div style="display:flex; justify-content:space-between; font-size:11px;">
          <span style="color:#c5a46d;">SPEED</span>
          <span id="hud-speed" style="font-weight:600;">14.2 kts</span>
        </div>
        <div style="display:flex; justify-content:space-between; font-size:11px;">
          <span style="color:#c5a46d;">WIND</span>
          <span id="hud-wind" style="font-weight:600;">WSW</span>
        </div>
        <div style="margin-top:3px;">
          <div style="display:flex; justify-content:space-between; font-size:10px; color:rgba(242,232,213,0.75); margin-bottom:2px;">
            <span>FULL SAIL [SHIFT]</span>
          </div>
          <div class="ship-hp-track" style="width:100%; height:5px;">
            <div class="ship-hp-fill" id="hud-boost-bar" style="width:100%; background:#c5a46d;"></div>
          </div>
        </div>
      </div>

      <div class="target-reticle" id="hud-reticle"></div>
    `;

    container.appendChild(this.root);

    this.fleetEl = this.root.querySelector('#hud-fleet')!;
    this.titleEl = this.root.querySelector('#hud-title')!;
    this.fillEl = this.root.querySelector('#hud-fill')!;
    this.markerEl = this.root.querySelector('#hud-marker')!;
    this.distEl = this.root.querySelector('#hud-dist')!;
    this.weatherEl = this.root.querySelector('#hud-weather')!;
    this.radarEl = this.root.querySelector('#hud-radar')!;
    this.weaponsEl = this.root.querySelector('#hud-weapons')!;
    this.speedEl = this.root.querySelector('#hud-speed')!;
    this.windEl = this.root.querySelector('#hud-wind')!;
    this.boostBarEl = this.root.querySelector('#hud-boost-bar')!;
    this.reticleEl = this.root.querySelector('#hud-reticle')!;
    this.compassCanvas = this.root.querySelector('#hud-compass-canvas')!;
    this.compassCtx = this.compassCanvas.getContext('2d')!;
    this.navInstrEl = this.root.querySelector('#hud-nav-instr')!;
    this.minimapCanvas = this.root.querySelector('#hud-minimap-canvas')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.destMarkerEl = this.root.querySelector('#hud-dest-marker')!;

    this.root.querySelector('#hud-top-left')!.addEventListener('click', () => {
      this.escortsExpanded = !this.escortsExpanded;
    });
    this.root.querySelector('#hud-minimap-orb')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onOpenChart?.();
    });

    this.camBtns = {
      rear: this.root.querySelector('[data-cam="rear"]')!,
      side: this.root.querySelector('[data-cam="side"]')!,
      tactical: this.root.querySelector('[data-cam="tactical"]')!,
    };

    (Object.keys(this.camBtns) as CameraMode[]).forEach((m) => {
      this.camBtns[m].addEventListener('click', () => this.callbacks.onSelectCamera(m));
    });
    this.root.querySelector('#hud-pause')!.addEventListener('click', () => this.callbacks.onTogglePause());
  }

  public setVisible(visible: boolean, scale = 1.0, highContrast = false, mirrored = false): void {
    this.root.classList.toggle('visible', visible);
    this.root.classList.toggle('hud-mirrored', mirrored);
    this.root.style.fontSize = `${Math.round(scale * 100)}%`;
    this.root.style.filter = highContrast ? 'contrast(1.15)' : 'none';
  }

  public showPickupToast(text: string, color = '#c5a46d'): void {
    const host = this.root.querySelector('#hud-toast');
    if (!host) return;
    const el = document.createElement('div');
    el.style.cssText = `
      background: rgba(8,21,29,0.88); border: 1px solid ${color};
      color: ${color}; font-family: var(--font-display); font-size: 11px;
      letter-spacing: 0.1em; padding: 5px 12px; border-radius: 3px;
      animation: panelEnter 200ms ease;
    `;
    el.textContent = text;
    host.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  public update(state: GameHUDState): void {
    // Fleet status (compact on small touch viewports, expandable on tap)
    const isTouchUI = document.body.classList.contains('touch-ui');
    this.fleetEl.innerHTML = state.fleet
      .filter((s) => s.isFlagship || !isTouchUI || this.escortsExpanded)
      .map((s) => {
        const pct = Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100));
        const statusTag = s.sunk ? 'SUNK' : s.captured ? 'DRAGGED' : pct < 40 ? 'CRIT' : '';
        return `
          <div class="ship-row">
            <svg width="16" height="14" viewBox="0 0 24 20" fill="${s.isFlagship ? '#c5a46d' : '#47b58c'}">
              <path d="M2 14h20l-3 4H5l-3-4zM11 2v11h2V2h-2zM7 6l4 2v4H7V6z"/>
            </svg>
            <span class="ship-name">${s.name}</span>
            <div class="ship-hp-track">
              <div class="ship-hp-fill ${pct < 40 ? 'critical' : ''}" style="width:${s.sunk ? 0 : pct}%"></div>
            </div>
            ${statusTag ? `<span style="font-size:9px; color:#e07a7c; font-weight:700;">${statusTag}</span>` : ''}
          </div>
        `;
      })
      .join('');

    this.drawCompassRibbon(state);
    this.drawHeadingUpMinimap(state);

    // Projected World Destination Marker & Edge Arrow
    if (state.projectedDest) {
      const pd = state.projectedDest;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 44;
      const sx = Math.max(margin, Math.min(vw - margin, pd.screenX * vw));
      const sy = Math.max(margin + 46, Math.min(vh - margin - 46, pd.screenY * vh));
      const onScreen = pd.inFront && pd.screenX >= 0.04 && pd.screenX <= 0.96 && pd.screenY >= 0.08 && pd.screenY <= 0.92;
      this.destMarkerEl.classList.add('visible');
      this.destMarkerEl.style.left = `${sx}px`;
      this.destMarkerEl.style.top = `${sy}px`;
      const arrow = onScreen ? '◆' : pd.screenX < 0.5 ? '◀' : '▶';
      this.destMarkerEl.textContent = `${arrow} ${Math.round(pd.distanceMeters)} m`;
    } else {
      this.destMarkerEl.classList.remove('visible');
    }

    // Voyage progress (Remaining Objective Distance vs Total Traveled)
    this.titleEl.textContent = `LEVEL ${String(state.levelId).padStart(2, '0')} — ${state.levelName.toUpperCase()}`;
    const totalReq = Math.max(1, state.requiredDistanceMeters);
    const prog = Math.max(0, Math.min(100, ((totalReq - state.remainingObjectiveDistance) / totalReq) * 100));
    this.fillEl.style.width = `${prog}%`;
    this.markerEl.style.left = `${prog}%`;
    const bossTag = state.bossRequiredRemaining ? ' • BOSS ACTIVE' : '';
    this.distEl.textContent = `${Math.round(state.remainingObjectiveDistance)} m to Dest • Traveled ${(
      state.totalDistanceTraveled / 1000
    ).toFixed(2)} km${bossTag}`;

    // Weather & Camera
    this.weatherEl.textContent = state.weatherLabel;
    this.weatherEl.className = state.weatherWarning ? 'weather-badge warning' : 'weather-badge';
    (Object.keys(this.camBtns) as CameraMode[]).forEach((m) => {
      this.camBtns[m].classList.toggle('active', m === state.cameraMode);
    });

    // Nautical Navigation Minimap (Player, Escorts, Destination Beacon, Enemies)
    const range = 110;
    const escortsHtml = state.escortPositions
      .map((ep) => {
        const ex = 58 + Math.max(-1, Math.min(1, (ep.x - state.worldX) / range)) * 46;
        const ey = 58 + Math.max(-1, Math.min(1, (ep.z - state.worldZ) / range)) * 46;
        return `<div style="position:absolute; left:${ex}px; top:${ey}px; width:5px; height:5px; border-radius:50%; background:#9eb3bd; transform:translate(-50%,-50%);"></div>`;
      })
      .join('');

    // Destination marker clamped to minimap edge if beyond range
    const ddx = state.destinationX - state.worldX;
    const ddz = state.destinationZ - state.worldZ;
    const dLen = Math.max(0.001, Math.hypot(ddx, ddz));
    const scaleD = Math.min(1, dLen / range);
    const destPx = 58 + (ddx / dLen) * scaleD * 48;
    const destPy = 58 + (ddz / dLen) * scaleD * 48;
    const destHtml = `<div title="Destination" style="position:absolute; left:${destPx}px; top:${destPy}px; width:8px; height:8px; background:#c5a46d; border:1px solid #fff4df; transform:translate(-50%,-50%) rotate(45deg); box-shadow:0 0 8px #c5a46d;"></div>`;

    const blipsHtml = state.radarBlips
      .map((b) => {
        const nx = Math.max(-1, Math.min(1, b.dx / range));
        const nz = Math.max(-1, Math.min(1, b.dz / range));
        const px = 58 + nx * 46;
        const py = 58 + nz * 46;
        const danger = b.state === 'telegraphing' || b.state === 'attacking';
        const col = b.isTarget ? '#c5a46d' : danger ? '#a83e40' : '#429b78';
        return `<div style="position:absolute; left:${px}px; top:${py}px; width:${b.isTarget ? 9 : 6}px; height:${
          b.isTarget ? 9 : 6
        }px; border-radius:50%; background:${col}; transform:translate(-50%,-50%); box-shadow:0 0 6px ${col};"></div>`;
      })
      .join('');
    const cgEl = this.root.querySelector('#hud-c-gold');
    const ceEl = this.root.querySelector('#hud-c-em');
    const crEl = this.root.querySelector('#hud-c-rel');
    if (cgEl) cgEl.textContent = String(state.cargoGold);
    if (ceEl) ceEl.textContent = String(state.cargoEmeralds);
    if (crEl) crEl.textContent = String(state.cargoRelics);

    // Treasure blips on minimap
    const treasuresHtml = state.treasureBlips
      .map((tb) => {
        const tx = 58 + Math.max(-1, Math.min(1, (tb.x - state.worldX) / range)) * 46;
        const ty = 58 + Math.max(-1, Math.min(1, (tb.z - state.worldZ) / range)) * 46;
        return `<div style="position:absolute; left:${tx}px; top:${ty}px; width:4px; height:4px; background:${tb.color}; transform:translate(-50%,-50%); opacity:0.85;"></div>`;
      })
      .join('');

    this.radarEl.innerHTML = `
      <div style="position:absolute; inset:14px; border-radius:50%; border:1px solid rgba(197,164,109,0.2);"></div>
      <div style="position:absolute; left:57px; top:52px; width:4px; height:12px; background:#f2e8d5; transform:rotate(${
        -state.flagshipHeading * (180 / Math.PI) + 90
      }deg);"></div>
      ${destHtml}
      ${treasuresHtml}
      ${escortsHtml}
      ${blipsHtml}
    `;

    // Weapon Quick-Access Bar (reuse DOM nodes & handlers instead of rebuilding innerHTML every tick)
    if (this.weaponsEl.children.length !== state.weapons.length) {
      this.weaponsEl.innerHTML = state.weapons
        .map(
          (w) => `
          <div class="weapon-card" data-wep="${w.type}">
            <div class="weapon-cd-fill" style="height:0%"></div>
            <span class="weapon-key-badge">${w.key}</span>
            ${w.ammo !== null ? `<span class="weapon-ammo-badge">${w.ammo}</span>` : ''}
            <div style="position:relative; z-index:2;">${WEAPON_SVGS[w.type] || ''}</div>
            <span class="weapon-label">${w.label}</span>
          </div>
        `
        )
        .join('');
      this.weaponsEl.querySelectorAll('[data-wep]').forEach((card) => {
        card.addEventListener('click', () => {
          this.callbacks.onSelectWeapon(card.getAttribute('data-wep') as WeaponType);
        });
      });
    }

    for (let i = 0; i < state.weapons.length; i++) {
      const w = state.weapons[i];
      const card = this.weaponsEl.children[i] as HTMLElement | undefined;
      if (!card) continue;
      card.classList.toggle('selected', w.selected);
      card.classList.toggle('disabled', w.disabled);
      const fill = card.querySelector('.weapon-cd-fill') as HTMLElement | null;
      if (fill) {
        fill.style.height = `${Math.round(Math.max(0, Math.min(1, w.cooldownFrac)) * 100)}%`;
      }
      const ammoEl = card.querySelector('.weapon-ammo-badge') as HTMLElement | null;
      if (ammoEl && w.ammo !== null) {
        ammoEl.textContent = String(w.ammo);
      }
    }

    // Bottom-right telemetry
    const hEl = this.root.querySelector('#hud-heading');
    if (hEl) {
      hEl.textContent = `${String(Math.round(state.compassHeadingDeg) % 360).padStart(3, '0')}° / ${String(
        Math.round(state.compassBearingDeg) % 360
      ).padStart(3, '0')}°`;
    }
    this.speedEl.textContent = `${state.shipSpeedKnots.toFixed(1)} kts`;
    this.windEl.textContent = `${Math.round(state.windAngleDeg)}°`;
    this.boostBarEl.style.width = `${Math.round((1 - state.boostCooldownFrac) * 100)}%`;

    // Target Lock Reticle
    if (state.target && state.target.visible) {
      this.reticleEl.classList.add('visible');
      this.reticleEl.style.left = `${state.target.screenX * 100}%`;
      this.reticleEl.style.top = `${state.target.screenY * 100}%`;
      const hpPct = Math.round((state.target.hp / state.target.maxHp) * 100);
      this.reticleEl.innerHTML = `
        <div class="reticle-box"></div>
        <div class="reticle-info">
          <div style="color:#c5a46d; font-weight:700;">${state.target.name} (${state.target.distanceMeters}m)</div>
          <div class="ship-hp-track" style="width:96px; height:4px; margin:3px auto 0;">
            <div class="ship-hp-fill ${hpPct < 35 ? 'critical' : ''}" style="width:${hpPct}%"></div>
          </div>
        </div>
      `;
    } else {
      this.reticleEl.classList.remove('visible');
    }
  }

  private drawCompassRibbon(state: GameHUDState): void {
    const ctx = this.compassCtx;
    const w = this.compassCanvas.width;
    const h = this.compassCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const hdg = state.compassHeadingDeg;
    const pxPerDeg = w / 120;
    const cardinals: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };

    ctx.font = 'bold 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let deg = -60; deg <= 420; deg += 15) {
      const diff = ((deg - hdg + 540) % 360) - 180;
      if (Math.abs(diff) > 62) continue;
      const x = w * 0.5 + diff * pxPerDeg;
      const norm = ((deg % 360) + 360) % 360;
      const label = cardinals[norm];
      ctx.strokeStyle = label ? '#c5a46d' : 'rgba(242,232,213,0.35)';
      ctx.beginPath();
      ctx.moveTo(x, label ? 16 : 19);
      ctx.lineTo(x, 24);
      ctx.stroke();
      if (label) {
        ctx.fillStyle = norm === 0 ? '#ffe09b' : '#f2e8d5';
        ctx.fillText(label, x, 9);
      }
    }

    // Target bearing diamond
    const brgDiff = ((state.compassBearingDeg - hdg + 540) % 360) - 180;
    const bx = Math.max(8, Math.min(w - 8, w * 0.5 + brgDiff * pxPerDeg));
    ctx.fillStyle = state.customPin ? '#5eead4' : '#c5a46d';
    ctx.beginPath();
    ctx.moveTo(bx, 12);
    ctx.lineTo(bx + 5, 17);
    ctx.lineTo(bx, 22);
    ctx.lineTo(bx - 5, 17);
    ctx.closePath();
    ctx.fill();

    // Center lubber triangle
    ctx.fillStyle = '#f2e8d5';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 25);
    ctx.lineTo(w * 0.5 - 4, 20);
    ctx.lineTo(w * 0.5 + 4, 20);
    ctx.closePath();
    ctx.fill();

    // Throttled relative steering instruction
    const now = performance.now();
    if (now - this.lastInstrTime > 160) {
      this.lastInstrTime = now;
      const turn = Math.round(state.signedTurnDeg);
      let nextText = this.lastInstrText;
      if (state.bossRequiredRemaining && state.remainingObjectiveDistance < 120) {
        nextText = 'DEFEAT THE KRAKEN';
      } else if (Math.abs(turn) <= 7) {
        nextText = state.remainingObjectiveDistance < 90 && !state.bossRequiredRemaining ? 'SAIL BETWEEN THE BUOYS' : 'STRAIGHT AHEAD';
      } else if (turn > 0) {
        nextText = `TURN RIGHT ${Math.abs(turn)}°`;
      } else {
        nextText = `TURN LEFT ${Math.abs(turn)}°`;
      }
      if (nextText !== this.lastInstrText) {
        this.lastInstrText = nextText;
        this.navInstrEl.textContent = nextText;
      }
    }
  }

  private drawHeadingUpMinimap(state: GameHUDState): void {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = cx - 4;
    ctx.clearRect(0, 0, w, h);

    // Heading-up rotation: rotate world around player by -compassHeadingDeg
    const rotRad = (-state.compassHeadingDeg * Math.PI) / 180;
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);
    const range = 140;

    const toOrb = (wx: number, wz: number) => {
      // North = -Z -> screen -Y; East = +X -> screen +X
      const dx = wx - state.worldX;
      const dy = wz - state.worldZ;
      const rx = dx * cosR - dy * sinR;
      const ry = dx * sinR + dy * cosR;
      const dist = Math.hypot(rx, ry);
      const scale = Math.min(1, dist / range) * (r - 10);
      const len = Math.max(0.001, dist);
      return { x: cx + (rx / len) * scale, y: cy + (ry / len) * scale };
    };

    // North indicator on rotating bezel
    const nPos = { x: cx + Math.sin(rotRad) * (r - 7), y: cy - Math.cos(rotRad) * (r - 7) };
    ctx.fillStyle = '#ffe09b';
    ctx.font = 'bold 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nPos.x, nPos.y);

    // Escorts (teal)
    ctx.fillStyle = '#47b58c';
    for (const ep of state.escortPositions) {
      const p = toOrb(ep.x, ep.z);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Treasures
    for (const tb of state.treasureBlips) {
      const p = toOrb(tb.x, tb.z);
      ctx.fillStyle = tb.color;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }

    // Threats (coral)
    for (const b of state.radarBlips) {
      const p = toOrb(state.worldX + b.dx, state.worldZ + b.dz);
      ctx.fillStyle = b.isTarget ? '#c5a46d' : '#ff6c56';
      ctx.beginPath();
      ctx.arc(p.x, p.y, b.isTarget ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Finish marker (gold flag diamond)
    const dp = toOrb(state.destinationX, state.destinationZ);
    ctx.fillStyle = '#c5a46d';
    ctx.beginPath();
    ctx.moveTo(dp.x, dp.y - 5);
    ctx.lineTo(dp.x + 5, dp.y);
    ctx.lineTo(dp.x, dp.y + 5);
    ctx.lineTo(dp.x - 5, dp.y);
    ctx.closePath();
    ctx.fill();

    // Custom cyan pin
    if (state.customPin) {
      const cp = toOrb(state.customPin.x, state.customPin.z);
      ctx.fillStyle = '#5eead4';
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player ivory bow fixed pointing UP
    ctx.fillStyle = '#f2e8d5';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx + 5, cy + 6);
    ctx.lineTo(cx, cy + 3);
    ctx.lineTo(cx - 5, cy + 6);
    ctx.closePath();
    ctx.fill();
  }
}
