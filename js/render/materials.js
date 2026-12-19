// =========================================================
// PBRマテリアルと手続き生成テクスチャ
// 画像ファイルを使わず、起動時に小さなテクスチャを生成します（ライセンス不要・軽量）。
// =========================================================
import * as THREE from 'three';

// ---- ノイズ（値ノイズ＋fBm）----
function makeNoise(size, octaves, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const grids = [];
  for (let o = 0; o < octaves; o++) {
    const n = 4 << o;
    const g = new Float32Array((n + 1) * (n + 1));
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    // タイル可能にする
    for (let i = 0; i <= n; i++) { g[i * (n + 1) + n] = g[i * (n + 1)]; g[n * (n + 1) + i] = g[i]; }
    grids.push({ n, g });
  }
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0, amp = 0.5, tot = 0;
    for (const { n, g } of grids) {
      const fx = (x / size) * n, fy = (y / size) * n;
      const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = g[iy * (n + 1) + ix], b = g[iy * (n + 1) + ix + 1], c = g[(iy + 1) * (n + 1) + ix], d = g[(iy + 1) * (n + 1) + ix + 1];
      v += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      tot += amp; amp *= 0.5;
    }
    out[y * size + x] = v / tot;
  }
  return out;
}

function toTexture(size, fn, repeat = 1) {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, fn(i) * 255));
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

let cache = null;
function textures() {
  if (cache) return cache;
  const S = 128;
  const n1 = makeNoise(S, 5, 7);
  const n2 = makeNoise(S, 3, 31);
  cache = {
    // 金属：ゆるいムラ（使い込まれた陽極酸化アルミ）
    metalRough: toTexture(S, (i) => 0.55 + (n1[i] - 0.5) * 0.5 + (n2[i] - 0.5) * 0.25, 3),
    // 樹脂：細かいシボ
    stipple: toTexture(S, (i) => { const h = (i * 2654435761) >>> 0; return 0.35 + ((h % 1000) / 1000) * 0.5 + (n1[i] - 0.5) * 0.3; }, 6),
    // 布：織り目
    fabric: toTexture(S, (i) => {
      const x = i % S, y = (i / S) | 0;
      const w = (Math.sin(x * 0.9) * Math.sin(y * 0.9 + (x % 8 < 4 ? 1.5 : 0)) + 1) * 0.3;
      return 0.3 + w + (n1[i] - 0.5) * 0.25;
    }, 4),
  };
  return cache;
}

export function createMaterials(quality = 'medium') {
  const t = textures();
  const useMaps = quality !== 'low';
  const std = (o) => new THREE.MeshStandardMaterial(o);
  return {
    // 本体：黒の陽極酸化アルミ
    anodized: std({ color: 0x1e2023, metalness: 0.78, roughness: 0.46, roughnessMap: useMaps ? t.metalRough : null, envMapIntensity: 1.0 }),
    // ハンドガード：ガンメタル
    gunmetal: std({ color: 0x34373c, metalness: 0.72, roughness: 0.5, roughnessMap: useMaps ? t.metalRough : null }),
    // 銃身などの鋼
    steel: std({ color: 0x141517, metalness: 1.0, roughness: 0.32 }),
    // 樹脂：黒
    polymer: std({ color: 0x18191b, metalness: 0.0, roughness: 0.78, bumpMap: useMaps ? t.stipple : null, bumpScale: 0.6 }),
    // 樹脂：フラットダークアース（ストック・グリップ）
    polymerTan: std({ color: 0x5c5040, metalness: 0.0, roughness: 0.82, bumpMap: useMaps ? t.stipple : null, bumpScale: 0.6 }),
    rubber: std({ color: 0x0e0e0f, metalness: 0, roughness: 0.95 }),
    glass: std({ color: 0x0a1418, metalness: 0.9, roughness: 0.06, transparent: true, opacity: 0.55 }),
    redDot: new THREE.MeshBasicMaterial({ color: 0xff3020 }),
    brass: std({ color: 0xb89058, metalness: 1.0, roughness: 0.3 }),
    // 手・腕
    gloveFabric: std({ color: 0x2b2d30, metalness: 0, roughness: 0.92, bumpMap: useMaps ? t.fabric : null, bumpScale: 0.8 }),
    gloveLeather: std({ color: 0x121314, metalness: 0.05, roughness: 0.58 }),
    gloveArmor: std({ color: 0x3a3c40, metalness: 0.1, roughness: 0.62 }),
    sleeve: std({ color: 0x3a3f36, metalness: 0, roughness: 0.96, bumpMap: useMaps ? t.fabric : null, bumpScale: 1.0 }),
    sleeveCuff: std({ color: 0x2a2e28, metalness: 0, roughness: 0.96 }),
  };
}
