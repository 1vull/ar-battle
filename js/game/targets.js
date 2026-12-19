// =========================================================
// 練習モードのホログラムターゲット
// 実在の人物は判定しません。空間に浮かぶ架空の的だけを扱います。
// 的本体はシェーダーで描画（テクスチャ不要・拡大してもにじまない）。
// =========================================================
import * as THREE from 'three';
import { PRACTICE } from '../config.js';

const DEG = Math.PI / 180;
const HOLO_COLOR = new THREE.Color(0xff7a2e);

const holoVert = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const holoFrag = /* glsl */`
uniform float uTime; uniform float uOpacity; uniform float uFlash; uniform vec3 uColor;
varying vec2 vUv;
float ring(float r, float rad, float w){ return smoothstep(w, 0.0, abs(r - rad)); }
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);
  float a = 0.0;
  a += ring(r, 0.95, 0.04);
  a += ring(r, 0.72, 0.018) * 0.65;
  a += ring(r, 0.48, 0.018) * 0.65;
  a += smoothstep(0.22, 0.19, r) * 0.85;
  a += 0.16 * (1.0 - r);
  a += step(0.84, r) * step(r, 0.9) * step(0.94, abs(sin(ang * 12.0))) * 0.7;
  a += step(0.55, fract(ang / 6.2832 + uTime * 0.12)) * ring(r, 0.83, 0.012) * 0.9;
  float scan = 0.78 + 0.22 * sin(vUv.y * 140.0 - uTime * 7.0);
  float flick = 0.93 + 0.07 * sin(uTime * 41.0);
  vec3 col = mix(uColor, vec3(1.0, 0.95, 0.88), smoothstep(0.22, 0.0, r) * 0.65 + uFlash);
  gl_FragColor = vec4(col, clamp(a * scan * flick * uOpacity, 0.0, 1.0));
}`;

