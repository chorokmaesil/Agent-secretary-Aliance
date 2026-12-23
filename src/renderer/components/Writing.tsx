import { useEffect, useState } from 'react';
import { splitMemories } from '../../core/memory';
import { plainText } from '../../core/plain-text';
import { AGENT_NAMES, type AgentId } from '../../core/types';
import { useApi } from '../api';

const PARTIAL_POLL_MS = 300;

/** 답변을 쓰는 동안 지금까지 온 글을 보여 준다. entryId가 없으면 방금 보낸 명령의 답을 찾는다. */
export function Writing({ agent, entryId }: { agent: AgentId; entryId?: string }) {
  const api = useApi();
  const [text, setText] = useState('');
  useEffect(() => {
    let alive = true;
    const check = () => void api['agents:partial']().then((all) => {
      const mine = all.find((p) => (entryId ? p.entryId === entryId : p.agent === agent && p.kind === 'chat'));
      if (alive && mine) setText(mine.text);
    }, () => { /* 다음 주기에 다시 확인 */ });
    check();
    const t = setInterval(check, PARTIAL_POLL_MS);
    return () => { alive = false; clearInterval(t); };
  }, [api, agent, entryId]);
  return (
    <div className="writing">
      <span role="status">{AGENT_NAMES[agent]}: 답변을 쓰고 있습니다…</span>
      {text && <div className="answer-text">{plainText(splitMemories(text).text)}</div>}
    </div>
  );
}
