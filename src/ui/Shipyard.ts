import { SHIP_CATALOG, ShipId } from '../config/ships';
import { COSMETIC_CATALOG, EconomyManager } from '../economy/EconomyManager';
import { GameStateManager, UpgradeKey } from '../state/GameState';
import { SoundEngine } from '../audio/SoundEngine';

const UPGRADE_LIST: {
  key: UpgradeKey;
  name: string;
  desc: string;
  formatStat: (rank: number, bonuses: ReturnType<GameStateManager['getGameplayBonuses']>) => string;
}[] = [
  { key: 'hullIntegrity', name: 'Reinforced Oak Hull', desc: '+25 Flagship Hull per rank', formatStat: (r, b) => `${b.shipDef.baseHull + r * 25} HP` },
  { key: 'shipSpeed', name: 'Trimmed Brigantine Rig', desc: '+7% Max Sailing Speed', formatStat: (r, b) => `${(b.shipDef.maxSpeed * (1 + r * 0.07)).toFixed(1)} m/s` },
  { key: 'acceleration', name: 'Streamlined Cutwater', desc: '+10% Acceleration', formatStat: (r) => `+${r * 10}%` },
  { key: 'turnRate', name: 'Balanced Rudder Gear', desc: '+8% Turn Responsiveness', formatStat: (r, b) => `${(b.shipDef.turnSpeed * (1 + r * 0.08)).toFixed(2)} rad/s` },
  { key: 'cannonPower', name: 'Heavy Iron Shot', desc: '+16% Cannon Damage', formatStat: (r) => `${Math.round(42 * (1 + r * 0.16))} dmg` },
  { key: 'harpoonPower', name: 'Barbed Abyssal Winch', desc: '+18% Harpoon Damage', formatStat: (r) => `${Math.round(48 * (1 + r * 0.18))} dmg` },
  { key: 'missileCapacity', name: 'Stormfire Magazine', desc: '+2 Stormfire Missiles', formatStat: (r) => `${4 + r * 2} ammo` },
  { key: 'reloadSpeed', name: 'Veteran Gun Crew', desc: '-8% Weapon Cooldown', formatStat: (r) => `-${r * 8}% CD` },
  { key: 'cargoCapacity', name: 'Expanded Hold', desc: '+60 Cargo Capacity', formatStat: (r, b) => `${b.shipDef.cargoCapacity + r * 60}` },
  { key: 'collectionRadius', name: 'Salvage Grappling Nets', desc: '+2.5m Collection Radius', formatStat: (r) => `+${(r * 2.5).toFixed(1)}m` },
  { key: 'escortProtection', name: 'Escort Planking', desc: '+25 Escort Hull Integrity', formatStat: (r) => `${100 + r * 25} HP` },
  { key: 'windBoost', name: 'Gale-Catcher Sails', desc: '+0.55s Full Sail Boost', formatStat: (r) => `${(2.6 + r * 0.55).toFixed(1)}s` },
];

export class Shipyard {
  private root: HTMLElement;
  private panelEl!: HTMLElement;
  private balanceEl!: HTMLElement;
  private activeTab: 'fleet' | 'upgrades' | 'cosmetics' = 'fleet';

  constructor(
    container: HTMLElement,
    private state: GameStateManager,
    private economy: EconomyManager,
    private sound: SoundEngine,
    private onCustomizationChanged: () => void,
    private onBack: () => void
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen-layer shipyard-layer';
    this.root.innerHTML = `
      <div class="screen-header hud-interactive">
        <div>
          <div class="screen-title">ROYAL DRY-DOCK & SHIPYARD</div>
          <div style="font-size:12px; color:rgba(242,232,213,0.72);">
            Drag across the left viewport to inspect your vessel &bull; <span id="sy-balances"></span>
          </div>
        </div>
        <button class="nautical-btn" id="sy-back">Return to Title</button>
      </div>

      <div class="shipyard-grid">
        <div class="nautical-panel shipyard-panel hud-interactive" id="sy-panel"></div>
      </div>
    `;
    container.appendChild(this.root);

    this.panelEl = this.root.querySelector('#sy-panel')!;
    this.balanceEl = this.root.querySelector('#sy-balances')!;
    this.root.querySelector('#sy-back')!.addEventListener('click', () => {
      this.sound.playUIClick();
      this.onBack();
    });
  }

  public setVisible(visible: boolean): void {
    this.root.classList.toggle('visible', visible);
    if (visible) this.render();
  }

