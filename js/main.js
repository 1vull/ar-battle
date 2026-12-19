// =========================================================
// AR BATTLE — 起動処理（各モジュールをつなぐだけの薄い層）
// =========================================================
import { settings } from './core/settings.js';
import { CameraFeed, CAMERA_MESSAGES } from './camera/camera.js';
import { requestGyroPermission } from './render/aim.js';
import { AudioEngine } from './audio/audio.js';
import { Hud } from './ui/hud.js';
import { Screens } from './ui/screens.js';
import { GameSession } from './game/session.js';

const $ = (id) => document.getElementById(id);

const audio = new AudioEngine();
audio.setVolume(settings.get('volume') / 100);
settings.on('change', ({ key, value }) => {
  if (key === 'volume') { audio.setVolume(value / 100); audio.unlock(); audio.play('ui'); }
});

const camera = new CameraFeed($('camera-video'));
const hud = new Hud();
const screens = new Screens();

const session = new GameSession({
  audio, hud, camera,
  onExit: () => screens.show('home'),
});

camera.onEnded = () => {
  if (session.active) { session.pause(); hud.showToast('カメラが停止しました', 2000); }
};

let pendingGyro = false;

async function launch(useCamera) {
  screens.hideAll();
  if (useCamera) {
    try {
      await camera.start();
    } catch (e) {
      const msg = CAMERA_MESSAGES[e.code] || CAMERA_MESSAGES.unknown;
      $('cam-err-title').textContent = msg.title;
      $('cam-err-body').textContent = msg.body;
      screens.show('camera-error');
      return;
    }
  }
  await session.start({ useCamera, gyro: pendingGyro });
}

// 「確認しました・開始する」
$('btn-safety-ok').addEventListener('click', async () => {
  audio.unlock(); // iPhoneはタップ中に音を解禁する必要がある
  // ジャイロの許可もタップ直後に求める必要がある（iOS）
  pendingGyro = settings.get('gyro') === 'on' ? await requestGyroPermission() : false;
  launch(true);
});
$('btn-cam-retry').addEventListener('click', () => { audio.unlock(); launch(true); });
$('btn-cam-skip').addEventListener('click', () => { audio.unlock(); launch(false); });

// ホームのボタン音
document.addEventListener('click', (e) => {
  if (e.target.closest('.menu-btn, .back-btn')) { audio.unlock(); audio.play('ui'); }
});

// PWA：オフライン起動用のサービスワーカー
if ('serviceWorker' in navigator && window.isSecureContext && !window.__AR_NO_SW) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.info('[pwa] SW未登録:', e?.message));
  });
}

// デバッグ・動作確認用（ブラウザのコンソールから参照できます）
window.__AR = { session, settings, camera, audio };
