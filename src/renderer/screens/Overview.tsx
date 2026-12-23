import { useEffect, useState } from 'react';
import { composeParts, flatten, isBlankCommand } from '../../core/compose';
import type { DispatchOutcome } from '../../core/dispatch';
import type { Entry } from '../../core/history';
import { BLANK_COMMAND_MESSAGE, NO_TARGET_MESSAGE } from '../../core/messages';
import { AGENT_NAMES, type AgentId, type InstructionSet } from '../../core/types';
import type { AgentStatus } from '../../main/ipc';
import { AGENTS, STATUS_LABEL, statusKind } from '../agents';
import { useApi } from '../api';
import { PROVIDERS } from '../../core/providers';
import { AgentArt } from '../components/AgentArt';
import { EntryView } from '../components/EntryView';
import { ModelPicker } from '../components/ModelPicker';
import { ResultView } from '../components/ResultView';
import { Writing } from '../components/Writing';

export interface OverviewProps {
  statuses: AgentStatus[];
  prompt: string;
  onPrompt: (v: string) => void;
  selected: AgentId[];
  onToggle: (id: AgentId) => void;
  /** 답변을 기다리는 에이전트 */
  pending: AgentId[];
  /** 이 화면에 답을 보여 줄 에이전트인지 */
  visible: (id: AgentId) => boolean;
  outcomes: DispatchOutcome[];
  /** 방금 보낸 것 말고 보여 줄 최근 답변 */
  recent: Entry[];
  onOutput: () => void;
  resume: boolean;
  onResume: (on: boolean) => void;
  onSend: () => void;
  onCancel: () => void;
  /** 연결 화면으로 간다 */
  onConnect: () => void;
}

/** 전송 미리보기를 펼쳐 두었는지 기억한다 */
const PREVIEW_KEY = 'overview-preview';

