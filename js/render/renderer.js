// =========================================================
// 3D描画の土台
// ・world  : ターゲット・練習ステージなど「空間に置くもの」（照準の向きで動く）
// ・weapon : 一人称の武器と手（画面に固定）
// 2つのシーンを重ねて描画し、カメラ使用時は背景を透明にして映像を透かします。
// 金属の映り込み用に、部屋の環境マップを起動時に1回だけ生成します。
// =========================================================
import * as THREE from 'three';
import { RoomEnvironment } from '../lib/RoomEnvironment.js';
import { QUALITY_PRESETS } from '../config.js';

export class GameRenderer {
  constructor(canvas, qualityKey) {
    this.canvas = canvas;
    const q = QUALITY_PRESETS[qualityKey];
    this.antialias = q.antialias;

    this.renderer = new THREE.WebGLRenderer({
      canvas, alpha: true, antialias: q.antialias,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    // 環境マップ（反射用）
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.world = new THREE.Scene();
    this.world.environment = this.envMap;
    this.worldCamera = new THREE.PerspectiveCamera(66, 1, 0.05, 80);

    this.weaponScene = new THREE.Scene();
    this.weaponScene.environment = this.envMap;
    this.weaponCamera = new THREE.PerspectiveCamera(48, 1, 0.01, 5);
    this.hemi = new THREE.HemisphereLight(0xe8eef5, 0x1a1c20, 1.0);
    this.key = new THREE.DirectionalLight(0xffffff, 2.2);
    this.key.position.set(1.0, 2.2, 1.2);
    this.fill = new THREE.DirectionalLight(0xbfd0e0, 0.5);
    this.fill.position.set(-1.6, 0.3, 0.6);
    this.weaponScene.add(this.hemi, this.key, this.fill);

    this.width = 1; this.height = 1;
    this.setQuality(qualityKey);
  }

  setQuality(key) {
    this.qualityKey = key;
    this.setPixelRatioCap(QUALITY_PRESETS[key].pixelRatio);
  }

  setPixelRatioCap(cap) {
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, cap);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.worldCamera.aspect = aspect;
    this.worldCamera.updateProjectionMatrix();
    this.weaponCamera.aspect = aspect;
    this.weaponCamera.updateProjectionMatrix();
    this.onResize?.(w, h, aspect);
  }

  /** カメラ映像の明るさ(0〜1)と色味に合わせて、武器側の光と露出を調整 */
  applyLighting(lum, tint) {
    const l = THREE.MathUtils.clamp(lum, 0, 1);
    this.hemi.intensity = 0.35 + l * 1.5;
    this.key.intensity = 0.7 + l * 2.6;
    this.fill.intensity = 0.15 + l * 0.6;
    this.hemi.color.setRGB(0.9, 0.93, 0.97).lerp(tint, 0.45);
    this.key.color.setRGB(1, 1, 1).lerp(tint, 0.3);
    this.weaponScene.environmentIntensity = 0.25 + l * 1.1;
    this.renderer.toneMappingExposure = 0.8 + l * 0.45;
  }

  render() {
    const r = this.renderer;
    r.clear();
    r.render(this.world, this.worldCamera);
    r.clearDepth();
    r.render(this.weaponScene, this.weaponCamera);
  }

  dispose() {
    this.envMap.dispose();
    this.renderer.dispose();
  }
}

// 「自動」品質の初期値を決める（後で実測FPSに応じて下げる）
export function resolveQuality(setting) {
  if (setting !== 'auto') return setting;
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;
  if (mem <= 2 || cores <= 2) return 'low';
  return 'medium';
}

// ---------------------------------------------------------
// カメラ映像の明るさを0.5秒ごとに小さく縮小して測る（端末内処理のみ）
export class LightAdapter {
  constructor(video) {
    this.video = video;
    this.c = document.createElement('canvas');
    this.c.width = 24; this.c.height = 14;
    this.ctx = this.c.getContext('2d', { willReadFrequently: true });
    this.lum = 0.55; this.target = 0.55;
    this.tint = new THREE.Color(1, 1, 1);
    this.tintTarget = new THREE.Color(1, 1, 1);
    this.t = 0;
  }
  update(dt) {
    this.t += dt;
    if (this.t > 0.5 && this.video.readyState >= 2) {
      this.t = 0;
      try {
        this.ctx.drawImage(this.video, 0, 0, 24, 14);
        const d = this.ctx.getImageData(0, 0, 24, 14).data;
        let r = 0, g = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        const n = d.length / 4;
        r /= n * 255; g /= n * 255; b /= n * 255;
        this.target = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const m = Math.max(r, g, b, 0.01);
        this.tintTarget.setRGB(r / m, g / m, b / m).lerp(new THREE.Color(1, 1, 1), 0.5);
      } catch { /* まれに描画前フレームで失敗 */ }
    }
    const k = Math.min(1, dt * 2.5);
    this.lum += (this.target - this.lum) * k;
    this.tint.lerp(this.tintTarget, k);
  }
}
