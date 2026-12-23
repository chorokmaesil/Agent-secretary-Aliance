import { webAdapter } from '../../src/core/adapters/web-adapter';
import type { AgentAdapter, Failure, LoadResult, SendOptions, SendResult } from '../../src/core/adapters/adapter';
import { ConversationIndex } from '../../src/core/conversation-index';
import { HistoryStore } from '../../src/core/history-store';
import { SeenStore } from '../../src/core/seen-store';
import { ReportStore } from '../../src/core/report-store';
import { DEFAULT_INSTRUCTIONS, InstructionsStore } from '../../src/core/instructions-store';
import { KeyStore } from '../../src/core/key-store';
import { ModelStore } from '../../src/core/model-store';
import { MemoryStore } from '../../src/core/memory-store';
import { TodoStore } from '../../src/core/todo-store';
import type { AgentId } from '../../src/core/types';
import { createHandlers, type HandlerDeps } from '../../src/main/ipc';
import { tempFile } from '../core/helpers';

const answer = { text: '답변', truncated: false };
const KEY = 'sk-secret-123456';

class FakeAdapter implements AgentAdapter {
  readonly mode = 'api';
  loaded: string[] = [];
  opts: SendOptions[] = [];
  constructor(readonly id: AgentId, private readonly stored: LoadResult = { ok: true, answer }) {}
  async load(id: string): Promise<LoadResult> { this.loaded.push(id); return this.stored; }
  async send(_text: string, opts: SendOptions = {}): Promise<SendResult> {
    this.opts.push(opts);
    return { ok: true, mode: 'answer', answer, remoteId: `resp_${this.id}` };
  }
}

function setup(over: Partial<Record<AgentId, AgentAdapter>> = {}, verdict: Failure | null = null) {
  const adapters: Record<AgentId, AgentAdapter> = {
    pickle: webAdapter, dots: new FakeAdapter('dots'), muse: new FakeAdapter('muse'), duet: new FakeAdapter('duet'), gemini: new FakeAdapter('gemini'), ...over,
  };
  const opened: [AgentId, string][] = [];
  const verified: string[] = [];
  const terminal: string[] = [];
  const deps: HandlerDeps = {
    adapterFor: (id) => adapters[id],
    load: (id, remoteId) => adapters[id].load(remoteId),
    syncPickle: async () => null,
    seen: new SeenStore(tempFile('seen.json')),
    toolStates: () => ({ duet: 'ready' }),
    checkTools: async () => {},
    link: async (id) => { terminal.push(`link ${id}`); return { ok: true }; },
    openTerminal: (id) => { terminal.push(`terminal ${id}`); },
    pickle: { copyScript: () => {}, connect: async () => ({ ok: true }), copyPrompt: async () => ({ ok: true }) },
    keys: new KeyStore(tempFile('keys.json'), { available: () => true, encrypt: (s) => Buffer.from(s), decrypt: (b) => b.toString() }),
    verifyKey: async (_id, c) => { verified.push(c.key); return verdict; },
    instructions: new InstructionsStore(tempFile('instructions.json')),
    conversations: new ConversationIndex(tempFile('conversations.json')),
    history: new HistoryStore(tempFile('history')),
    report: new ReportStore(tempFile('report.json')),
    memories: new MemoryStore(tempFile('memory.json')),
    todos: new TodoStore(tempFile('todos.json')),
    models: new ModelStore(tempFile('models.json')),
    listModels: async (id) => [{ id: `${id}-1`, name: id }],
    lookup: async (t) => [{ title: `결과: ${t}`, url: 'https://ko.wikipedia.org/wiki/A', note: '' }],
    now: () => '2026-12-21T10:00:00.000Z',
    openWeb: (id, text) => { opened.push([id, text]); },
  };
  return { h: createHandlers(deps), deps, adapters, opened, verified, terminal };
}

