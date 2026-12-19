// =========================================================
// 人物認識（MediaPipe Pose Landmarker を端末内で実行）
// ・カメラ映像はこの端末の中だけで解析し、どこにも送信しません
// ・判定結果は「頭／胴体／手足」の当たり判定として返します
// ・AI本体（JS/WASM）は js/lib/mediapipe に同梱。学習済みモデルは
//   初回にGoogleの配布サーバーから端末へ直接ダウンロードします
// =========================================================

const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const WASM_BASE = new URL('../lib/mediapipe/wasm', import.meta.url).href;
const VIS = 0.35; // この信頼度より低い関節は使わない

// 関節番号（MediaPipe Pose）
const P = { nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28 };
const LIMBS = [[P.lSh, P.lEl, 0.15], [P.lEl, P.lWr, 0.13], [P.rSh, P.rEl, 0.15], [P.rEl, P.rWr, 0.13],
  [P.lHip, P.lKn, 0.2], [P.lKn, P.lAn, 0.17], [P.rHip, P.rKn, 0.2], [P.rKn, P.rAn, 0.17]];
export const SKELETON = [[P.lSh, P.rSh], [P.lSh, P.lHip], [P.rSh, P.rHip], [P.lHip, P.rHip], ...LIMBS.map(([a, b]) => [a, b])];

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
function inPoly(px, py, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export class PersonDetector {
  constructor(video) {
    this.video = video;
    this.state = 'idle';      // idle → loading → ready / error
    this.poses = [];          // 正規化座標の関節リスト（人数分）
    this.interval = 90;       // 解析間隔(ms)：発熱と処理落ちを抑える
    this.lastRun = 0;
    this.lastTs = 0;
    this.resultAt = 0;
    this.failures = 0;
  }

  load() {
    if (this._p) return this._p;
    this.state = 'loading';
    this._p = (async () => {
      const { FilesetResolver, PoseLandmarker } = await import('../lib/mediapipe/vision_bundle.mjs');
      this._fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
      this._PL = PoseLandmarker;
      await this._create('GPU').catch(() => this._create('CPU'));
      this.state = 'ready';
    })().catch((e) => { this.state = 'error'; this.error = e; this._p = null; throw e; });
    return this._p;
  }

  async _create(delegate) {
    this.lm?.close?.();
    this.lm = await this._PL.createFromOptions(this._fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numPoses: 2,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    this.delegate = delegate;
  }

  /** 一定間隔で最新フレームを解析（ゲームループから毎フレーム呼ぶ） */
  update(now) {
    if (this.state !== 'ready' || this.video.readyState < 2 || this._busy) return;
    if (now - this.lastRun < this.interval) return;
    this.lastRun = now;
    let ts = performance.now();
    if (ts <= this.lastTs) ts = this.lastTs + 1;
    this.lastTs = ts;
    try {
      const res = this.lm.detectForVideo(this.video, ts);
      this.poses = res.landmarks || [];
      this.resultAt = now;
      this.failures = 0;
    } catch (e) {
      // GPUで失敗が続いたらCPUに切り替える
      if (++this.failures >= 3 && this.delegate === 'GPU') {
        this._busy = true;
        this._create('CPU').catch(() => { this.state = 'error'; }).finally(() => { this._busy = false; });
      }
    }
  }

  clear() { this.poses = []; }

  /** 映像（object-fit: cover）の正規化座標 → 画面座標 */
  _mapper(W, H) {
    const vw = this.video.videoWidth || W, vh = this.video.videoHeight || H;
    const s = Math.max(W / vw, H / vh);
    const dw = vw * s, dh = vh * s, ox = (W - dw) / 2, oy = (H - dh) / 2;
    return (p) => [ox + p.x * dw, oy + p.y * dh];
  }

  /** 画面座標に変換した人物ごとの形（頭・胴体・手足・枠） */
  shapes(W, H) {
    const key = `${this.resultAt}|${W}|${H}`;
    if (this._shapesKey === key) return this._shapes;
    const map = this._mapper(W, H);
    const out = [];
    for (const lm of this.poses) {
      const ok = (i) => (lm[i]?.visibility ?? 0) > VIS;
      const pt = (i) => map(lm[i]);
      const vis = lm.map((p, i) => (ok(i) ? map(p) : null));
      const visible = vis.filter(Boolean);
      if (visible.length < 4) continue;
      // 体の大きさの基準（肩幅。なければ枠の大きさから推定）
      let xs = visible.map((v) => v[0]), ys = visible.map((v) => v[1]);
      let sw = ok(P.lSh) && ok(P.rSh) ? Math.hypot(...[0, 1].map((k) => pt(P.lSh)[k] - pt(P.rSh)[k])) : (Math.max(...xs) - Math.min(...xs)) * 0.45;
      sw = Math.max(sw, 24);
      const shape = { limbs: [], vis, sw };
      // 頭
      let hc = null;
      if (ok(P.lEar) && ok(P.rEar)) { const a = pt(P.lEar), b = pt(P.rEar); hc = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
      else if (ok(P.nose)) { const n = pt(P.nose); hc = [n[0], n[1] + sw * 0.05]; }
      if (hc) shape.head = { x: hc[0], y: hc[1], r: sw * 0.42 };
      // 胴体
      if (ok(P.lSh) && ok(P.rSh)) {
        const ls = pt(P.lSh), rs = pt(P.rSh);
        let lh, rh;
        if (ok(P.lHip) && ok(P.rHip)) { lh = pt(P.lHip); rh = pt(P.rHip); }
        else { const d = sw * 1.35; lh = [ls[0], ls[1] + d]; rh = [rs[0], rs[1] + d]; }
        shape.torso = [ls, rs, rh, lh];
      }
      for (const [a, b, w] of LIMBS) if (ok(a) && ok(b)) shape.limbs.push({ a: pt(a), b: pt(b), r: sw * w });
      // 表示用の枠（頭も含める）
      if (shape.head) { xs.push(shape.head.x - shape.head.r, shape.head.x + shape.head.r); ys.push(shape.head.y - shape.head.r); }
      const pad = sw * 0.15;
      shape.box = { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad };
      out.push(shape);
    }
    this._shapes = out; this._shapesKey = key;
    return out;
  }

  /** 画面上の点(px,py)に人がいるか。 'head' | 'body' | 'limb' | null */
  hitTest(px, py, W, H) {
    if (performance.now() - this.resultAt > 600) return null; // 古い結果では判定しない
    for (const s of this.shapes(W, H)) {
      if (s.head && Math.hypot(px - s.head.x, py - s.head.y) <= s.head.r) return { zone: 'head', shape: s };
      if (s.torso) {
        if (inPoly(px, py, s.torso)) return { zone: 'body', shape: s };
        const t = s.torso, m = s.sw * 0.12;
        for (let i = 0; i < 4; i++) if (distToSeg(px, py, ...t[i], ...t[(i + 1) % 4]) <= m) return { zone: 'body', shape: s };
      }
      for (const l of s.limbs) if (distToSeg(px, py, ...l.a, ...l.b) <= l.r) return { zone: 'limb', shape: s };
    }
    return null;
  }

  dispose() { this.lm?.close?.(); this.lm = null; this._p = null; this.state = 'idle'; }
}
