import type { AgentAdapter, AgentMode, Credential, Failure, LoadResult } from '../core/adapters/adapter';
import type { PickleSync } from '../core/adapters/pickle-sheet';
import type { SeenStore } from '../core/seen-store';
import type { CliAgent } from '../core/adapters/cli-tools';
import type { ModelChoice, ModelOption } from '../core/model-choice';
import type { ModelStore } from '../core/model-store';
import type { ToolState } from '../core/adapters/cli-adapter';
import { isBlankCommand } from '../core/compose';
import { MAX_MEMORIES, MAX_MEMORY_LENGTH, type Memory } from '../core/memory';
import type { MemoryStore } from '../core/memory-store';
import type { ConversationIndex } from '../core/conversation-index';
import { dispatch, type DispatchOptions, type DispatchOutcome } from '../core/dispatch';
import type { Entry, EntryKind, HistoryQuery } from '../core/history';
import type { HistoryStore } from '../core/history-store';
import type { InstructionsStore } from '../core/instructions-store';
import { KeyStore } from '../core/key-store';
import { failureText } from '../core/messages';
import { PROVIDERS } from '../core/providers';
import { REPORT_TITLE, reportPrompt, type ReportSettings } from '../core/report';
import type { ReportStore } from '../core/report-store';
import { researchPrompt, type Lookup } from '../core/research';
import type { Todo } from '../core/todo';
import type { TodoStore } from '../core/todo-store';
import { AGENT_IDS, type AgentId, type InstructionSet } from '../core/types';

export interface AgentStatus {
  id: AgentId;
  mode: AgentMode;
  /** 공식 도구의 상태. 아직 확인 전이거나 도구를 쓰지 않으면 null */
  tool: ToolState | null;
  /** 유료 API 모델. 키가 없으면 null */
  model: string | null;
  running: boolean;
}

export interface HandlerDeps {
  adapterFor: (id: AgentId) => AgentAdapter;
  /** 서비스에 남은 답변을 불러온다. 지금 연결 방식이 아니라 답변을 받았던 방식을 따른다. */
  load: (agent: AgentId, remoteId: string) => Promise<LoadResult>;
  /** 구글 시트에서 맡긴 일의 상태와 Pickle에서 직접 한 일을 한 번에 가져온다. 지원하지 않으면 null */
  syncPickle: (ids: string[]) => Promise<PickleSync | null>;
  seen: SeenStore;
  toolStates: () => Partial<Record<AgentId, ToolState>>;
  /** 도구가 설치됐는지, 로그인했는지 다시 확인한다. */
  checkTools: () => Promise<void>;
  /** 공식 도구를 준비하고 로그인까지 진행한다. 진행 중에 다시 부르면 처음부터 새로 한다. */
  link: (id: AgentId) => Promise<{ ok: true } | Failure>;
  /** 자동 연동이 안 될 때: 보이는 터미널 창에서 같은 명령을 실행한다. */
  openTerminal: (id: AgentId) => void;
  pickle: { copyScript: () => void; connect: (url: string) => Promise<{ ok: true } | Failure>; copyPrompt: () => Promise<{ ok: true; outdated?: boolean } | Failure> };
  keys: KeyStore;
  /** 키가 실제로 통하는지 서비스에 확인한다(무료 요청). 거부되면 이유를 돌려준다. */
  verifyKey: (id: AgentId, credential: Credential) => Promise<Failure | null>;
  instructions: InstructionsStore;
  conversations: ConversationIndex;
  history: HistoryStore;
  report: ReportStore;
  memories: MemoryStore;
  todos: TodoStore;
  /** 할 일에 필요한 자료를 미리 찾는다. 자료조사로 표시된 할 일에만 쓴다. */
  lookup: Lookup;
  models: ModelStore;
  listModels: (id: CliAgent) => Promise<ModelOption[]>;
  now: () => string;
  /** 내용을 클립보드에 복사하고 공식 사이트를 기본 브라우저로 연다. Pickle은 설치된 PC 앱을 연다. */
  openWeb: (id: AgentId, text: string) => void;
}

/** 아직 쓰는 중인 답변 */
export interface PartialAnswer { agent: AgentId; kind: EntryKind; entryId: string | null; text: string }

