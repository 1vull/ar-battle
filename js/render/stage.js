// =========================================================
// カメラなし練習モード用の3Dステージ（屋内トレーニング施設）
// テクスチャはすべて起動時にcanvasで生成（画像ファイル・外部素材なし）。
// 同じ材質の部品は結合して描画回数を抑えています。
// =========================================================
import * as THREE from 'three';
import { mergeGeometries } from '../lib/BufferGeometryUtils.js';

const FLOOR_Y = -1.6;   // 目の高さ1.6m
const W = 7;            // 中心から壁まで
const NEAR = 4, FAR = -36, CEIL = 3.6;

function tex(w, h, draw, repeat = [1, 1], srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 4;
  return t;
}
function speckle(g, w, h, n, alpha) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * alpha})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

function floorTextures() {
  // 2m四方のタイル1枚分
  const color = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#2a2d31'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) { // ムラ
      const x = Math.random() * w, y = Math.random() * h, r = 30 + Math.random() * 60;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      const v = Math.random() < 0.5 ? '255,255,255' : '0,0,0';
      rg.addColorStop(0, `rgba(${v},0.05)`); rg.addColorStop(1, `rgba(${v},0)`);
      g.fillStyle = rg; g.fillRect(0, 0, w, h);
    }
    speckle(g, w, h, 1500, 0.12);
    g.strokeStyle = 'rgba(0,0,0,0.65)'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 1; g.strokeRect(3, 3, w - 6, h - 6);
  }, [W, (NEAR - FAR) / 2]);
  const rough = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 50;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(30,30,30,0.35)'); rg.addColorStop(1, 'rgba(30,30,30,0)');
      g.fillStyle = rg; g.fillRect(0, 0, w, h);
    }
    g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.strokeRect(0, 0, w, h);
  }, [W, (NEAR - FAR) / 2], false);
  return { color, rough };
}

function wallTexture() {
  return tex(256, 512, (g, w, h) => {
    g.fillStyle = '#2f3338'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 800, 0.08);
    // パネルの継ぎ目
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(0, 0, 3, h); g.fillRect(0, h * 0.42, w, 3); g.fillRect(0, h * 0.78, w, 3);
    // 腰の高さの帯
    g.fillStyle = '#25282c'; g.fillRect(0, h * 0.78, w, h * 0.22);
    g.fillStyle = '#d9a23a'; g.fillRect(0, h * 0.765, w, 5);   // アクセントの細帯
    // ボルト
    g.fillStyle = 'rgba(0,0,0,0.5)';
    for (const y of [0.05, 0.38, 0.47, 0.73]) for (const x of [0.1, 0.9]) { g.beginPath(); g.arc(w * x, h * y, 3, 0, 7); g.fill(); }
    // 換気スリット
    g.fillStyle = 'rgba(0,0,0,0.45)';
    for (let i = 0; i < 6; i++) g.fillRect(w * 0.3, h * (0.5 + i * 0.025), w * 0.4, 4);
  }, [(NEAR - FAR) / 3, 1]);
}

function signTexture() {
  return tex(512, 128, (g, w, h) => {
    g.fillStyle = '#101215'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9a23a'; g.fillRect(0, h - 10, w, 10);
    g.font = 'italic 700 64px "BarlowC", "Barlow Condensed", sans-serif';
    g.fillStyle = '#e9ecef'; g.textBaseline = 'middle';
    g.fillText('TRAINING ZONE 01', 28, h / 2 - 4);
  });
}