describe('ipc agents', () => {
  it('reports the mode per agent and never exposes the key', async () => {
    const { h } = setup();
    await h['agents:connect']('dots', KEY, 'gpt-x');
    const statuses = h['agents:status']();
    expect(statuses[0]).toEqual({ id: 'pickle', mode: 'web', tool: null, model: null, running: false });
    expect(statuses[1]).toEqual({ id: 'dots', mode: 'api', tool: null, model: 'gpt-x', running: false });
    expect(JSON.stringify(statuses)).not.toContain(KEY);
  });

  it('returns the answer and stores it; web agents get text to paste', async () => {
    const { h } = setup();
    const out = await h['agents:send'](['pickle', 'dots'], '해줘', false);
    expect(out[0]?.result).toMatchObject({ ok: true, mode: 'web', text: expect.stringMatching(/해줘$/) });
    expect(out[1]?.result).toMatchObject({ ok: true, mode: 'answer', answer });
    expect(h['history:recent'](0)!.entries.map((e) => [e.agent, e.state])).toEqual(expect.arrayContaining([['pickle', 'failed'], ['dots', 'done']]));
  });

  it('keeps the model and depth per agent, and takes nothing that could become another flag', async () => {
    const { h, deps } = setup();
    expect(h['models:get']().dots).toEqual({ model: null, effort: 'low' });
    h['models:set']('dots', { model: 'gpt-6.3-astra', effort: 'high' });
    expect(h['models:get']()).toMatchObject({ dots: { model: 'gpt-6.3-astra', effort: 'high' }, duet: { model: null, effort: 'low' } });
    for (const bad of [{ model: '--yolo', effort: 'low' }, { model: 'a b', effort: 'low' }, { model: null, effort: 'x' }, null]) expect(() => h['models:set']('dots', bad as never)).toThrow();
    expect(() => h['models:set']('pickle' as never, { model: null, effort: 'low' })).toThrow();
    expect(deps.models.all().dots.model).toBe('gpt-6.3-astra');
    expect(await h['models:list']('duet')).toEqual([{ id: 'duet-1', name: 'duet' }]);
  });

  it('rejects bad input from the renderer', async () => {
    const { h, opened } = setup();
    expect(await h['agents:send'](['dots', 'hacker' as AgentId], '해줘', false)).toHaveLength(1);
    expect(await h['agents:send'](['dots'], '   ', false)).toEqual([]);
    await expect(h['agents:send'](['dots'], 42 as never, false)).rejects.toThrow();
    await expect(h['agents:send'](['dots'], 'x'.repeat(100_001), false)).rejects.toThrow();
    expect(() => h['agents:open-web']('hacker' as AgentId, 'x')).toThrow();
    expect(() => h['agents:open-web']('dots', 3 as never)).toThrow();
    await expect(h['agents:connect']('pickle', KEY, 'm')).rejects.toThrow();
    expect(opened).toEqual([]);
  });

  it('links only agents that have an official tool', async () => {
    const { h, terminal } = setup();
    await h['agents:link']('gemini');
    h['agents:terminal']('duet');
    expect(() => h['agents:link']('pickle')).toThrow();
    expect(() => h['agents:terminal']('calc' as AgentId)).toThrow();
    expect(terminal).toEqual(['link gemini', 'terminal duet']);
  });

  it('stores a key only after the service accepts it', async () => {
    const bad = setup({}, { ok: false, reason: 'invalid-key' });
    expect(await bad.h['agents:connect']('dots', KEY, 'm')).toEqual({ ok: false, reason: 'invalid-key' });
    expect(bad.deps.keys.get('dots')).toBeNull();
  });

  it('changes only the model when the key is left blank, and needs a key the first time', async () => {
    const { h, deps, verified } = setup();
    await expect(h['agents:connect']('dots', '', 'm1')).rejects.toThrow();
    await h['agents:connect']('dots', KEY, 'm1');
    expect(await h['agents:connect']('dots', ' ', 'm2')).toEqual({ ok: true });
    expect(deps.keys.get('dots')).toEqual({ key: KEY, model: 'm2' });
    expect(verified).toEqual([KEY, KEY]);
    h['agents:disconnect']('dots');
    expect(deps.keys.get('dots')).toBeNull();
  });

  it('reports running, refuses a second send, and cancels', async () => {
    const slow = new FakeAdapter('dots');
    slow.send = (_t, o) => new Promise((_r, reject) => {
      o!.signal!.addEventListener('abort', () => reject(Object.assign(new Error('x'), { name: 'AbortError' })));
    });
    const { h } = setup({ dots: slow });
    const first = h['agents:send'](['dots'], '첫 번째', false);
    expect(h['agents:status']()[1]?.running).toBe(true);
    const second = await h['agents:send'](['dots', 'duet'], '두 번째', false);
    expect(second[0]?.result).toEqual({ ok: false, reason: 'busy' });
    expect(second[1]?.result.ok).toBe(true);
    h['agents:cancel'](['duet']);
    expect(h['agents:status']()[1]?.running).toBe(true);
    h['agents:cancel'](['dots']);
    expect((await first)[0]?.result).toEqual({ ok: false, reason: 'cancelled' });
    expect(h['agents:status']()[1]?.running).toBe(false);
  });

  it('shows an answer while it is being written, and drops it when done', async () => {
    let finish!: () => void;
    const slow = new FakeAdapter('dots');
    slow.send = (_t, o) => { o!.onPartial!('지금까지'); return new Promise((r) => { finish = () => r({ ok: true, mode: 'answer', answer, remoteId: null }); }); };
    const { h } = setup({ dots: slow });
    const sent = h['agents:send'](['dots'], '해줘', false);
    expect(h['agents:partial']()).toEqual([{ agent: 'dots', kind: 'chat', entryId: h['history:recent'](0)!.entries[0]!.id, text: '지금까지' }]);
    finish();
    await sent;
    expect(h['agents:partial']()).toEqual([]);
  });

  it('releases the lock when the send throws', async () => {
    const bad = new FakeAdapter('dots');
    bad.send = async () => { throw new Error('boom'); };
    const { h } = setup({ dots: bad });
    await h['agents:send'](['dots'], '해줘', false);
    expect((await h['agents:send'](['dots'], '해줘', false))[0]?.result).toMatchObject({ reason: 'error', detail: 'boom' });
  });
});

