// =========================================================
// 人物認識の表示（認識した人の周りにロックオン枠、うっすら骨格）
// =========================================================
import { SKELETON } from '../vision/personDetector.js';

export class PersonOverlay {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.visible = false;
    this.showSkeleton = true;
  }

  setVisible(on) {
    this.visible = on;
    this.c.classList.toggle('hidden', !on);
    if (!on) this.g.clearRect(0, 0, this.c.width, this.c.height);
  }

  _fit() {
    const w = this.c.clientWidth, h = this.c.clientHeight;
    const W = Math.round(w * this.dpr), H = Math.round(h * this.dpr);
    if (this.c.width !== W || this.c.height !== H) { this.c.width = W; this.c.height = H; }
    return [w, h];
  }

  draw(shapes, aimed) {
    if (!this.visible) return;
    const [w, h] = this._fit();
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    for (const s of shapes) {
      const on = aimed && aimed.shape === s;
      const col = on ? 'rgba(255,77,77,0.95)' : 'rgba(255,255,255,0.75)';
      // 骨格（うっすら）
      if (this.showSkeleton) {
        g.strokeStyle = on ? 'rgba(255,77,77,0.35)' : 'rgba(255,255,255,0.22)';
        g.lineWidth = 2;
        g.beginPath();
        for (const [a, b] of SKELETON) {
          const A = s.vis[a], B = s.vis[b];
          if (A && B) { g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); }
        }
        g.stroke();
        if (s.head) { g.beginPath(); g.arc(s.head.x, s.head.y, s.head.r, 0, Math.PI * 2); g.stroke(); }
      }
      // ロックオン枠（四隅のカギ括弧）
      const { x0, y0, x1, y1 } = s.box;
      const L = Math.max(10, Math.min(28, (x1 - x0) * 0.18));
      g.strokeStyle = col; g.lineWidth = on ? 3 : 2;
      g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 3;
      g.beginPath();
      g.moveTo(x0, y0 + L); g.lineTo(x0, y0); g.lineTo(x0 + L, y0);
      g.moveTo(x1 - L, y0); g.lineTo(x1, y0); g.lineTo(x1, y0 + L);
      g.moveTo(x1, y1 - L); g.lineTo(x1, y1); g.lineTo(x1 - L, y1);
      g.moveTo(x0 + L, y1); g.lineTo(x0, y1); g.lineTo(x0, y1 - L);
      g.stroke();
      g.shadowBlur = 0;
    }
  }
}
