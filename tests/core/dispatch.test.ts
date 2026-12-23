import type { AgentAdapter, LoadResult, SendResult } from '../../src/core/adapters/adapter';
import { composeParts, flatten } from '../../src/core/compose';
import { ConversationIndex } from '../../src/core/conversation-index';
import { dispatch, type DispatchDeps } from '../../src/core/dispatch';
import { HistoryStore } from '../../src/core/history-store';
import { DEFAULT_INSTRUCTIONS } from '../../src/core/instructions-store';
import type { AgentId } from '../../src/core/types';
import { tempFile } from './helpers';

class FakeAdapter implements AgentAdapter {
  readonly mode = 'api';
  received: string[] = [];
  constructor(private result: SendResult | Error) {}
  async load(): Promise<LoadResult> { return { ok: false, reason: 'gone' }; }
  async send(text: string): Promise<SendResult> {
    this.received.push(text);
    if (this.result instanceof Error) throw this.result;
    return this.result;
  }
}
const ok = (id: AgentId): SendResult => ({ ok: true, mode: 'answer', answer: { text: `${id} 답변`, truncated: false }, remoteId: `resp_${id}` });

function deps(over: Partial<Record<AgentId, SendResult | Error>> = {}) {
  const make = (id: AgentId) => new FakeAdapter(over[id] ?? ok(id));
  const adapters = { pickle: make('pickle'), dots: make('dots'), muse: make('muse'), duet: make('duet'), gemini: make('gemini') };
  const conversations = new ConversationIndex(tempFile('conversations.json'));
  const history = new HistoryStore(tempFile('history'));
  const d: DispatchDeps = { adapterFor: (id) => adapters[id], instructions: () => DEFAULT_INSTRUCTIONS, conversations, history, now: () => '2026-12-21T10:00:00.000Z', memories: () => ['기억 하나'] };
  return { d, adapters, conversations, history };
}

describe('dispatch', () => {
  it('calls no adapter for a blank command', async () => {
    const { d, adapters } = deps();
    expect(await dispatch(d, ['pickle', 'dots'], '   ')).toEqual([]);
    expect(adapters.pickle.received).toEqual([]);
  });

  it('sends the trimmed, flattened prompt once to each target only', async () => {
    const { d, adapters } = deps();
    expect(await dispatch(d, ['dots', 'dots'], ' 일정 정리해줘\n')).toHaveLength(1);
    expect(adapters.dots.received).toEqual([flatten(composeParts(DEFAULT_INSTRUCTIONS, 'dots', '일정 정리해줘', ['기억 하나']))]);
    expect(adapters.pickle.received).toEqual([]);
  });

  it('keeps going when agents fail or throw, and stores every command and answer', async () => {
    const { d, conversations, history } = deps({
      pickle: { ok: true, mode: 'web', text: 't' },
      muse: new Error('boom'),
      duet: { ok: true, mode: 'answer', answer: { text: 'a', truncated: false }, remoteId: null },
    });
    const out = await dispatch(d, ['pickle', 'dots', 'muse', 'duet'], '해줘');
    expect(out.map((o) => o.result.ok)).toEqual([true, true, false, true]);
    expect(out[2]?.result).toEqual({ ok: false, reason: 'error', detail: 'boom' });
    expect(conversations.list().map((r) => r.agent)).toEqual(['dots']);
    expect(out.map((o) => history.get(o.entryId!)?.state)).toEqual(['failed', 'done', 'failed', 'done']);
    expect(history.get(out[1]!.entryId!)).toMatchObject({ prompt: '해줘', answer: 'dots 답변' });
  });

  it('titles the conversation with the first 22 characters', async () => {
    const { d, conversations } = deps();
    const cmd = '  오늘 릴스 1편 제작하고, 일정 정리랑 연락까지 처리해줘  ';
    await dispatch(d, ['dots'], cmd);
    const ref = conversations.list()[0]!;
    expect(ref).toMatchObject({ title: cmd.trim().slice(0, 22), agent: 'dots', remoteId: 'resp_dots' });
  });

  it('does not continue from side questions such as reports', async () => {
    const { d, conversations, history } = deps();
    await dispatch(d, ['dots'], '아주 긴 명령', { kind: 'report', title: '일일 리포트', aside: true });
    expect(conversations.list()).toEqual([]);
    expect(history.list()[0]).toMatchObject({ kind: 'report', prompt: '일일 리포트' });
  });

  it('returns the answers even when saving fails, and says they were not saved', async () => {
    const { d, conversations, history } = deps();
    history.finish = () => { throw new Error('ENOSPC'); };
    conversations.add = () => { throw new Error('EPERM'); };
    expect(await dispatch(d, ['dots'], '해줘')).toEqual([{ agent: 'dots', result: ok('dots'), entryId: null }]);
  });
});
