// =========================================================
// 練習モードの1プレイ分を管理（描画ループ・入力・各モジュールの連携）
// =========================================================
import { WEAPONS, DEFAULT_WEAPON, PRACTICE, QUALITY_PRESETS } from '../config.js';
import { settings } from '../core/settings.js';
import { GameRenderer, resolveQuality, LightAdapter } from '../render/renderer.js';
import { AimController } from '../render/aim.js';
import { loadWeaponModel, disposeObject } from '../render/weaponModel.js';
import { WeaponAnimator } from '../render/weaponAnimator.js';
import { MuzzleFlash, HitBursts, Smoke, Shells } from '../render/effects.js';
import { TrainingStage } from '../render/stage.js';
import * as THREE from 'three';
import { GameState } from './state.js';
import { WeaponSystem } from './weapon.js';
import { TargetManager } from './targets.js';
import { PersonOverlay } from '../ui/personOverlay.js';

const $ = (id) => document.getElementById(id);
const QUALITY_ORDER = ['low', 'medium', 'high'];

export class GameSession {
  constructor({ audio, hud, camera, detector, onExit }) {
    this.audio = audio;
    this.detector = detector;
    this.overlay = new PersonOverlay($('person-overlay'));
    this.mode = 'targets';
    this.hud = hud;
    this.camera = camera;
    this.onExit = onExit;
    this.layer = $('game-layer');
    this.state = new GameState();
    this.renderer = null;
    this.raf = 0;
    this.firing = false;
    this.useCamera = true;
    this.state.on('status', ({ status }) => {
      if (status !== 'ended') return;
      if (this.mode === 'versus') this._versusTimeUp(); else this._onEnded();
    });
    this.match = null;
    this._matchUnsub = [];
    this._bindInput();
  }

  // ---------- 初期化 ----------
  _ensureRenderer() {
    const q = resolveQuality(settings.get('quality'));
    if (this.renderer && this.renderer.antialias !== QUALITY_PRESETS[q].antialias) {
      // アンチエイリアスの切り替えはキャンバスの作り直しが必要
      this._teardownScene();
      this.renderer.dispose();
      const old = $('three-canvas');
      const c = old.cloneNode(false);
      old.replaceWith(c);
      this.renderer = null;
    }
    if (!this.renderer) {
      this.renderer = new GameRenderer($('three-canvas'), q);
      this.renderer.onResize = (w, h, aspect) => this.animator?.layout(aspect);
      this._buildScene();
    } else {
      this.renderer.setQuality(q);
    }
    this.autoQuality = settings.get('quality') === 'auto';
    this.maxFps = Number(settings.get('fps')) || 60;
  }

  _buildScene() {
    const r = this.renderer;
    const q = r.qualityKey;
    const preset = QUALITY_PRESETS[q];
    this.aim = new AimController(r.worldCamera, this.layer);
    this.animator = new WeaponAnimator();
    r.weaponScene.add(this.animator.holder);
    this.flash = new MuzzleFlash(r.weaponScene);
    this.smoke = new Smoke(r.weaponScene, preset.smoke);
    this.shells = new Shells(r.weaponScene, new THREE.MeshStandardMaterial({ color: 0xb89058, metalness: 1, roughness: 0.3 }), preset.shells);
    this.bursts = new HitBursts(r.world);
    this.targets = new TargetManager(r.world, r.worldCamera);
    this.stage = new TrainingStage(r.world, q);
    this.light = new LightAdapter(this.camera.video);
    this.animator.onReloadEvent = (name) => this.audio.play(name);
    this.animator.layout(r.width / r.height);
    this.weaponDef = WEAPONS[DEFAULT_WEAPON];
    this.weapon = new WeaponSystem(this.weaponDef);
    this.weapon.on('ammo', (w) => this.hud.updateAmmo(w));
    this.weapon.on('reloadEnd', () => this.hud.setReloadProgress(0));
    this.hud.setWeapon(this.weaponDef);
    this.shake = 0;
    this._tmpV = new THREE.Vector3();
    this.modelReady = loadWeaponModel(this.weaponDef, q).then((rig) => {
      this.rig = rig;
      this.animator.attach(rig);
      this.flash.attach(rig.muzzle);
    });
  }

  _teardownScene() {
    if (!this.renderer) return;
    this.aim?.dispose();
    this.targets?.dispose();
    this.stage?.dispose();
    if (this.rig) disposeObject(this.rig.root);
    this.rig = null;
  }

