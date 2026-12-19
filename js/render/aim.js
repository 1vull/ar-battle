// =========================================================
// 照準の向き（ワールドカメラの回転）
// ・ジャイロ：スマホの向きで狙う（iPhoneは許可ダイアログが必要）
// ・ドラッグ：画面をなぞって狙う（ジャイロが使えない／OFFのとき）
// =========================================================
import * as THREE from 'three';

const DEG = Math.PI / 180;
const zee = new THREE.Vector3(0, 0, 1);
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // カメラを背面向きに
const euler = new THREE.Euler();
const tmpQ = new THREE.Quaternion();
const fwd = new THREE.Vector3();

export async function requestGyroPermission() {
  // ユーザーのタップ処理の中で「最初に」呼ぶ必要があります（iOSの制約）
  if (typeof window.DeviceOrientationEvent === 'undefined') return false;
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    try {
      const r = await DeviceOrientationEvent.requestPermission();
      return r === 'granted';
    } catch { return false; }
  }
  return true; // Android等は許可不要
}

export class AimController {
  constructor(camera, surface) {
    this.camera = camera;
    this.surface = surface;
    this.mode = 'touch';
    this.ori = null;
    this.yawOffset = new THREE.Quaternion();
    this.target = new THREE.Quaternion();
    // ドラッグ用
    this.yaw = 0; this.pitch = 0;
    this._drag = null;
    // 武器の揺れに使う、前フレームからの視点移動量
    this.lookDelta = { x: 0, y: 0 };
    this._prevYaw = 0; this._prevPitch = 0;

    this._onOri = (e) => { if (e.alpha !== null) this.ori = e; };
    this._onDown = (e) => {
      if (this.mode !== 'touch' || e.target.closest('button, .overlay')) return;
      this._drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    this._onMove = (e) => {
      if (!this._drag || e.pointerId !== this._drag.id) return;
      const s = 0.0042;
      this.yaw -= (e.clientX - this._drag.x) * s;
      this.pitch -= (e.clientY - this._drag.y) * s;
      this.pitch = Math.max(-1.1, Math.min(1.1, this.pitch));
      this._drag.x = e.clientX; this._drag.y = e.clientY;
    };
    this._onUp = (e) => { if (this._drag && e.pointerId === this._drag.id) this._drag = null; };
    surface.addEventListener('pointerdown', this._onDown);
    window.addEventListener('pointermove', this._onMove);
    window.addEventListener('pointerup', this._onUp);
    window.addEventListener('pointercancel', this._onUp);
  }

  // ジャイロが実際にデータを返すか確認してから切り替える
  async useGyro() {
    window.addEventListener('deviceorientation', this._onOri);
    const ok = await new Promise((res) => {
      const t0 = performance.now();
      const check = () => {
        if (this.ori) return res(true);
        if (performance.now() - t0 > 1200) return res(false);
        setTimeout(check, 60);
      };
      check();
    });
    if (!ok) { window.removeEventListener('deviceorientation', this._onOri); this.mode = 'touch'; return false; }
    this.mode = 'gyro';
    this.recenter();
    return true;
  }

  useTouch() {
    window.removeEventListener('deviceorientation', this._onOri);
    this.mode = 'touch';
    this.ori = null;
    this.yaw = 0; this.pitch = 0;
  }

  _screenAngle() {
    const a = screen.orientation?.angle ?? window.orientation ?? 0;
    return a * DEG;
  }

  _deviceQuat(out) {
    const o = this.ori;
    euler.set((o.beta || 0) * DEG, (o.alpha || 0) * DEG, -(o.gamma || 0) * DEG, 'YXZ');
    out.setFromEuler(euler);
    out.multiply(q1);
    out.multiply(q0.setFromAxisAngle(zee, -this._screenAngle()));
    return out;
  }

  // 今向いている方向を「正面」にする
  recenter() {
    if (this.mode === 'gyro' && this.ori) {
      this._deviceQuat(tmpQ);
      fwd.set(0, 0, -1).applyQuaternion(tmpQ);
      const yaw = Math.atan2(-fwd.x, -fwd.z);
      this.yawOffset.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
      this._deviceQuat(this.target);
      this.target.premultiply(this.yawOffset);
      this.camera.quaternion.copy(this.target);
    } else {
      this.yaw = 0; this.pitch = 0;
    }
  }

  update() {
    if (this.mode === 'gyro' && this.ori) {
      this._deviceQuat(this.target);
      this.target.premultiply(this.yawOffset);
      this.camera.quaternion.slerp(this.target, 0.55); // 細かい震えを軽く抑える
    } else {
      euler.set(this.pitch, this.yaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(euler);
    }
    this.camera.updateMatrixWorld();

    fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const yaw = Math.atan2(-fwd.x, -fwd.z);
    const pitch = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
    let dy = yaw - this._prevYaw;
    if (dy > Math.PI) dy -= Math.PI * 2;
    if (dy < -Math.PI) dy += Math.PI * 2;
    this.lookDelta.x = dy;
    this.lookDelta.y = pitch - this._prevPitch;
    this._prevYaw = yaw; this._prevPitch = pitch;
  }

  dispose() {
    window.removeEventListener('deviceorientation', this._onOri);
    this.surface.removeEventListener('pointerdown', this._onDown);
    window.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointerup', this._onUp);
    window.removeEventListener('pointercancel', this._onUp);
  }
}
