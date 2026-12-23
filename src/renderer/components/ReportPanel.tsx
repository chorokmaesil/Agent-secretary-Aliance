import { useEffect, useState } from 'react';
import { failureText } from '../../core/messages';
import type { ReportSettings } from '../../core/report';
import type { AgentId } from '../../core/types';
import type { AgentStatus } from '../../main/ipc';
import { AGENTS, statusKind } from '../agents';
import { useApi } from '../api';

/** 오늘 기록과 할 일을 고른 에이전트가 정리해 준다. 결과는 다른 답변과 함께 아래 목록에 나온다. */
export function ReportPanel({ statuses }: { statuses: AgentStatus[] }) {
  const api = useApi();
  const [settings, setSettings] = useState<ReportSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { api['report:get']().then(setSettings, () => setMessage('설정을 불러오지 못했습니다.')); }, [api]);

  const connected = (id: AgentId) => ['idle', 'running'].includes(statusKind(statuses.find((s) => s.id === id)));
  // Pickle은 답이 늦으므로 다른 에이전트가 없을 때만 먼저 고른다
  const agent = settings?.agent ?? (AGENTS.find((a) => a.id !== 'pickle' && connected(a.id)) ?? AGENTS.find((a) => connected(a.id)))?.id ?? 'dots';

  async function save(change: Partial<ReportSettings>) {
    if (!settings) return;
    const next = { ...settings, agent, ...change };
    setSettings(next);
    if (!next.time) return; // 시각을 고치는 중
    try {
      await api['report:set'](next);
      setMessage(next.on ? `매일 ${next.time}에 받습니다. 앱이 켜져 있어야 합니다.` : '');
    } catch {
      setSettings(settings);
      setMessage('저장하지 못했습니다. 다시 시도해 주세요.');
    }
  }

  async function run() {
    setBusy(true);
    setMessage('');
    try {
      const { result } = await api['report:run'](agent);
      if (!result.ok) setMessage(failureText(result));
    } catch {
      setMessage('리포트를 받지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-label="일일 리포트">
      <div className="panel-label">일일 리포트 · 오늘 주고받은 내용과 To-do를 한 번에 정리</div>
      <div className="row">
        <select aria-label="리포트를 쓸 에이전트" value={agent} disabled={!settings} onChange={(e) => void save({ agent: e.target.value as AgentId })}>
          {AGENTS.map((a) => <option key={a.id} value={a.id}>{a.name}{connected(a.id) ? '' : ' (연결 필요)'}</option>)}
        </select>
        <button type="button" className="primary" disabled={busy || !settings || !connected(agent)} onClick={() => void run()}>{busy ? '작성 중…' : '지금 받기'}</button>
        <label className="check small">
          <input type="checkbox" checked={settings?.on ?? false} disabled={!settings} onChange={(e) => void save({ on: e.target.checked })} />
          매일 자동으로 받기
        </label>
        <input type="time" aria-label="자동으로 받을 시각" value={settings?.time ?? ''} disabled={!settings} onChange={(e) => void save({ time: e.target.value })} />
        <span role="status" className="message">{message}</span>
      </div>
      <p className="muted small flat">오늘 모든 에이전트와 주고받은 기록과 To-do(찾아 둔 자료, 조사 결과 포함)가 고른 에이전트에게 전송됩니다.{!connected(agent) && ' 먼저 Agents에서 연동해 주세요.'}</p>
    </section>
  );
}
