import { SoundEngine } from '../audio/SoundEngine';

export interface VictoryStats {
  levelId: number;
  levelName: string;
  distanceMeters: number;
  enemiesDefeated: number;
  shipsSurvived: number;
  totalShips: number;
  elapsedSec: number;
  goldEarned: number;
  cargoGold: number;
  emeraldsCollected: number;
  relicsCollected: number;
  accuracyPercent: number;
  stars: number;
}

export interface DefeatStats {
  levelId: number;
  levelName: string;
  distanceCompleted: number;
  requiredDistance: number;
  enemiesDefeated: number;
  shipsLost: number;
  salvagedGold: number;
  lostGold: number;
  lostEmeralds: number;
  lostRelics: number;
  causeOfDefeat: string;
}

export class EndScreens {
  private root: HTMLElement;
  private cardEl!: HTMLElement;

  constructor(
    container: HTMLElement,
    private sound: SoundEngine,
    private callbacks: {
      onNextVoyage: () => void;
      onRetryVoyage: () => void;
      onReturnToMap: () => void;
      onVisitShipyard: () => void;
      onViewTreasury: () => void;
    }
  ) {
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop';
    this.root.innerHTML = `<div class="nautical-panel modal-card" id="end-card"></div>`;
    container.appendChild(this.root);
    this.cardEl = this.root.querySelector('#end-card')!;
  }

  public hide(): void {
    this.root.classList.remove('visible');
  }

  public showVictory(stats: VictoryStats): void {
    this.root.classList.add('visible');
    const mins = Math.floor(stats.elapsedSec / 60);
    const secs = Math.floor(stats.elapsedSec % 60);
    const timeStr = `${mins}:${String(secs).padStart(2, '0')}`;
    const fleetCond =
      stats.shipsSurvived === 3 ? 'Intact' : stats.shipsSurvived === 2 ? 'Battered' : 'Flagship Only';

    this.cardEl.style.borderColor = 'rgba(66, 155, 120, 0.75)';
    this.cardEl.innerHTML = `
      <div class="victory-emblem">
        <svg viewBox="0 0 64 64" width="72" height="72" fill="none" stroke="#c5a46d" stroke-width="2">
          <circle cx="32" cy="32" r="28" fill="rgba(66,155,120,0.16)"/>
          <polygon points="32,8 37,24 54,24 40,34 45,51 32,41 19,51 24,34 10,24 27,24" fill="#c5a46d"/>
        </svg>
      </div>
      <div style="font-size:11px; letter-spacing:0.22em; color:#429b78; text-transform:uppercase;">
        Level ${String(stats.levelId).padStart(2, '0')} — ${stats.levelName}
      </div>
      <h2 style="font-family:var(--font-display); font-size:28px; letter-spacing:0.14em; color:#f2e8d5; margin:6px 0;">
        VOYAGE COMPLETE
      </h2>
      <div style="font-size:26px; color:#c5a46d; letter-spacing:0.2em; margin-bottom:10px;">
        ${'★'.repeat(stats.stars)}${'☆'.repeat(3 - stats.stars)}
      </div>

      <div class="results-grid">
        <div class="meta-box"><div class="meta-label">Distance Traveled</div><div class="meta-val">${(stats.distanceMeters / 1000).toFixed(2)} km</div></div>
        <div class="meta-box"><div class="meta-label">Enemies Defeated</div><div class="meta-val">${stats.enemiesDefeated}</div></div>
        <div class="meta-box"><div class="meta-label">Ships Survived</div><div class="meta-val">${stats.shipsSurvived} / ${stats.totalShips} (${fleetCond})</div></div>
        <div class="meta-box"><div class="meta-label">Completion Time</div><div class="meta-val">${timeStr}</div></div>
        <div class="meta-box"><div class="meta-label">Cargo / Emeralds / Relics</div><div class="meta-val">+${stats.cargoGold}G / +${stats.emeraldsCollected}E / +${stats.relicsCollected}R</div></div>
        <div class="meta-box"><div class="meta-label">Total Gold Secured</div><div class="meta-val" style="color:#c5a46d;" id="end-gold-cnt">0 Gold</div></div>
      </div>

      <div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
        ${
          stats.levelId >= 120
            ? `<button class="nautical-btn emerald" id="end-next">Campaign Complete — World Map</button>`
            : `<button class="nautical-btn emerald" id="end-next">Next Voyage</button>`
        }
        <button class="nautical-btn primary" id="end-shipyard">Shipyard</button>
        <button class="nautical-btn" id="end-treasury">View Treasury</button>
        <button class="nautical-btn" id="end-replay">Replay Voyage</button>
      </div>
    `;

    // Animated gold counter (800ms)
    const goldEl = this.cardEl.querySelector('#end-gold-cnt')!;
    const start = performance.now();
    const tickGold = (now: number) => {
      const t = Math.min(1, (now - start) / 800);
      goldEl.textContent = `+${Math.round(stats.goldEarned * t)} Gold`;
      if (t < 1) requestAnimationFrame(tickGold);
    };
    requestAnimationFrame(tickGold);

    this.cardEl.querySelector('#end-next')!.addEventListener('click', () => {
      this.sound.playUIClick();
      if (stats.levelId >= 120) this.callbacks.onReturnToMap();
      else this.callbacks.onNextVoyage();
    });
    this.cardEl.querySelector('#end-shipyard')!.addEventListener('click', () => {
      this.sound.playUIClick();
      this.callbacks.onVisitShipyard();
    });
    this.cardEl.querySelector('#end-treasury')!.addEventListener('click', () => {
      this.sound.playUIClick();
      this.callbacks.onViewTreasury();
    });
    this.cardEl.querySelector('#end-replay')!.addEventListener('click', () => {
      this.sound.playUIClick();
      this.callbacks.onRetryVoyage();
    });
  }

