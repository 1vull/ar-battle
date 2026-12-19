// =========================================================
// 画面（ホーム・装備・設定・開発中など）の切り替えと表示
// =========================================================
import { WEAPONS, APP_VERSION } from '../config.js';
import { settings } from '../core/settings.js';

const SCREENS = ['home', 'battle', 'equipment', 'settings', 'safety', 'camera-error'];

export class Screens {
  constructor({ onNavigate } = {}) {
    this.onNavigate = onNavigate;
    this.current = 'home';
    document.getElementById('build-ver').textContent = 'v' + APP_VERSION;

    document.addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]');
      if (go) this.show(go.dataset.go);
    });

    this._renderEquipment();
    this._bindSettings();
  }

  show(name) {
    SCREENS.forEach((s) => document.getElementById('screen-' + s).classList.toggle('hidden', s !== name));
    this.current = name;
    this.onNavigate?.(name);
  }

  hideAll() {
    SCREENS.forEach((s) => document.getElementById('screen-' + s).classList.add('hidden'));
    this.current = null;
  }

  _renderEquipment() {
    const list = document.getElementById('equip-list');
    const statRow = (label, v) => `<div class="stat"><span>${label}</span><div class="stat-bar"><i style="width:${v}%"></i></div><b>${v}</b></div>`;
    list.innerHTML = Object.values(WEAPONS).map((w) => `
      <div class="equip-card ${w.unlocked ? '' : 'locked'}">
        <div class="equip-head">
          <div><div class="equip-name">${w.fullName}</div><div class="equip-type">${w.type}</div></div>
          ${w.unlocked ? '<span class="menu-tag">装備中</span>' : '<span class="menu-tag dev">開発中</span>'}
        </div>
        ${statRow('威力', w.stats.damage)}${statRow('連射', w.stats.fireRate)}${statRow('精度', w.stats.accuracy)}${statRow('機動性', w.stats.mobility)}
        ${w.unlocked ? `<div class="note">装弾数 ${w.magSize} ／ 予備 ${w.reserve} ／ リロード ${(w.reloadTime / 1000).toFixed(1)}秒</div>` : ''}
      </div>`).join('');
  }

  _bindSettings() {
    const vol = document.getElementById('set-volume');
    const volVal = document.getElementById('set-volume-val');
    vol.value = settings.get('volume');
    volVal.textContent = settings.get('volume');
    vol.addEventListener('input', () => {
      volVal.textContent = vol.value;
      settings.set('volume', Number(vol.value));
    });

    const seg = (id, key) => {
      const el = document.getElementById(id);
      const paint = () => el.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.get(key)));
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        settings.set(key, b.dataset.v);
        paint();
      });
      paint();
    };
    seg('set-quality', 'quality');
    seg('set-gyro', 'gyro');
    seg('set-lefty', 'lefty');
    seg('set-fps', 'fps');
  }
}