export class TrainingStage {
  constructor(scene, quality = 'medium') {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    const G = this.group;
    const len = NEAR - FAR, midZ = (NEAR + FAR) / 2;

    // 床
    const ft = floorTextures();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, len), new THREE.MeshStandardMaterial({ map: ft.color, roughnessMap: ft.rough, roughness: 0.9, metalness: 0.25 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, FLOOR_Y, midZ);
    G.add(floor);

    // レーン表示（床のライン）
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xc9cdd2, transparent: true, opacity: 0.55, fog: true });
    const lines = [];
    for (const x of [-2.4, 2.4]) lines.push(new THREE.PlaneGeometry(0.06, len - 6).rotateX(-Math.PI / 2).translate(x, FLOOR_Y + 0.003, midZ - 3));
    for (const z of [-5, -10, -15, -20]) lines.push(new THREE.PlaneGeometry(4.8, 0.05).rotateX(-Math.PI / 2).translate(0, FLOOR_Y + 0.003, z));
    G.add(new THREE.Mesh(mergeGeometries(lines), lineMat));
    const warn = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 0.12).rotateX(-Math.PI / 2).translate(0, FLOOR_Y + 0.004, -2.2), new THREE.MeshBasicMaterial({ color: 0xd9a23a }));
    G.add(warn);

    // 壁
    const wt = wallTexture();
    const wallMat = new THREE.MeshStandardMaterial({ map: wt, roughness: 0.75, metalness: 0.2 });
    const walls = [
      new THREE.PlaneGeometry(len, CEIL).rotateY(Math.PI / 2).translate(-W, FLOOR_Y + CEIL / 2, midZ),
      new THREE.PlaneGeometry(len, CEIL).rotateY(-Math.PI / 2).translate(W, FLOOR_Y + CEIL / 2, midZ),
    ];
    G.add(new THREE.Mesh(mergeGeometries(walls), wallMat));
    const backTex = wt.clone(); backTex.repeat.set(W * 2 / 3, 1); backTex.needsUpdate = true;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, CEIL), new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.75, metalness: 0.2 }));
    back.position.set(0, FLOOR_Y + CEIL / 2, FAR);
    G.add(back);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshBasicMaterial({ map: signTexture() }));
    sign.position.set(0, FLOOR_Y + 2.75, FAR + 0.02);
    G.add(sign);

    // 天井と照明
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, len), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(0, FLOOR_Y + CEIL, midZ);
    G.add(ceil);
    const strips = [];
    for (let z = NEAR - 2; z > FAR + 1; z -= 4) strips.push(new THREE.BoxGeometry(W * 1.4, 0.04, 0.22).translate(0, FLOOR_Y + CEIL - 0.03, z));
    for (const x of [-W + 0.05, W - 0.05]) strips.push(new THREE.BoxGeometry(0.06, 0.05, len - 2).translate(x, FLOOR_Y + CEIL * 0.71, midZ));
    G.add(new THREE.Mesh(mergeGeometries(strips), new THREE.MeshBasicMaterial({ color: 0xf2f4f7 })));

    // 柱・梁
    const concrete = new THREE.MeshStandardMaterial({ color: 0x2c3035, roughness: 0.85, metalness: 0.05 });
    const pillars = [];
    for (let z = NEAR - 3; z > FAR; z -= 6) {
      for (const x of [-W + 0.25, W - 0.25]) pillars.push(new THREE.BoxGeometry(0.5, CEIL, 0.6).translate(x, FLOOR_Y + CEIL / 2, z));
      pillars.push(new THREE.BoxGeometry(W * 2, 0.35, 0.4).translate(0, FLOOR_Y + CEIL - 0.18, z));
    }
    // 遮蔽物（バリケード）
    if (quality !== 'low') {
      for (const [x, z, w2] of [[-4.2, -6, 1.6], [4.0, -9, 1.4], [-3.6, -14, 1.2], [4.5, -18, 1.8]]) {
        pillars.push(new THREE.BoxGeometry(w2, 1.0, 0.35).translate(x, FLOOR_Y + 0.5, z));
      }
    }
    G.add(new THREE.Mesh(mergeGeometries(pillars), concrete));

    // 手前の射撃台
    const deskMat = new THREE.MeshStandardMaterial({ color: 0x202327, roughness: 0.5, metalness: 0.6 });
    const desk = mergeGeometries([
      new THREE.BoxGeometry(3.2, 0.05, 0.5).translate(0, -0.78, -2.1),
      new THREE.BoxGeometry(0.06, 0.8, 0.06).translate(-1.5, -1.2, -2.1),
      new THREE.BoxGeometry(0.06, 0.8, 0.06).translate(1.5, -1.2, -2.1),
    ]);
    G.add(new THREE.Mesh(desk, deskMat));
    const deskEdge = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.012, 0.02).translate(0, -0.75, -1.85), new THREE.MeshBasicMaterial({ color: 0xd9a23a }));
    G.add(deskEdge);

    // ステージ用の照明
    this.hemi = new THREE.HemisphereLight(0xdfe6ef, 0x15171a, 0.55);
    this.key = new THREE.DirectionalLight(0xfff4e8, 1.1);
    this.key.position.set(1, 4, 2);
    G.add(this.hemi, this.key);
    this.fog = new THREE.Fog(0x14171b, 14, 44);
    this.bg = new THREE.Color(0x14171b);
  }

  setVisible(on) {
    this.group.visible = on;
    this.scene.fog = on ? this.fog : null;
    this.scene.background = on ? this.bg : null;
  }

  dispose() {
    this.group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); });
    this.scene.remove(this.group);
  }
}
