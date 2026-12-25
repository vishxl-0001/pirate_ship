import * as THREE from 'three';
import { CollectibleType, RARITY_COLORS } from '../config/collectibles';
import { createCollectibleMesh } from '../collectibles/CollectibleSystem';
import { ACHIEVEMENTS } from '../economy/EconomyManager';
import { InventoryManager } from '../inventory/InventoryManager';
import { GameStateManager } from '../state/GameState';
import { SoundEngine } from '../audio/SoundEngine';

export class TreasuryScreen {
  private root: HTMLElement;
  private gridEl!: HTMLElement;
  private balancesEl!: HTMLElement;
  private detailEl!: HTMLElement;
  private selectedType: CollectibleType = 'gold_doubloon';

  private previewRenderer?: THREE.WebGLRenderer;
  private previewScene = new THREE.Scene();
  private previewCam = new THREE.PerspectiveCamera(42, 1.3, 0.1, 50);
  private previewMesh?: THREE.Group;
  private animId = 0;

  constructor(
    container: HTMLElement,
    private state: GameStateManager,
    private inventory: InventoryManager,
    private sound: SoundEngine,
    private onBack: () => void
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen-layer world-map-layer';
    this.root.innerHTML = `
      <div class="screen-header">
        <div>
          <div class="screen-title">THE CAPTAIN'S TREASURY</div>
          <div id="tr-balances" style="font-size:12px; color:rgba(242,232,213,0.78); margin-top:3px;"></div>
        </div>
        <button class="nautical-btn" id="tr-back">Return</button>
      </div>

      <div class="map-workspace">
        <div style="overflow-y:auto; display:flex; flex-direction:column; gap:14px; padding-right:4px;">
          <div id="tr-grid" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(190px, 1fr)); gap:12px;"></div>
          <div class="nautical-panel" style="padding:14px;">
            <div style="font-family:var(--font-display); font-size:13px; letter-spacing:0.12em; color:#c5a46d; margin-bottom:10px;">
              VOYAGE ACHIEVEMENTS
            </div>
            <div id="tr-achievements" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(210px, 1fr)); gap:8px;"></div>
          </div>
        </div>

        <div class="nautical-panel mission-card" id="tr-detail"></div>
      </div>
    `;
    container.appendChild(this.root);

    this.gridEl = this.root.querySelector('#tr-grid')!;
    this.balancesEl = this.root.querySelector('#tr-balances')!;
    this.detailEl = this.root.querySelector('#tr-detail')!;

    this.root.querySelector('#tr-back')!.addEventListener('click', () => {
      this.sound.playUIClick();
      this.onBack();
    });

    this.previewScene.add(new THREE.AmbientLight(0x9fb8c9, 1.1));
    const keyLight = new THREE.DirectionalLight(0xffe4b5, 2.2);
    keyLight.position.set(4, 6, 5);
    this.previewScene.add(keyLight);
    this.previewCam.position.set(0, 1.6, 5.2);
    this.previewCam.lookAt(0, 0.3, 0);
  }

  public setVisible(visible: boolean): void {
    this.root.classList.toggle('visible', visible);
    if (visible) {
      this.render();
      this.startPreviewLoop();
    } else {
      cancelAnimationFrame(this.animId);
    }
  }

