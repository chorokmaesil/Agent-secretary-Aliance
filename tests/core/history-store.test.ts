import { mkdirSync, readdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { HistoryStore } from '../../src/core/history-store';
import { tempFile } from './helpers';

const AT = '2026-12-21T10:00:00.000Z';
const NEXT = '2026-12-22T10:00:00.000Z';
const make = () => { const dir = join(dirname(tempFile('x')), 'history'); return { dir, h: new HistoryStore(dir) }; };
const start = (h: HistoryStore, prompt = '명령', at = AT) => h.start({ agent: 'dots', kind: 'chat', prompt, at });
const done = { ok: true, mode: 'answer', answer: { text: '긴 답변 🎬\n둘째 줄', truncated: false }, remoteId: 'r1' } as const;

describe('HistoryStore', () => {
  it('keeps the whole command and answer after a restart, one file per day', () => {
    const { dir, h } = make();
    h.finish(start(h).id, done, AT);
    start(h, '내일 명령', NEXT);
    expect(readdirSync(dir).sort()).toEqual(['2026-12-21.json', '2026-12-22.json']);
    const again = new HistoryStore(dir).list();
    expect(again.map((e) => e.prompt)).toEqual(['내일 명령', '명령']);
    expect(again[1]).toMatchObject({ state: 'done', answer: done.answer.text, remoteId: 'r1', endedAt: AT });
  });

  it('saves the command before the answer, and says so when the app closed in between', () => {
    const { dir, h } = make();
    start(h);
    expect(new HistoryStore(dir).list()[0]).toMatchObject({ prompt: '명령', state: 'failed', error: '답변을 받기 전에 앱이 종료되었습니다' });
  });

  it('records failures, unsent commands and waiting requests', () => {
    const { h } = make();
    const [a, b, c] = [start(h), start(h), start(h)];
    h.finish(a.id, { ok: false, reason: 'plan-limit' }, AT);
    h.finish(b.id, { ok: true, mode: 'web', text: 't' }, AT);
    h.finish(c.id, { ok: true, mode: 'pending', remoteId: 'p1' }, AT);
    expect(h.get(a.id)?.error).toMatch(/사용량/);
    expect(h.get(b.id)?.error).toMatch(/보내지 않았습니다/);
    expect(h.get(c.id)).toMatchObject({ state: 'waiting', remoteId: 'p1', endedAt: null });
  });

  it('searches, deletes from disk, and changes its version', () => {
    const { dir, h } = make();
    const a = start(h, '여행 릴스');
    h.finish(a.id, done, AT);
    start(h, '회의', NEXT);
    const q = { agent: null, kind: null, text: '', limit: 10 };
    expect(h.search({ ...q, limit: 1 })).toMatchObject({ total: 2, entries: [{ prompt: '회의' }] });
    expect(h.search({ ...q, text: '둘째 줄' }).entries.map((e) => e.id)).toEqual([a.id]);
    expect(h.search({ ...q, agent: 'duet' }).total).toBe(0);
    const before = h.version;
    h.remove(a.id);
    expect(h.version).toBeGreaterThan(before);
    expect(readdirSync(dir)).toEqual(['2026-12-22.json']);
    h.clear();
    expect(readdirSync(dir)).toEqual([]);
  });

  it('still shows an answer that could not be written, and writes it with the next save', () => {
    const { dir, h } = make();
    const a = start(h);
    mkdirSync(join(dir, '2026-12-21.json.tmp')); // 임시 파일을 만들 수 없게 막는다
    expect(() => h.finish(a.id, done, AT)).toThrow();
    expect(h.get(a.id)?.state).toBe('done');
    rmdirSync(join(dir, '2026-12-21.json.tmp'));
    start(h, '다음');
    expect(new HistoryStore(dir).get(a.id)?.answer).toBe(done.answer.text);
  });

  it('keeps a broken day aside and still opens the others', () => {
    const { dir, h } = make();
    start(h, '멀쩡한 날', NEXT);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, '2026-12-21.json'), '{깨짐');
    const again = new HistoryStore(dir);
    expect(again.list()).toHaveLength(1);
    expect(readFileSync(join(dir, '2026-12-21.json.bak'), 'utf8')).toBe('{깨짐');
  });
});
