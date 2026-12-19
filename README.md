# AR BATTLE（フェーズ1.5）

スマホのカメラ映像に架空の3D武器とHUDを重ねる、AR風FPSゲームのWebアプリです。
Unity / Unreal Engine は使っていません（HTML + CSS + JavaScript + Three.js）。

## ファイル構成

```
ar-battle/
├─ index.html              画面の骨組み（ホーム・設定・HUDなど）
├─ manifest.webmanifest    PWA設定（ホーム画面に追加したときの名前・アイコン）
├─ sw.js                   オフライン起動用キャッシュ
├─ css/style.css           デザイン全体
├─ icons/                  アプリアイコン
├─ fonts/                  ゲーム用フォント（Barlow Condensed / OFL）
├─ LICENSES.md             使用素材とライセンス一覧
├─ models/                 GLB/GLTFモデルを置く場所（今は空）
└─ js/
   ├─ main.js              起動処理（各モジュールをつなぐだけ）
   ├─ config.js            ★調整用の数値（弾数・連射速度・練習時間・品質など）
   ├─ core/                イベント・設定保存
   ├─ camera/camera.js     背面カメラ
   ├─ render/              3D描画・照準・武器モデル・手と腕・質感・武器アニメ・エフェクト・練習ステージ
   ├─ game/                ゲーム状態・武器ルール・ターゲット・1プレイの進行
   ├─ audio/audio.js       効果音（Web Audioで合成）
   ├─ ui/                  HUD・画面切り替え
   ├─ net/network.js       通信（フェーズ2用の空の窓口）
   └─ lib/                 Three.js 本体（CDN不要で同梱）
```

## 起動方法（PCがある場合）

```
cd ar-battle
python3 -m http.server 8000
```
ブラウザで http://localhost:8000 を開く。iPhoneのカメラを使うには **HTTPSのURL** で公開する必要があります。

## 3Dモデルの差し替え

1. `models/` に `vx9.glb` を置く
2. `js/config.js` の `model: null` を `model: 'models/vx9.glb'` に変更
3. 必要なら `modelTransform` で大きさ・向きを調整
   （GLB内のノード名を `Magazine` / `Muzzle` / `Ejection` にすると、リロード時に弾倉が動き、銃口が光り、薬莢が飛びます）
4. GLBを使う場合、手と腕はGLB側に含めてください（手続き生成の手は自作モデル専用です）

## 更新したとき

`sw.js` の `VERSION` を上げると、ホーム画面アプリにも新しい版が反映されます。
