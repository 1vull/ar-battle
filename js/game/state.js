// =========================================================
// ゲームの状態（HP・スコア・残り時間・命中数など）
// 描画やUIはこの値を読むだけ。値の変更は必ずここを通します。
// =========================================================
import { Emitter } from '../core/events.js';
import { PLAYER } from '../config.js';

export class GameState extends Emitter {
  constructor() {
    super();
    this.reset(60);
  }

  reset(duration) {
    this.status = 'ready';   // ready → countdown → playing ⇄ paused → ended
    this.mode = 'practice';
    this.duration = duration;
    this.timeLeft = duration;
    this.hp = PLAYER.maxHp;
    this.maxHp = PLAYER.maxHp;
    this.score = 0;
    this.shots = 0;
    this.hits = 0;
    this.centerHits = 0;
    this.emit('change', this);
  }

  setStatus(s) {
    const prev = this.status;
    this.status = s;
    this.emit('status', { status: s, prev });
  }

  addScore(n) { this.score += n; this.emit('change', this); }
  addShot() { this.shots++; }
  addHit(center) { this.hits++; if (center) this.centerHits++; }

  // フェーズ2の対戦で使う（練習モードではダメージ源がないため呼ばれません）
  damage(n) {
    this.hp = Math.max(0, this.hp - n);
    this.emit('change', this);
    if (this.hp === 0) this.emit('dead');
  }

  tick(dt) {
    if (this.status !== 'playing') return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft === 0) this.setStatus('ended');
  }

  get accuracy() { return this.shots ? Math.round((this.hits / this.shots) * 100) : 0; }
}
