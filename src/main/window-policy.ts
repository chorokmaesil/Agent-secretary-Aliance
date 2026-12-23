import { shell, type Session } from 'electron';

/** https 링크만 기본 브라우저로 연다. 다른 스킴(file:, ms-settings: 등)은 Windows에서 프로그램을 실행할 수 있어 막는다. */
export function openOutside(url: string): void {
  if (/^https:\/\//i.test(url)) void shell.openExternal(url);
}

/** 카메라·위치·알림 등 모든 권한을 거부한다. "답변 복사" 버튼에 필요한 클립보드 쓰기만 허용한다. */
export function restrictPermissions(ses: Session): void {
  const allowed = (p: string) => p === 'clipboard-sanitized-write';
  ses.setPermissionRequestHandler((_wc, permission, cb) => cb(allowed(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => allowed(permission));
}
