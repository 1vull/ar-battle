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
import { PersonDetector } from './vision/personDetector.js';
import { Lobby } from './ui/lobby.js';

const $ = (id) => document.getElementById(id);
let pendingGyro = false;

const audio = new AudioEngine();
audio.setVolume(settings.get('volume') / 100);
settings.on('change', ({ key, value }) => {
  if (key === 'volume') { audio.setVolume(value / 100); audio.unlock(); audio.play('ui'); }
});

const camera = new CameraFeed($('camera-video'));
const hud = new Hud();
const screens = new Screens();

const detector = new PersonDetector($('camera-video'));
const session = new GameSession({
  audio, hud, camera, detector,
  onExit: (reason) => {
    if (reason === 'lobby' || reason === 'rematch') {
      screens.show('battle');
      lobby.backToRoom(reason === 'lobby' ? 'ロビーに戻りました' : null);
      if (reason === 'rematch') lobby.toggleReady();
    } else {
      screens.show('home');
    }
  },
});

// ---------- 対戦ロビー ----------
const lobby = new Lobby({
  // 「準備OK」を押したとき（タップ操作の中）に、音・ジャイロ・カメラ・人物認識AIを準備
  prepare: async () => {
    audio.unlock();
    pendingGyro = settings.get('gyro') === 'on' ? await requestGyroPermission() : false;
    detector.load().catch(() => {});
    try {
      await camera.start();
      return true;
    } catch (e) {
      const msg = CAMERA_MESSAGES[e.code] || CAMERA_MESSAGES.unknown;
      document.getElementById('room-status').textContent = `${msg.title}：${msg.body.split('\n')[0]}`;
      document.getElementById('room-status').className = 'room-status warn';
      return false;
    }
  },
  onStart: (match, info) => {
    screens.hideAll();
    session.startVersus(match, info, pendingGyro);
  },
  onHome: () => screens.show('home'),
});

camera.onEnded = () => {
  if (session.active) { session.pause(); hud.showToast('カメラが停止しました', 2000); }
};

let pendingMode = 'targets';

async function launch(useCamera, mode = pendingMode) {
  pendingMode = mode;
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
  await session.start({ useCamera, gyro: pendingGyro, mode });
}

// 「確認しました・開始する」
$('btn-safety-ok').addEventListener('click', async () => {
  audio.unlock(); // iPhoneはタップ中に音を解禁する必要がある
  // ジャイロの許可もタップ直後に求める必要がある（iOS）
  pendingGyro = settings.get('gyro') === 'on' ? await requestGyroPermission() : false;
  launch(true, 'targets');
});
// 「人物認識テスト」
$('btn-safety-person').addEventListener('click', async () => {
  audio.unlock();
  pendingGyro = settings.get('gyro') === 'on' ? await requestGyroPermission() : false;
  detector.load().catch(() => {}); // カメラ起動と並行してAIを読み込む
  launch(true, 'person');
});
$('btn-cam-retry').addEventListener('click', () => { audio.unlock(); launch(true); });
$('btn-cam-skip').addEventListener('click', () => { audio.unlock(); launch(false, 'targets'); });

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

// QRコードから開いた場合（?room=コード）は、そのルームに参加する。
// 再読み込みしたときは、同じルームに同じ役割で入り直す（接続が切れたときの復帰用）
{
  const code = new URLSearchParams(location.search).get('room');
  if (code) {
    screens.show('battle');
    lobby.resume(code);
  }
}

// デバッグ・動作確認用（ブラウザのコンソールから参照できます）
window.__AR = { session, settings, camera, audio, detector, lobby };
