import { vi } from 'vitest';
import type { Entry, HistoryQuery } from '../../src/core/history';
import type { ReportSettings } from '../../src/core/report';
import type { Failure } from '../../src/core/adapters/adapter';
import type { DispatchOutcome } from '../../src/core/dispatch';
import { DEFAULT_INSTRUCTIONS } from '../../src/core/instructions-store';
import type { ResearchLink, Todo } from '../../src/core/todo';
import { DEFAULT_CHOICE, type ModelChoice, type ModelOption } from '../../src/core/model-choice';
import type { Memory } from '../../src/core/memory';
import type { AgentId, InstructionSet } from '../../src/core/types';
import type { AgentStatus, PartialAnswer } from '../../src/main/ipc';
import type { Api } from '../../src/renderer/api';

export const entry = (c: Partial<Entry> = {}): Entry => ({
  id: 'e1', agent: 'dots', kind: 'chat', prompt: '릴스 스크립트 초안', at: '2026-12-19T21:40:00.000Z', state: 'done',
  answer: '저장된 답변', truncated: false, error: null, endedAt: '2026-12-19T21:41:00.000Z', remoteId: 'r1', ...c,
});

export function fakeApi(opts: {
  statuses?: AgentStatus[];
  sendResult?: DispatchOutcome[];
  history?: Entry[];
  instructions?: InstructionSet;
  todos?: Todo[];
  links?: ResearchLink[];
} = {}) {
  let memories: Memory[] = [];
  let entries = [...(opts.history ?? [])];
  let version = 1;
  let report: ReportSettings = { on: false, time: '18:00', agent: null };
  let instructions = opts.instructions ?? DEFAULT_INSTRUCTIONS;
  let todos = [...(opts.todos ?? [])];
  const patch = (id: string, c: Partial<Todo>) => {
    todos = todos.map((t) => (t.id === id ? { ...t, ...c } : t));
    return todos.find((t) => t.id === id) ?? null;
  };
  const api = {
    'agents:status': vi.fn(async (): Promise<AgentStatus[]> => opts.statuses ?? [
      { id: 'pickle', mode: 'account', tool: 'not-installed', model: null, running: false },
      { id: 'dots', mode: 'account', tool: 'ready', model: null, running: false },
      { id: 'muse', mode: 'web', tool: 'logged-out', model: null, running: false },
      { id: 'duet', mode: 'api', tool: 'not-installed', model: 'c-x', running: true },
      { id: 'gemini', mode: 'web', tool: 'not-installed', model: null, running: false },
    ]),
    'agents:send': vi.fn(async (ids: AgentId[], _command: string, _resume: boolean) => (opts.sendResult ?? []).filter((o) => ids.includes(o.agent))),
    'agents:partial': vi.fn(async (): Promise<PartialAnswer[]> => []),
    'agents:cancel': vi.fn(async (_ids: AgentId[]) => {}),
    'agents:open-web': vi.fn(async (_id: AgentId, _text: string) => {}),
    'agents:connect': vi.fn(async (): Promise<{ ok: true } | Failure> => ({ ok: true })),
    'agents:disconnect': vi.fn(async (_id: AgentId) => {}),
    'agents:check': vi.fn(async () => {}),
    'agents:link': vi.fn(async (_id: AgentId): Promise<{ ok: true } | Failure> => ({ ok: true })),
    'agents:terminal': vi.fn(async (_id: AgentId) => {}),
    'pickle:copy-script': vi.fn(async () => {}),
    'pickle:connect': vi.fn(async (_url: string): Promise<{ ok: true } | Failure> => ({ ok: true })),
    'pickle:copy-prompt': vi.fn(async (): Promise<{ ok: true } | Failure> => ({ ok: true })),
    'instructions:get': vi.fn(async () => instructions),
    'instructions:set': vi.fn(async (s: InstructionSet) => { instructions = s; }),
    'history:recent': vi.fn(async (known: number) => (known === version ? null : { version, entries })),
    'history:search': vi.fn(async (q: HistoryQuery) => {
      const found = entries.filter((e) => (!q.agent || e.agent === q.agent) && (!q.kind || e.kind === q.kind) && `${e.prompt}${e.answer}`.includes(q.text));
      return { entries: found.slice(0, q.limit), total: found.length };
    }),
    'history:get': vi.fn(async (id: string): Promise<Entry | null> => entries.find((e) => e.id === id) ?? null),
    'history:remove': vi.fn(async (id: string) => { entries = entries.filter((e) => e.id !== id); version++; }),
    'history:clear': vi.fn(async () => { entries = []; version++; }),
    'history:check': vi.fn(async () => {}),
    'report:get': vi.fn(async () => report),
    'report:set': vi.fn(async (s: ReportSettings) => { report = s; }),
    'report:run': vi.fn(async (agent: AgentId): Promise<DispatchOutcome> => {
      entries = [entry({ id: `rep${version++}`, agent, kind: 'report', prompt: '일일 리포트', answer: '오늘 요약' }), ...entries];
      return { agent, entryId: 'rep', result: { ok: true, mode: 'answer', answer: { text: '오늘 요약', truncated: false }, remoteId: null } };
    }),
    'models:get': vi.fn(async () => ({ dots: DEFAULT_CHOICE, muse: DEFAULT_CHOICE, duet: DEFAULT_CHOICE, gemini: DEFAULT_CHOICE })),
    'models:list': vi.fn(async (_id: AgentId): Promise<ModelOption[]> => [{ id: 'm-1', name: '모델 하나' }]),
    'models:set': vi.fn(async (_id: AgentId, _c: ModelChoice) => {}),
    'memory:list': vi.fn(async () => memories),
    'memory:add': vi.fn(async (text: string, from: AgentId | null) => { const m = { id: `m${memories.length}`, text, from, at: '' }; memories = [...memories, m]; return m; }),
    'memory:remove': vi.fn(async (id: string) => { memories = memories.filter((m) => m.id !== id); }),
    'todos:list': vi.fn(async () => todos),
    'todos:add': vi.fn(async (text: string, research: boolean) => {
      const t: Todo = { id: `t${todos.length + 1}`, text, research, done: false, createdAt: '2026-12-22T00:00:00.000Z', doneAt: null, links: null, conversationId: null };
      todos = [t, ...todos];
      return t;
    }),
    'todos:set-done': vi.fn(async (id: string, done: boolean) => { patch(id, { done }); }),
    'todos:remove': vi.fn(async (id: string) => { todos = todos.filter((t) => t.id !== id); }),
    'todos:lookup': vi.fn(async (id: string) => patch(id, { links: opts.links ?? [] })),
    'todos:ask': vi.fn(async (id: string, agent: AgentId): Promise<DispatchOutcome> => { patch(id, { conversationId: 'e1' }); return { agent, entryId: 'e1', result: { ok: true, mode: 'answer', answer: { text: '조사한 답변', truncated: false }, remoteId: 'r1' } }; }),
  } satisfies Api;
  /** 메인 프로세스가 기록을 바꾼 것처럼 만든다 */
  const push = (e: Entry) => { entries = [e, ...entries.filter((x) => x.id !== e.id)]; version++; };
  return Object.assign(api, { push });
}