export function Overview(p: OverviewProps) {
  const api = useApi();
  const [instructions, setInstructions] = useState<InstructionSet | null>(null);
  const [memories, setMemories] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [showPreview, setShowPreview] = useState(() => localStorage.getItem(PREVIEW_KEY) === '1');
  const togglePreview = (open: boolean) => { setShowPreview(open); localStorage.setItem(PREVIEW_KEY, open ? '1' : '0'); };
  const { pending, outcomes } = p;
  const waiting = pending.filter(p.visible);
  const sending = waiting.length > 0;
  const busy = p.selected.filter((id) => pending.includes(id));
  const ready = p.selected.length - busy.length;
  const allBusy = busy.length > 0 && ready === 0;

  useEffect(() => {
    let alive = true;
    void api['instructions:get']().then((s) => { if (alive) setInstructions(s); });
    return () => { alive = false; };
  }, [api]);

  // 답변에서 고른 기억도 미리보기에 바로 보이도록 상태를 새로 읽을 때 함께 읽는다
  useEffect(() => {
    let alive = true;
    api['memory:list']().then((m) => { if (alive) setMemories(m.map((x) => x.text)); }, () => {});
    return () => { alive = false; };
  }, [api, p.statuses]);

  function send() {
    if (isBlankCommand(p.prompt)) return setMessage(BLANK_COMMAND_MESSAGE);
    if (p.selected.length === 0) return setMessage(NO_TARGET_MESSAGE);
    setMessage('');
    p.onSend();
  }

  /** 명령이 있으면 지침을 붙여 복사하고, 공식 사이트를 연다. */
  async function openWeb(id: AgentId) {
    const text = instructions && !isBlankCommand(p.prompt) ? flatten(composeParts(instructions, id, p.prompt.trim(), memories)) : '';
    try {
      await api['agents:open-web'](id, text);
      setMessage(text ? `명령을 복사했습니다. ${PROVIDERS[id].web.name}에 붙여넣어(Ctrl+V) 보내세요.` : '');
    } catch {
      setMessage('열지 못했습니다. 다시 시도해 주세요.');
    }
  }

  const previewAgent = p.selected[0] ?? 'pickle';
  const preview = instructions ? composeParts(instructions, previewAgent, p.prompt.trim() || '(명령을 입력하세요)', memories) : [];

  return (
    <>
      <section className="panel" aria-label="통합 프롬프트">
        <label htmlFor="prompt" className="panel-label">Prompt · 선택한 에이전트에게 한 번에 보내기</label>
        <textarea
          id="prompt"
          rows={3}
          value={p.prompt}
          onChange={(e) => p.onPrompt(e.target.value)}
          placeholder="예: 오늘 릴스 1편 제작하고, 일정 정리랑 연락까지 해줘"
        />
        <div className="row">
          <button type="button" className="primary" onClick={send} disabled={allBusy}>
            {allBusy ? '답변 기다리는 중…' : '보내기'}
          </button>
          {sending && <button type="button" className="secondary" onClick={p.onCancel}>중지</button>}
          <span role="status" className="message">{message || (sending ? `${waiting.map((id) => AGENT_NAMES[id]).join(', ')} 답변을 기다리고 있습니다.` : '')}</span>
        </div>
        <label className="check small">
          <input type="checkbox" checked={p.resume} onChange={(e) => p.onResume(e.target.checked)} />
          이전 대화에 이어서 <span className="muted">(Dots, Duet, Gemini. 끄면 새 대화로 시작합니다)</span>
        </label>
      </section>

      <section className="panel output" aria-label="결과">
        <div className="row between">
          <div className="panel-label">Output · 에이전트의 답변</div>
          <button type="button" className="link" onClick={p.onOutput}>전체 기록 보기</button>
        </div>
        {waiting.map((id) => <Writing key={id} agent={id} />)}
        {outcomes.map((o) => <ResultView key={o.agent} agent={o.agent} result={o.result} entryId={o.entryId} />)}
        {p.recent.map((e) => <EntryView key={e.id} entry={e} />)}
        {!sending && outcomes.length === 0 && p.recent.length === 0 && (
          <p className="empty">{p.statuses.some((s) => ['idle', 'running'].includes(statusKind(s))) ? '명령을 보내면 답변이 여기에 나옵니다.' : '아직 연결된 에이전트가 없습니다. 아래 카드의 연결하기를 누르면 답변을 여기서 받습니다.'}</p>
        )}
      </section>

      <section className="cards" aria-label="에이전트">
        {AGENTS.map((a) => {
          const status = p.statuses.find((s) => s.id === a.id);
          const kind = statusKind(status);
          const on = p.selected.includes(a.id);
          return (
            <article key={a.id} className={`card${on ? ' selected' : ''}`}>
              <div className="card-head">
                <div className="card-title">
                  <div className="card-name">{a.name}</div>
                  {a.id !== 'pickle' && status?.mode === 'account' && status.tool === 'ready' && <ModelPicker agent={a.id} />}
                </div>
                <span className={`chip chip-${kind}`} data-testid={`status-${a.id}`}>{STATUS_LABEL[kind]}</span>
              </div>
              <div className="muted small">{a.service}</div>
              <div className="art"><AgentArt id={a.id} /></div>
              <div className="small">{a.role}</div>
              <div className="row">
                <button
                  type="button"
                  className={on ? 'select on' : 'select'}
                  aria-pressed={on}
                  aria-label={`${a.name} 대상으로 선택`}
                  onClick={() => p.onToggle(a.id)}
                >
                  {on ? '선택됨' : '대상 선택'}
                </button>
                {kind === 'off' && <button type="button" className="secondary" aria-label={`${a.name} 연결하기`} onClick={p.onConnect}>연결하기</button>}
                {(kind !== 'off' || a.id === 'pickle') && (
                  <button type="button" className="secondary" aria-label={`${a.name} ${a.id === 'pickle' ? '앱' : '웹'} 열기`} onClick={() => void openWeb(a.id)}>{a.id === 'pickle' ? '앱 열기' : '웹 열기'}</button>
                )}
              </div>
            </article>
          );
        })}
      </section>

      <details className="panel preview" aria-label="전송 미리보기" open={showPreview} onToggle={(e) => togglePreview(e.currentTarget.open)}>
        <summary>실제로 {AGENT_NAMES[previewAgent]}에게 전송되는 내용 (공통 지침 → 에이전트 지침 → 장기 기억 → 답변 형식 → 명령)</summary>
        {preview.map((part) => (
          <div key={part.label} className="preview-row">
            <span className="preview-label">{part.label}</span>
            <span className="preview-text">{part.text}</span>
          </div>
        ))}
      </details>
    </>
  );
}
