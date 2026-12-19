// =========================================================
// 射撃・命中エフェクト
// ・MuzzleFlash : 暖色の発光（正面の星形＋銃身方向の炎）＋一瞬のライト
// ・Smoke       : 銃口から立ちのぼる薄い煙
// ・Shells      : 排莢口から飛ぶ薬莢
// ・HitBursts   : ホログラムターゲットが砕ける破片＋衝撃リング
// どれも起動時に作った部品を使い回す（プール）ので、射撃中にメモリが増えません。
// =========================================================
import * as THREE from 'three';

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const flashStarTex = () => canvasTex(128, (g, s) => {
  const h = s / 2;
  const rg = g.createRadialGradient(h, h, 0, h, h, h);
  rg.addColorStop(0, 'rgba(255,255,245,1)');
  rg.addColorStop(0.12, 'rgba(255,236,170,0.95)');
  rg.addColorStop(0.35, 'rgba(255,170,70,0.45)');
  rg.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = rg; g.fillRect(0, 0, s, s);
  g.globalCompositeOperation = 'lighter';
  g.translate(h, h);
  for (let i = 0; i < 5; i++) {
    g.rotate((Math.PI * 2) / 5 + (Math.random() - 0.5) * 0.4);
    const lg = g.createLinearGradient(0, 0, h, 0);
    lg.addColorStop(0, 'rgba(255,240,200,0.9)'); lg.addColorStop(1, 'rgba(255,150,50,0)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(0, -5); g.lineTo(h * (0.7 + Math.random() * 0.3), 0); g.lineTo(0, 5); g.fill();
  }
});

const flameTex = () => canvasTex(128, (g, s) => {
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const u = x / s, v = Math.abs(y / s - 0.5) * 2;
    const width = 0.85 * (1 - u) ** 0.6 + 0.05;
    let a = Math.max(0, 1 - v / width) * (1 - u) ** 1.2;
    a *= 0.75 + 0.25 * Math.sin(u * 40 + y * 0.3);
    const i = (y * s + x) * 4;
    img.data[i] = 255; img.data[i + 1] = 200 - u * 90; img.data[i + 2] = 120 - u * 100; img.data[i + 3] = Math.max(0, Math.min(255, a * 255));
  }
  g.putImageData(img, 0, 0);
});

const smokeTex = () => canvasTex(64, (g, s) => {
  const h = s / 2;
  for (let i = 0; i < 14; i++) {
    const x = h + (Math.random() - 0.5) * s * 0.35, y = h + (Math.random() - 0.5) * s * 0.35, r = s * (0.18 + Math.random() * 0.18);
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(210,210,210,0.22)'); rg.addColorStop(1, 'rgba(210,210,210,0)');
    g.fillStyle = rg; g.fillRect(0, 0, s, s);
  }
});

const dotTex = () => canvasTex(32, (g, s) => {
  const rg = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(255,170,90,0.9)'); rg.addColorStop(1, 'rgba(255,110,40,0)');
  g.fillStyle = rg; g.fillRect(0, 0, s, s);
});

const additive = (map, color = 0xffffff) => new THREE.MeshBasicMaterial({
  map, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
});

