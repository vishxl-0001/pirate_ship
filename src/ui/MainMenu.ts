import { SoundEngine } from '../audio/SoundEngine';
import { GameStateManager } from '../state/GameState';

export interface MainMenuCallbacks {
  onContinue: () => void;
  onNewCampaign: () => void;
  onOpenWorldMap: () => void;
  onOpenTreasury: () => void;
  onOpenShipyard: () => void;
  onOpenSettings: () => void;
}

export class MainMenu {
  private root: HTMLElement;
  private continueBtn!: HTMLButtonElement;
  private progressEl!: HTMLElement;

  constructor(
    container: HTMLElement,
    private state: GameStateManager,
    private sound: SoundEngine,
    private callbacks: MainMenuCallbacks
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen-layer main-menu-layer';
    this.root.innerHTML = `
      <div class="menu-brand">
        <div class="menu-eyebrow">A Maritime Survival Odyssey</div>
        <h1 class="menu-logo">ABYSSAL<br/>WATCH</h1>
        <p class="menu-tagline">Command your galleon fleet across cursed waters. Hold the line against what rises from the deep.</p>
      </div>

      <nav class="menu-nav">
        <button class="menu-nav-btn" id="mm-continue">Continue Voyage</button>
        <button class="menu-nav-btn" id="mm-new">New Campaign</button>
        <button class="menu-nav-btn" id="mm-map">World Map</button>
        <button class="menu-nav-btn" id="mm-treasury">Captain's Treasury</button>
        <button class="menu-nav-btn" id="mm-shipyard">Shipyard</button>
        <button class="menu-nav-btn" id="mm-settings">Settings</button>
      </nav>

      <div class="menu-footer">
        <span id="mm-progress">Voyage 01 / 120 &bull; Treasury: 350 Gold</span>
        <span>WASD Steer &bull; 1-3 Cameras &bull; Space/E/Q/R/T Arsenal</span>
      </div>
    `;
    container.appendChild(this.root);

    this.continueBtn = this.root.querySelector('#mm-continue')!;
    this.progressEl = this.root.querySelector('#mm-progress')!;

    this.continueBtn.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUIClick();
      this.callbacks.onContinue();
    });
    this.root.querySelector('#mm-new')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUIClick();
      this.callbacks.onNewCampaign();
    });
    this.root.querySelector('#mm-map')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUIClick();
      this.callbacks.onOpenWorldMap();
    });
    this.root.querySelector('#mm-treasury')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUIClick();
      this.callbacks.onOpenTreasury();
    });
    this.root.querySelector('#mm-shipyard')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUIClick();
      this.callbacks.onOpenShipyard();
    });
    this.root.querySelector('#mm-settings')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUIClick();
      this.callbacks.onOpenSettings();
    });
  }

  public setVisible(visible: boolean): void {
    this.root.classList.toggle('visible', visible);
    if (visible) {
      this.progressEl.textContent = `Current Voyage: Level ${String(
        this.state.data.currentLevel
      ).padStart(2, '0')} / 120 • Treasury: ${this.state.data.gold} Gold`;
    }
  }
}
