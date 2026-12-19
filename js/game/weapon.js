// =========================================================
// 武器のルール（弾数・連射間隔・リロード）。見た目や音はここでは扱いません。
// =========================================================
import { Emitter } from '../core/events.js';

export class WeaponSystem extends Emitter {
  constructor(def) {
    super();
    this.setWeapon(def);
  }

  setWeapon(def) {
    this.def = def;
    this.mag = def.magSize;
    this.reserve = def.reserve;
    this.reloading = false;
    this.reloadStart = 0;
    this.lastShot = -Infinity;
    this.emit('ammo', this);
  }

  get canReload() { return !this.reloading && this.mag < this.def.magSize && this.reserve > 0; }
  get reloadProgress() {
    if (!this.reloading) return 0;
    return Math.min(1, (performance.now() - this.reloadStart) / this.def.reloadTime);
  }

  /** @returns {'fired'|'empty'|'reloading'|'cooldown'} */
  tryFire(now = performance.now()) {
    if (this.reloading) return 'reloading';
    if (now - this.lastShot < this.def.fireInterval) return 'cooldown';
    if (this.mag <= 0) { this.lastShot = now; return 'empty'; }
    this.mag--;
    this.lastShot = now;
    this.emit('ammo', this);
    return 'fired';
  }

  startReload(now = performance.now()) {
    if (!this.canReload) return false;
    this.reloading = true;
    this.reloadStart = now;
    this.emit('reloadStart', this);
    return true;
  }

  // リロード中に一時停止した場合に、止まっていた時間ぶん開始時刻をずらす
  shiftTime(ms) {
    if (this.reloading) this.reloadStart += ms;
    this.lastShot += ms;
  }

  update(now = performance.now()) {
    if (this.reloading && now - this.reloadStart >= this.def.reloadTime) {
      const need = this.def.magSize - this.mag;
      const take = Math.min(need, this.reserve);
      this.mag += take;
      this.reserve -= take;
      this.reloading = false;
      this.emit('reloadEnd', this);
      this.emit('ammo', this);
    }
  }
}
