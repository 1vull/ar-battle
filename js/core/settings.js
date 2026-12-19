// 設定の保存・読み込み（端末内の localStorage のみ。外部送信なし）
import { DEFAULT_SETTINGS } from '../config.js';
import { Emitter } from './events.js';

const KEY = 'arbattle.settings.v1';
const BEST_KEY = 'arbattle.best.v1';

function safeGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
function safeSet(key, v) { try { localStorage.setItem(key, v); } catch { /* プライベートモード等 */ } }

class Settings extends Emitter {
  constructor() {
    super();
    let saved = {};
    try { saved = JSON.parse(safeGet(KEY) || '{}'); } catch { saved = {}; }
    this.values = { ...DEFAULT_SETTINGS, ...saved };
  }
  get(k) { return this.values[k]; }
  set(k, v) {
    this.values[k] = v;
    safeSet(KEY, JSON.stringify(this.values));
    this.emit('change', { key: k, value: v });
  }
  getBest() { return Number(safeGet(BEST_KEY) || 0); }
  setBest(score) { safeSet(BEST_KEY, String(score)); }
}

export const settings = new Settings();
