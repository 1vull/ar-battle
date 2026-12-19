// =========================================================
// プレイヤーの手と腕（タクティカルグローブ＋袖）
// ・手は武器の一部として持たせる → 揺れ・反動で武器と一緒に動く
// ・腕は「手首」と「画面外のひじ」を毎フレーム結ぶ簡易IK → 手から離れない
// ・リロード時は左手がハンドガード → 弾倉へ移動し、弾倉と一緒に動く
// =========================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../lib/RoundedBoxGeometry.js';
import { mergeGeometries } from '../lib/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

// 手の部品を材質ごとに1つのメッシュへまとめる（描画回数の削減）
function bake(group, keep = []) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g);
  });
  const kids = [...group.children].filter((c) => !keep.includes(c));
  kids.forEach((c) => { group.remove(c); c.traverse((o) => o.geometry?.dispose()); });
  for (const [mat, list] of byMat) group.add(new THREE.Mesh(mergeGeometries(list, false), mat));
}

function capsule(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, d.length()), 4, 10), mat);
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}
function rbox(w, h, d, r, mat) {
  return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat);
}
// 楕円体（手のひら・手の甲の丸み）
function ellipsoid(w, h, d, mat) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), mat);
  m.scale.set(w, h, d);
  return m;
}
// 握り込んだ指（トーラスの一部）＋指先
function curledFinger(R, tube, arc, mat, prep) {
  const g = new THREE.Group();
  const geo = new THREE.TorusGeometry(R, tube, 8, 20, arc);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(tube * 1.02, 10, 8), mat);
  tip.position.set(Math.cos(arc) * R, Math.sin(arc) * R, 0);
  const knuckle = new THREE.Mesh(new THREE.SphereGeometry(tube * 1.12, 10, 8), mat);
  knuckle.position.set(R, 0, 0);
  g.add(new THREE.Mesh(geo, mat), tip, knuckle);
  prep(g);
  return g;
}

function buildRightHand(M) {
  const h = new THREE.Group();
  h.name = 'RightHand';
  // 中指・薬指・小指（グリップの右後ろ → 前 → 左へ巻き付く）
  [[0.023, 0.0105, 0.0355], [0.0, 0.0102, 0.034], [-0.022, 0.0092, 0.0315]].forEach(([y, t, R]) => {
    const f = curledFinger(R, t, 3.35, M.gloveLeather, (g) => g.rotation.set(-Math.PI / 2, 0, 0));
    const w = new THREE.Group(); w.add(f); w.rotation.y = -0.55;
    const s = new THREE.Group(); s.add(w); s.scale.set(0.78, 1, 1); s.position.y = y;
    h.add(s);
  });
  // 親指の付け根（グリップ後ろを回り込む）＋親指
  const web = curledFinger(0.03, 0.011, Math.PI * 0.92, M.gloveFabric, (g) => { g.rotation.set(Math.PI / 2, 0, 0); });
  const ww = new THREE.Group(); ww.add(web); ww.scale.set(0.8, 1, 1); ww.position.y = 0.05; h.add(ww);
  h.add(capsule(new THREE.Vector3(-0.024, 0.052, 0.004), new THREE.Vector3(-0.022, 0.066, -0.042), 0.0098, M.gloveLeather));
  // 手の甲・手のひら
  const palm = ellipsoid(0.036, 0.105, 0.075, M.gloveFabric); palm.position.set(0.028, 0.0, 0.008); h.add(palm);
  const plate = rbox(0.01, 0.042, 0.048, 0.004, M.gloveArmor); plate.position.set(0.045, 0.02, 0.0); plate.rotation.y = 0.15; h.add(plate);
  const knuckles = rbox(0.014, 0.078, 0.016, 0.006, M.gloveArmor); knuckles.position.set(0.034, 0.0, -0.028); h.add(knuckles);
  const strap = rbox(0.03, 0.018, 0.058, 0.006, M.gloveLeather); strap.position.set(0.03, -0.05, 0.02); h.add(strap);
  bake(h);
  const wrist = new THREE.Object3D(); wrist.position.set(0.026, -0.066, 0.032); h.add(wrist);
  return { group: h, wrist };
}

