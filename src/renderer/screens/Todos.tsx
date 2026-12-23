import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { DispatchOutcome } from '../../core/dispatch';
import { FAILURE_MESSAGES } from '../../core/messages';
import { looksLikeResearch, searchLinks } from '../../core/research';
import { MAX_TODO_LENGTH, type Todo } from '../../core/todo';
import type { AgentId } from '../../core/types';
import { AGENTS } from '../agents';
import { useApi } from '../api';
import { ResultView } from '../components/ResultView';

const SAVE_ERROR = '저장하지 못했습니다. 다시 시도해 주세요.';

interface Props {
  /** 할 일별 조사 답변. 화면을 옮겨도 남도록 App에 둔다. 앱을 다시 켜면 저장된 기록에서 연다. */
  answers: Record<string, DispatchOutcome>;
  onAnswer: (todoId: string, outcome: DispatchOutcome) => void;
}

export function Todos({ answers, onAnswer }: Props) {
  const api = useApi();
  const [todos, setTodos] = useState<Todo[] | null>(null);
  const [text, setText] = useState('');
  /** 사용자가 직접 고른 값. null이면 문장을 보고 자동으로 정한다. */
  const [override, setOverride] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState('');

  const research = override ?? looksLikeResearch(text);

  const reload = useCallback(async () => setTodos(await api['todos:list']()), [api]);
  useEffect(() => { reload().catch(() => setError('할 일을 불러오지 못했습니다.')); }, [reload]);

  /** 실패하면 안내를 보이고, 끝나면 목록을 다시 읽는다. */
  async function run(action: () => Promise<unknown>, failure: string) {
    setError('');
    try {
      await action();
      await reload();
    } catch {
      setError(failure);
    }
  }

  async function working(id: string, action: () => Promise<unknown>, failure: string) {
    setBusy((cur) => new Set(cur).add(id));
    await run(action, failure);
    setBusy((cur) => { const next = new Set(cur); next.delete(id); return next; });
  }

  const lookup = (id: string) =>
    working(id, () => api['todos:lookup'](id), '자료를 찾지 못했습니다. 인터넷 연결을 확인하거나 아래 검색 링크를 이용해 주세요.');

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    let created: Todo | null = null;
    await run(async () => { created = await api['todos:add'](text.trim(), research); }, SAVE_ERROR);
    const todo = created as Todo | null;
    if (!todo) return;
    setText('');
    setOverride(null);
    if (todo.research) await lookup(todo.id);
  }

  const ask = (todo: Todo, agent: AgentId) =>
    working(todo.id, async () => {
      onAnswer(todo.id, await api['todos:ask'](todo.id, agent));
    }, FAILURE_MESSAGES.error);

  const openAnswer = (todo: Todo, entryId: string) =>
    working(todo.id, async () => {
      const e = await api['history:get'](entryId);
      if (e?.state === 'done') onAnswer(todo.id, { agent: e.agent, entryId, result: { ok: true, mode: 'answer', answer: { text: e.answer ?? '', truncated: e.truncated }, remoteId: e.remoteId } });
      else if (e?.state === 'waiting') onAnswer(todo.id, { agent: e.agent, entryId, result: { ok: true, mode: 'pending', remoteId: e.remoteId ?? '' } });
      else setError(e?.error ?? '기록이 삭제되었습니다.');
    }, FAILURE_MESSAGES.error);

  const left = todos?.filter((t) => !t.done).length ?? 0;

  return (
    <>
      <form className="panel" onSubmit={(e) => void add(e)}>
        <div className="row">
          <input
            className="todo-input" aria-label="할 일" placeholder="할 일을 적으세요. 예: 촬영 장비 가격 조사"
            value={text} maxLength={MAX_TODO_LENGTH} onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="primary" disabled={!text.trim()}>추가</button>
        </div>
        <label className="check small">
          <input type="checkbox" checked={research} onChange={(e) => setOverride(e.target.checked)} />
          자료 미리 찾기 <span className="muted">(켜면 검색어를 위키백과에 보내 관련 문서를 찾습니다)</span>
        </label>
      </form>

      {error && <div role="alert" className="banner danger">{error}</div>}

      <section className="panel list" aria-label="할 일 목록">
        {todos && todos.length > 0 && <p className="strong note">남은 할 일 {left}개</p>}
        {todos?.map((t) => (
          <div key={t.id} className="todo">
            <div className="row between">
              <label className={t.done ? 'check todo-text done' : 'check todo-text'}>
                <input
                  type="checkbox" checked={t.done}
                  onChange={(e) => { const done = e.target.checked; void run(() => api['todos:set-done'](t.id, done), SAVE_ERROR); }}
                />
                {t.text}
              </label>
              <button type="button" className="link" aria-label={`${t.text} 삭제`} onClick={() => void run(() => api['todos:remove'](t.id), SAVE_ERROR)}>삭제</button>
            </div>
            {t.research && !t.done && (
              <Research
                todo={t} busy={busy.has(t.id)} answer={answers[t.id]}
                onLookup={() => void lookup(t.id)} onAsk={(a) => void ask(t, a)} onOpen={(id) => void openAnswer(t, id)}
              />
            )}
          </div>
        ))}
        {todos?.length === 0 && <p className="muted">할 일이 없습니다. 위에 적어 보세요.</p>}
      </section>
    </>
  );
}

function Research({ todo, busy, answer, onLookup, onAsk, onOpen }: {
  todo: Todo; busy: boolean; answer: DispatchOutcome | undefined;
  onLookup: () => void; onAsk: (agent: AgentId) => void; onOpen: (conversationId: string) => void;
}) {
  return (
    <div className="research">
      {todo.links?.map((l) => (
        <a key={l.url} className="found" href={l.url} target="_blank" rel="noreferrer">
          <span className="strong">{l.title}</span>
          {l.note && <span className="muted small">{l.note}</span>}
        </a>
      ))}
      {todo.links?.length === 0 && <span className="muted small">미리 찾은 문서가 없습니다. 아래에서 바로 검색해 보세요.</span>}
      <div className="row">
        {busy && <span role="status" className="muted small">처리 중…</span>}
        {!busy && todo.links === null && <button type="button" className="secondary" onClick={onLookup}>자료 찾기</button>}
        {searchLinks(todo.text).map((l) => (
          <a key={l.url} className="pill" href={l.url} target="_blank" rel="noreferrer">{l.title} 검색 ↗</a>
        ))}
      </div>
      <div className="row" role="group" aria-label={`${todo.text} 조사 맡기기`}>
        <span className="small">조사 맡기기</span>
        {AGENTS.map((a) => (
          <button key={a.id} type="button" className="pill" disabled={busy} onClick={() => onAsk(a.id)}>{a.name}</button>
        ))}
        {!answer && todo.conversationId && (
          <button type="button" className="secondary" disabled={busy} onClick={() => onOpen(todo.conversationId!)}>조사 결과 보기</button>
        )}
      </div>
      {answer && <ResultView agent={answer.agent} result={answer.result} entryId={answer.entryId} />}
    </div>
  );
}