  private render(): void {
    const d = this.state.data;
    this.balancesEl.innerHTML = `
      <span style="color:#c5a46d; font-weight:700;">${d.gold} Gold</span> &nbsp;&bull;&nbsp;
      <span style="color:#429b78; font-weight:700;">${d.emeralds} Emeralds</span> &nbsp;&bull;&nbsp;
      <span style="color:#9c78c4; font-weight:700;">${d.relics} Relics</span> &nbsp;&bull;&nbsp;
      <span>Chests Opened: ${d.collectionStats.totalChestsOpened}</span>
    `;

    const items = this.inventory.getAllItems();
    this.gridEl.innerHTML = items
      .map((item) => {
        const border = item.discovered ? RARITY_COLORS[item.def.rarity] : 'rgba(242,232,213,0.18)';
        const selected = item.def.type === this.selectedType;
        return `
          <div class="nautical-panel" data-item="${item.def.type}" style="padding:14px; cursor:pointer; border-color:${
            selected ? '#fff4df' : border
          }; opacity:${item.discovered ? 1 : 0.55};">
            <div style="font-size:10px; letter-spacing:0.12em; text-transform:uppercase; color:${border};">
              ${item.def.rarity}
            </div>
            <div style="font-family:var(--font-display); font-size:14px; color:#f2e8d5; margin:4px 0;">
              ${item.discovered ? item.def.name : '??? Undiscovered'}
            </div>
            <div style="font-size:12px; color:#c5a46d;">
              Owned: <strong>${item.count}</strong>
            </div>
          </div>
        `;
      })
      .join('');

    this.gridEl.querySelectorAll('[data-item]').forEach((card) => {
      card.addEventListener('click', () => {
        this.sound.playUIClick();
        this.selectedType = card.getAttribute('data-item') as CollectibleType;
        this.render();
      });
    });

    const achEl = this.root.querySelector('#tr-achievements')!;
    achEl.innerHTML = ACHIEVEMENTS.map((a) => {
      const unlocked = d.achievements.includes(a.id);
      return `
        <div class="meta-box" style="border-color:${unlocked ? '#429b78' : 'rgba(197,164,109,0.2)'}; opacity:${unlocked ? 1 : 0.45};">
          <div class="meta-label" style="color:${unlocked ? '#429b78' : '#c5a46d'};">${unlocked ? 'UNLOCKED' : 'LOCKED'}</div>
          <div class="meta-val" style="font-size:12px;">${a.name}</div>
          <div style="font-size:11px; color:rgba(242,232,213,0.65);">${a.description}</div>
        </div>
      `;
    }).join('');

    this.renderDetail();
  }

  private renderDetail(): void {
    const item = this.inventory.getAllItems().find((i) => i.def.type === this.selectedType)!;
    const rarityCol = RARITY_COLORS[item.def.rarity];

    this.detailEl.innerHTML = `
      <div>
        <div style="font-size:11px; letter-spacing:0.14em; text-transform:uppercase; color:${rarityCol};">
          ${item.def.rarity} Collectible
        </div>
        <h2 style="font-family:var(--font-display); font-size:20px; color:#f2e8d5; margin:4px 0 10px;">
          ${item.discovered ? item.def.name : 'Uncharted Artifact'}
        </h2>
        <div id="tr-3d-host" style="width:100%; height:190px; border:1px solid rgba(197,164,109,0.28); background:#08151d; border-radius:3px; overflow:hidden;"></div>
        <p style="font-size:12px; color:rgba(242,232,213,0.82); margin-top:12px; line-height:1.5;">
          ${item.discovered ? item.def.description : 'Sail dangerous or hidden ocean routes to recover this item.'}
        </p>
        <div class="meta-box" style="margin-top:10px;">
          <div class="meta-label">Discovery Hint</div>
          <div class="meta-val" style="font-size:12px; font-weight:500;">${item.def.discoveryHint}</div>
        </div>
        <div class="meta-box" style="margin-top:8px;">
          <div class="meta-label">Collected Quantity</div>
          <div class="meta-val">${item.count}</div>
        </div>
      </div>
    `;

    const host = this.detailEl.querySelector('#tr-3d-host')!;
    if (!this.previewRenderer) {
      this.previewRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      this.previewRenderer.setSize(296, 190);
      this.previewCam.aspect = 296 / 190;
      this.previewCam.updateProjectionMatrix();
    }
    host.appendChild(this.previewRenderer.domElement);

    if (this.previewMesh) {
      this.previewScene.remove(this.previewMesh);
    }
    const { root } = createCollectibleMesh(this.selectedType);
    this.previewMesh = root;
    this.previewScene.add(this.previewMesh);
  }

  private startPreviewLoop(): void {
    cancelAnimationFrame(this.animId);
    const tick = () => {
      if (!this.root.classList.contains('visible')) return;
      if (this.previewMesh) {
        this.previewMesh.rotation.y += 0.015;
      }
      if (this.previewRenderer) {
        this.previewRenderer.render(this.previewScene, this.previewCam);
      }
      this.animId = requestAnimationFrame(tick);
    };
    tick();
  }
}
