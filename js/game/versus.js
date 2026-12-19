// =========================================================
// 1対1バトル（人物認識）のルールと同期
// ・自分のHPは自分の端末が管理（撃たれた側が減らして結果を相手に伝える）
// ・勝敗はルームを作った側（ホスト）が判定して両方に配る
// ・同時に倒れた場合：最初の撃破から0.4秒以内にもう一方も倒れたら引き分け
// ・切断時は両方のタイマーを止め、30秒以内に再接続できれば残り時間から再開
// 新しいモードは、このクラスと同じ形（start/result等のイベント）で追加します。
// =========================================================
import { Emitter } from '../core/events.js';

export const VERSUS_RULES = {
  duration: 90,                                   // 秒
  hp: 100,
  damage: { head: 25, body: 12, limb: 8 },
  koGrace: 400,                                   // 同時撃破の猶予(ms)
  reconnectWait: 30,                              // 再接続の待ち時間(秒)
  startDelay: 3500,                               // 開始合図から試合開始まで(ms)
};

export class VersusMatch extends Emitter {
  constructor(net, role) {
    super();
    this.net = net;
    this.role = role;              // 'host' | 'guest'
    this.isHost = role === 'host';
    this.offset = 0;               // ホストとの時計のずれ(ms)
    this.getTimeLeft = () => VERSUS_RULES.duration;
    this._unsub = [
      net.on('message', (m) => this._onMsg(m)),
      net.on('peer-join', () => this._onJoin()),
      net.on('peer-leave', () => this._onLeave()),
    ];
    this.toLobby();
    if (net.online) setTimeout(() => this._onJoin(), 0); // すでにつながっている場合
  }

  // ---------- 状態 ----------
  toLobby() {
    this.phase = 'lobby';          // lobby → starting → playing → over（切断中は waiting）
    this.myReady = false;
    this.oppReady = false;
    this.myHp = VERSUS_RULES.hp;
    this.oppHp = VERSUS_RULES.hp;
    this.dead = { host: false, guest: false };
    this.stats = { shots: 0, hits: 0, heads: 0, dealt: 0, taken: 0 };
    clearTimeout(this._koTimer); this._koTimer = null;
    clearTimeout(this._waitTimer);
    clearTimeout(this._resultFallback);
    this.emit('change', this);
  }

  hostNow() { return Date.now() + this.offset; }
  get me() { return this.role; }
  get opp() { return this.isHost ? 'guest' : 'host'; }

  // ---------- 接続 ----------
  _onJoin() {
    this.net.send({ t: 'hello', phase: this.phase });
    if (!this.isHost) this._syncClock();
    this.emit('connected');
    this.emit('change', this);
  }

  _onLeave() {
    if (this.phase === 'playing' || this.phase === 'starting') {
      this.phase = 'waiting';
      this.emit('disconnected', VERSUS_RULES.reconnectWait);
      this._waitTimer = setTimeout(() => this._finish({ outcome: 'none', reason: 'disconnect' }), VERSUS_RULES.reconnectWait * 1000);
    } else {
      this.oppReady = false;
    }
    this.emit('change', this);
  }

  _resume() {
    clearTimeout(this._waitTimer);
    if (this.isHost) {
      const at = this.hostNow() + 3000;
      const msg = { t: 'resync', at, timeLeft: this.getTimeLeft(), hostHp: this.myHp, guestHp: this.oppHp };
      this.net.send(msg);
      this._applyResync(msg);
    }
  }

  /** 再読み込み後に「試合に戻る」を押した（ゲスト） */
  acceptRejoin() {
    if (!this.rejoinOffer) return;
    this.rejoinOffer = null;
    this.phase = 'waiting';
    this.rejoining = true;
    this.net.send({ t: 'rejoin' });
  }

  _applyResync(m) {
    if (this.phase !== 'waiting' && this.isHost === false && !this.rejoining) return;
    this.phase = 'playing';
    if (!this.isHost) { this.myHp = m.guestHp; this.oppHp = m.hostHp; }
    const info = { localAt: m.at - this.offset, timeLeft: m.timeLeft, myHp: this.myHp, oppHp: this.oppHp, hp: VERSUS_RULES.hp, rejoin: !!this.rejoining };
    this.rejoining = false;
    this.emit('resume', info);
  }

  // ゲスト側：ホストとの時計のずれを5回測って一番速い往復の値を使う
  _syncClock() {
    this._pings = [];
    for (let i = 0; i < 5; i++) setTimeout(() => this.net.send({ t: 'ping', c: Date.now() }), i * 150);
  }

  // ---------- 準備・開始 ----------
  setReady(v) {
    this.myReady = v;
    this.net.send({ t: 'ready', v });
    this.emit('change', this);
    this._maybeStart();
  }

  _maybeStart() {
    if (!this.isHost || this.phase !== 'lobby' && this.phase !== 'over') return;
    if (!(this.myReady && this.oppReady && this.net.online)) return;
    const msg = { t: 'start', at: this.hostNow() + VERSUS_RULES.startDelay, dur: VERSUS_RULES.duration };
    this.net.send(msg);
    this._start(msg);
  }

  _start(m) {
    const keepPeer = this.net.online;
    this.toLobby();
    this.phase = 'starting';
    this.emit('start', { localAt: m.at - this.offset, duration: m.dur, hp: VERSUS_RULES.hp, connected: keepPeer });
  }

  /** 試合開始の合図が出たら（ゲーム画面から呼ぶ） */
  began() { if (this.phase === 'starting') { this.phase = 'playing'; this.emit('change', this); } }

