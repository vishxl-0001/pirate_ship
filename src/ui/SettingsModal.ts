import { GraphicsPreset } from '../types/game';
import { GameStateManager } from '../state/GameState';
import { SoundEngine } from '../audio/SoundEngine';

export interface SettingsCallbacks {
  onResume: () => void;
  onRestart: () => void;
  onReturnToMap: () => void;
  onSettingsChanged: () => void;
}

export class PauseSettingsModal {
  private root: HTMLElement;
  private mode: 'pause' | 'settings' | 'controls' = 'pause';
  private activeTab: 'graphics' | 'audio' | 'accessibility' = 'graphics';
  private isInGame = true;
  private cardEl!: HTMLElement;

  constructor(
    container: HTMLElement,
    private state: GameStateManager,
    private sound: SoundEngine,
    private callbacks: SettingsCallbacks
  ) {
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop';
    this.root.innerHTML = `<div class="nautical-panel modal-card" id="ps-card"></div>`;
    container.appendChild(this.root);
    this.cardEl = this.root.querySelector('#ps-card')!;
  }

  public open(inGame: boolean, startTab: 'pause' | 'settings' = 'pause'): void {
    this.isInGame = inGame;
    this.mode = startTab;
    this.root.classList.add('visible');
    this.render();
  }

  public close(): void {
    this.root.classList.remove('visible');
  }