  // ---------- 入力 ----------
  _bindInput() {
    const fire = $('btn-fire');
    fire.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.state.status !== 'playing') return;
      try { fire.setPointerCapture(e.pointerId); } catch { /* 合成イベント等 */ }
      fire.classList.add('pressed');
      this.firing = true;
      this._fireOnce = true;
    });
    const release = () => { this.firing = false; fire.classList.remove('pressed'); };
    fire.addEventListener('pointerup', release);
    fire.addEventListener('pointercancel', release);
    fire.addEventListener('lostpointercapture', release);

    $('btn-reload').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.state.status !== 'playing') return;
      this._reload();
    });

    $('btn-pause').addEventListener('click', () => this.pause());

    this.layer.addEventListener('click', (e) => {
      const a = e.target.closest('[data-action]');
      if (!a) return;
      this.audio.play('ui');
      if (a.dataset.action === 'resume') this.resume();
      if (a.dataset.action === 'retry') this.retry();
      if (a.dataset.action === 'quit') this.exit();
      if (a.dataset.action === 'forfeit') { this.match?.forfeit(); this.exit('lobby'); }
      if (a.dataset.action === 'lobby') this.exit('lobby');
      if (a.dataset.action === 'rematch') this.exit('rematch');
    });

    // iOSのダブルタップ拡大・長押しメニューを抑止
    this.layer.addEventListener('contextmenu', (e) => e.preventDefault());
    this.layer.addEventListener('touchstart', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    this.layer.addEventListener('dblclick', (e) => e.preventDefault());

    window.addEventListener('resize', () => this._onResize());
    window.addEventListener('orientationchange', () => setTimeout(() => this._onResize(true), 250));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.mode !== 'versus' && (this.state.status === 'playing' || this.state.status === 'countdown')) this.pause();
        this.audio.suspend();
      } else if (this.active) {
        this.audio.resume();
      }
    });
  }

  // ドラッグ操作のときは、的がなるべく今の画面幅の中に出るようにする
  _updateYawRange() {
    if (this.gyroActive) { this.targets.setYawRange(PRACTICE.yawRangeGyro); return; }
    const cam = this.renderer.worldCamera;
    const hfov = 2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) * 180 / Math.PI;
    this.targets.setYawRange(Math.min(PRACTICE.yawRangeTouch, Math.max(10, hfov * 0.4)));
  }

  _onResize(orientation) {
    if (!this.renderer || !this.active) return;
    this.renderer.resize();
    this._updateYawRange();
    if (orientation && this.aim?.mode === 'gyro') this.aim.recenter();
  }

  // ---------- 開始・終了 ----------
  async start({ useCamera, gyro, mode = 'targets', duration, countdownTo }) {
    this.active = true;
    this.useCamera = useCamera;
    this.mode = useCamera ? mode : 'targets';
    this.overlay.setVisible(this.personMode);
    this.hud.setVersus(this.mode === 'versus');
    this.layer.classList.remove('hidden');
    this.layer.setAttribute('aria-hidden', 'false');
    $('no-camera-bg').classList.toggle('hidden', useCamera);
    this._ensureRenderer();
    this.stage.setVisible(!useCamera);
    this.targets.setPitchRange(useCamera ? PRACTICE.pitchRange : [-2, 12]);
    if (!useCamera) this.renderer.applyLighting(0.62, new THREE.Color(1, 0.98, 0.95));
    this.hud.setLefty(settings.get('lefty') === 'on');

    const gyroOk = gyro ? await this.aim.useGyro() : false;
    if (!gyroOk) this.aim.useTouch();
    this.gyroActive = gyroOk;
    this._updateYawRange();

    this._resetRound(duration);
    if (!gyroOk) this.hud.showToast(gyro ? 'ジャイロ不可：画面をドラッグして狙う' : '画面をドラッグして狙う', 2200);
    if (this.personMode) setTimeout(() => this._watchDetector(), gyroOk ? 0 : 2300);
    this._loopStart();
    if (countdownTo) this._countdownTo(countdownTo); else this._countdown();
  }

  _resetRound(duration = PRACTICE.duration) {
    this.state.reset(duration);
    this.weapon.setWeapon(this.weaponDef);
    this.animator.cancelReload();
    this.animator.equip = 0;
    this.targets.clear();
    this.bursts.clear();
    this.smoke.clear();
    this.shells.clear();
    this.shake = 0;
    this.hud.reset();
    this.hud.setWeapon(this.weaponDef);
    this.hud.updateState(this.state);
    this.hud.updateAmmo(this.weapon);
    this.firing = false;
    $('pause-menu').classList.add('hidden');
    $('result-panel').classList.add('hidden');
    $('versus-result').classList.add('hidden');
    $('net-overlay').classList.add('hidden');
    this.aim.recenter();
  }

  _countdown() {
    this.state.setStatus('countdown');
    const steps = ['3', '2', '1', 'GO'];
    let i = 0;
    const next = () => {
      if (i < steps.length) {
        if (this.state.status !== 'countdown') return; // 一時停止された
        this.hud.showCountdown(steps[i]);
        this.audio.play(steps[i] === 'GO' ? 'go' : 'count');
        if (steps[i] === 'GO') this.state.setStatus('playing');
        i++;
        this._cdTimer = setTimeout(next, steps[i - 1] === 'GO' ? 500 : 700);
      } else {
        this.hud.showCountdown(null);
      }
    };
    next();
  }

  pause() {
    if (this.mode === 'versus') { $('pause-menu').classList.remove('hidden'); return; }
    const s = this.state.status;
    if (s !== 'playing' && s !== 'countdown') return;
    clearTimeout(this._cdTimer);
    this.hud.showCountdown(null);
    this._pausedFrom = s;
    this.state.setStatus('paused');
    this.firing = false;
    $('btn-fire').classList.remove('pressed');
    this._pauseAt = performance.now();
    $('pause-menu').classList.remove('hidden');
    this._loopStop();
    if (this.useCamera) this.camera.video.pause();
  }

  resume() {
    if (this.mode === 'versus') { $('pause-menu').classList.add('hidden'); return; }
    if (this.state.status !== 'paused') return;
    $('pause-menu').classList.add('hidden');
    const pausedMs = performance.now() - this._pauseAt;
    this.weapon.shiftTime(pausedMs);
    if (this.useCamera) this.camera.video.play().catch(() => {});
    this.audio.resume();
    this._loopStart();
    this._countdown(); // 再開時も3秒のカウントダウンを挟む
  }

  async retry() {
    clearTimeout(this._cdTimer);
    if (this.useCamera && !this.camera.active) {
      try { await this.camera.start(); } catch {
        this.useCamera = false; $('no-camera-bg').classList.remove('hidden');
        this.stage.setVisible(true); this.targets.setPitchRange([-2, 12]);
      }
    }
    if (this.useCamera) this.camera.video.play().catch(() => {});
    this._resetRound();
    this._loopStart();
    this._countdown();
  }

  _onEnded() {
    this.firing = false;
    this.audio.play('end');
    this.hud.showCountdown(null);
    const s = this.state;
    $('res-score').textContent = s.score;
    $('res-hits').textContent = s.hits;
    $('res-shots').textContent = s.shots;
    $('res-acc').textContent = s.accuracy + '%';
    $('res-center').textContent = s.centerHits;
    $('res-center-label').textContent = this.mode === 'person' ? 'ヘッドショット' : '中心命中';
    const best = settings.getBest();
    const bestEl = $('res-best');
    if (s.score > best) { settings.setBest(s.score); bestEl.textContent = best > 0 ? `NEW BEST!  (前回 ${best})` : 'NEW BEST!'; }
    else bestEl.textContent = `BEST ${best}`;
    $('result-panel').classList.remove('hidden');
    // 結果画面ではカメラと描画を止めて電池を節約
    this._loopStop();
    this.camera.stop();
  }

  exit(reason = 'home') {
    clearTimeout(this._cdTimer);
    clearInterval(this._cdInt); clearInterval(this._netInt);
    this._bindMatch(null);
    this.hud.setVersus(false);
    this._loopStop();
    this.camera.stop();
    this.audio.suspend();
    this.targets?.clear();
    this.detector.clear();
    this.overlay.setVisible(false);
    this.state.setStatus('ready');
    this.active = false;
    this.layer.classList.add('hidden');
    this.layer.setAttribute('aria-hidden', 'true');
    $('pause-menu').classList.add('hidden');
    $('result-panel').classList.add('hidden');
    $('versus-result').classList.add('hidden');
    $('net-overlay').classList.add('hidden');
    this.mode = 'targets';
    this.onExit?.(reason);
  }

  // ---------- 1対1バトル ----------
  get personMode() { return this.mode === 'person' || this.mode === 'versus'; }

  /** ロビーから試合を開始（info.localAt に3・2・1・GOをそろえる） */
  async startVersus(match, info, gyro) {
    this._bindMatch(match);
    match.getTimeLeft = () => this.state.timeLeft;
    await this.start({ useCamera: true, gyro, mode: 'versus', duration: info.duration, countdownTo: info.localAt });
    this.hud.setOppHp(match.oppHp, info.hp);
    if (info.resume) { this.state.hp = info.resume.myHp; this.state.emit('change', this.state); this.hud.showToast('試合に復帰しました', 1500); }
  }

  _bindMatch(match) {
    this._matchUnsub.forEach((u) => u());
    this._matchUnsub = [];
    this.match = match;
    if (!match) return;
    this._matchUnsub = [
      match.on('damaged', (d) => this._onDamaged(d)),
      match.on('opp-hp', (hp) => this.hud.setOppHp(hp)),
      match.on('result', (r) => this._showVersusResult(r)),
      match.on('disconnected', (sec) => this._netLost(sec)),
      match.on('resume', (r) => this._netResume(r)),
    ];
  }

  // 開始時刻（両方の端末でそろえた時刻）に合わせたカウントダウン
  _countdownTo(localAt) {
    this.state.setStatus('countdown');
    clearInterval(this._cdInt);
    let last = null;
    const tick = () => {
      const remain = localAt - Date.now();
      if (remain <= 0) {
        clearInterval(this._cdInt);
        this.hud.showCountdown('GO');
        this.audio.play('go');
        this.state.setStatus('playing');
        this.match?.began();
        this._cdTimer = setTimeout(() => this.hud.showCountdown(null), 500);
        return;
      }
      const n = String(Math.min(3, Math.ceil(remain / 1000)));
      if (n !== last) { last = n; this.hud.showCountdown(n); this.audio.play('count'); }
    };
    tick();
    this._cdInt = setInterval(tick, 50);
  }

  _onDamaged({ dmg, zone, hp }) {
    this.state.hp = hp;
    this.state.emit('change', this.state);
    const f = $('hit-flash');
    f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 70);
    this.shake = Math.min(2, this.shake + 1.3);
    this.audio.play('hurt');
    navigator.vibrate?.(40);
    if (zone === 'head') this.hud.showToast('ヘッドショットを受けた！', 700);
    if (hp <= 0) {
      this.firing = false;
      this.state.setStatus('down');
      this.hud.showToast('ダウン！ 判定中…', 3000);
    }
  }

  _versusTimeUp() {
    this.firing = false;
    this.hud.showToast('タイムアップ — 判定中…', 3000);
    this.match?.timeUp();
  }

  _netLost(sec) {
    if (this.state.status === 'over') return;
    this._statusBeforeNet = this.state.status;
    this.state.setStatus('paused-net');
    this.firing = false;
    $('net-overlay').classList.remove('hidden');
    let left = sec;
    $('net-wait').textContent = left;
    clearInterval(this._netInt);
    this._netInt = setInterval(() => { left = Math.max(0, left - 1); $('net-wait').textContent = left; }, 1000);
  }

  _netResume({ localAt, timeLeft, myHp, oppHp }) {
    clearInterval(this._netInt);
    $('net-overlay').classList.add('hidden');
    this.state.timeLeft = timeLeft;
    this.state.hp = myHp;
    this.hud.setOppHp(oppHp);
    this.hud.showToast('再接続しました', 1500);
    this._countdownTo(localAt);
  }

  _showVersusResult(r) {
    clearInterval(this._netInt);
    this.state.setStatus('over');
    this.firing = false;
    this.hud.showCountdown(null);
    $('net-overlay').classList.add('hidden');
    $('pause-menu').classList.add('hidden');
    const o = $('vr-outcome');
    o.textContent = r.outcome === 'win' ? 'WIN' : r.outcome === 'lose' ? 'LOSE' : r.outcome === 'draw' ? 'DRAW' : 'NO CONTEST';
    o.className = 'vr-outcome ' + r.outcome;
    $('vr-reason').textContent = { ko: 'KNOCK OUT', time: 'TIME UP', forfeit: '降参', disconnect: '接続切れ', 'host-reset': '相手が再読み込み' }[r.reason] || '';
    $('vr-my-hp').textContent = Math.ceil(r.myHp);
    $('vr-opp-hp').textContent = Math.ceil(r.oppHp);
    $('vr-dealt').textContent = r.stats.dealt;
    $('vr-hits').textContent = r.stats.hits;
    $('vr-heads').textContent = r.stats.heads;
    $('vr-acc').textContent = (r.stats.shots ? Math.round((r.stats.hits / r.stats.shots) * 100) : 0) + '%';
    $('versus-result').classList.remove('hidden');
    this.audio.play(r.outcome === 'win' ? 'go' : 'end');
    this._loopStop();
    this.camera.stop();
  }

  // ---------- 人物認識（テスト） ----------
  _watchDetector() {
    const d = this.detector;
    if (d.state === 'ready') { this.hud.showToast('人物認識 準備完了', 1500); return; }
    this.hud.showToast('人物認識AIを読み込み中…（初回は数十秒かかることがあります）', 60000);
    d.load().then(() => {
      if (this.active && this.mode === 'person') this.hud.showToast(`人物認識 準備完了（${d.delegate}）`, 1800);
    }).catch(() => {
      if (this.active) this.hud.showToast('人物認識AIを読み込めませんでした。通信を確認してやり直してください', 4000);
    });
  }

  // 照準の位置にいる人に当たったか（頭150・胴体100・手足70点）
  _personHit() {
    const W = this.renderer.width, H = this.renderer.height;
    const h = this.detector.hitTest(W / 2, H / 2, W, H);
    if (!h) return;
    if (this.mode === 'versus') {
      const dmg = this.match?.localHit(h.zone) || 0;
      if (!dmg) return;
      this.state.addHit(h.zone === 'head');
      this.state.addScore(dmg);
      this.hud.showHit(h.zone === 'head', dmg, h.zone === 'head' ? 'HEADSHOT' : 'HIT', '');
      this.audio.play(h.zone === 'head' ? 'hitCenter' : 'hit');
      return;
    }
    const pts = h.zone === 'head' ? 150 : h.zone === 'body' ? 100 : 70;
    this.state.addHit(h.zone === 'head');
    this.state.addScore(pts);
    this.hud.showHit(h.zone === 'head', pts, h.zone === 'head' ? 'HEADSHOT' : 'HIT');
    this.audio.play(h.zone === 'head' ? 'hitCenter' : 'hit');
  }

  // ---------- 射撃・リロード ----------
  _reload() {
    const w = this.weapon;
    if (w.reloading) return;
    if (w.mag >= w.def.magSize) { this.hud.showToast('弾倉は満タンです'); return; }
    if (w.reserve <= 0) { this.hud.showToast('予備弾がありません'); return; }
    if (w.startReload()) {
      this.firing = false;
      this.animator.startReload(w.def.reloadTime);
      this.hud.updateAmmo(w);
      this.hud.showToast('リロード中', w.def.reloadTime - 100);
    }
  }

  _handleFire(now) {
    if (!this.firing) return;
    if (!this.weapon.def.automatic && !this._fireOnce) return;
    this._fireOnce = false;
    const res = this.weapon.tryFire(now);
    if (res === 'fired') {
      this.state.addShot();
      this.match?.localShot();
      this.audio.play('shot');
      if (Math.random() < 0.35) this.audio.play('shell', 0.32 + Math.random() * 0.1);
      this.animator.kick(this.weapon.def.recoil);
      this.flash.fire();
      this.shake = Math.min(1.6, this.shake + (this.weapon.def.shake ?? 1));
      if (this.rig) {
        this.rig.muzzle.getWorldPosition(this._tmpV); this.smoke.spawn(this._tmpV);
        this.rig.ejection.getWorldPosition(this._tmpV); this.shells.spawn(this._tmpV);
      }
      this.hud.onFire();
      if (this.personMode) { this._personHit(); return; }
      const hit = this.targets.shoot();
      if (hit) {
        const pts = PRACTICE.scoreHit + (hit.center ? PRACTICE.scoreCenterBonus : 0);
        this.state.addHit(hit.center);
        this.state.addScore(pts);
        this.hud.showHit(hit.center, pts);
        this.bursts.spawn(hit.point, hit.quat, PRACTICE.targetRadius, hit.center);
        this.audio.play(hit.center ? 'hitCenter' : 'hit');
        this.audio.play('shatter', 0.02);
        navigator.vibrate?.(hit.center ? 25 : 12); // Androidのみ（iPhoneのSafariは非対応）
      }
    } else if (res === 'empty') {
      this.audio.play('empty');
      this.firing = false;
      $('btn-fire').classList.remove('pressed');
      this.hud.showToast(this.weapon.reserve > 0 ? '弾切れ — リロードしてください' : '弾薬がありません', 1200);
    }
  }

  // ---------- ループ ----------
  _loopStart() {
    if (this.raf) return;
    this._last = performance.now();
    this._acc = { t: 0, n: 0, sum: 0 };
    const tick = (now) => {
      this.raf = requestAnimationFrame(tick);
      const minDt = 1000 / this.maxFps - 2;
      if (now - this._last < minDt) return;
      const dt = Math.min(0.05, (now - this._last) / 1000);
      this._last = now;
      this._frame(dt, now);
      this._adaptQuality(dt);
    };
    this.raf = requestAnimationFrame(tick);
  }

  _loopStop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  _frame(dt, now) {
    const playing = this.state.status === 'playing';
    const time = now / 1000;
    this.aim.update();
    if (this.useCamera) {
      this.light.update(dt);
      this.renderer.applyLighting(this.light.lum, this.light.tint);
    }
    if (playing) {
      this.weapon.update(now);
      this._handleFire(now);
      this.state.tick(dt);
    }
    this.hud.setReloadProgress(this.weapon.reloadProgress);
    this.targets.update(dt, playing && this.mode === 'targets');
    this.animator.update(dt, time, this.aim.lookDelta);
    this.flash.update(dt);
    this.smoke.update(dt);
    this.shells.update(dt);
    this.bursts.update(dt);
    if (this.personMode) {
      const W = this.renderer.width, H = this.renderer.height;
      if (this.state.status === 'playing' || this.state.status === 'countdown') this.detector.update(now);
      const aimed = this.detector.hitTest(W / 2, H / 2, W, H);
      this.overlay.draw(this.detector.state === 'ready' ? this.detector.shapes(W, H) : [], aimed);
      this.hud.setOnTarget(playing && !!aimed);
    } else {
      this.hud.setOnTarget(playing && this.targets.isAimingAtTarget());
      this.hud.updateIndicators(this.targets.offscreenDirections(this.renderer.width / this.renderer.height), this.renderer.width, this.renderer.height);
    }
    // 画面振動は描画の直前だけ加えて、描画後に戻す（照準判定はずらさない）
    const cam = this.renderer.worldCamera;
    this._q0 = (this._q0 || new THREE.Quaternion()).copy(cam.quaternion);
    this._applyShake(dt);
    this.renderer.render();
    cam.quaternion.copy(this._q0); cam.updateMatrixWorld();
    this.hud.updateState(this.state);
  }

  // 射撃時の短い画面振動（照準そのものはずらさず、見た目だけ揺らす）
  _applyShake(dt) {
    const s = this.shake;
    const cam = this.renderer.worldCamera, wc = this.renderer.weaponCamera;
    if (s > 0.001) {
      const a = s * s;
      cam.rotateX((Math.random() - 0.3) * 0.0035 * a);
      cam.rotateZ((Math.random() - 0.5) * 0.004 * a);
      cam.updateMatrixWorld();
      wc.position.set((Math.random() - 0.5) * 0.003 * a, (Math.random() - 0.5) * 0.003 * a, 0);
      const px = ((Math.random() - 0.5) * 3 * a).toFixed(1), py = ((Math.random() - 0.5) * 3 * a).toFixed(1);
      this._bgShake(`translate(${px}px, ${py}px) scale(1.01)`);
      this.shake = Math.max(0, s - dt * 9);
    } else if (this._shaking) {
      wc.position.set(0, 0, 0);
      this._bgShake('');
    }
    this._shaking = s > 0.001;
  }

  _bgShake(tf) {
    this.camera.video.style.transform = tf;
    $('no-camera-bg').style.transform = tf;
  }

  // 「自動」品質：重いと判断したら描画解像度を下げる
  _adaptQuality(dt) {
    if (!this.autoQuality) return;
    const a = this._acc;
    a.t += dt; a.n++; a.sum += dt;
    if (a.t < 3) return;
    const avg = a.sum / a.n;
    a.t = 0; a.n = 0; a.sum = 0;
    const idx = QUALITY_ORDER.indexOf(this.renderer.qualityKey);
    if (avg > 1 / 40 && idx > 0) {
      this.renderer.setQuality(QUALITY_ORDER[idx - 1]);
      console.info('[quality] 自動で下げました →', QUALITY_ORDER[idx - 1]);
    }
  }
}
