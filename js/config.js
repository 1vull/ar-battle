// =========================================================
// ゲーム全体の設定値（調整はこのファイルだけで完結するようにしています）
// =========================================================

export const APP_VERSION = '0.1.5';

// 武器の定義。model に GLB/GLTF のパスを入れると自作モデルの代わりに読み込みます。
// 例: model: 'models/vx9.glb'  （読み込みに失敗した場合は自動で簡易モデルに戻ります）
export const WEAPONS = {
  vx9: {
    id: 'vx9',
    name: 'VX-9',
    fullName: 'VX-9 パルスライフル',
    type: 'ASSAULT',
    magSize: 30,
    reserve: 90,
    fireInterval: 110,   // 連射間隔(ms)
    reloadTime: 1700,    // リロード時間(ms)
    automatic: true,     // 押しっぱなしで連射
    recoil: 1.0,
    model: null,
    modelTransform: { scale: 1, position: [0, 0, 0], rotation: [0, 0, 0] },
    stats: { damage: 62, fireRate: 80, accuracy: 70, mobility: 65 },
    shake: 1.0,          // 射撃時の画面振動の強さ
    unlocked: true,
  },
  // 以下は装備画面で「開発中」として表示するだけ（選択不可）
  ks2: { id: 'ks2', name: 'KS-2', fullName: 'KS-2 ブラストショット', type: 'SHOTGUN', stats: { damage: 90, fireRate: 25, accuracy: 40, mobility: 55 }, unlocked: false },
  lr7: { id: 'lr7', name: 'LR-7', fullName: 'LR-7 レールスナイパー', type: 'SNIPER', stats: { damage: 100, fireRate: 12, accuracy: 95, mobility: 35 }, unlocked: false },
};

export const DEFAULT_WEAPON = 'vx9';

// 描画品質プリセット。pixelRatio は上限値（端末の devicePixelRatio を超えない）
// smoke/shells はエフェクトの最大数。low ではテクスチャの細部（凹凸・ムラ）も省略します。
export const QUALITY_PRESETS = {
  low:    { pixelRatio: 1.0, antialias: false, smoke: 0,  shells: 4 },
  medium: { pixelRatio: 1.5, antialias: false, smoke: 10, shells: 8 },
  high:   { pixelRatio: 2.0, antialias: true,  smoke: 16, shells: 10 },
};

// 練習モードのルール
export const PRACTICE = {
  duration: 60,          // 秒
  maxTargets: 4,
  spawnInterval: 1.1,    // 秒
  targetLifetime: 6.0,   // 秒（過ぎると消える）
  targetRadius: 0.55,    // m
  distance: [6, 10],     // m
  yawRangeGyro: 70,      // 度（ジャイロ使用時、正面±）
  yawRangeTouch: 28,     // 度（ドラッグ操作時）
  pitchRange: [-8, 18],  // 度
  scoreHit: 100,
  scoreCenterBonus: 50,  // 中心付近に当てたときの追加点
  centerRatio: 0.35,     // 半径に対する中心判定の割合
};

export const PLAYER = {
  maxHp: 100,
};

export const DEFAULT_SETTINGS = {
  volume: 80,
  quality: 'auto',
  gyro: 'on',
  lefty: 'off',
  fps: '60',
};