describe('ipc instructions', () => {
  it('persists valid instructions and rejects malformed or oversized ones', () => {
    const { h, deps } = setup();
    const next = { ...DEFAULT_INSTRUCTIONS, muse: { on: false, text: '바뀜' } };
    h['instructions:set'](next);
    expect(deps.instructions.load()).toEqual(next);
    expect(() => h['instructions:set']({ common: 'x' } as never)).toThrow();
    expect(() => h['instructions:set']({ ...DEFAULT_INSTRUCTIONS, common: { on: true, text: 'x'.repeat(20_001) } })).toThrow();
  });
});

describe('ipc history', () => {
  it('sends the list only when something changed, and rejects bad queries', async () => {
    const { h } = setup();
    const { version } = h['history:recent'](0)!;
    expect(h['history:recent'](version)).toBeNull();
    await h['agents:send'](['dots'], '해줘', false);
    expect(h['history:recent'](version)?.entries[0]).toMatchObject({ prompt: '해줘', answer: '답변' });
    expect(h['history:search']({ agent: 'dots', kind: null, text: '답', limit: 5 }).total).toBe(1);
    expect(() => h['history:search']({ agent: 'x' as AgentId, kind: null, text: '', limit: 5 })).toThrow();
    expect(() => h['history:search']({ agent: null, kind: null, text: 3 as never, limit: 5 })).toThrow();
  });
  it('fetches the answer of a handed-over request in the background', async () => {
    const slow = new FakeAdapter('pickle');
    slow.send = async () => ({ ok: true, mode: 'pending', remoteId: 'p1' });
    const replies: LoadResult[] = [{ ok: false, reason: 'pending' }, { ok: false, reason: 'network' }, { ok: true, answer }];
    slow.load = async () => replies.shift()!;
    const { h } = setup({ pickle: slow });
    const id = (await h['agents:send'](['pickle'], '해줘', false))[0]!.entryId!;
    for (const state of ['waiting', 'waiting', 'done']) { await h['history:check'](); expect(h['history:get'](id)?.state).toBe(state); }
    slow.load = async () => ({ ok: false, reason: 'gone' });
    const lost = (await h['agents:send'](['pickle'], '둘', false))[0]!.entryId!;
    await h['history:check']();
    expect(h['history:get'](lost)?.error).toContain('원본 대화가 삭제되어');
  });
  it('keeps the same requests as Pickle: progress, answers and what was asked in Pickle itself', async () => {
    const pickle = new FakeAdapter('pickle');
    let n = 0;
    pickle.send = async () => ({ ok: true, mode: 'pending', remoteId: `r${++n}` });
    const { h, deps } = setup({ pickle });
    const a = (await h['agents:send'](['pickle'], '하나', false))[0]!.entryId!;
    const b = (await h['agents:send'](['pickle'], '둘', false))[0]!.entryId!;
    const asked: string[][] = [];
    const records = [{ id: 'p-1', at: '2026-12-21T09:00:00.000Z', task: '식당 예약해줘', answer: '7시로 예약했습니다' }];
    deps.syncPickle = async (ids) => { asked.push([...ids].sort()); return { results: new Map<string, LoadResult>([['r1', { ok: false, reason: 'pending', started: true }], ['r2', { ok: true, answer }]]), records }; };
    await h.watch();
    expect(asked).toEqual([['r1', 'r2']]); // 여러 건도 한 번에 묻는다
    expect(pickle.loaded).toEqual([]);
    expect(h['history:get'](a)).toMatchObject({ state: 'waiting', started: true });
    expect(h['history:get'](b)).toMatchObject({ state: 'done', answer: '답변' });
    const mine = () => h['history:recent'](0)!.entries.filter((e) => e.prompt === '식당 예약해줘');
    expect(mine()).toMatchObject([{ agent: 'pickle', state: 'done', answer: '7시로 예약했습니다', at: '2026-12-21T09:00:00.000Z' }]);
    await h['history:check']();
    expect(mine()).toHaveLength(1);
    h['history:remove'](mine()[0]!.id);
    await h['history:check']();
    expect(mine()).toEqual([]); // 여기서 지운 기록은 다시 들어오지 않는다
    deps.syncPickle = async () => { throw new Error('offline'); };
    await h['history:check']();
    expect(h['history:get'](a)?.state).toBe('waiting');
  });
  it('asks often only while a recent request is waiting', async () => {
    const pickle = new FakeAdapter('pickle');
    pickle.send = async () => ({ ok: true, mode: 'pending', remoteId: 'r1' });
    const { h, deps } = setup({ pickle });
    let calls = 0;
    deps.syncPickle = async () => { calls++; return { results: new Map<string, LoadResult>([['r1', { ok: false, reason: 'pending' }]]), records: [] }; };
    await h.watch();
    expect(calls).toBe(0);
    await h['agents:send'](['pickle'], '하나', false);
    await h.watch();
    expect(calls).toBe(1);
    deps.now = () => '2026-12-21T11:00:00.000Z';
    await h.watch();
    expect(calls).toBe(1);
  });
  it('does not continue a deleted conversation', async () => {
    const { h, adapters } = setup();
    const id = (await h['agents:send'](['dots'], '하나', true))[0]!.entryId!;
    h['history:remove'](id);
    await h['agents:send'](['dots'], '둘', true);
    h['history:clear']();
    await h['agents:send'](['dots'], '셋', true);
    expect((adapters.dots as FakeAdapter).opts.map((o) => o.continueFrom)).toEqual([undefined, undefined, undefined]);
  });
  it('brings in answers from the version that did not store them, once', async () => {
    const { h, deps } = setup();
    deps.conversations.add({ agent: 'dots', title: '예전 명령', remoteId: 'old', at: '2026-12-20T00:00:00.000Z' });
    await h.tick();
    await h.tick();
    expect(h['history:recent'](0)!.entries).toMatchObject([{ prompt: '예전 명령', answer: '답변', state: 'done' }]);
  });
});