export interface Handlers {
  'agents:status': () => AgentStatus[];
  /** resume: 에이전트마다 가장 최근 대화에 이어서 보낸다. */
  'agents:send': (targets: AgentId[], command: string, resume: boolean) => Promise<DispatchOutcome[]>;
  /** 지금 쓰고 있는 답변들 */
  'agents:partial': () => PartialAnswer[];
  'agents:cancel': (targets: AgentId[]) => void;
  'agents:open-web': (id: AgentId, text: string) => void;
  /** key가 비어 있으면 저장된 키를 그대로 두고 모델만 바꾼다. */
  'agents:check': () => Promise<void>;
  'agents:link': (id: AgentId) => Promise<{ ok: true } | Failure>;
  'agents:terminal': (id: AgentId) => void;
  'pickle:copy-script': () => void;
  'pickle:connect': (url: string) => Promise<{ ok: true } | Failure>;
  /** outdated: 시트에 붙여넣은 연결 코드가 예전 것이다 */
  'pickle:copy-prompt': () => Promise<{ ok: true; outdated?: boolean } | Failure>;
  'agents:connect': (id: AgentId, key: string, model: string) => Promise<{ ok: true } | Failure>;
  'agents:disconnect': (id: AgentId) => void;
  'instructions:get': () => InstructionSet;
  'instructions:set': (set: InstructionSet) => void;
  /** 최근 기록. known과 버전이 같으면 바뀐 것이 없으므로 null */
  'history:recent': (known: number) => { version: number; entries: Entry[] } | null;
  'history:search': (query: HistoryQuery) => { entries: Entry[]; total: number };
  'history:get': (id: string) => Entry | null;
  'history:remove': (id: string) => void;
  'history:clear': () => void;
  /** 맡겨 둔 일의 답이 왔는지 지금 확인한다 */
  'history:check': () => Promise<void>;
  'report:get': () => ReportSettings;
  'report:set': (settings: ReportSettings) => void;
  'report:run': (agent: AgentId) => Promise<DispatchOutcome>;
  'models:get': () => Record<CliAgent, ModelChoice>;
  'models:list': (id: CliAgent) => Promise<ModelOption[]>;
  'models:set': (id: CliAgent, choice: ModelChoice) => void;
  'memory:list': () => Memory[];
  'memory:add': (text: string, from: AgentId | null) => Memory;
  'memory:remove': (id: string) => void;
  'todos:list': () => Todo[];
  'todos:add': (text: string, research: boolean) => Todo;
  'todos:set-done': (id: string, done: boolean) => void;
  'todos:remove': (id: string) => void;
  'todos:lookup': (id: string) => Promise<Todo | null>;
  'todos:ask': (id: string, agent: AgentId) => Promise<DispatchOutcome>;
}

/** tick은 화면에 내놓지 않고 메인 프로세스가 주기적으로 부른다. */
export type Backend = Handlers & { tick: () => Promise<void>; /** 맡긴 지 얼마 안 된 일의 답을 자주 확인한다 */ watch: () => Promise<void> };

export const CHANNELS = [
  'agents:status', 'agents:send', 'agents:partial', 'agents:cancel', 'agents:open-web', 'agents:connect', 'agents:disconnect',
  'agents:check', 'agents:link', 'agents:terminal', 'pickle:copy-script', 'pickle:connect', 'pickle:copy-prompt',
  'instructions:get', 'instructions:set',
  'history:recent', 'history:search', 'history:get', 'history:remove', 'history:clear', 'history:check',
  'report:get', 'report:set', 'report:run',
  'models:get', 'models:list', 'models:set',
  'memory:list', 'memory:add', 'memory:remove',
  'todos:list', 'todos:add', 'todos:set-done', 'todos:remove', 'todos:lookup', 'todos:ask',
] as const satisfies readonly (keyof Handlers)[];

const RECENT = 30;
/** 맡긴 뒤 이 시간 동안은 답을 자주 확인한다 */
const WATCH_MS = 30 * 60_000;
const MAX_COMMAND = 100_000;
const MAX_INSTRUCTION = 20_000;
/** 공통 지침 + 에이전트 지침 + 장기 기억 + 명령 + 줄바꿈 */
const MAX_COMPOSED = MAX_COMMAND + 2 * MAX_INSTRUCTION + MAX_MEMORIES * (MAX_MEMORY_LENGTH + 3) + 2000;

