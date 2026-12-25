import { getLevelConfig, OCEAN_REGIONS } from '../config/levels';
import { GameStateManager } from '../state/GameState';
import { SoundEngine } from '../audio/SoundEngine';
import { MONSTER_NAMES } from '../entities/SeaMonsters';

export class WorldMap {
  private root: HTMLElement;
  private activeRegionId = 1;
  private selectedLevelId = 1;
  private regionTabsEl!: HTMLElement;
  private chartSvgEl!: SVGSVGElement;
  private missionCardEl!: HTMLElement;
  private goldEl!: HTMLElement;

  constructor(
    container: HTMLElement,
    private state: GameStateManager,
    private sound: SoundEngine,
    private onBeginVoyage: (levelId: number) => void,
    private onBackToMenu: () => void
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen-layer world-map-layer';
    this.root.innerHTML = `
      <div class="screen-header">
        <div>
          <div class="screen-title">MARITIME CAMPAIGN CHART</div>
          <div style="font-size:12px; color:rgba(242,232,213,0.68); margin-top:2px;">
            Six Seas &bull; 120 Charted Voyages &bull; Treasury: <strong id="wm-gold" style="color:#c5a46d;">350 Gold</strong>
          </div>
        </div>
        <button class="nautical-btn" id="wm-back">Return to Title</button>
      </div>

      <div class="region-tabs" id="wm-regions"></div>

      <div class="map-workspace">
        <div class="chart-canvas-wrap">
          <svg class="chart-svg" id="wm-svg" viewBox="0 0 900 480" preserveAspectRatio="xMidYMid meet"></svg>
        </div>
        <div class="nautical-panel mission-card" id="wm-mission"></div>
      </div>
    `;

    container.appendChild(this.root);
    this.regionTabsEl = this.root.querySelector('#wm-regions')!;
    this.chartSvgEl = this.root.querySelector('#wm-svg')!;
    this.missionCardEl = this.root.querySelector('#wm-mission')!;
    this.goldEl = this.root.querySelector('#wm-gold')!;

    this.root.querySelector('#wm-back')!.addEventListener('click', () => {
      this.sound.playUIClick();
      this.onBackToMenu();
    });
  }

  public setVisible(visible: boolean): void {
    this.root.classList.toggle('visible', visible);
    if (visible) {
      this.selectedLevelId = this.state.data.currentLevel;
      const cfg = getLevelConfig(this.selectedLevelId);
      this.activeRegionId = cfg.regionId;
      this.render();
    }
  }

