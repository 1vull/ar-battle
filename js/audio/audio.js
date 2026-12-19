// =========================================================
// 効果音（Web Audio API でその場で合成。音声ファイル不要・著作権の心配なし）
// iPhoneではタップ操作の中で unlock() を呼ぶまで音が鳴りません。
// 銃声は「アタック＋破裂音＋低音の衝撃＋機械音＋残響」の5層で作っています。
// 後から録音素材に差し替える場合は play('shot') 等の中身を
// AudioBuffer の再生に置き換えるだけで済むようにしています。
// =========================================================

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.8;
    this.noise = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = c.createGain();
      this.master.gain.value = this.volume;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -12; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.12;
      this.master.connect(comp).connect(c.destination);
      // 残響（屋内の反射音をノイズから合成）
      this.reverb = c.createConvolver();
      this.reverb.buffer = this._impulse(1.3, 2.8);
      this.reverbSend = c.createGain(); this.reverbSend.gain.value = 0.32;
      this.reverbSend.connect(this.reverb).connect(this.master);
      // 低音を少し歪ませて迫力を出す
      this.drive = c.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.4); }
      this.drive.curve = curve;
      this.drive.connect(this.master);
      this.noise = this._makeNoise(1.0);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const b = this.ctx.createBuffer(1, 1, 22050);
    const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.master); s.start();
  }

  setVolume(v01) {
    this.volume = v01;
    if (this.master) this.master.gain.setTargetAtTime(v01, this.ctx.currentTime, 0.02);
  }

  suspend() { this.ctx?.state === 'running' && this.ctx.suspend(); }
  resume() { this.ctx?.state === 'suspended' && this.ctx.resume(); }

  _makeNoise(sec) {
    const len = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  _impulse(sec, decay) {
    const c = this.ctx, len = Math.floor(c.sampleRate * sec);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // 初期反射（数十msの粒）＋なめらかな減衰
        const early = (i < c.sampleRate * 0.06 && Math.random() < 0.004) ? (Math.random() * 2 - 1) * 2 : 0;
        d[i] = ((Math.random() * 2 - 1) * Math.pow(1 - t, decay) + early) * 0.6;
      }
    }
    return buf;
  }

  _out(node, { dry = 1, wet = 0, toDrive = false } = {}) {
    const g = this.ctx.createGain(); g.gain.value = dry;
    node.connect(g).connect(toDrive ? this.drive : this.master);
    if (wet > 0) { const w = this.ctx.createGain(); w.gain.value = wet; node.connect(w).connect(this.reverbSend); }
  }

  _noise({ t, dur, gain, type = 'lowpass', freq = 3000, q = 0.7, freqEnd, attack = 0.001, wet = 0 }) {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f).connect(g);
    this._out(g, { wet });
    src.start(t, Math.random() * 0.6); src.stop(t + dur + 0.05);
  }

  _tone({ t, dur, gain, type = 'sine', from, to, wet = 0, drive = false }) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    this._out(g, { wet, toDrive: drive });
    o.start(t); o.stop(t + dur + 0.05);
  }

  play(name, delay = 0) {
    if (!this.ctx || this.ctx.state !== 'running' || this.volume <= 0) return;
    const t = this.ctx.currentTime + 0.001 + delay;
    const rnd = (a) => 1 + (Math.random() - 0.5) * a;
    switch (name) {
      case 'shot': {
        const p = rnd(0.12);
        this._noise({ t, dur: 0.012, gain: 0.9, type: 'highpass', freq: 2500 });                       // アタック
        this._noise({ t, dur: 0.16, gain: 1.0, freq: 7000 * p, freqEnd: 700, wet: 0.9 });              // 破裂音
        this._noise({ t, dur: 0.32, gain: 0.35, type: 'bandpass', freq: 900 * p, q: 0.9, freqEnd: 180, wet: 1.2 });
        this._tone({ t, dur: 0.2, gain: 0.9, from: 110 * p, to: 38, drive: true });                    // 低音の衝撃
        this._tone({ t: t + 0.028, dur: 0.035, gain: 0.08, type: 'square', from: 2200 * p, to: 1400 }); // 機械音
        this._noise({ t: t + 0.03, dur: 0.03, gain: 0.18, type: 'bandpass', freq: 3200, q: 4 });
        break;
      }
      case 'shell': // 薬莢が床に落ちる
        this._tone({ t, dur: 0.05, gain: 0.05 * rnd(0.4), type: 'triangle', from: 4200 * rnd(0.2) });
        this._tone({ t: t + 0.07, dur: 0.04, gain: 0.035, type: 'triangle', from: 5100 * rnd(0.2) });
        this._tone({ t: t + 0.12, dur: 0.06, gain: 0.025, type: 'triangle', from: 3800 * rnd(0.2) });
        break;
      case 'empty':
        this._noise({ t, dur: 0.03, gain: 0.35, type: 'bandpass', freq: 2600, q: 5 });
        this._tone({ t, dur: 0.025, gain: 0.12, type: 'square', from: 1700, to: 1100 });
        break;
      case 'grab':
        this._noise({ t, dur: 0.08, gain: 0.12, type: 'bandpass', freq: 900, q: 1 });
        break;
      case 'magOut':
        this._noise({ t, dur: 0.04, gain: 0.4, type: 'bandpass', freq: 2400, q: 4 });
        this._noise({ t: t + 0.03, dur: 0.12, gain: 0.15, type: 'bandpass', freq: 700, q: 1.2, wet: 0.3 });
        this._tone({ t: t + 0.01, dur: 0.06, gain: 0.08, type: 'triangle', from: 640, to: 380 });
        break;
      case 'magIn':
        this._noise({ t, dur: 0.035, gain: 0.45, type: 'bandpass', freq: 1700, q: 4 });
        this._noise({ t: t + 0.055, dur: 0.05, gain: 0.6, type: 'bandpass', freq: 2800, q: 5, wet: 0.3 });
        this._tone({ t: t + 0.055, dur: 0.05, gain: 0.12, type: 'square', from: 820, to: 640 });
        break;
      case 'charge':
        this._noise({ t, dur: 0.06, gain: 0.45, type: 'bandpass', freq: 1500, q: 3 });
        this._noise({ t: t + 0.11, dur: 0.07, gain: 0.55, type: 'bandpass', freq: 2300, q: 4, wet: 0.35 });
        this._tone({ t: t + 0.11, dur: 0.05, gain: 0.1, type: 'square', from: 1100, to: 800 });
        break;
      case 'hit':
        this._tone({ t, dur: 0.07, gain: 0.22, from: 1900, to: 1500 });
        this._noise({ t, dur: 0.05, gain: 0.12, type: 'highpass', freq: 5000 });
        break;
      case 'hitCenter':
        this._tone({ t, dur: 0.09, gain: 0.24, from: 2100 });
        this._tone({ t: t + 0.05, dur: 0.16, gain: 0.2, from: 3150 });
        this._noise({ t, dur: 0.05, gain: 0.14, type: 'highpass', freq: 5000 });
        break;
      case 'hurt': // 被弾
        this._tone({ t, dur: 0.18, gain: 0.5, from: 180, to: 60, drive: true });
        this._noise({ t, dur: 0.12, gain: 0.35, type: 'bandpass', freq: 700, q: 1.5 });
        break;
      case 'shatter': // ホログラムが砕ける
        this._noise({ t, dur: 0.35, gain: 0.22, type: 'highpass', freq: 3500, freqEnd: 7000, wet: 0.8 });
        this._tone({ t, dur: 0.3, gain: 0.06, type: 'sawtooth', from: 900, to: 120, wet: 0.5 });
        break;
      case 'count':
        this._tone({ t, dur: 0.1, gain: 0.2, from: 880 });
        break;
      case 'go':
        this._tone({ t, dur: 0.25, gain: 0.22, from: 1320 });
        this._tone({ t, dur: 0.25, gain: 0.1, from: 660 });
        break;
      case 'end':
        this._tone({ t, dur: 0.22, gain: 0.22, type: 'triangle', from: 990, wet: 0.4 });
        this._tone({ t: t + 0.16, dur: 0.4, gain: 0.22, type: 'triangle', from: 660, wet: 0.4 });
        break;
      case 'ui':
        this._tone({ t, dur: 0.04, gain: 0.08, from: 1400, to: 1700 });
        break;
    }
  }

  close() { this.ctx?.close(); this.ctx = null; }
}
