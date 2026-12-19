// =========================================================
// 武器の3Dモデル（架空のアサルトライフル「VX-9」）
// ・model 未指定 → 側面の断面形状を押し出し＋面取りして作る詳細モデル
// ・model に GLB/GLTF を指定 → 読み込んで差し替え（失敗したら詳細モデル）
// どちらも同じ形 { root, mag, muzzle, ejection, charging, anchors } を返します。
//   GLB側でノード名を "Magazine" / "Muzzle" / "Ejection" にしておくと
//   リロード・発光・薬莢の位置が自動で合います。
// 同じ材質の部品は1つに結合して、描画回数（ドローコール）を減らしています。
// =========================================================
import * as THREE from 'three';
import { mergeGeometries } from '../lib/BufferGeometryUtils.js';
import { createMaterials } from './materials.js';

// 座標の考え方：u = 前方向の距離（レシーバー後端が0）、v = 上方向。最終的に z = 0.2 - u
const Z0 = 0.2;

function trace(p, cmds) {
  cmds.forEach((c, i) => {
    if (i === 0) p.moveTo(c[0], c[1]);
    else if (c.length === 2) p.lineTo(c[0], c[1]);
    else p.quadraticCurveTo(c[0], c[1], c[2], c[3]);
  });
}

// 側面形状を厚み width で押し出す
function side(cmds, width, { bevel = 0.003, holes = [], x = 0, curve = 8 } = {}) {
  const s = new THREE.Shape();
  trace(s, cmds);
  for (const h of holes) { const p = new THREE.Path(); trace(p, h); p.closePath(); s.holes.push(p); }
  const d = Math.max(0.0008, width - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.9,
    bevelSegments: 2, curveSegments: curve,
  });
  g.translate(0, 0, -d / 2);
  g.rotateY(Math.PI / 2);
  g.translate(x, 0, Z0);
  return g;
}
// 前後方向の円柱
function rod(r, u0, u1, v, { x = 0, seg = 18, r2 } = {}) {
  const g = new THREE.CylinderGeometry(r2 ?? r, r, u1 - u0, seg);
  g.rotateX(Math.PI / 2);
  g.translate(x, v, Z0 - (u0 + u1) / 2);
  return g;
}
// 左右方向の円柱
function pin(r, len, u, v, x = 0, seg = 12) {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateZ(Math.PI / 2);
  g.translate(x, v, Z0 - u);
  return g;
}
function box(u0, u1, v0, v1, w, x = 0) {
  const g = new THREE.BoxGeometry(w, v1 - v0, u1 - u0);
  g.translate(x, (v0 + v1) / 2, Z0 - (u0 + u1) / 2);
  return g;
}
function merge(list) {
  const geoms = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    n.clearGroups();
    return n;
  });
  const m = mergeGeometries(geoms, false);
  m.computeBoundingSphere();
  return m;
}
const pt = (u, v, x = 0) => new THREE.Vector3(x, v, Z0 - u);