  private render(): void {
    this.goldEl.textContent = `${this.state.data.gold} Gold`;

    // Region tabs
    this.regionTabsEl.innerHTML = OCEAN_REGIONS.map((r) => {
      const unlocked = this.state.data.highestUnlockedLevel >= r.levelStart;
      return `
        <button class="region-tab ${r.id === this.activeRegionId ? 'active' : ''}" data-reg="${r.id}">
          ${r.id}. ${r.name} (${r.levelStart}-${r.levelEnd}) ${unlocked ? '' : '🔒'}
        </button>
      `;
    }).join('');

    this.regionTabsEl.querySelectorAll('[data-reg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playUIClick();
        this.activeRegionId = Number((btn as HTMLElement).dataset.reg);
        const reg = OCEAN_REGIONS.find((r) => r.id === this.activeRegionId)!;
        this.selectedLevelId = reg.levelStart;
        this.render();
      });
    });

    this.renderChart();
    this.renderMissionCard();
  }

  private renderChart(): void {
    const region = OCEAN_REGIONS.find((r) => r.id === this.activeRegionId)!;
    const nodes: { id: number; x: number; y: number }[] = [];

    for (let i = 0; i < 20; i++) {
      const id = region.levelStart + i;
      const col = i % 5;
      const row = Math.floor(i / 5);
      const snakeCol = row % 2 === 0 ? col : 4 - col;
      const x = 105 + snakeCol * 170 + Math.sin(id * 1.7) * 22;
      const y = 78 + row * 108 + Math.cos(id * 2.1) * 16;
      nodes.push({ id, x, y });
    }

    // Dotted maritime route lines
    let routesSvg = '';
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const unlocked = b.id <= this.state.data.highestUnlockedLevel;
      routesSvg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"
        stroke="${unlocked ? '#c5a46d' : 'rgba(242,232,213,0.16)'}"
        stroke-width="${unlocked ? 2.2 : 1.5}"
        stroke-dasharray="5 6" />`;
    }

    // Stylized islands & compass rose
    const compassSvg = `
      <g transform="translate(820,405)" opacity="0.28">
        <circle r="44" fill="none" stroke="#c5a46d" stroke-width="1.2"/>
        <polygon points="0,-42 7,-7 42,0 7,7 0,42 -7,7 -42,0 -7,-7" fill="none" stroke="#c5a46d" stroke-width="1.2"/>
        <text x="0" y="-47" text-anchor="middle" fill="#c5a46d" font-size="10" font-family="Cinzel">N</text>
      </g>
      <path d="M40,410 Q85,365 140,395 T220,420 L180,455 L40,450 Z" fill="rgba(28,48,58,0.65)" stroke="rgba(197,164,109,0.2)"/>
      <path d="M680,40 Q745,20 795,62 T860,90 L820,125 L670,95 Z" fill="rgba(28,48,58,0.65)" stroke="rgba(197,164,109,0.2)"/>
    `;

    // Level nodes
    const nodesSvg = nodes
      .map((n) => {
        const cfg = getLevelConfig(n.id);
        const completed = this.state.data.completedLevels[n.id];
        const isCurrent = n.id === this.state.data.currentLevel;
        const isUnlocked = n.id <= this.state.data.highestUnlockedLevel;
        const isSelected = n.id === this.selectedLevelId;

        const fill = completed
          ? '#429b78'
          : isCurrent
          ? '#c5a46d'
          : isUnlocked
          ? '#287c89'
          : '#142630';
        const stroke = isSelected ? '#fff4df' : cfg.hasBossEncounter ? '#a83e40' : '#c5a46d';
        const radius = cfg.hasBossEncounter ? 18 : 14;

        return `
          <g class="map-node" data-lvl="${n.id}" style="cursor:pointer;">
            ${isSelected ? `<circle cx="${n.x}" cy="${n.y}" r="${radius + 7}" fill="none" stroke="#c5a46d" stroke-width="1.8" opacity="0.85"/>` : ''}
            <circle cx="${n.x}" cy="${n.y}" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${isSelected ? 2.6 : 1.6}" opacity="${isUnlocked ? 1 : 0.45}"/>
            <text x="${n.x}" y="${n.y + 4}" text-anchor="middle" fill="#f2e8d5" font-size="11" font-weight="700">${n.id}</text>
            ${
              completed
                ? `<text x="${n.x}" y="${n.y + radius + 13}" text-anchor="middle" fill="#c5a46d" font-size="10">${'★'.repeat(
                    completed.stars
                  )}</text>`
                : ''
            }
          </g>
        `;
      })
      .join('');

    this.chartSvgEl.innerHTML = `
      <defs>
        <pattern id="grid" width="60" height="60" patternUnits="userSpaceOnUse">
          <path d="M 60 0 L 0 0 0 60" fill="none" stroke="rgba(197,164,109,0.06)" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="900" height="480" fill="url(#grid)"/>
      ${compassSvg}
      ${routesSvg}
      ${nodesSvg}
    `;

    this.chartSvgEl.querySelectorAll('[data-lvl]').forEach((el) => {
      el.addEventListener('click', () => {
        this.sound.playUIClick();
        this.selectedLevelId = Number((el as HTMLElement).getAttribute('data-lvl'));
        this.renderChart();
        this.renderMissionCard();
      });
    });
  }

  private renderMissionCard(): void {
    const cfg = getLevelConfig(this.selectedLevelId);
    const unlocked = cfg.id <= this.state.data.highestUnlockedLevel;
    const prev = this.state.data.completedLevels[cfg.id];
    const starsStr = prev ? '★'.repeat(prev.stars) + '☆'.repeat(3 - prev.stars) : 'Uncharted';
    const enemies = cfg.enemyTypes.map((e) => MONSTER_NAMES[e]).join(', ');

    this.missionCardEl.innerHTML = `
      <div>
        <div style="font-size:11px; letter-spacing:0.14em; color:#c5a46d; text-transform:uppercase;">
          Level ${String(cfg.id).padStart(2, '0')} &bull; ${cfg.regionName}
        </div>
        <h2 style="font-family:var(--font-display); font-size:21px; color:#f2e8d5; margin-top:4px;">
          ${cfg.name}
        </h2>
        <div style="margin-top:6px; font-size:12px; color:${
          cfg.hasBossEncounter ? '#e07a7c' : '#85c4cf'
        };">
          ${cfg.hasBossEncounter ? `Boss Territory: ${MONSTER_NAMES[cfg.bossType || 'kraken']}` : 'Standard Patrol Waters'}
        </div>

        <div class="mission-meta-grid">
          <div class="meta-box">
            <div class="meta-label">Distance</div>
            <div class="meta-val">${(cfg.requiredDistanceMeters / 1000).toFixed(2)} km</div>
          </div>
          <div class="meta-box">
            <div class="meta-label">Difficulty</div>
            <div class="meta-val">${cfg.difficulty}</div>
          </div>
          <div class="meta-box">
            <div class="meta-label">Expected Weather</div>
            <div class="meta-val" style="text-transform:capitalize;">${cfg.weatherSequence.join(' → ').replace(/_/g, ' ')}</div>
          </div>
          <div class="meta-box">
            <div class="meta-label">Reward / Rating</div>
            <div class="meta-val">${cfg.rewardGold} Gold &bull; ${starsStr}</div>
          </div>
        </div>

        <div class="meta-box" style="margin-top:10px;">
          <div class="meta-label">Threat Signatures</div>
          <div class="meta-val" style="font-size:12px; font-weight:500;">${enemies}</div>
        </div>
      </div>

      <button class="nautical-btn primary" id="wm-begin" ${unlocked ? '' : 'disabled'} style="width:100%;">
        ${unlocked ? 'Begin Voyage' : `Locked (Clear Level ${cfg.unlockRequirement})`}
      </button>
    `;

    const beginBtn = this.missionCardEl.querySelector('#wm-begin') as HTMLButtonElement;
    if (unlocked) {
      beginBtn.addEventListener('click', () => {
        this.sound.playUIClick();
        this.onBeginVoyage(cfg.id);
      });
    }
  }
}
