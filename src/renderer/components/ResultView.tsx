import { useEffect, useState } from 'react';
import type { SendResult } from '../../core/adapters/adapter';
import type { Entry } from '../../core/history';
import { failureText, PICKLE_NUDGE } from '../../core/messages';
import { splitMemories } from '../../core/memory';
import { plainText } from '../../core/plain-text';
import { PROVIDERS } from '../../core/providers';
import { AGENT_NAMES, type AgentId } from '../../core/types';
import { useApi } from '../api';

const URL_PATTERN = /(https:\/\/[^\s<>"'`)\]]+)/g;

/** 답변은 서비스가 만든 글이므로 HTML로 해석하지 않고 글자 그대로 보인다. https 주소만 링크로 바꾼다. */
function AnswerText({ text }: { text: string }) {
  return (
    <div className="answer-text">
      {text.split(URL_PATTERN).map((part, i) =>
        i % 2 ? <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a> : part)}
    </div>
  );
}

/** 에이전트가 제안한 기억. 웹에서 읽은 엉뚱한 내용이 저장되지 않도록 이용자가 고른 것만 저장한다. */
function Suggestion({ agent, text }: { agent: AgentId; text: string }) {
  const api = useApi();
  const [state, setState] = useState<'new' | 'saved' | 'failed'>('new');
  const save = () => api['memory:add'](text, agent).then(() => setState('saved'), () => setState('failed'));
  return (
    <div className="row small">
      <span className="grow">{text}</span>
      {state === 'saved' ? <span role="status" className="muted">기억했습니다</span>
        : <button type="button" className="pill" aria-label={`${text} 기억하기`} onClick={() => void save()}>{state === 'failed' ? '다시 시도' : '기억하기'}</button>}
    </div>
  );
}

const ANSWER_POLL_MS = 1000;

/** 맡긴 일의 답은 메인 프로세스가 가져와 저장한다. 저장된 기록을 보다가 답이 오면 바꿔 보인다. */
function PendingResult({ agent, entryId }: { agent: AgentId; entryId: string | null }) {
  const api = useApi();
  const [entry, setEntry] = useState<Entry | null>(null);
  const done = entry?.state === 'done' || entry?.state === 'failed';
  useEffect(() => {
    if (done || !entryId) return;
    let alive = true;
    const check = () => void api['history:get'](entryId).then((e) => { if (alive && e) setEntry(e); }, () => { /* 다음 주기에 다시 확인 */ });
    check();
    const t = setInterval(check, ANSWER_POLL_MS);
    return () => { alive = false; clearInterval(t); };
  }, [api, entryId, done]);

  if (entry?.state === 'done') return <ResultView agent={agent} entryId={entryId} result={{ ok: true, mode: 'answer', answer: { text: entry.answer ?? '', truncated: entry.truncated }, remoteId: entry.remoteId }} />;
  if (entry?.state === 'failed') return <p className="fail small-gap">{AGENT_NAMES[agent]}: {entry.error}</p>;
  return <Waiting agent={agent} started={entry?.started === true} />;
}

/** 맡긴 일이 어디까지 갔는지 */
export function Waiting({ agent, started }: { agent: AgentId; started: boolean }) {
  const api = useApi();
  const [notice, setNotice] = useState('');
  const nudge = () => api['agents:open-web'](agent, PICKLE_NUDGE).then(() => setNotice('복사했습니다. Pickle 앱에 붙여넣어(Ctrl+V) 보내세요.'), () => setNotice('열지 못했습니다. 다시 시도해 주세요.'));
  return (
    <div className="row">
      <p role="status" className="small-gap">{AGENT_NAMES[agent]}: {started ? '일을 가져가 처리하고 있습니다. 끝나면 여기에 답변이 나옵니다.' : '맡겼습니다. 아직 가져가지 않았습니다. 답변이 오면 여기에 나옵니다.'}</p>
      {!started && <button type="button" className="secondary" onClick={() => void nudge()}>Pickle에게 지금 확인 부탁하기</button>}
      <span role="status" className="muted small">{notice}</span>
    </div>
  );
}

/** 에이전트 하나의 결과: 답변, 직접 붙여넣기 안내, 실패 이유 중 하나 */
export function ResultView({ agent, result, entryId }: { agent: AgentId; result: SendResult; entryId: string | null }) {
  const api = useApi();
  const [notice, setNotice] = useState('');
  const name = AGENT_NAMES[agent];

  if (!result.ok) return <p className="fail small-gap">{name}: {failureText(result)}</p>;

  if (result.mode === 'pending') return <PendingResult agent={agent} entryId={entryId} />;

  if (result.mode === 'web') {
    const site = PROVIDERS[agent].web.name;
    const open = async () => {
      try {
        await api['agents:open-web'](agent, result.text);
        setNotice('복사했습니다. 열린 화면에 붙여넣어(Ctrl+V) 보내세요.');
      } catch {
        setNotice('열지 못했습니다. 다시 시도해 주세요.');
      }
    };
    return (
      <div className="row">
        <span>{name}: 연결되지 않아 보내지 않았습니다. Agents에서 연결하면 답변을 여기서 받습니다.</span>
        <button type="button" className="secondary" onClick={() => void open()}>복사하고 {site} 열기</button>
        <span role="status" className="muted small">{notice}</span>
      </div>
    );
  }

  const { text: raw, suggestions } = splitMemories(result.answer.text);
  const text = plainText(raw);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice('복사했습니다.');
    } catch {
      setNotice('복사하지 못했습니다.');
    }
  };
  return (
    <article className="answer" aria-label={`${name} 답변`}>
      <div className="row between">
        <span className="strong">{name}</span>
        <span className="row">
          <span role="status" className="muted small">{notice}</span>
          <button type="button" className="link" onClick={() => void copy()}>답변 복사</button>
        </span>
      </div>
      <AnswerText text={text} />
      {suggestions.length > 0 && (
        <div className="suggestions" role="group" aria-label="기억 제안">
          <span className="strong small">기억해 둘까요?</span>
          {suggestions.map((s) => <Suggestion key={s} agent={agent} text={s} />)}
        </div>
      )}
      {result.answer.truncated && <p className="muted small flat">답변이 길어 중간에 끊겼습니다. 나눠서 다시 요청해 보세요.</p>}
      {!entryId && <p className="fail small flat">이 답변을 이 PC에 저장하지 못했습니다. 필요하면 복사해 두세요.</p>}
    </article>
  );
}