function beamTexture() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 64;
  const g = c.getContext('2d');
  const lg = g.createLinearGradient(0, 64, 0, 0);
  lg.addColorStop(0, 'rgba(255,140,70,0.55)'); lg.addColorStop(1, 'rgba(255,140,70,0)');
  g.fillStyle = lg; g.fillRect(0, 0, 4, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class TargetManager {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.group = new THREE.Group();
    scene.add(this.group);
    const R = PRACTICE.targetRadius;
    this.discGeo = new THREE.PlaneGeometry(R * 2, R * 2);
    this.baseGeo = new THREE.CylinderGeometry(0.085, 0.11, 0.07, 6);
    this.baseMat = new THREE.MeshStandardMaterial({ color: 0x23262b, metalness: 0.7, roughness: 0.4 });
    this.glowGeo = new THREE.TorusGeometry(0.095, 0.008, 6, 24);
    this.glowMat = new THREE.MeshBasicMaterial({ color: HOLO_COLOR, fog: false });
    this.beamGeo = new THREE.CylinderGeometry(R * 0.85, 0.07, 0.3, 20, 1, true).translate(0, 0.15, 0);
    this.beamMat = new THREE.MeshBasicMaterial({ map: beamTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.targets = [];
    this.spawnTimer = 0.4;
    this.raycaster = new THREE.Raycaster();
    this.yawRange = PRACTICE.yawRangeTouch;
    this.pitchRange = PRACTICE.pitchRange;
    this._v = new THREE.Vector3();
    this._center = new THREE.Vector2(0, 0);
    this.time = 0;
    this.onExpire = null;
  }

  setYawRange(deg) { this.yawRange = deg; }
  setPitchRange(r) { this.pitchRange = r; }

  _disposeTarget(t) { this.group.remove(t.obj); t.disc.material.dispose(); }

  clear() {
    for (const t of this.targets) this._disposeTarget(t);
    this.targets.length = 0;
    this.spawnTimer = 0.4;
  }

  _spawn() {
    let dir, tries = 0;
    do {
      const yaw = (Math.random() * 2 - 1) * this.yawRange * DEG;
      const pitch = (this.pitchRange[0] + Math.random() * (this.pitchRange[1] - this.pitchRange[0])) * DEG;
      dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      tries++;
    } while (tries < 8 && this.targets.some((t) => t.dir.angleTo(dir) < 14 * DEG));

    const dist = PRACTICE.distance[0] + Math.random() * (PRACTICE.distance[1] - PRACTICE.distance[0]);
    const R = PRACTICE.targetRadius;
    const obj = new THREE.Group();
    const disc = new THREE.Mesh(this.discGeo, new THREE.ShaderMaterial({
      vertexShader: holoVert, fragmentShader: holoFrag,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uFlash: { value: 0 }, uColor: { value: HOLO_COLOR } },
      // 通常合成：明るいカメラ映像の上でも的が薄くならない
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    const base = new THREE.Group();
    base.add(new THREE.Mesh(this.baseGeo, this.baseMat));
    const glow = new THREE.Mesh(this.glowGeo, this.glowMat); glow.rotation.x = Math.PI / 2; glow.position.y = 0.02;
    const beam = new THREE.Mesh(this.beamGeo, this.beamMat); beam.position.y = 0.035;
    base.add(glow, beam);
    base.position.y = -R - 0.32;
    obj.add(disc, base);
    const basePos = dir.clone().multiplyScalar(dist);
    obj.position.copy(basePos);
    this.group.add(obj);

    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const moving = Math.random() < 0.3;
    this.targets.push({
      obj, disc, base, dir, basePos, right,
      age: 0, life: PRACTICE.targetLifetime,
      move: moving ? 0.8 + Math.random() * 0.8 : 0,
      phase: Math.random() * Math.PI * 2,
      speed: 0.8 + Math.random() * 0.8,
    });
  }

  update(dt, active) {
    this.time += dt;
    if (active) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.targets.length < PRACTICE.maxTargets) {
        this._spawn();
        this.spawnTimer = PRACTICE.spawnInterval * (0.7 + Math.random() * 0.6);
      }
    }
    const camPos = this.camera.position;
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      if (active) t.age += dt;
      const appear = Math.min(1, t.age / 0.35);
      const e = 1 - Math.pow(1 - appear, 3);
      t.obj.position.copy(t.basePos);
      if (t.move) t.obj.position.addScaledVector(t.right, Math.sin(t.age * t.speed + t.phase) * t.move);
      t.obj.position.y += Math.sin(t.age * 1.7 + t.phase) * 0.05;
      // 本体は水平回転だけカメラに向け、円盤はカメラに正対
      this._v.set(camPos.x, t.obj.position.y, camPos.z);
      t.obj.lookAt(this._v);
      t.disc.lookAt(camPos);
      t.disc.scale.set(Math.max(0.001, e), Math.max(0.001, appear < 1 ? e * (0.3 + 0.7 * e) : 1), 1);
      const remain = t.life - t.age;
      const u = t.disc.material.uniforms;
      u.uTime.value = this.time + t.phase;
      u.uOpacity.value = (remain < 1.2 ? (Math.sin(t.age * 22) > 0 ? 1 : 0.3) : 1) * e;
      u.uFlash.value = Math.max(0, 1 - appear * 2) * 0.8;
      if (remain <= 0) { this._remove(i); this.onExpire?.(); }
    }
  }

  _remove(i) {
    this._disposeTarget(this.targets[i]);
    this.targets.splice(i, 1);
  }

  _hit() {
    this.raycaster.setFromCamera(this._center, this.camera);
    const hits = this.raycaster.intersectObjects(this.targets.map((t) => t.disc), false);
    for (const h of hits) {
      const t = this.targets.find((x) => x.disc === h.object);
      const local = t.disc.worldToLocal(h.point.clone());
      const r = Math.hypot(local.x, local.y) / PRACTICE.targetRadius;
      if (r <= 1) return { t, r };
    }
    return null;
  }

  /** 画面中央（照準）からレイを飛ばして判定。当たれば { point, quat, center } */
  shoot() {
    const h = this._hit();
    if (!h) return null;
    const { t, r } = h;
    const point = new THREE.Vector3(); t.disc.getWorldPosition(point);
    const quat = new THREE.Quaternion(); t.disc.getWorldQuaternion(quat);
    this._remove(this.targets.indexOf(t));
    return { point, quat, center: r <= PRACTICE.centerRatio };
  }

  isAimingAtTarget() { return this.targets.length > 0 && !!this._hit(); }

  /** 画面外の的の方向（ラジアン、画面右=0、上=+） */
  offscreenDirections(aspect) {
    const out = [];
    const tanY = Math.tan((this.camera.fov * DEG) / 2);
    const tanX = tanY * aspect;
    for (const t of this.targets) {
      this._v.copy(t.obj.position).applyMatrix4(this.camera.matrixWorldInverse);
      const v = this._v;
      const inFront = v.z < 0;
      const nx = inFront ? v.x / (-v.z * tanX) : 0;
      const ny = inFront ? v.y / (-v.z * tanY) : 0;
      if (inFront && Math.abs(nx) < 1 && Math.abs(ny) < 1) continue;
      let ang = Math.atan2(v.y, v.x);
      if (!isFinite(ang) || (Math.abs(v.x) < 1e-3 && Math.abs(v.y) < 1e-3)) ang = -Math.PI / 2;
      out.push(ang);
    }
    return out;
  }

  dispose() {
    this.clear();
    [this.discGeo, this.baseGeo, this.glowGeo, this.beamGeo].forEach((g) => g.dispose());
    [this.baseMat, this.glowMat, this.beamMat].forEach((m) => m.dispose());
    this.scene.remove(this.group);
  }
}
