// =========================================================
// HUD（カメラ映像の上に重ねる表示）
// ここは「表示するだけ」。ゲームのルールは持ちません。
// =========================================================
const $ = (id) => document.getElementById(id);
const RING = 276.46;

export class Hud {
  constructor() {
    this.el = $('hud');
    this.hpFill = $('hud-hp-fill');
    this.hpNum = $('hud-hp-num');
    this.timer = $('hud-timer');
    this.score = $('hud-score');
    this.mag = $('hud-mag');
    this.reserve = $('hud-reserve');
    this.weaponName = $('hud-weapon-name');
    this.pips = $('hud-ammo-pips');
    this.crosshair = $('crosshair');
    this.hitmarker = $('hitmarker');
    this.toast = $('hud-toast');
    this.popups = $('score-popups');
    this.indicators = $('indicators');
    this.reloadRing = $('reload-progress');
    this.btnReload = $('btn-reload');
    this.btnFire = $('btn-fire');
    this.countdown = $('countdown');
    this._indPool = [];
    this._toastTimer = 0;
    this._spreadTimer = 0;
    this._last = {};
  }

  setLefty(on) { this.el.classList.toggle('lefty', on); }

  setVersus(on) {
    this.el.classList.toggle('versus', on);
    $('hud-opp').classList.toggle('hidden', !on);
  }

  setOppHp(hp, max) {
    if (max) this._oppMax = max;
    const m = this._oppMax || 100;
    $('hud-opp-num').textContent = Math.ceil(hp);
    $('hud-opp-fill').style.width = Math.max(0, (hp / m) * 100) + '%';
  }

  setWeapon(def) {
    this.weaponName.textContent = def.name;
    this.pips.innerHTML = '';
    // 弾数が多い武器は5発で1目盛り
    this._pipUnit = def.magSize > 30 ? 5 : 1;
    const n = Math.ceil(def.magSize / this._pipUnit);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i++) frag.appendChild(document.createElement('i'));
    this.pips.appendChild(frag);
  }

  _set(key, el, v, prop = 'textContent') {
    if (this._last[key] === v) return;
    this._last[key] = v; el[prop] = v;
  }

  updateState(s) {
    const hpPct = Math.round((s.hp / s.maxHp) * 100);
    if (this._last.hp !== hpPct) {
      this._last.hp = hpPct;
      this.hpFill.style.width = hpPct + '%';
      this.hpFill.classList.toggle('low', hpPct <= 30);
      this.hpNum.textContent = Math.ceil(s.hp);
    }
    const sec = Math.ceil(s.timeLeft);
    const tt = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
    if (this._last.timer !== tt) {
      this._last.timer = tt;
      this.timer.textContent = tt;
      this.timer.classList.toggle('urgent', sec <= 10);
    }
    this._set('score', this.score, String(s.score));
  }

  updateAmmo(w) {
    const key = `${w.mag}/${w.reserve}/${w.reloading}`;
    if (this._last.ammo === key) return;
    this._last.ammo = key;
    this.mag.textContent = w.mag;
    this.reserve.textContent = w.reserve;
    const ratio = w.mag / w.def.magSize;
    this.mag.classList.toggle('empty', w.mag === 0);
    this.mag.classList.toggle('low', w.mag > 0 && ratio <= 0.25);
    const filled = Math.ceil(w.mag / this._pipUnit);
    [...this.pips.children].forEach((p, i) => p.classList.toggle('used', i >= filled));
    const blocked = w.reloading || (w.mag === 0);
    this.btnFire.classList.toggle('blocked', blocked);
    this.crosshair.classList.toggle('disabled', blocked);
    this.btnReload.classList.toggle('suggest', !w.reloading && ratio <= 0.25 && w.reserve > 0);
  }

  setReloadProgress(p) {
    const off = RING * (1 - p);
    if (this._last.ring === off) return;
    this._last.ring = off;
    this.reloadRing.style.strokeDashoffset = p > 0 ? off : RING;
  }

  onFire() {
    this.crosshair.classList.add('spread');
    clearTimeout(this._spreadTimer);
    this._spreadTimer = setTimeout(() => this.crosshair.classList.remove('spread'), 90);
  }

  setOnTarget(on) {
    if (this._last.onT === on) return;
    this._last.onT = on;
    this.crosshair.classList.toggle('on-target', on);
  }

  showHit(center, points, label, prefix = '+') {
    const hm = this.hitmarker;
    hm.classList.remove('show', 'center');
    void hm.offsetWidth; // アニメーション再始動
    hm.classList.add('show');
    if (center) hm.classList.add('center');
    const p = document.createElement('div');
    p.className = 'score-pop' + (center ? ' center' : '');
    const tag = label ?? (center ? 'CENTER' : '');
    p.innerHTML = tag ? `${prefix}${points}<small>${tag}</small>` : `${prefix}${points}`;
    this.popups.appendChild(p);
    setTimeout(() => p.remove(), 820);
  }

  showToast(text, ms = 900) {
    this.toast.textContent = text;
    this.toast.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toast.classList.remove('show'), ms);
  }

  // 画面外の的の方向を矢印で示す
  updateIndicators(angles, w, h) {
    while (this._indPool.length < angles.length) {
      const d = document.createElement('div');
      d.className = 'indicator';
      this.indicators.appendChild(d);
      this._indPool.push(d);
    }
    const cx = w / 2, cy = h / 2;
    const rx = w / 2 - 34, ry = h / 2 - 90;
    this._indPool.forEach((d, i) => {
      if (i >= angles.length) { d.style.display = 'none'; return; }
      const a = angles[i];
      // 画面座標はyが下向きなので反転
      const x = cx + Math.cos(a) * rx;
      const y = cy - Math.sin(a) * ry;
      d.style.display = 'block';
      d.style.transform = `translate(${x}px, ${y}px) rotate(${-a}rad)`;
    });
  }

  showCountdown(text) {
    const c = this.countdown;
    if (text == null) { c.classList.add('hidden'); return; }
    c.classList.remove('hidden');
    c.classList.toggle('go', text === 'GO');
    c.textContent = text;
  }

  reset() {
    this._last = {};
    this.indicators.innerHTML = ''; this._indPool = [];
    this.popups.innerHTML = '';
    this.setReloadProgress(0);
    this.toast.classList.remove('show');
  }
}