export function buildProceduralRifle(quality = 'medium') {
  const M = createMaterials(quality);
  const root = new THREE.Group();
  root.name = 'WeaponRoot';
  const parts = { anodized: [], gunmetal: [], steel: [], polymer: [], polymerTan: [], rubber: [], glass: [] };

  // ---- アッパーレシーバー ----
  parts.anodized.push(side([[0, 0], [0.30, 0], [0.30, 0.048], [0.29, 0.056], [0.012, 0.056], [0, 0.046]], 0.054, { bevel: 0.004 }));
  parts.steel.push(box(0.11, 0.2, 0.012, 0.04, 0.003, 0.0285));             // 排莢口カバー
  parts.anodized.push(box(0.2, 0.215, 0.02, 0.05, 0.008, 0.03));             // ブラスディフレクター
  parts.anodized.push(rod(0.009, 0.02, 0.07, 0.034, { x: 0.03, seg: 12 }));  // フォワードアシスト
  // ---- ロアレシーバー ----
  parts.anodized.push(side([
    [0.015, 0], [0.262, 0], [0.262, -0.026], [0.218, -0.032], [0.216, -0.085], [0.222, -0.093],
    [0.128, -0.093], [0.132, -0.085], [0.13, -0.04], [0.07, -0.04], [0.04, -0.042], [0.02, -0.03],
  ], 0.05, { bevel: 0.004 }));
  parts.steel.push(pin(0.004, 0.056, 0.05, -0.02), pin(0.004, 0.056, 0.245, -0.012), pin(0.004, 0.056, 0.105, -0.028));
  // セレクター
  parts.anodized.push(pin(0.008, 0.006, 0.045, -0.018, 0.028), box(0.045, 0.075, -0.022, -0.014, 0.004, 0.031));
  // トリガーガード・トリガー
  parts.anodized.push(side(
    [[0.068, -0.038], [0.132, -0.038], [0.132, -0.07], [0.13, -0.078, 0.12, -0.079], [0.075, -0.079], [0.066, -0.074, 0.066, -0.066]],
    0.014, { bevel: 0.002, holes: [[[0.075, -0.044], [0.125, -0.044], [0.125, -0.068], [0.118, -0.072], [0.08, -0.072], [0.075, -0.066]]] }));
  parts.steel.push(side([[0.098, -0.04], [0.104, -0.04], [0.104, -0.05], [0.11, -0.062, 0.106, -0.068], [0.1, -0.066], [0.103, -0.056, 0.098, -0.05]], 0.006, { bevel: 0.001 }));
  // ---- グリップ ----
  parts.polymerTan.push(side([
    [0.03, -0.032], [0.072, -0.038], [0.068, -0.07], [0.06, -0.08, 0.058, -0.095], [0.05, -0.12, 0.04, -0.158],
    [0.036, -0.166, 0.02, -0.166], [-0.008, -0.162], [-0.014, -0.155, -0.01, -0.145], [0.012, -0.06], [0.008, -0.04, 0.03, -0.032],
  ], 0.034, { bevel: 0.007 }));
  // ---- バッファーチューブ・ストック ----
  parts.anodized.push(rod(0.0155, -0.2, 0.0, 0.028), rod(0.02, -0.006, 0.004, 0.028));
  parts.polymerTan.push(side(
    [[-0.06, 0.05], [-0.06, 0.002], [-0.1, -0.006], [-0.25, -0.062], [-0.275, -0.075], [-0.275, 0.06], [-0.24, 0.058], [-0.1, 0.053]],
    0.044, { bevel: 0.006, holes: [[[-0.12, 0.032], [-0.232, 0.038], [-0.232, -0.032], [-0.212, -0.034]]] }));
  parts.rubber.push(side([[-0.275, 0.062], [-0.29, 0.06], [-0.292, -0.073], [-0.275, -0.078]], 0.048, { bevel: 0.004 }));
  // ---- ハンドガード（M-LOKスロット付き）----
  const slots = [];
  for (let u = 0.335; u < 0.59; u += 0.055) {
    for (const [v0, v1] of [[0.012, 0.024], [-0.012, 0.0]]) {
      const m = (v0 + v1) / 2;
      slots.push([[u, v0], [u + 0.034, v0], [u + 0.038, m, u + 0.034, v1], [u, v1], [u - 0.004, m, u, v0]]);
    }
  }
  parts.gunmetal.push(side([[0.30, -0.028], [0.62, -0.028], [0.626, -0.02], [0.626, 0.05], [0.62, 0.056], [0.30, 0.056]], 0.062, { bevel: 0.005, holes: slots }));
  parts.anodized.push(rod(0.029, 0.296, 0.306, 0.014, { seg: 20 }));       // バレルナット
  // ---- ピカティニーレール ----
  parts.anodized.push(box(0.005, 0.622, 0.056, 0.062, 0.022));
  for (let u = 0.012; u < 0.612; u += 0.0105) parts.anodized.push(box(u, u + 0.0055, 0.062, 0.069, 0.022));
  // ---- 銃身・マズル ----
  parts.steel.push(rod(0.0105, 0.62, 0.81, 0.016));
  parts.steel.push(rod(0.0168, 0.80, 0.856, 0.016, { seg: 20 }), rod(0.0145, 0.856, 0.862, 0.016, { seg: 20 }));
  parts.rubber.push(box(0.812, 0.826, 0.008, 0.024, 0.036), box(0.834, 0.848, 0.008, 0.024, 0.036));
  // ---- ドットサイト ----
  parts.anodized.push(box(0.135, 0.19, 0.062, 0.08, 0.026));
  parts.anodized.push(rod(0.0175, 0.13, 0.195, 0.096, { seg: 22 }), rod(0.0195, 0.189, 0.199, 0.096, { seg: 22 }), rod(0.0195, 0.126, 0.136, 0.096, { seg: 22 }));
  parts.anodized.push(pin(0.0065, 0.01, 0.162, 0.096, 0.022), new THREE.CylinderGeometry(0.0065, 0.0065, 0.01, 12).translate(0, 0.118, Z0 - 0.162));
  parts.glass.push(rod(0.016, 0.195, 0.1965, 0.096, { seg: 22 }), rod(0.016, 0.13, 0.1315, 0.096, { seg: 22 }));

  for (const [k, list] of Object.entries(parts)) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(merge(list), M[k]);
    mesh.name = 'part_' + k;
    root.add(mesh);
  }
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0014, 8, 6), M.redDot);
  dot.position.copy(pt(0.17, 0.096));
  root.add(dot);

  // ---- チャージングハンドル（コッキングで動く）----
  const charging = new THREE.Mesh(merge([box(-0.012, 0.008, 0.05, 0.058, 0.068), box(-0.01, 0.03, 0.048, 0.056, 0.02)]), M.anodized);
  charging.name = 'ChargingHandle';
  root.add(charging);

  // ---- 弾倉（上端を回転の中心にする）----
  const pivot = pt(0.173, -0.075);
  const magGeo = merge([
    side([[0.136, -0.07], [0.21, -0.07], [0.216, -0.12], [0.228, -0.18, 0.248, -0.235], [0.252, -0.245], [0.18, -0.262], [0.176, -0.25], [0.158, -0.19, 0.14, -0.12]], 0.03, { bevel: 0.004 }),
  ]);
  magGeo.translate(-pivot.x, -pivot.y, -pivot.z);
  const plateGeo = merge([side([[0.17, -0.252], [0.256, -0.236], [0.259, -0.25], [0.173, -0.27]], 0.036, { bevel: 0.003 })]);
  plateGeo.translate(-pivot.x, -pivot.y, -pivot.z);
  const mag = new THREE.Group();
  mag.name = 'Magazine';
  mag.add(new THREE.Mesh(magGeo, M.polymer), new THREE.Mesh(plateGeo, M.rubber));
  mag.position.copy(pivot);
  root.add(mag);

  // ---- 基準点 ----
  const muzzle = new THREE.Object3D(); muzzle.name = 'Muzzle'; muzzle.position.copy(pt(0.865, 0.016)); root.add(muzzle);
  const ejection = new THREE.Object3D(); ejection.name = 'Ejection'; ejection.position.copy(pt(0.155, 0.026, 0.03)); root.add(ejection);

  return {
    root, mag, muzzle, ejection, charging, materials: M, source: 'procedural',
    anchors: {
      // 右手：グリップ（中心と傾き）
      grip: { position: pt(0.033, -0.1), tilt: Math.atan2(0.036, 0.125) },
      // 左手：ハンドガード
      handguard: { position: pt(0.49, 0.014) },
      trigger: pt(0.104, -0.058),
    },
  };
}