// ---------------------------------------------------------
export class MuzzleFlash {
  constructor(weaponScene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    const star = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), additive(flashStarTex()));
    star.renderOrder = 10;
    this.star = star;
    const fl = flameTex();
    const flameGeo = new THREE.PlaneGeometry(0.2, 0.075).translate(0.1, 0, 0).rotateY(Math.PI / 2);
    this.flames = [0, Math.PI / 2].map((r) => {
      const m = new THREE.Mesh(flameGeo, additive(fl));
      m.rotation.z = r; m.renderOrder = 10;
      return m;
    });
    this.group.add(star, ...this.flames);
    this.light = new THREE.PointLight(0xffb066, 0, 1.4, 1.6); // 強さ0で常駐（付け外しでのシェーダ再生成を防ぐ）
    weaponScene.add(this.light);
    this.time = 0; this.muzzle = null;
  }
  attach(muzzle) { this.muzzle = muzzle; muzzle.add(this.group); }
  fire() {
    this.time = 0.045;
    this.group.visible = true;
    const s = 0.8 + Math.random() * 0.5;
    this.star.scale.setScalar(s);
    this.star.rotation.z = Math.random() * Math.PI;
    this.flames.forEach((f) => { f.scale.set(1, 0.7 + Math.random() * 0.6, 0.7 + Math.random() * 0.7); });
    this.group.rotation.z = Math.random() * Math.PI;
  }
  update(dt) {
    if (this.muzzle) this.muzzle.getWorldPosition(this.light.position);
    if (this.time > 0) {
      this.time -= dt;
      const k = Math.max(0, this.time / 0.045);
      this.star.material.opacity = k;
      this.flames.forEach((f) => (f.material.opacity = k));
      this.light.intensity = 9 * k;
      if (this.time <= 0) { this.group.visible = false; this.light.intensity = 0; }
    }
  }
}

// ---------------------------------------------------------
export class Smoke {
  constructor(scene, count = 14) {
    const tex = smokeTex();
    this.pool = [];
    for (let i = 0; i < count; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false; s.renderOrder = 9;
      s.userData = { v: new THREE.Vector3(), life: 0, max: 1, grow: 0 };
      scene.add(s); this.pool.push(s);
    }
    this.i = 0;
  }
  spawn(pos, amount = 1) {
    if (!this.pool.length) return;
    const s = this.pool[this.i]; this.i = (this.i + 1) % this.pool.length;
    s.position.copy(pos);
    s.userData.v.set((Math.random() - 0.5) * 0.08, 0.08 + Math.random() * 0.08, -0.12 - Math.random() * 0.1);
    s.userData.life = s.userData.max = 0.7 + Math.random() * 0.5;
    s.userData.grow = 0.25 + Math.random() * 0.2;
    s.userData.a = 0.55 * amount;
    s.scale.setScalar(0.03);
    s.material.rotation = Math.random() * Math.PI * 2;
    s.visible = true;
  }
  update(dt) {
    for (const s of this.pool) {
      if (!s.visible) continue;
      const u = s.userData;
      u.life -= dt;
      if (u.life <= 0) { s.visible = false; continue; }
      const t = 1 - u.life / u.max;
      s.position.addScaledVector(u.v, dt);
      u.v.multiplyScalar(1 - dt * 0.8);
      s.scale.setScalar(0.03 + t * u.grow);
      s.material.opacity = u.a * Math.sin(Math.PI * Math.min(1, t * 1.3)) * (1 - t);
      s.material.rotation += dt * 0.4;
    }
  }
  clear() { this.pool.forEach((s) => (s.visible = false)); }
}

// ---------------------------------------------------------
export class Shells {
  constructor(scene, material, count = 8) {
    const geo = new THREE.CylinderGeometry(0.0042, 0.0046, 0.022, 10);
    geo.rotateZ(Math.PI / 2);
    this.pool = [];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, material);
      m.visible = false;
      m.userData = { v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0 };
      scene.add(m); this.pool.push(m);
    }
    this.i = 0;
  }
  spawn(pos) {
    if (!this.pool.length) return;
    const m = this.pool[this.i]; this.i = (this.i + 1) % this.pool.length;
    m.position.copy(pos);
    m.userData.v.set(0.9 + Math.random() * 0.5, 0.7 + Math.random() * 0.4, 0.15 + Math.random() * 0.2);
    m.userData.w.set(Math.random() * 20, Math.random() * 30 + 10, Math.random() * 20);
    m.userData.life = 0.6;
    m.rotation.set(0, 0, 0);
    m.visible = true;
  }
  update(dt) {
    for (const m of this.pool) {
      if (!m.visible) continue;
      const u = m.userData;
      u.life -= dt;
      if (u.life <= 0) { m.visible = false; continue; }
      u.v.y -= 5.5 * dt;
      m.position.addScaledVector(u.v, dt);
      m.rotation.x += u.w.x * dt; m.rotation.y += u.w.y * dt; m.rotation.z += u.w.z * dt;
    }
  }
  clear() { this.pool.forEach((m) => (m.visible = false)); }
}

