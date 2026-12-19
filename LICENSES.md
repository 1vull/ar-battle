# 使用素材とライセンス（フェーズ1.5時点）

## 外部から取り込んだもの

| 素材 | 用途 | ライセンス | 商用利用 |
|---|---|---|---|
| Three.js r170（`js/lib/three.module.min.js`） | 3D描画 | MIT | 可（著作権表示を残す） |
| Three.js 追加モジュール（`GLTFLoader.js` / `BufferGeometryUtils.js` / `RoomEnvironment.js` / `RoundedBoxGeometry.js`） | GLB読み込み・形状の結合・映り込み用の環境マップ・角丸形状 | MIT | 可 |
| MediaPipe Tasks Vision 1.5.0（`js/lib/mediapipe/`。`LICENSE`・`NOTICE` 同梱） | 人物認識（端末内で実行） | Apache License 2.0 | 可 |
| MediaPipe Pose Landmarker Lite モデル（初回にGoogleの配布サーバーから端末へ直接取得、リポジトリには含まない） | 人物の骨格推定 | Apache License 2.0（Google公式配布） | 可 |
| Trystero 0.27.0（`js/lib/trystero.mjs`。@trystero-p2p/core・nostr を1ファイルに結合） | 2台の接続（相手探しは公開Nostrリレー、通信は端末同士の直接通信） | MIT | 可 |
| qrcode-generator 2.0.4（`js/lib/qrcode.mjs`） | 参加用QRコードの作成 | MIT | 可 |
| Barlow Condensed（`fonts/`） | HUD・タイトルの英数字 | SIL Open Font License 1.1（`fonts/OFL-BarlowCondensed.txt`） | 可（フォント単体の販売は不可） |

## このプロジェクトで新しく作ったもの（外部素材なし）

- 武器モデル「VX-9」、手袋の手・腕、薬莢、ホログラムターゲット、練習ステージ：すべてコードで生成した架空のデザイン
- 金属・樹脂・布・床・壁のテクスチャ：起動時にプログラムで生成
- 効果音（銃声・リロード・命中・残響など）：Web Audio API で合成
- 実在の銃・ゲームのモデル、ロゴ、効果音は使っていません

## 有料素材

使っていません。
