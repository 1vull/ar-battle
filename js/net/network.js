// =========================================================
// 通信（2台のiPhoneを直接つなぐ）
// ・相手探し：Trystero（公開Nostrリレー経由。アカウント・サーバー不要）
// ・つながった後：WebRTCで端末同士が直接通信（ゲームの情報だけ。映像は送らない）
// ・第三者対策：推測しにくい6文字コード＋合言葉による暗号化＋最大2人
//              さらに最初につながった相手以外のメッセージは無視
// ・URLに ?net=local を付けると同じブラウザ内のタブ同士で通信（動作確認用）
// =========================================================
import { Emitter } from '../core/events.js';

const APP_ID = 'ar-battle.1vull.github.io/v1';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 0/O・1/I/L など紛らわしい文字を除外
export const CODE_LENGTH = 6;

export function makeRoomCode() {
  const a = new Uint32Array(CODE_LENGTH);
  crypto.getRandomValues(a);
  return [...a].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
}
export function normalizeCode(s) {
  return (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}
export function isValidCode(s) {
  return s.length === CODE_LENGTH && [...s].every((c) => CODE_CHARS.includes(c));
}

class TrysteroTransport {
  async join(cfg, roomId, h) {
    const lib = await import('../lib/trystero.mjs');
    const { joinRoom } = lib;
    this.lib = lib;
    this.room = joinRoom(cfg, roomId);
    this.act = this.room.makeAction('m');
    this.act.onMessage((d, { userId }) => h.message(d, userId));
    this.room.onUserJoin(({ userId }) => h.join(userId));
    this.room.onUserLeave(({ userId }) => h.leave(userId));
    this.room.onError((e) => h.error(e));
    this.self = (await this.room.getSelf()).userId;
  }
  send(obj) { this.act?.send(obj).catch(() => {}); }
  async leave() { try { await this.room?.leave(); } catch { /* 無視 */ } this.room = null; }
  debug() {
    const socks = Object.values(this.lib?.getRelaySockets?.() || {});
    const open = socks.filter((s) => s?.readyState === 1).length;
    return `relay ${open}/${socks.length} open, peers ${Object.keys(this.room?.getPeers?.() || {}).length}`;
  }
}

// 動作確認用：同じブラウザのタブ同士で BroadcastChannel を使う
class LocalTransport {
  async join(cfg, roomId, h) {
    try { this.self = sessionStorage.getItem('arb.localId') || ''; } catch { this.self = ''; }
    if (!this.self) { this.self = Math.random().toString(36).slice(2); try { sessionStorage.setItem('arb.localId', this.self); } catch { /* 無視 */ } }
    this.h = h;
    this._bye = () => this.ch?.postMessage({ k: 'bye', from: this.self });
    addEventListener('pagehide', this._bye);
    this.peers = new Set();
    this.ch = new BroadcastChannel('arb-' + roomId);
    this.ch.onmessage = ({ data: m }) => {
      if (m.from === this.self || (m.to && m.to !== this.self)) return;
      if (m.k === 'hello' || m.k === 'here') {
        if (!this.peers.has(m.from)) {
          if (this.peers.size >= cfg.maxUsers - 1) { h.error({ code: 'room-full' }); return; }
          this.peers.add(m.from); h.join(m.from);
        }
        if (m.k === 'hello') this.ch.postMessage({ k: 'here', from: this.self, to: m.from });
      } else if (m.k === 'bye') { if (this.peers.delete(m.from)) h.leave(m.from); }
      else if (m.k === 'msg') h.message(m.d, m.from);
    };
    this.ch.postMessage({ k: 'hello', from: this.self });
  }
  send(obj) { this.ch?.postMessage({ k: 'msg', from: this.self, d: obj }); }
  async leave() { this._bye?.(); removeEventListener('pagehide', this._bye); this.ch?.close(); this.ch = null; }
}

export class NetworkClient extends Emitter {
  constructor() {
    super();
    this.transport = null;
    this.peer = null;   // 最初につながった相手のID（以後この相手だけを受け付ける）
    this.online = false;
    this.code = null;
  }

  async open(code) {
    await this.close();
    this.code = code;
    const local = new URLSearchParams(location.search).get('net') === 'local';
    this.transport = local ? new LocalTransport() : new TrysteroTransport();
    const cfg = { appId: APP_ID, password: 'arb:' + code, maxUsers: 2 };
    // 動作確認用：同じブラウザの2つのタブを別人として扱う（?ident=none）
    if (new URLSearchParams(location.search).get('ident') === 'none') cfg.identity = 'none';
    await this.transport.join(
      cfg,
      'room-' + code,
      {
        join: (uid) => {
          if (this.peer && uid !== this.peer) return; // 別人は無視
          this.peer = uid; this.online = true;
          this.emit('peer-join', uid);
        },
        leave: (uid) => {
          if (uid !== this.peer) return;
          this.online = false;
          this.emit('peer-leave', uid);
        },
        message: (data, uid) => {
          if (uid !== this.peer || !data || typeof data !== 'object') return;
          this.emit('message', data);
        },
        error: (e) => { this.lastError = e?.code || String(e); this.emit('error', e); },
      },
    );
  }

  send(obj) { if (this.transport && this.online) this.transport.send(obj); }
  debug() { return this.transport?.debug?.() || ''; }

  async close() {
    const t = this.transport;
    this.transport = null; this.peer = null; this.online = false; this.code = null;
    if (t) await t.leave();
  }
}
