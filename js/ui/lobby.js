// =========================================================
// 対戦ロビー（ルーム作成・参加・QRコード・準備OK）
// =========================================================
import qrcode from '../lib/qrcode.mjs';
import { NetworkClient, makeRoomCode, normalizeCode, isValidCode } from '../net/network.js';
import { VersusMatch } from '../game/versus.js';

const $ = (id) => document.getElementById(id);

export class Lobby {
  /**
   * @param {object} o
   * @param {() => Promise<boolean>} o.prepare 準備OK時に呼ぶ（カメラ・AI・ジャイロの準備）。成功でtrue
   * @param {(match, info) => void} o.onStart 試合開始
   * @param {() => void} o.onHome ホームへ戻る
   */
  constructor({ prepare, onStart, onHome }) {
    this.prepare = prepare;
    this.onStart = onStart;
    this.onHome = onHome;
    this.net = new NetworkClient();
    this.match = null;
    this.code = null;
    this.role = null;

    $('btn-room-create').addEventListener('click', () => this.create());
    $('btn-room-join').addEventListener('click', () => this.join($('room-code-input').value));
    $('room-code-input').addEventListener('input', (e) => { e.target.value = normalizeCode(e.target.value); });
    $('room-code-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.join(e.target.value); });
    $('btn-ready').addEventListener('click', () => this.toggleReady());
    $('btn-room-leave').addEventListener('click', () => this.leave());
    $('battle-back').addEventListener('click', () => this.leave());
    if (new URLSearchParams(location.search).get('debug')) {
      const el = $('net-debug'); el.classList.remove('hidden');
      setInterval(() => { el.textContent = `${this.net.debug()} | online ${this.net.online} | err ${this.net.lastError || '-'}`; }, 1000);
    }
    this.net.on('error', (e) => {
      if (e?.code === 'room-full') this._status('このルームは満員です（2人まで）', 'warn');
      if (e?.code === 'peer-connect-failed' && !this.net.online) {
        this._status('相手は見つかりましたが、直接つなげませんでした。2台とも同じWi-Fiにつないでから「接続をやり直す」を押してください（モバイル回線同士ではつながらないことがあります）', 'warn');
        $('btn-room-retry').classList.remove('hidden');
      }
    });
    $('btn-room-retry').addEventListener('click', () => { if (this.code) this._open(this.code, this.role); });
  }

  showEntry() {
    $('lobby-entry').classList.remove('hidden');
    $('lobby-room').classList.add('hidden');
    $('lobby-error').textContent = '';
  }

  async create() {
    await this._open(makeRoomCode(), 'host');
  }

  async join(raw) {
    const code = normalizeCode(raw);
    if (!isValidCode(code)) { $('lobby-error').textContent = 'ルームコードは6文字です（英字と数字）'; return; }
    await this._open(code, 'guest');
  }

  /** URLのコードで入り直す（再読み込み・QRコードから） */
  resume(raw) {
    const code = normalizeCode(raw);
    if (!isValidCode(code)) return;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem('arb.room') || 'null'); } catch { /* 無視 */ }
    this._open(code, saved?.code === code ? saved.role : 'guest');
  }

  async _open(code, role) {
    this.code = code; this.role = role;
    try { sessionStorage.setItem('arb.room', JSON.stringify({ code, role })); } catch { /* 無視 */ }
    history.replaceState(null, '', this._joinUrl(code));
    $('lobby-entry').classList.add('hidden');
    $('lobby-room').classList.remove('hidden');
    $('btn-room-retry').classList.add('hidden');
    $('room-code').textContent = code;
    $('room-role').textContent = role === 'host' ? 'あなたがルームを作成しました' : 'ルームに参加しています';
    this._drawQr(role === 'host' ? this._joinUrl(code) : null);
    this._status(role === 'host' ? '相手の参加を待っています…' : '相手を探しています…');
    this.match?.dispose();
    try {
      await this.net.open(code);
    } catch (e) {
      this._status('通信の準備に失敗しました。通信環境を確認して入り直してください', 'warn');
      return;
    }
    const m = this.match = new VersusMatch(this.net, role);
    m.on('change', () => this._render());
    m.on('connected', () => { this._status('接続しました', 'ok'); $('btn-room-retry').classList.add('hidden'); });
    m.on('start', (info) => this.onStart(m, info));
    m.on('opp-quit', () => this._status('相手が対戦を終了しました'));
    m.on('rejoin-offer', () => { this._status('試合が続いています。「試合に戻る」を押してください', 'warn'); this._render(); });
    m.on('resume', (info) => { if (info.rejoin) this.onStart(m, { localAt: info.localAt, duration: info.timeLeft, hp: info.hp, resume: info }); });
    m.on('result', (r) => { if (r.reason === 'host-reset') this._status('相手がアプリを再読み込みしたため、試合は無効になりました', 'warn'); });
    this._unsubLeave?.();
    this._unsubLeave = this.net.on('peer-leave', () => { if (m.phase === 'lobby' || m.phase === 'over') this._status('相手との接続が切れました。再接続を待っています…', 'warn'); });
    clearTimeout(this._joinTimer);
    if (role === 'guest') {
      this._joinTimer = setTimeout(() => {
        if (!this.net.online) { this._status('相手が見つかりません。コードが正しいか、相手がルームを作成したままか確認してください。同じWi-Fiにつないでいるかも確認してください', 'warn'); $('btn-room-retry').classList.remove('hidden'); }
      }, 20000);
    }
    this._render();
  }

  _joinUrl(code) {
    const u = new URL(location.href);
    u.search = ''; u.hash = '';
    u.searchParams.set('room', code);
    for (const k of ['net', 'ident', 'debug']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
    return u.toString();
  }

  _drawQr(text) {
    const c = $('room-qr');
    c.classList.toggle('hidden', !text);
    if (!text) return;
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount(), cell = 6, pad = 4;
    c.width = c.height = (n + pad * 2) * cell;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + pad) * cell, (y + pad) * cell, cell, cell);
  }

  _status(text, kind = '') {
    const el = $('room-status');
    el.textContent = text;
    el.className = 'room-status ' + kind;
  }

  _render() {
    const m = this.match;
    if (!m) return;
    const online = this.net.online;
    $('opp-state').textContent = !online ? '未接続' : m.oppReady ? '準備OK' : '準備中';
    $('opp-state').className = online && m.oppReady ? 'ok' : '';
    $('me-ready').textContent = m.myReady ? '準備OK' : '準備中';
    $('me-ready').className = m.myReady ? 'ok' : '';
    const btn = $('btn-ready');
    btn.disabled = !online || this._preparing;
    btn.textContent = this._preparing ? 'カメラとAIを準備中…' : m.rejoinOffer ? '試合に戻る' : m.myReady ? '準備OKを取り消す' : m.phase === 'over' ? '再戦する（準備OK）' : '準備OK（カメラを起動）';
    if (online && m.myReady && !m.oppReady) this._status('相手の準備を待っています…', 'ok');
    if (online && m.myReady && m.oppReady) this._status('まもなく開始します', 'ok');
  }

  async toggleReady() {
    const m = this.match;
    if (!m || !this.net.online) return;
    if (m.myReady && !m.rejoinOffer) { m.setReady(false); return; }
    this._preparing = true; this._render();
    const ok = await this.prepare();
    this._preparing = false;
    if (!ok) { this._render(); return; }
    if (m.rejoinOffer) { m.acceptRejoin(); this._render(); return; }
    m.setReady(true);
  }

  /** 試合後にロビーへ戻ったとき */
  backToRoom(message) {
    $('lobby-entry').classList.add('hidden');
    $('lobby-room').classList.remove('hidden');
    if (this.match && this.match.phase !== 'over') this.match.toLobby();
    if (message) this._status(message);
    this._render();
  }

  async leave() {
    clearTimeout(this._joinTimer);
    this.match?.forfeit();
    this.match?.dispose();
    this.match = null;
    await this.net.close();
    try { sessionStorage.removeItem('arb.room'); } catch { /* 無視 */ }
    const u = new URL(location.href); u.searchParams.delete('room'); history.replaceState(null, '', u.toString());
    this.showEntry();
    this.onHome();
  }
}