  private render(): void {
    if (this.mode === 'pause') {
      this.cardEl.innerHTML = `
        <h2 style="font-family:var(--font-display); font-size:24px; letter-spacing:0.14em; color:#c5a46d; margin-bottom:16px;">
          VOYAGE PAUSED
        </h2>
        <div style="display:flex; flex-direction:column; gap:10px;">
          <button class="nautical-btn primary" id="ps-resume">Resume Voyage</button>
          <button class="nautical-btn" id="ps-restart">Restart Voyage</button>
          <button class="nautical-btn" id="ps-controls">Controls</button>
          <button class="nautical-btn" id="ps-settings">Settings</button>
          <button class="nautical-btn crimson" id="ps-map">Return to World Map</button>
        </div>
      `;
      this.cardEl.querySelector('#ps-resume')!.addEventListener('click', () => {
        this.sound.playUIClick();
        this.callbacks.onResume();
      });
      this.cardEl.querySelector('#ps-restart')!.addEventListener('click', () => {
        this.sound.playUIClick();
        this.callbacks.onRestart();
      });
      this.cardEl.querySelector('#ps-controls')!.addEventListener('click', () => {
        this.sound.playUIClick();
        this.mode = 'controls';
        this.render();
      });
      this.cardEl.querySelector('#ps-settings')!.addEventListener('click', () => {
        this.sound.playUIClick();
        this.mode = 'settings';
        this.render();
      });
      this.cardEl.querySelector('#ps-map')!.addEventListener('click', () => {
        this.sound.playUIClick();
        this.callbacks.onReturnToMap();
      });
      return;
    }

    if (this.mode === 'controls') {
      this.cardEl.innerHTML = `
        <h2 style="font-family:var(--font-display); font-size:22px; letter-spacing:0.12em; color:#c5a46d; margin-bottom:14px;">
          HELMSMAN CONTROLS
        </h2>
        <div class="results-grid" style="font-size:12px;">
          <div class="meta-box"><div class="meta-label">Steer / Throttle</div><div class="meta-val">A D / W S</div></div>
          <div class="meta-box"><div class="meta-label">Full Sail Boost</div><div class="meta-val">Shift</div></div>
          <div class="meta-box"><div class="meta-label">Broadside Cannons</div><div class="meta-val">Space / Left Click</div></div>
          <div class="meta-box"><div class="meta-label">Abyssal Harpoon</div><div class="meta-val">E / Right Click</div></div>
          <div class="meta-box"><div class="meta-label">Depth Bomb</div><div class="meta-val">Q or F</div></div>
          <div class="meta-box"><div class="meta-label">Stormfire / Krakenbreaker</div><div class="meta-val">R / T</div></div>
          <div class="meta-box"><div class="meta-label">Lock / Clear Target</div><div class="meta-val">Tab / X</div></div>
          <div class="meta-box"><div class="meta-label">Cameras</div><div class="meta-val">1, 2, 3 or V</div></div>
        </div>
        <button class="nautical-btn" id="ps-back">Back</button>
      `;
      this.cardEl.querySelector('#ps-back')!.addEventListener('click', () => {
        this.mode = this.isInGame ? 'pause' : 'settings';
        this.render();
      });
      return;
    }

    const s = this.state.data.settings;
    let tabHtml = '';
    if (this.activeTab === 'graphics') {
      tabHtml = `
        <div class="upgrade-card"><span>Quality Preset</span>
          <select id="st-preset" class="region-tab">
            <option value="low" ${s.graphicsPreset === 'low' ? 'selected' : ''}>Low</option>
            <option value="medium" ${s.graphicsPreset === 'medium' ? 'selected' : ''}>Medium</option>
            <option value="high" ${s.graphicsPreset === 'high' ? 'selected' : ''}>High</option>
            <option value="ultra" ${s.graphicsPreset === 'ultra' ? 'selected' : ''}>Ultra</option>
          </select>
        </div>
        <div class="upgrade-card"><span>Resolution Scale (${Math.round(s.resolutionScale * 100)}%)</span>
          <input id="st-res" type="range" min="0.65" max="1.25" step="0.05" value="${s.resolutionScale}"/>
        </div>
        <div class="upgrade-card"><span>Shadow Quality</span>
          <select id="st-shadow" class="region-tab">
            <option value="off" ${s.shadowQuality === 'off' ? 'selected' : ''}>Off</option>
            <option value="low" ${s.shadowQuality === 'low' ? 'selected' : ''}>Low</option>
            <option value="high" ${s.shadowQuality === 'high' ? 'selected' : ''}>High</option>
          </select>
        </div>
      `;
    } else if (this.activeTab === 'audio') {
      tabHtml = `
        <div class="upgrade-card"><span>Mute All Audio</span>
          <input id="st-mute" type="checkbox" ${s.muted ? 'checked' : ''}/>
        </div>
        <div class="upgrade-card"><span>Master Volume</span>
          <input id="st-master" type="range" min="0" max="1" step="0.05" value="${s.masterVolume}"/>
        </div>
        <div class="upgrade-card"><span>Music & Horror Score</span>
          <input id="st-music" type="range" min="0" max="1" step="0.05" value="${s.musicVolume}"/>
        </div>
        <div class="upgrade-card"><span>Ocean & Weather Ambience</span>
          <input id="st-amb" type="range" min="0" max="1" step="0.05" value="${s.ambienceVolume}"/>
        </div>
        <div class="upgrade-card"><span>Combat Weapons</span>
          <input id="st-combat" type="range" min="0" max="1" step="0.05" value="${s.combatVolume}"/>
        </div>
        <div class="upgrade-card"><span>Creature Sounds</span>
          <input id="st-creatures" type="range" min="0" max="1" step="0.05" value="${s.creaturesVolume}"/>
        </div>
        <div class="upgrade-card"><span>Interface Sounds</span>
          <input id="st-ui" type="range" min="0" max="1" step="0.05" value="${s.uiVolume}"/>
        </div>
        <div class="upgrade-card"><span>Reduce Intense Horror Sounds</span>
          <input id="st-horror" type="checkbox" ${s.reduceHorrorSounds ? 'checked' : ''}/>
        </div>
      `;
    } else {
      tabHtml = `
        <div class="upgrade-card"><span>HUD Scale (${Math.round(s.hudScale * 100)}%)</span>
          <input id="st-hud" type="range" min="0.85" max="1.2" step="0.05" value="${s.hudScale}"/>
        </div>
        <div class="upgrade-card"><span>Screen Shake (${Math.round(s.screenShakeIntensity * 100)}%)</span>
          <input id="st-shake" type="range" min="0" max="1.5" step="0.1" value="${s.screenShakeIntensity}"/>
        </div>
        <div class="upgrade-card"><span>High Contrast Text</span>
          <input id="st-contrast" type="checkbox" ${s.highContrastText ? 'checked' : ''}/>
        </div>
        <div class="upgrade-card"><span>Reduced Motion</span>
          <input id="st-reduced" type="checkbox" ${s.reducedMotion ? 'checked' : ''}/>
        </div>
      `;
    }

    this.cardEl.innerHTML = `
      <h2 style="font-family:var(--font-display); font-size:22px; letter-spacing:0.12em; color:#c5a46d; margin-bottom:12px;">
        SETTINGS
      </h2>
      <div class="region-tabs" style="justify-content:center; margin-bottom:14px;">
        <button class="region-tab ${this.activeTab === 'graphics' ? 'active' : ''}" data-tab="graphics">Graphics</button>
        <button class="region-tab ${this.activeTab === 'audio' ? 'active' : ''}" data-tab="audio">Audio</button>
        <button class="region-tab ${this.activeTab === 'accessibility' ? 'active' : ''}" data-tab="accessibility">Accessibility</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px; margin-bottom:18px;">${tabHtml}</div>
      <button class="nautical-btn primary" id="ps-close-settings">${this.isInGame ? 'Back' : 'Close'}</button>
    `;

    this.cardEl.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.activeTab = b.getAttribute('data-tab') as typeof this.activeTab;
        this.render();
      });
    });

    const apply = () => {
      this.state.save();
      this.callbacks.onSettingsChanged();
    };

    this.cardEl.querySelector('#st-preset')?.addEventListener('change', (e) => {
      s.graphicsPreset = (e.target as HTMLSelectElement).value as GraphicsPreset;
      apply();
    });
    this.cardEl.querySelector('#st-res')?.addEventListener('input', (e) => {
      s.resolutionScale = Number((e.target as HTMLInputElement).value);
      apply();
    });
    this.cardEl.querySelector('#st-shadow')?.addEventListener('change', (e) => {
      s.shadowQuality = (e.target as HTMLSelectElement).value as 'off' | 'low' | 'high';
      apply();
    });
    this.cardEl.querySelector('#st-mute')?.addEventListener('change', (e) => {
      s.muted = (e.target as HTMLInputElement).checked;
      apply();
    });
    this.cardEl.querySelector('#st-master')?.addEventListener('input', (e) => {
      s.masterVolume = Number((e.target as HTMLInputElement).value);
      apply();
    });
    this.cardEl.querySelector('#st-music')?.addEventListener('input', (e) => {
      s.musicVolume = Number((e.target as HTMLInputElement).value);
      apply();
    });
    this.cardEl.querySelector('#st-amb')?.addEventListener('input', (e) => {
      s.ambienceVolume = Number((e.target as HTMLInputElement).value);
      apply();
    });
    this.cardEl.querySelector('#st-combat')?.addEventListener('input', (e) => {
      s.combatVolume = Number((e.target as HTMLInputElement).value);
      apply();
    });
    this.cardEl.querySelector('#st-creatures')?.addEventListener('input', (e) => {
      s.creaturesVolume = Number((e.target as HTMLInputElement).value);
      apply();
    });
    this.cardEl.querySelector('#st-ui')?.addEventListener('input', (e) => {
      s.uiVolume = Number((e.target as HTMLInputElement).value);
      apply();
    });
    this.cardEl.querySelector('#st-horror')?.addEventListener('change', (e) => {
      s.reduceHorrorSounds = (e.target as HTMLInputElement).checked;
      apply();
    });
    this.cardEl.querySelector('#st-hud')?.addEventListener('input', (e) => {
      s.hudScale = Number((e.target as HTMLInputElement).value);
      apply();
    });
    this.cardEl.querySelector('#st-shake')?.addEventListener('input', (e) => {
      s.screenShakeIntensity = Number((e.target as HTMLInputElement).value);
      apply();
    });
    this.cardEl.querySelector('#st-contrast')?.addEventListener('change', (e) => {
      s.highContrastText = (e.target as HTMLInputElement).checked;
      apply();
    });
    this.cardEl.querySelector('#st-reduced')?.addEventListener('change', (e) => {
      s.reducedMotion = (e.target as HTMLInputElement).checked;
      apply();
    });

    this.cardEl.querySelector('#ps-close-settings')!.addEventListener('click', () => {
      this.sound.playUIClick();
      if (this.isInGame) {
        this.mode = 'pause';
        this.render();
      } else {
        this.close();
      }
    });
  }
}