  public showDefeat(stats: DefeatStats): void {
    this.root.classList.add('visible');
    this.cardEl.style.borderColor = 'rgba(168, 62, 64, 0.85)';
    this.cardEl.innerHTML = `
      <div style="font-size:11px; letter-spacing:0.22em; color:#a83e40; text-transform:uppercase;">
        Level ${String(stats.levelId).padStart(2, '0')} — ${stats.levelName}
      </div>
      <h2 style="font-family:var(--font-display); font-size:28px; letter-spacing:0.14em; color:#f2e8d5; margin:8px 0;">
        LOST TO THE ABYSS
      </h2>
      <p style="font-size:13px; color:#e09a9b; margin-bottom:12px;">${stats.causeOfDefeat}</p>

      <div class="results-grid">
        <div class="meta-box"><div class="meta-label">Distance Completed</div><div class="meta-val">${(stats.distanceCompleted / 1000).toFixed(2)} km</div></div>
        <div class="meta-box"><div class="meta-label">Salvage Secured (25%)</div><div class="meta-val" style="color:#c5a46d;">+${stats.salvagedGold} Gold</div></div>
        <div class="meta-box"><div class="meta-label">Cargo Lost</div><div class="meta-val" style="color:#e09a9b;">${stats.lostGold}G / ${stats.lostEmeralds}E / ${stats.lostRelics}R</div></div>
        <div class="meta-box"><div class="meta-label">Enemies Defeated</div><div class="meta-val">${stats.enemiesDefeated}</div></div>
      </div>

      <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
        <button class="nautical-btn crimson" id="end-retry">Retry Voyage</button>
        <button class="nautical-btn" id="end-map">Return to World Map</button>
        <button class="nautical-btn primary" id="end-shipyard">Visit Shipyard</button>
      </div>
    `;

    this.cardEl.querySelector('#end-retry')!.addEventListener('click', () => {
      this.sound.playUIClick();
      this.callbacks.onRetryVoyage();
    });
    this.cardEl.querySelector('#end-map')!.addEventListener('click', () => {
      this.sound.playUIClick();
      this.callbacks.onReturnToMap();
    });
    this.cardEl.querySelector('#end-shipyard')!.addEventListener('click', () => {
      this.sound.playUIClick();
      this.callbacks.onVisitShipyard();
    });
  }
}
