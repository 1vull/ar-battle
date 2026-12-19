// =========================================================
// 武器（＋手と腕）のアニメーション
// ・待機：呼吸のようなゆるい揺れ
// ・視点移動：ばねで少し遅れて追従（スマホを振ると武器に重さが出る）
// ・射撃：位置と角度の2系統のばねで反動、ランダムな横ぶれ
// ・リロード：傾け → 左手が弾倉へ → 抜く → 差す → チャージングハンドルを引く
// =========================================================
import * as THREE from 'three';
import { PlayerHands } from './hands.js';

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const seg = (p, a, b) => ease((p - a) / (b - a));
const clamp = THREE.MathUtils.clamp;

class Spring {
  constructor(k, c) { this.k = k; this.c = c; this.x = 0; this.v = 0; this.target = 0; }
  step(dt) {
    const a = -this.k * (this.x - this.target) - this.c * this.v;
    this.v += a * dt; this.x += this.v * dt;
    return this.x;
  }
}

export class WeaponAnimator {
  constructor() {
    this.rig = null;
    this.hands = null;
    this.holder = new THREE.Group();
    this.basePos = new THREE.Vector3(0.14, -0.2, -0.46);
    this.baseRot = new THREE.Euler(0, 0.06, 0);
    this.kickZ = new Spring(320, 26);
    this.kickPitch = new Spring(200, 18);
    this.kickYaw = new Spring(180, 16);
    this.swayX = new Spring(90, 13);
    this.swayY = new Spring(90, 13);
    this.reload = null;
    this.equip = 1;
    this.onReloadEvent = null;
    this._magHome = null;
  }

  attach(rig) {
    if (this.rig) { this.holder.remove(this.rig.root); this.hands?.dispose(); this.hands = null; }
    this.rig = rig;
    this.holder.add(rig.root);
    this._magHome = rig.mag ? { p: rig.mag.position.clone(), q: rig.mag.quaternion.clone() } : null;
    this._chHome = rig.charging ? rig.charging.position.z : 0;
    if (rig.anchors) this.hands = new PlayerHands(rig, this.holder);
    this.equip = 0;
  }

  // 画面比率に合わせて武器の位置を調整
  layout(aspect) {
    if (aspect < 1) {
      this.basePos.set(0.07, -0.19, -0.62);
      this.baseRot.set(0.03, 0.13, 0);
      this.holder.scale.setScalar(0.82);
    } else {
      this.basePos.set(0.15, -0.19, -0.48);
      this.baseRot.set(0.0, 0.08, 0);
      this.holder.scale.setScalar(1);
    }
  }

  kick(strength = 1) {
    this.kickZ.v += 3.2 * strength;
    this.kickPitch.v += 4.5 * strength * (0.85 + Math.random() * 0.3);
    this.kickYaw.v += (Math.random() - 0.5) * 2.4 * strength;
  }

  startReload(durationMs) {
    this.reload = { t: 0, duration: durationMs / 1000, fired: new Set() };
  }

  cancelReload() {
    this.reload = null;
    if (this.rig?.mag && this._magHome) { this.rig.mag.position.copy(this._magHome.p); this.rig.mag.quaternion.copy(this._magHome.q); }
    if (this.rig?.charging) this.rig.charging.position.z = this._chHome;
  }

  _emit(name, at, p) {
    if (p >= at && !this.reload.fired.has(name)) { this.reload.fired.add(name); this.onReloadEvent?.(name); }
  }

  update(dt, time, lookDelta) {
    if (!this.rig) return;
    const h = this.holder;
    h.position.copy(this.basePos);
    h.rotation.copy(this.baseRot);

    // 構え（登場）
    if (this.equip < 1) this.equip = Math.min(1, this.equip + dt * 2.4);
    const eq = 1 - ease(this.equip);
    h.position.y -= eq * 0.24;
    h.rotation.x -= eq * 0.55;
    h.rotation.z += eq * 0.2;

    // 待機時の揺れ（呼吸）
    h.position.x += Math.sin(time * 0.95) * 0.0032;
    h.position.y += Math.sin(time * 1.9) * 0.0024;
    h.rotation.z += Math.sin(time * 0.8) * 0.007;
    h.rotation.x += Math.sin(time * 1.5) * 0.0035;

    // 視点移動への追従（角速度ベースなので30/60fpsで同じ見え方）
    const idt = dt > 0 ? 1 / dt : 60;
    this.swayX.target = clamp(-lookDelta.x * idt * 0.018, -0.075, 0.075);
    this.swayY.target = clamp(-lookDelta.y * idt * 0.018, -0.055, 0.055);
    const sx = this.swayX.step(dt), sy = this.swayY.step(dt);
    h.rotation.y += sx; h.position.x += sx * 0.16;
    h.rotation.x += sy; h.position.y += sy * 0.1;
    h.rotation.z -= sx * 0.35;

    // 反動
    const kz = this.kickZ.step(dt), kp = this.kickPitch.step(dt), ky = this.kickYaw.step(dt);
    h.position.z += Math.max(-0.01, kz) * 0.05;
    h.position.y += kp * 0.006;
    h.rotation.x += kp * 0.06;
    h.rotation.y += ky * 0.02;
    h.rotation.z += ky * 0.03;

    // リロード
    let magBlend = 0;
    const mag = this.rig.mag;
    if (this.reload) {
      this.reload.t += dt;
      const p = Math.min(1, this.reload.t / this.reload.duration);
      const tilt = seg(p, 0, 0.16) * (1 - seg(p, 0.84, 1));
      h.rotation.z += 0.5 * tilt;
      h.rotation.x += 0.16 * tilt;
      h.rotation.y -= 0.1 * tilt;
      h.position.y -= 0.03 * tilt;
      h.position.x -= 0.035 * tilt;
      magBlend = seg(p, 0.06, 0.18) * (1 - seg(p, 0.76, 0.88));

      if (mag && this._magHome) {
        const out = seg(p, 0.18, 0.38), inn = seg(p, 0.52, 0.72);
        const drop = out * (1 - inn);
        mag.position.copy(this._magHome.p);
        mag.position.y -= drop * 0.34;
        mag.position.z += drop * 0.05;
        mag.position.x -= drop * 0.04;
        mag.quaternion.copy(this._magHome.q);
        mag.rotateX(drop * 0.45);
        // 最初の数cmは「引き抜く」感じでまっすぐ
        const unseat = seg(p, 0.18, 0.22) * (1 - seg(p, 0.68, 0.72));
        mag.position.y -= unseat * 0.01;
        const seat = seg(p, 0.72, 0.75) * (1 - seg(p, 0.75, 0.82));
        h.position.y += seat * 0.012;
        h.rotation.x -= seat * 0.03;
      }
      // チャージングハンドル
      const cock = seg(p, 0.84, 0.88) * (1 - seg(p, 0.9, 0.95));
      if (this.rig.charging) this.rig.charging.position.z = this._chHome + cock * 0.06;
      h.position.z += cock * 0.02;
      h.rotation.x += cock * 0.04;

      this._emit('grab', 0.12, p);
      this._emit('magOut', 0.2, p);
      this._emit('magIn', 0.72, p);
      this._emit('charge', 0.85, p);
      if (p >= 1) this.cancelReload();
    }
    this.hands?.update(magBlend);
  }
}
