// =========================================================
// カメラ（背面カメラの映像を <video> に流す）
// 映像はこの端末の中だけで使い、どこにも送信しません。
// =========================================================

export class CameraError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export const CAMERA_MESSAGES = {
  embedded: {
    title: 'プレビュー表示ではカメラを使えません',
    body: '今はページが別の画面の中に埋め込まれて表示されているため、カメラが使えません。\n下の「カメラなしで練習する」で操作感は確認できます。\nカメラ付きで遊ぶには、公開したURL（https://〜）をSafariで直接開いてください。',
  },
  insecure: {
    title: 'HTTPSで開いてください',
    body: 'カメラは安全な接続（https://）のページでしか使えません。\n公開用のURL（https://〜）から開き直してください。',
  },
  unsupported: {
    title: 'このブラウザはカメラに対応していません',
    body: 'iPhoneの場合は Safari の最新版で開いてください。\nアプリ内ブラウザ（LINE・Instagramなど）ではカメラが使えないことがあります。',
  },
  denied: {
    title: 'カメラの使用が許可されていません',
    body: '「設定」アプリ → Safari → カメラ を「確認」または「許可」にしてから、もう一度お試しください。\n\nホーム画面から起動している場合は、一度アプリを終了して開き直してください。',
  },
  notfound: {
    title: 'カメラが見つかりません',
    body: '背面カメラを検出できませんでした。',
  },
  busy: {
    title: 'カメラを使用中です',
    body: '他のアプリやタブがカメラを使っている可能性があります。閉じてからもう一度お試しください。',
  },
  unknown: {
    title: 'カメラを起動できませんでした',
    body: '時間をおいて、もう一度お試しください。',
  },
};

export class CameraFeed {
  constructor(videoEl) {
    this.video = videoEl;
    this.stream = null;
  }

  get active() { return !!this.stream; }

  async start() {
    if (this.stream) return;
    if (!window.isSecureContext) throw new CameraError('insecure', 'not secure');
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported', 'no getUserMedia');

    const constraints = {
      audio: false,
      video: {
        facingMode: { ideal: 'environment' }, // 背面カメラ
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },     // 発熱・電池対策で30fpsに抑える
      },
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (e) {
      const map = {
        NotAllowedError: 'denied', SecurityError: 'denied',
        NotFoundError: 'notfound', OverconstrainedError: 'notfound',
        NotReadableError: 'busy', AbortError: 'busy',
      };
      let inFrame = false;
      try { inFrame = window.self !== window.top; } catch { inFrame = true; }
      if (inFrame) throw new CameraError('embedded', e?.message || String(e));
      throw new CameraError(map[e?.name] || 'unknown', e?.message || String(e));
    }

    this.video.srcObject = this.stream;
    this.video.setAttribute('playsinline', '');
    this.video.muted = true;
    try { await this.video.play(); } catch { /* iOSでは自動再生が後から始まることがある */ }

    // 他のアプリに奪われた等でトラックが終了したとき
    this.stream.getVideoTracks().forEach((t) => {
      t.addEventListener('ended', () => this.onEnded?.());
    });
  }

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.video.pause();
    this.video.srcObject = null;
  }
}
