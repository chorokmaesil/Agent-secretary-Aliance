import { useCallback, useEffect, useRef, useState } from 'react';
import { PROVIDERS } from '../../core/providers';
import { AGENT_NAMES, type AgentId } from '../../core/types';
import { failureText } from '../../core/messages';
import type { AgentStatus } from '../../main/ipc';
import { AGENTS, STATUS_LABEL, statusKind } from '../agents';
import { useApi } from '../api';
import { ApiKeys } from '../components/ApiKeys';
import { PickleSetup } from '../components/PickleSetup';

export function Agents({ statuses, onChanged }: { statuses: AgentStatus[]; onChanged: () => void }) {
  const api = useApi();
  const [checking, setChecking] = useState(false);
  const [linking, setLinking] = useState<Partial<Record<AgentId, boolean>>>({});
  const [failed, setFailed] = useState<Partial<Record<AgentId, string>>>({});
  const runs = useRef<Partial<Record<AgentId, number>>>({});

  const check = useCallback(async () => {
    setChecking(true);
    try {
      await api['agents:check']();
      onChanged();
    } catch { /* 상태 표시는 그대로 두고 다시 누를 수 있다 */ } finally {
      setChecking(false);
    }
  }, [api, onChanged]);

  // 브라우저에서 로그인을 마치고 앱으로 돌아오면 상태를 다시 확인한다
  useEffect(() => {
    void check();
    const onFocus = () => void check();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [check]);

  async function link(id: AgentId) {
    const name = AGENT_NAMES[id];
    // 다시 누르면 처음부터 새로 한다. 먼저 누른 것의 결과는 버린다.
    const run = (runs.current[id] ?? 0) + 1;
    runs.current[id] = run;
    setLinking((l) => ({ ...l, [id]: true }));
    setFailed((f) => ({ ...f, [id]: undefined }));
    let error: string | undefined;
    try {
      const r = await api['agents:link'](id);
      if (!r.ok) error = `${name}: ${failureText(r)}`;
    } catch {
      error = `${name}: 연동하지 못했습니다`;
    }
    if (runs.current[id] !== run) return;
    setLinking((l) => ({ ...l, [id]: false }));
    setFailed((f) => ({ ...f, [id]: error }));
    onChanged();
  }

  return (
    <section className="panel list" aria-label="에이전트 연결">
      <div className="row between note">
        <span className="small"><b>연동하기</b>를 누르고 브라우저에서 한 번 로그인하면 끝입니다. 따로 설치할 것은 없습니다.</span>
        <button type="button" className="secondary" disabled={checking} onClick={() => void check()}>{checking ? '확인 중…' : '연결 다시 확인'}</button>
      </div>
      {AGENTS.map((a) => {
        const status = statuses.find((s) => s.id === a.id);
        const kind = statusKind(status);
        const { tool } = PROVIDERS[a.id];
        const state = status?.tool ?? null;
        return (
          <div key={a.id} className="list-block" role="group" aria-label={`${a.name} 연결`}>
            <div className="row">
              <span className="dot" style={{ background: a.color }} />
              <div className="grow">
                <div className="strong">{a.name}</div>
                <div className="muted small">{tool ? `${a.service} · ${tool.label}` : `${a.service} · 휴대폰 앱과 구글 시트로 연결`}</div>
              </div>
              <span className={`chip chip-${kind}`}>{STATUS_LABEL[kind]}</span>
              {tool && state !== null && (
                <button type="button" className={state === 'ready' ? 'secondary' : 'primary'} aria-label={`${a.name} ${linking[a.id] ? '로그인 창 다시 열기' : state === 'ready' ? '다시 로그인' : '연동하기'}`} onClick={() => void link(a.id)}>
                  {linking[a.id] ? '로그인 창 다시 열기' : state === 'ready' ? '다시 로그인' : '연동하기'}
                </button>
              )}
            </div>
            {linking[a.id] && <div role="status" className="small indent">연동하고 있습니다. 브라우저가 열리면 로그인해 주세요. 처음에는 준비에 몇 분 걸릴 수 있습니다.</div>}
            {failed[a.id] && (
              <div role="alert" className="small indent">
                {failed[a.id]} <button type="button" className="link" onClick={() => void api['agents:terminal'](a.id)}>창을 열어 직접 진행하기</button>
              </div>
            )}
            {tool && state !== 'ready' && !linking[a.id] && (
              <div className="small indent">
                {tool.note} <span className="muted">연결에 필요한 공식 프로그램({tool.label})은 앱이 자동으로 준비합니다.</span> <a href={tool.guideUrl} target="_blank" rel="noreferrer">공식 안내 ↗</a>
              </div>
            )}
            {a.id === 'muse' && state === 'ready' && <div className="muted small indent">준비되어 있습니다. 로그인 여부는 첫 명령을 보낼 때 확인합니다.</div>}
            {a.id === 'pickle' && <PickleSetup connected={state === 'ready'} onChanged={onChanged} />}
          </div>
        );
      })}
      <p className="muted small note">
        Dots·Muse·Duet·Gemini는 각 회사가 배포하는 공식 도구를 통해 같은 회사의 AI 모델이 답합니다. 휴대폰이나 웹에서 쓰던 에이전트의 기억과 연결된 앱은 이어지지 않습니다.
        로그인은 공식 도구가 직접 처리하며, 이 앱은 비밀번호나 로그인 정보를 읽지 않습니다.
      </p>
      <ApiKeys statuses={statuses} onChanged={onChanged} />
      <p className="muted small note">Agent Alliance는 각 서비스 회사와 제휴하거나 보증을 받지 않은 독립 오픈소스 앱입니다.</p>
    </section>
  );
}
