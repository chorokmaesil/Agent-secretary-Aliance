import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MAX_MEMORIES, MAX_MEMORY_LENGTH, type Memory } from '../../core/memory';
import { AGENT_NAMES } from '../../core/types';
import { useApi } from '../api';

export function Memories() {
  const api = useApi();
  const [items, setItems] = useState<Memory[] | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const reload = useCallback(async () => setItems(await api['memory:list']()), [api]);
  useEffect(() => { reload().catch(() => setError('기억을 불러오지 못했습니다.')); }, [reload]);

  async function run(action: () => Promise<unknown>) {
    setError('');
    try {
      await action();
      await reload();
      return true;
    } catch {
      setError(`저장하지 못했습니다. 기억은 ${MAX_MEMORIES}개까지 둘 수 있습니다.`);
      return false;
    }
  }
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (text.trim() && await run(() => api['memory:add'](text, null))) setText('');
  };

  return (
    <>
      <form className="panel" onSubmit={(e) => void add(e)}>
        <div className="row">
          <input className="todo-input" aria-label="기억할 내용" placeholder="예: 나는 여행 릴스를 만들고, 말투는 담백한 것을 좋아해" value={text} maxLength={MAX_MEMORY_LENGTH} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="primary" disabled={!text.trim()}>기억하기</button>
        </div>
        <p className="muted small flat">이 PC에 저장하고, 명령을 보낼 때마다 고른 에이전트에게 함께 알려 줍니다. 비밀번호나 결제 정보는 적지 마세요.</p>
      </form>
      {error && <div role="alert" className="banner danger">{error}</div>}
      <section className="panel list" aria-label="장기 기억">
        {items?.map((m) => (
          <div key={m.id} className="list-row">
            <div className="grow">
              <div>{m.text}</div>
              <div className="muted small">{m.from ? `${AGENT_NAMES[m.from]}의 제안` : '직접 적음'}</div>
            </div>
            <button type="button" className="secondary" aria-label={`${m.text} 기억 삭제`} onClick={() => void run(() => api['memory:remove'](m.id))}>삭제</button>
          </div>
        ))}
        {items?.length === 0 && <p className="muted">아직 기억이 없습니다. 위에 적거나, 답변 아래에 나오는 제안에서 고르세요.</p>}
      </section>
    </>
  );
}
