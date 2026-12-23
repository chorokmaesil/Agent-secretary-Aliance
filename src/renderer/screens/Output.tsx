import { useEffect, useState } from 'react';
import type { Entry } from '../../core/history';
import type { AgentId } from '../../core/types';
import type { AgentStatus } from '../../main/ipc';
import { AGENTS } from '../agents';
import { useApi } from '../api';
import { EntryView } from '../components/EntryView';
import { ReportPanel } from '../components/ReportPanel';

const PAGE = 30;
type Filter = 'all' | 'report' | AgentId;

/** version이 바뀌면(새 답변, 삭제) 목록을 다시 읽는다. */
export function Output({ version, statuses }: { version: number; statuses: AgentStatus[] }) {
  const api = useApi();
  const [filter, setFilter] = useState<Filter>('all');
  const [text, setText] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [found, setFound] = useState<{ entries: Entry[]; total: number } | null>(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [changed, setChanged] = useState(0);

  useEffect(() => {
    let alive = true;
    api['history:search']({ agent: filter === 'all' || filter === 'report' ? null : filter, kind: filter === 'report' ? 'report' : null, text, limit })
      .then((r) => { if (alive) setFound(r); }, () => { if (alive) setError('기록을 불러오지 못했습니다.'); });
    return () => { alive = false; };
  }, [api, version, changed, filter, text, limit]);

  async function act(action: () => Promise<unknown>, failure: string) {
    setError('');
    try { await action(); setChanged((n) => n + 1); } catch { setError(failure); }
  }
  const DELETE_ERROR = '삭제하지 못했습니다. 다시 시도해 주세요.';
  const filters: [Filter, string][] = [['all', '전체'], ['report', '일일 리포트'], ...AGENTS.map((a): [Filter, string] => [a.id, a.name])];

  return (
    <>
      <ReportPanel statuses={statuses} />
      {error && <div role="alert" className="banner danger">{error}</div>}
      <section className="panel" aria-label="답변 목록">
        <div className="row" role="group" aria-label="보기">
          {filters.map(([key, label]) => (
            <button key={key} type="button" className={filter === key ? 'pill on' : 'pill'} aria-pressed={filter === key} onClick={() => { setFilter(key); setLimit(PAGE); }}>{label}</button>
          ))}
        </div>
        <input className="todo-input" type="search" aria-label="기록 검색" placeholder="명령이나 답변에서 찾기" maxLength={200} value={text} onChange={(e) => { setText(e.target.value); setLimit(PAGE); }} />
        {found?.entries.map((e) => <EntryView key={e.id} entry={e} onRemove={() => void act(() => api['history:remove'](e.id), DELETE_ERROR)} />)}
        {found?.total === 0 && <p className="muted flat">{text || filter !== 'all' ? '맞는 기록이 없습니다.' : '아직 답변이 없습니다. Overview에서 명령을 보내면 여기에 쌓입니다.'}</p>}
        {found && found.total > found.entries.length && <button type="button" className="secondary" onClick={() => setLimit(limit + PAGE)}>이전 기록 더 보기 ({found.total - found.entries.length}개)</button>}
        <div className="row">
          {found?.entries.some((e) => e.state === 'waiting') && <button type="button" className="secondary" onClick={() => void act(() => api['history:check'](), '확인하지 못했습니다.')}>답변 왔는지 확인</button>}
          {!!found?.total && filter === 'all' && !text && (confirming
            ? <><button type="button" className="secondary danger" onClick={() => { setConfirming(false); void act(() => api['history:clear'](), DELETE_ERROR); }}>모든 기록 삭제 확인</button><button type="button" className="secondary" onClick={() => setConfirming(false)}>취소</button></>
            : <button type="button" className="secondary" onClick={() => setConfirming(true)}>모든 기록 삭제</button>)}
        </div>
        <p className="muted small flat">명령과 답변은 이 PC에만 저장됩니다. 여기서 지워도 각 서비스나 연결 도구에 남은 대화는 지워지지 않습니다.</p>
      </section>
    </>
  );
}