// ---------------------------------------------------------
export class HitBursts {
  constructor(scene, color = 0xff7a2e, shardCount = 40) {
    this.scene = scene;
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.06, -0.04, 0, 0.07, -0.03, 0, -0.01, 0.07, 0], 3));
    this.shards = [];
    for (let i = 0; i < shardCount; i++) {
      const m = new THREE.Mesh(tri, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.visible = false;
      m.userData = { v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0, max: 1 };
      scene.add(m); this.shards.push(m);
    }
    this.rings = [0, 1, 2, 3].map(() => {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      r.visible = false; r.userData = { life: 0 };
      scene.add(r); return r;
    });
    this.flashes = [0, 1, 2, 3].map(() => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      s.visible = false; s.userData = { life: 0 };
      scene.add(s); return s;
    });
    this.si = 0; this.ri = 0;
  }
  // point: 中心, quat: ターゲットの向き, radius: 半径
  spawn(point, quat, radius = 0.55, center = false) {
    const n = center ? 16 : 11;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
    for (let i = 0; i < n; i++) {
      const m = this.shards[this.si]; this.si = (this.si + 1) % this.shards.length;
      const a = Math.random() * Math.PI * 2, r = Math.random() * radius * 0.9;
      m.position.copy(point).addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r);
      m.quaternion.copy(quat);
      const sp = 1.6 + Math.random() * 2.6;
      m.userData.v.copy(right).multiplyScalar(Math.cos(a) * sp).addScaledVector(up, Math.sin(a) * sp + 0.6).addScaledVector(normal, Math.random() * 1.2);
      m.userData.w.set(Math.random() * 10, Math.random() * 10, Math.random() * 10);
      m.userData.life = m.userData.max = 0.55 + Math.random() * 0.35;
      m.scale.setScalar(radius * (0.8 + Math.random() * 1.2));
      m.visible = true;
    }
    const ring = this.rings[this.ri]; const fl = this.flashes[this.ri]; this.ri = (this.ri + 1) % this.rings.length;
    ring.position.copy(point); ring.quaternion.copy(quat); ring.userData.life = 0.4; ring.userData.r = radius; ring.visible = true;
    fl.position.copy(point); fl.userData.life = 0.18; fl.userData.r = radius * (center ? 3.2 : 2.4); fl.visible = true;
  }
  update(dt) {
    for (const m of this.shards) {
      if (!m.visible) continue;
      const u = m.userData;
      u.life -= dt;
      if (u.life <= 0) { m.visible = false; continue; }
      u.v.y -= 4 * dt; u.v.multiplyScalar(1 - dt * 1.5);
      m.position.addScaledVector(u.v, dt);
      m.rotation.x += u.w.x * dt; m.rotation.y += u.w.y * dt;
      m.material.opacity = u.life / u.max;
    }
    for (const r of this.rings) {
      if (!r.visible) continue;
      r.userData.life -= dt;
      if (r.userData.life <= 0) { r.visible = false; continue; }
      const t = 1 - r.userData.life / 0.4;
      r.scale.setScalar(r.userData.r * (1 + t * 1.6));
      r.material.opacity = (1 - t) * 0.9;
    }
    for (const f of this.flashes) {
      if (!f.visible) continue;
      f.userData.life -= dt;
      if (f.userData.life <= 0) { f.visible = false; continue; }
      const t = f.userData.life / 0.18;
      f.scale.setScalar(f.userData.r * (0.6 + (1 - t) * 0.6));
      f.material.opacity = t;
    }
  }
  clear() { [...this.shards, ...this.rings, ...this.flashes].forEach((m) => (m.visible = false)); }
}