function buildLeftHand(M) {
  const h = new THREE.Group();
  h.name = 'LeftHand';
  // 4本の指：左 → 下 → 右側面へ巻き付く（右側から指先が見える）
  [[-0.034, 0.0102], [-0.012, 0.0108], [0.01, 0.0104], [0.03, 0.0094]].forEach(([z, t]) => {
    const f = curledFinger(0.043, t, 3.7, M.gloveLeather, (g) => { g.rotation.z = Math.PI; });
    const w = new THREE.Group(); w.add(f); w.scale.set(1, 1.12, 1); w.position.z = z;
    h.add(w);
  });
  const palm = ellipsoid(0.036, 0.085, 0.1, M.gloveFabric);
  palm.position.set(-0.036, -0.036, 0.004); palm.rotation.z = -0.75; h.add(palm);
  const plate = rbox(0.012, 0.05, 0.06, 0.004, M.gloveArmor);
  plate.position.set(-0.052, -0.048, 0.006); plate.rotation.z = -0.75; h.add(plate);
  h.add(capsule(new THREE.Vector3(-0.038, 0.016, 0.034), new THREE.Vector3(-0.03, 0.046, -0.032), 0.0098, M.gloveLeather));
  const strap = rbox(0.03, 0.03, 0.03, 0.008, M.gloveLeather); strap.position.set(-0.05, -0.062, 0.05); h.add(strap);
  bake(h);
  const wrist = new THREE.Object3D(); wrist.position.set(-0.05, -0.066, 0.06); h.add(wrist);
  return { group: h, wrist };
}

class Arm {
  constructor(M) {
    this.group = new THREE.Group();
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.03, 0.07, 14).translate(0, 0.035, 0), M.gloveLeather);
    const sleeveGeo = new THREE.CylinderGeometry(0.05, 0.037, 1, 16).translate(0, 0.5, 0);
    this.sleeve = new THREE.Mesh(sleeveGeo, M.sleeve);
    this.sleeve.position.y = 0.06;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.007, 6, 18), M.sleeveCuff);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.064;
    this.group.add(cuff, this.sleeve, ring);
    this._d = new THREE.Vector3();
  }
  update(wrist, elbow) {
    this._d.subVectors(elbow, wrist);
    const len = this._d.length();
    this.group.position.copy(wrist);
    this.group.quaternion.setFromUnitVectors(UP, this._d.multiplyScalar(1 / len));
    this.sleeve.scale.y = Math.max(0.05, len - 0.06);
  }
}

export class PlayerHands {
  constructor(rig, holder) {
    const M = rig.materials;
    const a = rig.anchors;
    this.rig = rig; this.holder = holder;

    const R = buildRightHand(M);
    R.group.position.copy(a.grip.position);
    R.group.rotation.x = -a.grip.tilt;
    rig.root.add(R.group);
    this.right = R;
    // 人差し指：引き金に掛ける（武器座標で直接配置）
    R.group.updateMatrix();
    const k = new THREE.Vector3(0.022, 0.046, -0.018).applyMatrix4(R.group.matrix);
    const tip = a.trigger.clone().add(new THREE.Vector3(0.004, -0.004, -0.002));
    const mid = k.clone().lerp(tip, 0.5).add(new THREE.Vector3(0.016, -0.004, 0));
    rig.root.add(capsule(k, mid, 0.0092, M.gloveLeather), capsule(mid, tip, 0.0086, M.gloveLeather));

    const L = buildLeftHand(M);
    rig.root.add(L.group);
    this.left = L;
    this.poseA = { p: a.handguard.position.clone(), q: new THREE.Quaternion() };
    // 弾倉を持つ姿勢（弾倉の座標で）
    this.magOffP = new THREE.Vector3(-0.004, -0.088, -0.012);
    this.magOffQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0.25));
    this._p = new THREE.Vector3(); this._q = new THREE.Quaternion();

    this.armR = new Arm(M); this.armL = new Arm(M);
    holder.add(this.armR.group, this.armL.group);
    // ひじ（武器の基準位置から見た画面外の点）
    this.elbowR = new THREE.Vector3(0.24, -0.36, 0.4);
    this.elbowL = new THREE.Vector3(-0.34, -0.36, 0.16);
    this._w = new THREE.Vector3();
    this.update(0);
  }

  /** @param {number} magBlend 0=ハンドガード 1=弾倉を持つ */
  update(magBlend) {
    const L = this.left.group;
    const mag = this.rig.mag;
    if (magBlend > 0 && mag) {
      this._p.copy(this.magOffP).applyQuaternion(mag.quaternion).add(mag.position);
      this._q.copy(mag.quaternion).multiply(this.magOffQ);
      L.position.lerpVectors(this.poseA.p, this._p, magBlend);
      L.quaternion.slerpQuaternions(this.poseA.q, this._q, magBlend);
    } else {
      L.position.copy(this.poseA.p); L.quaternion.copy(this.poseA.q);
    }
    this.holder.updateMatrixWorld(true);
    this.right.wrist.getWorldPosition(this._w); this.holder.worldToLocal(this._w);
    this.armR.update(this._w, this.elbowR);
    this.left.wrist.getWorldPosition(this._w); this.holder.worldToLocal(this._w);
    this.armL.update(this._w, this.elbowL);
  }

  dispose() {
    this.holder.remove(this.armR.group, this.armL.group);
    [this.armR.group, this.armL.group].forEach((g) => g.traverse((o) => o.geometry?.dispose()));
  }
}
