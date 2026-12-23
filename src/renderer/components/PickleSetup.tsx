import { useState, type FormEvent } from 'react';
import type { Failure } from '../../core/adapters/adapter';
import { failureText } from '../../core/messages';
import { useApi } from '../api';

/** Pickle은 밖에서 부르는 방법이 없어, 이용자의 구글 시트를 우편함으로 써서 주고받는다. */
export function PickleSetup({ connected, onChanged }: { connected: boolean; onChanged: () => void }) {
  const api = useApi();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function run(action: () => Promise<{ ok: true; outdated?: boolean } | Failure | void>, done: string) {
    setBusy(true);
    setNotice('');
    try {
      const r = await action();
      setNotice(r && !r.ok ? failureText(r) : r?.outdated ? `${done} 시트의 연결 코드가 예전 것이라, Pickle에서 직접 시킨 일은 가져오지 못합니다. 1번에서 코드를 다시 붙여넣고 [배포 관리 → 연필 → 새 버전 → 배포]를 한 뒤 다시 눌러 주세요.` : done);
      onChanged();
    } catch {
      setNotice('처리하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }
  const connect = (e: FormEvent) => {
    e.preventDefault();
    void run(() => api['pickle:connect'](url), '시트에 연결했습니다. 3번에서 Pickle에게 부탁을 보내 주세요.');
  };

  return (
    <>
      <div className="small indent">
        내 구글 시트를 우편함으로 써서 Pickle과 연결합니다. 여기서 맡긴 일을 Pickle이 가져가 처리하고, 답변은 이 앱의 Output에 나옵니다. 한 번만 설정하면 됩니다.{' '}
        <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '연결 방법 닫기' : 'Pickle 연결 방법'}</button>
      </div>
      {open && (
        <ol className="steps small">
          <li className="step">
            <p>새 구글 시트를 만들고 [확장 프로그램 → Apps Script]를 엽니다. 있던 코드를 지우고 연결 코드를 붙여넣은 뒤 [배포 → 새 배포 → 웹 앱]을 고릅니다. 실행 계정은 ‘나’, 액세스 권한은 ‘모든 사용자’입니다.</p>
            <div className="row">
              <button type="button" className="secondary" disabled={busy} onClick={() => void run(() => api['pickle:copy-script'](), '연결 코드를 복사했습니다.')}>연결 코드 복사</button>
              <a href="https://sheets.google.com/create" target="_blank" rel="noreferrer">새 구글 시트 ↗</a>
            </div>
            <p className="muted">코드 안의 비밀번호를 아는 사람만 시트를 읽고 쓸 수 있습니다. 코드와 주소를 다른 사람에게 보여 주지 마세요.</p>
          </li>
          <li className="step">
            <p>배포가 끝나면 나오는 웹 앱 주소를 넣습니다.</p>
            <form className="url-form" onSubmit={connect}>
              <input type="text" aria-label="웹 앱 주소" autoComplete="off" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" />
              <button type="submit" className="primary" disabled={busy || !url.trim()}>{busy ? '확인 중…' : '연결'}</button>
            </form>
          </li>
          <li className="step">
            <p>아래를 누르면 연결 부탁이 복사되고, 설치된 Pickle PC 앱이 열립니다. 붙여넣어(Ctrl+V) 보내고, Pickle이 연결을 물으면 허용하세요. 휴대폰의 Pickle에 보내도 됩니다.</p>
            <button type="button" className="secondary" disabled={busy || !connected} onClick={() => void run(() => api['pickle:copy-prompt'](), 'Pickle에게 보낼 부탁을 복사했습니다. Pickle에 붙여넣어 보내세요.')}>Pickle에게 보낼 부탁 복사</button>
          </li>
          {connected && <li className="step"><button type="button" className="secondary" disabled={busy} onClick={() => void run(() => api['agents:disconnect']('pickle'), 'Pickle 연결을 이 PC에서 지웠습니다. 구글 시트의 배포는 직접 삭제해 주세요.')}>Pickle 연결 해제</button></li>}
        </ol>
      )}
      <p role="status" className="small indent flat">{notice}</p>
    </>
  );
}
