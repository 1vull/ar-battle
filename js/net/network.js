// =========================================================
// 通信（フェーズ2以降で実装予定）
//
// ここには「どう繋ぐか」の窓口だけを用意しています。現在は何も通信しません。
// 予定している構成（いずれも無料枠から始められる）:
//   ・ルーム管理／マッチング : Firebase Realtime Database または Firestore
//   ・対戦中の位置・射撃同期 : WebRTC DataChannel（端末同士で直接、低遅延）
//   ・QRコード参加           : ルームIDを含むURLをQR化（ライブラリは端末内で生成）
// カメラ映像そのものは送信しない方針です（送るのは「射撃した」「当たった」等のイベントのみ）。
// =========================================================

export class NetworkClient {
  constructor() { this.connected = false; }
  get available() { return false; }
  async createRoom() { throw new Error('対戦機能は開発中です（フェーズ2）'); }
  async joinRoom(/* roomId */) { throw new Error('対戦機能は開発中です（フェーズ2）'); }
  send(/* event */) { /* 未実装 */ }
  on(/* type, handler */) { /* 未実装 */ }
  disconnect() { this.connected = false; }
}