  private render(): void {
    const d = this.state.data;
    this.balanceEl.innerHTML = `
      <strong style="color:#c5a46d;">${d.gold} Gold</strong> &bull;
      <strong style="color:#429b78;">${d.emeralds} Emeralds</strong> &bull;
      <strong style="color:#9c78c4;">${d.relics} Relics</strong>
    `;

    const tabsHtml = `
      <div class="region-tabs" style="margin-bottom:6px;">
        <button class="region-tab ${this.activeTab === 'fleet' ? 'active' : ''}" data-sytab="fleet">Fleet (5 Ships)</button>
        <button class="region-tab ${this.activeTab === 'upgrades' ? 'active' : ''}" data-sytab="upgrades">Upgrades (12)</button>
        <button class="region-tab ${this.activeTab === 'cosmetics' ? 'active' : ''}" data-sytab="cosmetics">Hull, Sails & Gear</button>
      </div>
    `;

    let bodyHtml = '';
    if (this.activeTab === 'fleet') {
      bodyHtml = (Object.keys(SHIP_CATALOG) as ShipId[])
        .map((id) => {
          const ship = SHIP_CATALOG[id];
          const owned = d.ownedShips.includes(id);
          const equipped = d.equippedShip === id;
          const canBuy = this.economy.canAfford(ship.costGold, ship.costEmeralds, ship.costRelics);
          const costLabel = `${ship.costGold}G${ship.costEmeralds ? ` • ${ship.costEmeralds}E` : ''}${
            ship.costRelics ? ` • ${ship.costRelics}R` : ''
          }`;
          return `
            <div class="upgrade-card" style="flex-direction:column; align-items:stretch;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <div>
                  <div style="font-family:var(--font-display); font-size:14px; color:#f2e8d5;">${ship.name}</div>
                  <div style="font-size:10px; color:#c5a46d; text-transform:uppercase;">${ship.role}</div>
                </div>
                <button class="nautical-btn ${equipped ? 'emerald' : owned || canBuy ? 'primary' : ''}" data-ship="${id}" ${
            equipped || (!owned && !canBuy) ? 'disabled' : ''
          } style="padding:6px 12px; font-size:11px;">
                  ${equipped ? 'EQUIPPED' : owned ? 'EQUIP' : costLabel}
                </button>
              </div>
              <div style="font-size:11px; color:rgba(242,232,213,0.7); margin-top:4px;">${ship.description}</div>
              <div style="font-size:10px; color:#9eb3bd; margin-top:4px;">
                Hull: ${ship.baseHull} &bull; Speed: ${ship.maxSpeed} &bull; Turn: ${ship.turnSpeed} &bull; Cargo: ${ship.cargoCapacity}
              </div>
            </div>
          `;
        })
        .join('');
    } else if (this.activeTab === 'upgrades') {
      const bonuses = this.state.getGameplayBonuses();
      bodyHtml = UPGRADE_LIST.map((u) => {
        const rank = d.upgrades[u.key] || 0;
        const cost = this.state.getUpgradeCost(u.key);
        const maxed = rank >= 5;
        const canAfford = this.economy.canAfford(cost) && !maxed;
        const curStat = u.formatStat(rank, bonuses);
        const nextStat = maxed ? 'MAX' : u.formatStat(rank + 1, bonuses);
        const pips = Array.from({ length: 5 }, (_, idx) => `<span class="pip ${idx < rank ? 'filled' : ''}"></span>`).join('');
        return `
          <div class="upgrade-card">
            <div>
              <div style="font-size:13px; font-weight:600; color:#f2e8d5;">${u.name}</div>
              <div style="font-size:11px; color:rgba(242,232,213,0.65);">${u.desc} (${curStat} → ${nextStat})</div>
              <div class="pips">${pips}</div>
            </div>
            <button class="nautical-btn ${canAfford ? 'primary' : ''}" data-upg="${u.key}" ${
          canAfford ? '' : 'disabled'
        } style="padding:7px 12px; font-size:11px;">
              ${maxed ? 'MAX' : `${cost} G`}
            </button>
          </div>
        `;
      }).join('');
    } else {
      bodyHtml = Object.entries(COSMETIC_CATALOG)
        .map(([cid, item]) => {
          const owned = d.customization.unlockedCosmetics.includes(cid);
          const equipVal = cid === 'crimson_flame' ? 'crimson' : cid;
          const equipped = (d.customization as unknown as Record<string, unknown>)[item.category] === equipVal;
          const canBuy = this.economy.canAfford(item.costGold, item.costEmeralds, 0);
          const costStr = `${item.costGold}G${item.costEmeralds ? ` • ${item.costEmeralds}E` : ''}`;
          return `
            <div class="upgrade-card">
              <div>
                <div style="font-size:12px; font-weight:600; color:#f2e8d5;">${item.name}</div>
                <div style="font-size:10px; color:#c5a46d; text-transform:uppercase;">${item.category}</div>
              </div>
              <button class="nautical-btn ${equipped ? 'emerald' : owned || canBuy ? 'primary' : ''}" data-cos="${cid}" ${
            equipped || (!owned && !canBuy) ? 'disabled' : ''
          } style="padding:6px 11px; font-size:10px;">
                ${equipped ? 'EQUIPPED' : owned ? 'EQUIP (OWNED)' : costStr}
              </button>
            </div>
          `;
        })
        .join('');
    }

    this.panelEl.innerHTML = `${tabsHtml}${bodyHtml}`;

    this.panelEl.querySelectorAll('[data-sytab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.sound.playUIClick();
        this.activeTab = b.getAttribute('data-sytab') as typeof this.activeTab;
        this.render();
      });
    });

    this.panelEl.querySelectorAll('[data-ship]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-ship') as ShipId;
        const res = this.economy.purchaseOrEquipShip(sid);
        if (res.ok) {
          this.sound.playUnlockPurchase();
          this.onCustomizationChanged();
          this.render();
        } else {
          this.sound.playUIInvalid();
        }
      });
    });

    this.panelEl.querySelectorAll('[data-upg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-upg') as UpgradeKey;
        if (this.economy.purchaseUpgrade(key)) {
          this.sound.playUnlockPurchase();
          this.render();
        } else {
          this.sound.playUIInvalid();
        }
      });
    });

    this.panelEl.querySelectorAll('[data-cos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-cos')!;
        const res = this.economy.purchaseOrEquipCosmetic(cid);
        if (res.ok) {
          this.sound.playUnlockPurchase();
          this.onCustomizationChanged();
          this.render();
        } else {
          this.sound.playUIInvalid();
        }
      });
    });
  }
}