  // ---------- 試合中 ----------
  /** 自分の弾が相手に当たった（人物認識の判定結果） */
  localHit(zone) {
    if (this.phase !== 'playing') return 0;
    const dmg = VERSUS_RULES.damage[zone] ?? 0;
    this.stats.hits++; if (zone === 'head') this.stats.heads++;
    this.stats.dealt += dmg;
    this.net.send({ t: 'hit', zone, dmg, id: Math.random().toString(36).slice(2, 8) });
    return dmg;
  }
  localShot() { if (this.phase === 'playing') this.stats.shots++; }

  _onMsg(m) {
    switch (m.t) {
      case 'hello':
        if (this.phase !== 'waiting') break;
        if (this.isHost) {
          // 相手が試合の状態を保ったまま戻った → すぐ再開／再読み込みで失った → 復帰を提案
          if (m.phase === 'waiting') this._resume();
          else this.net.send({ t: 'rejoin-offer', timeLeft: this.getTimeLeft() });
        } else if (m.phase !== 'waiting') {
          // ホストが再読み込みして試合の記録が消えた
          this._finish({ outcome: 'none', reason: 'host-reset' });
        }
        break;
      case 'rejoin-offer':
        if (!this.isHost && (this.phase === 'lobby' || this.phase === 'over')) { this.rejoinOffer = m; this.emit('rejoin-offer', m); }
        break;
      case 'rejoin':
        if (this.isHost && this.phase === 'waiting') this._resume();
        break;
      case 'ping':
        if (this.isHost) this.net.send({ t: 'pong', c: m.c, h: Date.now() });
        break;
      case 'pong': {
        const now = Date.now(), rtt = now - m.c;
        this._pings.push({ rtt, off: m.h + rtt / 2 - now });
        const best = this._pings.reduce((a, b) => (b.rtt < a.rtt ? b : a));
        this.offset = best.off; this.rtt = best.rtt;
        break;
      }
      case 'ready':
        this.oppReady = !!m.v;
        this.emit('change', this);
        this._maybeStart();
        break;
      case 'start':
        if (!this.isHost) this._start(m);
        break;
      case 'resync':
        if (!this.isHost) this._applyResync(m);
        break;
      case 'hit': {
        if (this.phase !== 'playing') break;
        this.myHp = Math.max(0, this.myHp - (Number(m.dmg) || 0));
        this.stats.taken += Number(m.dmg) || 0;
        this.emit('damaged', { dmg: m.dmg, zone: m.zone, hp: this.myHp });
        this.net.send({ t: 'hp', hp: this.myHp });
        if (this.myHp === 0) this._died(this.me);
        break;
      }
      case 'hp':
        this.oppHp = m.hp;
        this.emit('opp-hp', m.hp);
        break;
      case 'dead':
        this.oppHp = 0;
        this.emit('opp-hp', 0);
        if (this.isHost) this._died(this.opp);
        break;
      case 'result':
        if (!this.isHost) this._finish(this._relative(m));
        break;
      case 'quit':
        if (this.phase === 'playing' || this.phase === 'starting' || this.phase === 'waiting') this._finish({ outcome: 'win', reason: 'forfeit' });
        this.oppReady = false;
        this.emit('opp-quit');
        this.emit('change', this);
        break;
    }
  }

  _died(who) {
    if (who === this.me) this.net.send({ t: 'dead' });
    this.dead[who] = true;
    if (!this.isHost) {
      // 念のため：ホストから結果が届かなければ自分で判定
      this._resultFallback = setTimeout(() => this.phase === 'playing' && this._finish({ outcome: 'lose', reason: 'ko' }), 3000);
      return;
    }
    if (!this._koTimer) this._koTimer = setTimeout(() => this._decide('ko'), VERSUS_RULES.koGrace);
  }

  /** 時間切れ（各端末のタイマーから呼ばれる。判定はホスト） */
  timeUp() {
    if (this.phase !== 'playing') return;
    if (this.isHost) this._decide('time');
    else this._resultFallback = setTimeout(() => this.phase === 'playing' && this._finish(this._localTimeResult()), 4000);
  }

  _localTimeResult() {
    return { outcome: this.myHp > this.oppHp ? 'win' : this.myHp < this.oppHp ? 'lose' : 'draw', reason: 'time' };
  }

  _decide(reason) {
    if (this.phase !== 'playing') return;
    const hostHp = this.myHp, guestHp = this.oppHp;
    let winner;
    if (reason === 'ko') {
      winner = this.dead.host && this.dead.guest ? 'draw' : this.dead.host ? 'guest' : 'host';
    } else {
      winner = hostHp > guestHp ? 'host' : hostHp < guestHp ? 'guest' : 'draw';
    }
    const msg = { t: 'result', winner, reason, hostHp, guestHp };
    this.net.send(msg);
    this._finish(this._relative(msg));
  }

  _relative(m) {
    const outcome = m.winner === 'draw' ? 'draw' : m.winner === this.me ? 'win' : 'lose';
    return { outcome, reason: m.reason };
  }

  _finish(res) {
    if (this.phase === 'over') return;
    clearTimeout(this._koTimer); this._koTimer = null;
    clearTimeout(this._waitTimer); clearTimeout(this._resultFallback);
    this.phase = 'over';
    this.myReady = false; this.oppReady = false;
    this.lastResult = { ...res, myHp: this.myHp, oppHp: this.oppHp, stats: { ...this.stats } };
    this.emit('result', this.lastResult);
    this.emit('change', this);
  }

  /** 降参・退出 */
  forfeit() {
    if (this.phase === 'playing' || this.phase === 'starting' || this.phase === 'waiting') {
      this.net.send({ t: 'quit' });
      this._finish({ outcome: 'lose', reason: 'forfeit' });
    }
  }

  dispose() { this._unsub.forEach((u) => u()); clearTimeout(this._koTimer); clearTimeout(this._waitTimer); clearTimeout(this._resultFallback); }
}