// renderer에서 오는 값은 믿지 않고 모두 검사한다.
function isAgentId(v: unknown): v is AgentId {
  return typeof v === 'string' && (AGENT_IDS as readonly string[]).includes(v);
}

function assertAgentId(v: unknown): AgentId {
  if (!isAgentId(v)) throw new Error(`unknown agent: ${String(v)}`);
  return v;
}

function assertTool(v: unknown): CliAgent {
  const id = assertAgentId(v);
  if (id === 'pickle') throw new Error('no tool');
  return id;
}

function assertString(v: unknown, max: number): string {
  if (typeof v !== 'string' || v.length > max) throw new Error('invalid text');
  return v;
}

function assertBoolean(v: unknown): boolean {
  if (typeof v !== 'boolean') throw new Error('invalid flag');
  return v;
}

function assertInstructionSet(v: unknown): InstructionSet {
  if (typeof v !== 'object' || v === null) throw new Error('invalid instructions');
  const src = v as Record<string, unknown>;
  const out = {} as InstructionSet;
  for (const key of ['common', ...AGENT_IDS] as const) {
    const e = src[key] as { on?: unknown; text?: unknown } | undefined;
    if (!e || typeof e.on !== 'boolean' || typeof e.text !== 'string' || e.text.length > MAX_INSTRUCTION) throw new Error(`invalid instruction: ${key}`);
    out[key] = { on: e.on, text: e.text };
  }
  return out;
}

