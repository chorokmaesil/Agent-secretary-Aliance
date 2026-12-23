import { useState, type FormEvent } from 'react';
import { failureText } from '../../core/messages';
import { PROVIDERS } from '../../core/providers';
import type { AgentId } from '../../core/types';
import type { AgentStatus } from '../../main/ipc';
import { AGENTS } from '../agents';
import { useApi } from '../api';

/** 선택 기능: 유료 API 키. 기본 연결은 이용자 계정이다. */
export function ApiKeys({ statuses, onChanged }: { statuses: AgentStatus[]; onChanged: () => void }) {
  const api = useApi();
  const [editing, setEditing] = useState<AgentId | null>(null);
  const [confirming, setConfirming] = useState<AgentId | null>(null);
  const [key, setKey] = useState('');
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  function edit(id: AgentId, currentModel: string) {
    setEditing(id);
    setConfirming(null);
    setKey('');
    setModel(currentModel);
    setNotice('');
  }

  async function connect(e: FormEvent, id: AgentId, name: string) {
    e.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      const r = await api['agents:connect'](id, key, model);
      if (r.ok) {
        setEditing(null);
        setKey('');
        setNotice(`${name}을(를) 연결했습니다.`);
        onChanged();
      } else {
        setNotice(`${name}: ${failureText(r)}`);
      }
    } catch {
      setNotice('저장하지 못했습니다. 키와 모델 이름에 빈칸이나 한글이 없는지 확인해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function disconnect(id: AgentId, name: string) {
    setConfirming(null);
    try {
      await api['agents:disconnect'](id);
      setNotice(`${name}의 API 키를 이 PC에서 지웠습니다.`);
      onChanged();
    } catch {
      setNotice(`${name}의 키를 지우지 못했습니다. 다시 시도해 주세요.`);
    }
  }

  return (
    <details>
      <summary>선택 기능: 유료 API 키로 연결</summary>
      <p className="muted small note">
        계정 연결만으로 충분하면 쓰지 않아도 됩니다. 키를 등록한 에이전트는 계정 대신 API로 보내고, 사용한 만큼 구독료와 별도로 요금이 나갑니다.
        키는 Windows 계정으로 암호화해 이 PC에만 저장합니다.
      </p>
      {AGENTS.map((a) => {
        const status = statuses.find((s) => s.id === a.id);
        const connected = status?.mode === 'api';
        const info = PROVIDERS[a.id].api;
        if (!info) return null;
        return (
          <div key={a.id} className="list-block">
            <div className="row">
              <span className="dot" style={{ background: a.color }} />
              <div className="grow">
                <div className="strong">{a.name}</div>
                <div className="muted small">{info.label}{connected && ` · ${status.model}`}</div>
              </div>
              {editing !== a.id && (
                <button type="button" className="secondary" aria-label={connected ? `${a.name} 키·모델 변경` : `${a.name} API 키 등록`} onClick={() => edit(a.id, status?.model ?? info.defaultModel)}>
                  {connected ? '변경' : 'API 키 등록'}
                </button>
              )}
              {connected && (confirming === a.id ? (
                <>
                  <button type="button" className="secondary danger" aria-label={`${a.name} 키 삭제 확인`} onClick={() => void disconnect(a.id, a.name)}>정말 지우기</button>
                  <button type="button" className="secondary" onClick={() => setConfirming(null)}>취소</button>
                </>
              ) : (
                <button type="button" className="secondary" aria-label={`${a.name} 키 삭제`} onClick={() => setConfirming(a.id)}>키 삭제</button>
              ))}
            </div>
            {editing === a.id && (
              <form className="key-form" aria-label={`${a.name} API 연결`} onSubmit={(e) => void connect(e, a.id, a.name)}>
                <label className="small">
                  API 키
                  <input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder={connected ? '비워 두면 지금 키를 그대로 씁니다' : ''} />
                </label>
                <label className="small">
                  모델
                  <input type="text" autoComplete="off" spellCheck={false} value={model} onChange={(e) => setModel(e.target.value)} />
                </label>
                <div className="row">
                  <button type="submit" className="primary" disabled={busy || (!key.trim() && !connected) || !model.trim()}>{busy ? '확인 중…' : '확인하고 연결'}</button>
                  <button type="button" className="secondary" onClick={() => setEditing(null)}>취소</button>
                  <a className="small" href={info.keyUrl} target="_blank" rel="noreferrer">키 발급 페이지 ↗</a>
                </div>
              </form>
            )}
          </div>
        );
      })}
      <p role="status" className="small note">{notice}</p>
    </details>
  );
}
