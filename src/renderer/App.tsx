import { useCallback, useEffect, useRef, useState } from 'react';
import type { DispatchOutcome } from '../core/dispatch';
import type { Entry } from '../core/history';
import { failureText } from '../core/messages';
import { AGENT_NAMES, type AgentId, type InstructionSet } from '../core/types';
import type { AgentStatus } from '../main/ipc';
import { statusKind } from './agents';
import { ApiContext, type Api } from './api';
import { Agents } from './screens/Agents';
import { Console, type LogEntry } from './screens/Console';
import { Instructions } from './screens/Instructions';
import { Memories } from './screens/Memories';
import { Output } from './screens/Output';
import { Overview } from './screens/Overview';
import { Todos } from './screens/Todos';

type Screen = 'overview' | 'output' | 'todos' | 'agents' | 'instructions' | 'memory' | 'console';

const NAV: { key: Screen; label: string; subtitle: string; d: string }[] = [
  { key: 'overview', label: 'Overview', subtitle: 'Multi-Agent Orchestration', d: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { key: 'output', label: 'Output', subtitle: '에이전트의 답변과 일일 리포트', d: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5' },
  { key: 'todos', label: 'To-do', subtitle: '해야 할 일과 미리 찾은 자료', d: 'M4 6l2 2 3-4M4 13l2 2 3-4M4 20l2 2 3-4M13 6h7M13 13h7M13 20h7' },
  { key: 'agents', label: 'Agents', subtitle: '내 계정으로 서비스 연결', d: 'M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20c0-3 3-5 6-5s6 2 6 5M17 10a3 3 0 1 0 0-6M17 15c3 0 5 2 5 5' },
  { key: 'instructions', label: 'Instructions', subtitle: '공통 지침과 에이전트별 지침', d: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7' },
  { key: 'memory', label: 'Memory', subtitle: '모든 에이전트가 함께 쓰는 장기 기억', d: 'M6 4h12v17l-6-4-6 4zM9.5 8.5h5M9.5 12h5' },
  { key: 'console', label: 'Console', subtitle: '전송 기록', d: 'M4 5h16v14H4zM8 10l3 2-3 2M13 15h4' },
];

const POLL_MS = 2000;
/** Overview에 보여 줄 최근 답변 수 */
const LATEST = 3;

export function App({ api }: { api: Api }) {
  const [screen, setScreen] = useState<Screen>('overview');
  const [statuses, setStatuses] = useState<AgentStatus[]>([]);
  const [prompt, setPrompt] = useState('');
  /** 지난 대화에 이어서 보낼지 */
  const [resume, setResume] = useState(true);
  const [selected, setSelected] = useState<AgentId[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  /** 답변을 기다리는 에이전트 */
  const [pending, setPending] = useState<AgentId[]>([]);
  const [outcomes, setOutcomes] = useState<DispatchOutcome[]>([]);
  const [answers, setAnswers] = useState<Record<string, DispatchOutcome>>({});
  /** 저장하지 않은 지침. 화면을 옮겨도 사라지지 않게 App에 둔다. */
  const [draft, setDraft] = useState<InstructionSet | null>(null);
  /** 이 PC에 저장된 최근 기록. version이 같으면 다시 받지 않는다. */
  const [history, setHistory] = useState<{ version: number; entries: Entry[] }>({ version: 0, entries: [] });
  const known = useRef(0);
  /** 마지막으로 보낸 때와, 답변 화면을 마지막으로 본 때 */
  const [sentAt, setSentAt] = useState('');
  /** 마지막으로 보낼 때 고른 에이전트. Overview에는 이들의 답만 보인다 */
  const [view, setView] = useState<AgentId[]>([]);
  /** Overview에서 이미 본 답변 */
  const seen = useRef(new Set<string>());
  const [seenAt, setSeenAt] = useState(() => new Date().toISOString());
  const logId = useRef(0);

  const inFlight = useRef(false);
  const refresh = useCallback(async () => {
    if (inFlight.current) return; // 이전 확인이 끝나지 않았으면 겹쳐 보내지 않는다
    inFlight.current = true;
    try {
      setStatuses(await api['agents:status']());
      const next = await api['history:recent'](known.current);
      if (next) { known.current = next.version; setHistory(next); }
    } catch { /* 다음 주기에 다시 시도 */ } finally {
      inFlight.current = false;
    }
  }, [api]);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [refresh]);

  const toggle = (id: AgentId) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  // 전송 상태는 화면을 옮겨도 유지되도록 App에 둔다.
  // 에이전트마다 따로 요청해 먼저 온 답변부터 보여 준다.
  // 답을 쓰는 중인 에이전트가 있어도 나머지에게는 바로 보낼 수 있다.
  const send = () => {
    const targets = selected.filter((id) => !pending.includes(id));
    if (targets.length === 0) return;
    setView(selected);
    setOutcomes((cur) => cur.filter((o) => !targets.includes(o.agent)));
    setPending((cur) => [...cur, ...targets]);
    setSentAt(new Date().toISOString());
    for (const agent of targets) {
      api['agents:send']([agent], prompt, resume)
        .catch((): DispatchOutcome[] => [{ agent, result: { ok: false, reason: 'error' }, entryId: null }])
        .then((out) => {
          setPending((cur) => cur.filter((id) => id !== agent));
          setOutcomes((cur) => [...cur, ...out]);
          log(out);
        });
    }
  };

  const log = (out: DispatchOutcome[]) => {
    const at = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    const entries = out.map(({ agent, result }): LogEntry => {
      const name = AGENT_NAMES[agent];
      const id = ++logId.current;
      if (!result.ok) return { id, at, kind: 'warn', message: `${name}: ${failureText(result)}` };
      return { id, at, kind: 'ok', message: result.mode === 'answer' ? `${name}의 답변을 받았습니다.` : result.mode === 'pending' ? `${name}에게 맡겼습니다. 답변을 기다립니다.` : `${name}에 붙여넣을 내용을 준비했습니다.` };
    });
    setLogs((cur) => [...entries.reverse(), ...cur].slice(0, 200));
  };

  useEffect(() => { if (screen === 'output') setSeenAt(new Date().toISOString()); }, [screen, history]);

  // 방금 보낸 명령의 답은 따로 보이므로 빼고, 보낸 뒤에는 그 뒤에 새로 온 것(자동 리포트 등)만 더한다
  const inView = sentAt ? view : selected;
  const visible = (id: AgentId) => inView.length === 0 || inView.includes(id);
  const shownOutcomes = outcomes.filter((o) => visible(o.agent));
  const shown = new Set(outcomes.map((o) => o.entryId));
  const recent = history.entries.filter((e) => visible(e.agent) && !shown.has(e.id) && !(e.state === 'running' && pending.includes(e.agent)) && (!sentAt || (e.endedAt ?? e.at) > sentAt)
    && !(e.kind === 'chat' && sentAt && e.at >= sentAt)).slice(0, LATEST);

  // Overview에 보이는 답은 읽은 것으로, 숨긴 에이전트의 답은 Output 메뉴의 숫자로 알린다
  if (screen === 'overview') for (const id of [...shownOutcomes.map((o) => o.entryId), ...recent.map((e) => e.id)]) if (id) seen.current.add(id);
  const unread = screen === 'output' ? 0 : history.entries.filter((e) => e.endedAt && e.endedAt > seenAt && !seen.current.has(e.id)).length;

  const current = NAV.find((n) => n.key === screen)!;
  const connected = statuses.filter((s) => ['idle', 'running'].includes(statusKind(s))).length;
  const running = statuses.filter((s) => s.running).length;

  return (
    <ApiContext.Provider value={api}>
      <div className="shell">
        <nav className="sidebar" aria-label="주 메뉴">
          <div className="brand">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#3B5BDB" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="6" cy="6" r="2.2" /><circle cx="18" cy="6" r="2.2" /><circle cx="12" cy="18" r="2.2" />
              <path d="M8 7l3 9M16 7l-3 9M8.2 6h7.6" />
            </svg>
            <span>Agent Alliance</span>
          </div>
          {NAV.map((n) => {
            const active = screen === n.key;
            return (
              <button key={n.key} type="button" className={active ? 'nav on' : 'nav'} aria-current={active ? 'page' : undefined} onClick={() => setScreen(n.key)}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={n.d} />
                </svg>
                <span>{n.label}</span>
                {n.key === 'output' && unread > 0 && <span className="badge" aria-label={`새 답변 ${unread}개`}>{unread}</span>}
              </button>
            );
          })}
          <p className="sidebar-note">저장 위치: 이 PC<br />(명령과 답변, 지침, 기억,<br />할 일, 암호화한 연결 정보)</p>
        </nav>

        <main className="main">
          <header className="header">
            <div className="title">
              <h1>{current.label}</h1>
              <span className="muted">{current.subtitle}</span>
            </div>
            <div className="muted small">연결됨 {connected} · 실행 중 {running}</div>
          </header>
          {screen === 'overview' && (
            <Overview
              statuses={statuses} prompt={prompt} onPrompt={setPrompt} selected={selected} onToggle={toggle}
              pending={pending} outcomes={shownOutcomes} visible={visible} resume={resume} onResume={setResume} onSend={send} onCancel={() => void api['agents:cancel'](pending.filter(visible))}
              recent={recent} onOutput={() => setScreen('output')}
              onConnect={() => setScreen('agents')}
            />
          )}
          {screen === 'output' && <Output version={history.version} statuses={statuses} />}
          {screen === 'agents' && <Agents statuses={statuses} onChanged={refresh} />}
          {screen === 'instructions' && <Instructions draft={draft} onDraft={setDraft} />}
          {screen === 'memory' && <Memories />}
          {screen === 'todos' && <Todos answers={answers} onAnswer={(id, o) => setAnswers((cur) => ({ ...cur, [id]: o }))} />}
          {screen === 'console' && <Console logs={logs} />}
        </main>
      </div>
    </ApiContext.Provider>
  );
}