export function createHandlers(deps: HandlerDeps): Backend {
  // 요청 중인 에이전트. 같은 에이전트에 겹쳐 보내 비용이 두 번 나가지 않게 한다.
  const busy = new Map<AgentId, AbortController>();
  const writing = new Map<AgentId, PartialAnswer>();

  async function sendTo(ids: AgentId[], command: string, opts: DispatchOptions = {}): Promise<DispatchOutcome[]> {
    const free = ids.filter((id) => !busy.has(id));
    const abort = new AbortController();
    free.forEach((id) => busy.set(id, abort));
    try {
      const done = (id: AgentId) => { if (busy.get(id) === abort) { busy.delete(id); writing.delete(id); } };
      const sent = await dispatch(
        {
          // 먼저 끝난 에이전트는 바로 다시 쓸 수 있게 잠금을 푼다
          adapterFor: (id) => {
            const a = deps.adapterFor(id);
            return { mode: a.mode, load: (r) => a.load(r), send: (t, o) => a.send(t, o).finally(() => done(id)) };
          },
          instructions: () => deps.instructions.load(), conversations: deps.conversations, history: deps.history, now: deps.now,
          memories: () => deps.memories.list().map((m) => m.text),
        },
        free, command, {
          ...opts, signal: abort.signal,
          onPartial: (agent, entryId, text) => { if (busy.get(agent) === abort) writing.set(agent, { agent, kind: opts.kind ?? 'chat', entryId, text }); },
        },
      );
      if (sent.some((o) => !o.result.ok && o.result.reason === 'not-logged-in')) void deps.checkTools().catch(() => {}); // 카드에 바로 '연결 필요'로 보이게 한다
      return ids.map((agent) =>
        sent.find((o) => o.agent === agent) ?? { agent, result: { ok: false as const, reason: 'busy' as const }, entryId: null });
    } finally {
      free.forEach((id) => { if (busy.get(id) === abort) busy.delete(id); });
    }
  }

  /** 맡겨 둔 일(Pickle)의 답을 가져온다. 연결이 잠깐 안 되면 다음에 다시 확인한다. */
  let checking: Promise<void> | null = null;
  const checkWaiting = () => (checking ??= (async () => {
    const waiting = deps.history.list().filter((x) => x.state === 'waiting');
    // 시트에 한 번만 물어 여러 건을 확인한다. 연결이 안 되면(throw) 다음에 다시 본다
    const synced = await deps.syncPickle(waiting.filter((e) => e.agent === 'pickle').map((e) => e.remoteId!));
    for (const e of waiting) {
      try {
        const r = (e.agent === 'pickle' && synced?.results.get(e.remoteId!)) || await deps.load(e.agent, e.remoteId!);
        if (r.ok) deps.history.finish(e.id, { ok: true, mode: 'answer', answer: r.answer, remoteId: e.remoteId }, deps.now());
        else if (r.reason === 'gone') deps.history.fail(e.id, failureText(r), deps.now());
        else if (r.reason === 'pending' && r.started) deps.history.markStarted(e.id);
      } catch { /* 다음에 다시 확인 */ }
    }
    for (const r of synced?.records ?? []) {
      if (deps.seen.has(r.id)) continue;
      const at = Number.isNaN(Date.parse(r.at)) ? deps.now() : new Date(r.at).toISOString();
      const { id } = deps.history.start({ agent: 'pickle', kind: 'chat', prompt: r.task, at });
      deps.history.finish(id, { ok: true, mode: 'answer', answer: { text: r.answer, truncated: false }, remoteId: r.id }, deps.now());
      deps.seen.add(r.id);
    }
  })().catch(() => { /* 다음에 다시 확인 */ }).finally(() => { checking = null; }));

  /** 답변을 저장하지 않던 이전 버전의 대화를 서비스에서 가져와 이 PC에 남긴다. */
  async function adoptOld(): Promise<void> {
    const known = new Set(deps.history.list().map((e) => `${e.agent} ${e.remoteId}`));
    for (const ref of deps.conversations.list().filter((r) => !known.has(`${r.agent} ${r.remoteId}`))) {
      try {
        const r = await deps.load(ref.agent, ref.remoteId);
        if (!r.ok && r.reason !== 'pending') continue;
        const { id } = deps.history.start({ agent: ref.agent, kind: 'chat', prompt: ref.title, at: ref.at });
        deps.history.finish(id, r.ok ? { ok: true, mode: 'answer', answer: r.answer, remoteId: ref.remoteId } : { ok: true, mode: 'pending', remoteId: ref.remoteId }, ref.at);
      } catch { /* 가져오지 못한 대화는 건너뛴다 */ }
    }
  }

  const runReport = async (agent: AgentId) =>
    (await sendTo([agent], reportPrompt(deps.now(), deps.history.list(), deps.todos.list()), { kind: 'report', title: REPORT_TITLE, aside: true }))[0]!;

  let adopted = false;
  return {
    watch: async () => {
      const since = Date.parse(deps.now()) - WATCH_MS;
      if (deps.history.list().some((e) => e.state === 'waiting' && Date.parse(e.at) > since)) await checkWaiting();
    },
    tick: async () => {
      if (!adopted) { adopted = true; await adoptOld(); }
      await checkWaiting();
      const agent = deps.report.due(deps.now());
      // 연결되지 않았거나 다른 일을 하는 중이면 다음에 다시 본다
      if (!agent || busy.has(agent) || deps.adapterFor(agent).mode === 'web') return;
      deps.report.markRun(deps.now());
      await runReport(agent);
    },

    'agents:status': () => AGENT_IDS.map((id) => {
      const { mode } = deps.adapterFor(id);
      return { id, mode, tool: deps.toolStates()[id] ?? null, model: mode === 'api' ? deps.keys.get(id)?.model ?? null : null, running: busy.has(id) };
    }),

    'agents:partial': () => [...writing.values()],
    'agents:send': async (targets, command, resume) => {
      const text = assertString(command, MAX_COMMAND);
      if (isBlankCommand(text)) return [];
      return sendTo([...new Set(Array.isArray(targets) ? targets.filter(isAgentId) : [])], text, { resume: assertBoolean(resume) });
    },
    'agents:cancel': (targets) => {
      if (Array.isArray(targets)) targets.filter(isAgentId).forEach((id) => busy.get(id)?.abort());
    },
    'agents:open-web': (id, text) => {
      const agent = assertAgentId(id);
      deps.openWeb(agent, assertString(text, MAX_COMPOSED));
    },
    'agents:check': () => deps.checkTools(),
    'agents:link': (id) => deps.link(assertTool(id)),
    'agents:terminal': (id) => deps.openTerminal(assertTool(id)),
    'pickle:copy-script': () => deps.pickle.copyScript(),
    'pickle:connect': (url) => deps.pickle.connect(assertString(url, 400).trim()),
    'pickle:copy-prompt': () => deps.pickle.copyPrompt(),

    'agents:connect': async (id, key, model) => {
      const agent = assertAgentId(id);
      if (!PROVIDERS[agent].api) throw new Error('no public api');
      const credential = KeyStore.check(assertString(key, 1000).trim() || (deps.keys.get(agent)?.key ?? ''), assertString(model, 200));
      const failure = await deps.verifyKey(agent, credential);
      if (failure) return failure;
      deps.keys.set(agent, credential);
      return { ok: true };
    },
    'agents:disconnect': (id) => deps.keys.remove(assertAgentId(id)),

    'instructions:get': () => deps.instructions.load(),
    'instructions:set': (set) => deps.instructions.save(assertInstructionSet(set)),

    'history:recent': (known) => (known === deps.history.version ? null : { version: deps.history.version, entries: deps.history.list().slice(0, RECENT) }),
    'history:search': (q) => deps.history.search({
      agent: q?.agent == null ? null : assertAgentId(q.agent),
      kind: q?.kind === 'report' || q?.kind === 'todo' || q?.kind === 'chat' ? q.kind : null,
      text: assertString(q?.text, 200), limit: Math.min(Math.max(Math.trunc(Number(q.limit)) || RECENT, 1), 5000),
    }),
    'history:get': (id) => deps.history.get(id),
    'history:remove': (id) => {
      const entry = deps.history.get(id);
      if (!entry) return;
      deps.history.remove(id);
      // 지운 대화를 다음 명령이 이어 가지 않게 한다. 같은 대화의 다른 기록이 남아 있으면 그대로 둔다.
      if (deps.history.list().some((e) => e.agent === entry.agent && e.remoteId === entry.remoteId)) return;
      const ref = deps.conversations.list().find((r) => r.agent === entry.agent && r.remoteId === entry.remoteId);
      if (ref) deps.conversations.remove(ref.id);
    },
    'history:clear': () => {
      deps.history.clear();
      deps.conversations.list().forEach((r) => deps.conversations.remove(r.id));
    },
    'history:check': () => checkWaiting(),

    'report:get': () => deps.report.get(),
    'report:set': (s) => deps.report.set(s, deps.now()),
    'report:run': (agent) => runReport(assertAgentId(agent)),

    'models:get': () => deps.models.all(),
    'models:list': (id) => deps.listModels(assertTool(id)),
    'models:set': (id, choice) => deps.models.set(assertTool(id), choice),

    'memory:list': () => deps.memories.list(),
    'memory:add': (text, from) => deps.memories.add(assertString(text, MAX_MEMORY_LENGTH), from === null ? null : assertAgentId(from), deps.now()),
    'memory:remove': (id) => deps.memories.remove(id),

    'todos:list': () => deps.todos.list().map((t) => ({ ...t, conversationId: t.conversationId && deps.history.get(t.conversationId) ? t.conversationId : null })),
    'todos:add': (text, research) => deps.todos.add(assertString(text, MAX_COMMAND), assertBoolean(research), deps.now()),
    'todos:set-done': (id, done) => { deps.todos.setDone(id, assertBoolean(done), deps.now()); },
    'todos:remove': (id) => deps.todos.remove(id),
    'todos:lookup': async (id) => {
      const todo = deps.todos.get(id);
      if (!todo?.research) return todo;
      return deps.todos.setLinks(id, await deps.lookup(todo.text));
    },
    'todos:ask': async (id, agent) => {
      const target = assertAgentId(agent);
      const todo = deps.todos.get(id);
      if (!todo) throw new Error('unknown todo');
      const outcome = (await sendTo([target], researchPrompt(todo.text), { kind: 'todo', title: todo.text, webSearch: true, aside: true }))[0]!;
      if (outcome.entryId && outcome.result.ok && outcome.result.mode !== 'web') deps.todos.setConversation(id, outcome.entryId);
      return outcome;
    },
  };
}