describe('ipc report', () => {
  const local = (hour: number) => new Date(2026, 11, 21, hour).toISOString();
  it('writes the report from the stored records, without joining the running conversation', async () => {
    const { h, adapters } = setup();
    await h['agents:send'](['dots'], '릴스 기획', true);
    h['todos:add']('장보기', false);
    let got = '';
    (adapters.duet as FakeAdapter).send = async (t, o) => { got = t; expect(o).toMatchObject({ aside: true }); return { ok: true, mode: 'answer', answer, remoteId: 'rep' }; };
    expect((await h['report:run']('duet')).result.ok).toBe(true);
    expect(got).toMatch(/명령: 릴스 기획\n결과: 답변[\s\S]*- 장보기/);
    expect(h['history:search']({ agent: null, kind: 'report', text: '', limit: 5 }).entries[0]).toMatchObject({ prompt: '일일 리포트', agent: 'duet' });
    expect(() => h['report:set']({ on: true, time: 'x', agent: 'dots' })).toThrow();
  });
  it('runs by itself at the chosen time, once, and waits until the agent is connected', async () => {
    const { h, deps, adapters } = setup({ dots: webAdapter });
    let hour = 9;
    deps.now = () => local(hour);
    h['report:set']({ on: true, time: '18:00', agent: 'dots' });
    await h.tick();
    hour = 18;
    await h.tick();
    expect(h['history:recent'](0)!.entries).toEqual([]);
    adapters.dots = new FakeAdapter('dots');
    await h.tick();
    await h.tick();
    expect(h['history:recent'](0)!.entries).toHaveLength(1);
  });
});