export async function loadWeaponModel(def, quality) {
  if (!def.model) return buildProceduralRifle(quality);
  try {
    const { GLTFLoader } = await import('../lib/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync(def.model);
    const root = new THREE.Group();
    const scene = gltf.scene;
    const t = def.modelTransform || {};
    scene.scale.setScalar(t.scale ?? 1);
    if (t.position) scene.position.fromArray(t.position);
    if (t.rotation) scene.rotation.set(...t.rotation);
    root.add(scene);
    const mag = scene.getObjectByName('Magazine') || null;
    let muzzle = scene.getObjectByName('Muzzle');
    const bb = new THREE.Box3().setFromObject(root);
    if (!muzzle) {
      muzzle = new THREE.Object3D();
      muzzle.position.set((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, bb.min.z);
      root.add(muzzle);
    }
    let ejection = scene.getObjectByName('Ejection');
    if (!ejection) { ejection = new THREE.Object3D(); ejection.position.set(bb.max.x, (bb.min.y + bb.max.y) / 2, (bb.min.z + bb.max.z) / 2); root.add(ejection); }
    // GLBに手が含まれている前提（anchors なし → 手続き生成の手は付けない）
    return { root, mag, muzzle, ejection, charging: null, anchors: null, source: def.model };
  } catch (e) {
    console.warn('[weapon] GLBの読み込みに失敗したため詳細モデルを使用します', e);
    return buildProceduralRifle(quality);
  }
}

export function disposeObject(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose();
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => x.dispose()); else m?.dispose?.();
  });
}
