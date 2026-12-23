import type { SendResult } from '../../core/adapters/adapter';
import type { Entry } from '../../core/history';
import { REPORT_TITLE } from '../../core/report';
import { AGENT_NAMES } from '../../core/types';
import { useApi } from '../api';
import { ResultView, Waiting } from './ResultView';
import { Writing } from './Writing';

const fmt = new Intl.DateTimeFormat('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

/** 저장된 기록 하나: 언제 무엇을 시켰고 어떤 답이 왔는지 */
export function EntryView({ entry: e, onRemove }: { entry: Entry; onRemove?: () => void }) {
  const api = useApi();
  const name = AGENT_NAMES[e.agent];
  const result: SendResult | null = e.state === 'done' ? { ok: true, mode: 'answer', answer: { text: e.answer ?? '', truncated: e.truncated }, remoteId: e.remoteId } : null;
  return (
    <div className="entry">
      <div className="row between">
        <span className="muted small">{e.kind === 'report' ? `${REPORT_TITLE} · ` : e.kind === 'todo' ? '조사 · ' : ''}{fmt.format(new Date(e.at))}</span>
        {onRemove && <button type="button" className="link" aria-label={`${name} ${e.prompt} 기록 삭제`} onClick={onRemove}>삭제</button>}
      </div>
      {e.kind !== 'report' && <p className="asked">{e.prompt}</p>}
      {result && <ResultView agent={e.agent} result={result} entryId={e.id} />}
      {e.state === 'failed' && <p className="fail flat">{name}: {e.error}</p>}
      {e.state === 'waiting' && <Waiting agent={e.agent} started={e.started === true} />}
      {e.state === 'running' && (
        <div className="row">
          <Writing agent={e.agent} entryId={e.id} />
          <button type="button" className="secondary" aria-label={`${name} 중지`} onClick={() => void api['agents:cancel']([e.agent])}>중지</button>
        </div>
      )}
    </div>
  );
}