describe('ipc todos', () => {
  it('adds, looks up, completes and removes', async () => {
    const { h } = setup();
    const t = h['todos:add']('장비 조사', true);
    expect((await h['todos:lookup'](t.id))?.links?.[0]?.title).toBe('결과: 장비 조사');
    h['todos:set-done'](t.id, true);
    expect(h['todos:list']()[0]?.done).toBe(true);
    h['todos:remove'](t.id);
    expect(h['todos:list']()).toEqual([]);
  });
  it('never looks up a todo that is not marked as research', async () => {
    const { h, deps } = setup();
    let calls = 0;
    deps.lookup = async () => { calls++; return []; };
    const t = h['todos:add']('비밀 약속', false);
    expect(await h['todos:lookup'](t.id)).toMatchObject({ links: null });
    expect(calls).toBe(0);
  });
  it('rejects malformed input', async () => {
    const { h } = setup();
    expect(() => h['todos:add'](3 as never, true)).toThrow();
    expect(() => h['todos:set-done']('x', 'yes' as never)).toThrow();
    await expect(h['todos:ask']('x', 'hacker' as AgentId)).rejects.toThrow();
  });
  it('asks an agent and links the stored answer, until that record is removed', async () => {
    const { h, adapters } = setup();
    const t = h['todos:add']('장비 조사', true);
    expect((await h['todos:ask'](t.id, 'duet')).result.ok).toBe(true);
    expect((adapters.duet as FakeAdapter).opts[0]).toMatchObject({ webSearch: true });
    const e = h['history:recent'](0)!.entries[0]!;
    expect(e).toMatchObject({ prompt: '장비 조사', kind: 'todo', state: 'done' });
    expect(h['todos:list']()[0]?.conversationId).toBe(e.id);
    h['history:remove'](e.id);
    expect(h['todos:list']()[0]?.conversationId).toBeNull();
  });
  it('reports the failure when the agent could not be asked', async () => {
    const bad = new FakeAdapter('duet');
    bad.send = async () => ({ ok: false, reason: 'no-credit' });
    const { h } = setup({ duet: bad });
    const t = h['todos:add']('장비 조사', true);
    expect((await h['todos:ask'](t.id, 'duet')).result).toEqual({ ok: false, reason: 'no-credit' });
    expect(h['todos:list']()[0]?.conversationId).toBeNull();
  });
});

describe('ipc memory', () => {
  it('shares saved memories with every agent and rejects bad input', async () => {
    const { h, adapters } = setup();
    const m = h['memory:add']('여행 릴스를 만든다', 'dots');
    const texts: string[] = [];
    (adapters.duet as FakeAdapter).send = async (t) => { texts.push(t); return { ok: true, mode: 'answer', answer, remoteId: null }; };
    await h['agents:send'](['duet'], '해줘', false);
    expect(texts[0]).toMatch(/- 여행 릴스를 만든다[\s\S]*해줘$/);
    h['memory:remove'](m.id);
    expect(h['memory:list']()).toEqual([]);
    expect(() => h['memory:add']('x', 'hacker' as AgentId)).toThrow();
    expect(() => h['memory:add']('x'.repeat(301), null)).toThrow();
  });
  it('continues the latest conversation of each agent only when asked', async () => {
    const { h, adapters } = setup();
    await h['agents:send'](['dots'], '하나', true);
    await h['agents:send'](['dots'], '둘', true);
    await h['agents:send'](['dots'], '셋', false);
    expect((adapters.dots as FakeAdapter).opts.map((o) => o.continueFrom)).toEqual([undefined, 'resp_dots', undefined]);
  });
});
