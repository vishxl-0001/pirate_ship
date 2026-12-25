export class CinematicOverlay {
  private introEl: HTMLElement;
  private bossEl: HTMLElement;
  private dangerVignetteEl: HTMLElement;
  private introTimer = 0;
  private introActive = false;
  private hideTimeoutId: number | null = null;
  private onSkipCallback?: () => void;

  constructor(container: HTMLElement) {
    // 1. Level Start Fade & Title Card
    this.introEl = document.createElement('div');
    this.introEl.style.cssText = `
      position: fixed; inset: 0; z-index: 35; pointer-events: none;
      display: none; flex-direction: column; align-items: center; justify-content: center;
      background: radial-gradient(circle, rgba(8,21,29,0.45) 0%, rgba(4,10,15,0.94) 100%);
      transition: opacity 600ms ease;
    `;
    container.appendChild(this.introEl);

    // 2. Boss Reveal Banner & Health Bar
    this.bossEl = document.createElement('div');
    this.bossEl.style.cssText = `
      position: fixed; top: 108px; left: 50%; transform: translateX(-50%);
      z-index: 18; pointer-events: none; display: none;
      flex-direction: column; align-items: center; gap: 5px;
      background: linear-gradient(180deg, rgba(20,10,12,0.88), rgba(8,21,29,0.9));
      border: 1px solid rgba(168,62,64,0.75); padding: 8px 22px; border-radius: 3px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.7);
    `;
    container.appendChild(this.bossEl);

    // 3. Restrained Danger Vignette
    this.dangerVignetteEl = document.createElement('div');
    this.dangerVignetteEl.style.cssText = `
      position: fixed; inset: 0; z-index: 12; pointer-events: none;
      box-shadow: inset 0 0 90px rgba(168, 62, 64, 0);
      transition: box-shadow 300ms ease;
    `;
    container.appendChild(this.dangerVignetteEl);
  }

  public isIntroActive(): boolean {
    return this.introActive;
  }

  public showLevelIntro(regionName: string, levelId: number, levelName: string, onDone?: () => void): void {
    if (this.hideTimeoutId !== null) {
      window.clearTimeout(this.hideTimeoutId);
      this.hideTimeoutId = null;
    }
    this.onSkipCallback = onDone;
    this.introActive = true;
    this.introTimer = 2.4;
    this.introEl.style.display = 'flex';
    this.introEl.style.opacity = '1';
    this.introEl.style.pointerEvents = 'auto';
    this.introEl.innerHTML = `
      <div style="font-size:11px; letter-spacing:0.32em; color:#c5a46d; text-transform:uppercase; margin-bottom:8px;">
        ${regionName}
      </div>
      <div style="font-family:var(--font-display); font-size:34px; font-weight:700; letter-spacing:0.16em; color:#f2e8d5; text-align:center;">
        VOYAGE ${String(levelId).padStart(2, '0')} — ${levelName.toUpperCase()}
      </div>
      <div style="margin-top:18px; font-size:11px; letter-spacing:0.14em; color:rgba(242,232,213,0.55); text-transform:uppercase;">
        Click or Press Space to Skip
      </div>
    `;
    this.introEl.onclick = () => this.skipIntro();
  }

  public skipIntro(): void {
    if (!this.introActive) return;
    this.introActive = false;
    this.introTimer = 0;
    this.introEl.style.opacity = '0';
    this.introEl.style.pointerEvents = 'none';
    if (this.hideTimeoutId !== null) {
      window.clearTimeout(this.hideTimeoutId);
    }
    this.hideTimeoutId = window.setTimeout(() => {
      this.hideTimeoutId = null;
      if (!this.introActive) this.introEl.style.display = 'none';
    }, 500);
    const cb = this.onSkipCallback;
    this.onSkipCallback = undefined;
    cb?.();
  }

  public cancelIntro(): void {
    if (this.hideTimeoutId !== null) {
      window.clearTimeout(this.hideTimeoutId);
      this.hideTimeoutId = null;
    }
    this.introActive = false;
    this.introTimer = 0;
    this.onSkipCallback = undefined;
    this.introEl.style.opacity = '0';
    this.introEl.style.pointerEvents = 'none';
    this.introEl.style.display = 'none';
  }

  public update(dt: number, dangerIntensity: number, boss: { name: string; hp: number; maxHp: number } | null): void {
    if (this.introActive) {
      this.introTimer -= dt;
      if (this.introTimer <= 0) {
        this.skipIntro();
      }
    }

    const alpha = Math.min(0.65, Math.max(0, dangerIntensity * 0.65));
    this.dangerVignetteEl.style.boxShadow = `inset 0 0 110px rgba(168, 62, 64, ${alpha.toFixed(2)})`;

    if (boss) {
      const pct = Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100));
      this.bossEl.style.display = 'flex';
      this.bossEl.innerHTML = `
        <div style="font-family:var(--font-display); font-size:12px; letter-spacing:0.18em; color:#f4b3b4; text-transform:uppercase;">
          ${boss.name} — Terror of the Endless Abyss
        </div>
        <div style="width:260px; height:5px; background:rgba(8,21,29,0.9); border:1px solid rgba(168,62,64,0.65);">
          <div style="width:${pct}%; height:100%; background:linear-gradient(90deg,#7e2224,#a83e40); transition:width 0.15s;"></div>
        </div>
      `;
    } else {
      this.bossEl.style.display = 'none';
    }
  }
}
