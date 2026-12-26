/** 안드로이드 앱의 화면에는 Notification이 없다. 앱이 대신 알림을 띄우게 해 두면 메시지·전화·경매 알림이 고치지 않고 그대로 돌아간다 */
import { askApp } from '../ui/app-shell.ts';

export class AppNote {
  static permission: NotificationPermission = 'default';
  static async requestPermission(ask = true): Promise<NotificationPermission> { AppNote.permission = (await askApp({ do: 'note-ok', ask })).ok === true ? 'granted' : 'denied'; return AppNote.permission; }
  onclick: (() => void) | null = null;
  private readonly tag: string;
  constructor(title: string, o: { body?: string; tag?: string } = {}) {
    this.tag = o.tag || 'kkb'; // 답은 알림을 눌렀을 때 온다
    void askApp({ do: 'note', title, body: o.body ?? '', tag: this.tag }).then((x) => { if (x.tap === true) this.onclick?.(); });
  }
  close() { void askApp({ do: 'note-off', tag: this.tag }); }
}
export async function appNotes() {
  if ('Notification' in window) return;
  if (await AppNote.requestPermission(false).then(() => true, () => false)) Object.defineProperty(window, 'Notification', { value: AppNote, configurable: true });
}
