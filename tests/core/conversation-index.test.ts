import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ConversationIndex } from '../../src/core/conversation-index';
import { GONE_MESSAGE } from '../../src/core/messages';
import { tempFile } from './helpers';

const base = { agent: 'dots' as const, title: '일정 정리', remoteId: 'https://example.test/c/1' };

describe('ConversationIndex', () => {
  it('assigns an id and lists newest first', () => {
    const idx = new ConversationIndex(tempFile('conversations.json'));
    const a = idx.add({ ...base, at: '2026-12-20T09:00:00.000Z' });
    const b = idx.add({ ...base, remoteId: 'https://example.test/c/2', at: '2026-12-21T09:00:00.000Z' });
    expect(a.id).toBeTruthy();
    expect(a.id).not.toBe(b.id);
    expect(idx.list().map((r) => r.id)).toEqual([b.id, a.id]);
  });

  it('updates instead of duplicating the same agent and url', () => {
    const idx = new ConversationIndex(tempFile('conversations.json'));
    const first = idx.add({ ...base, at: '2026-12-20T09:00:00.000Z' });
    const again = idx.add({ ...base, title: '바뀐 제목', at: '2026-12-21T09:00:00.000Z' });
    expect(idx.list()).toHaveLength(1);
    expect(again.id).toBe(first.id);
    expect(idx.list()[0]?.at).toBe('2026-12-21T09:00:00.000Z');
  });

  it('treats the same url on another agent as a separate entry', () => {
    const idx = new ConversationIndex(tempFile('conversations.json'));
    idx.add({ ...base, at: '2026-12-20T09:00:00.000Z' });
    idx.add({ ...base, agent: 'duet', at: '2026-12-20T09:00:00.000Z' });
    expect(idx.list()).toHaveLength(2);
  });

  it('removes and persists the removal', () => {
    const file = tempFile('conversations.json');
    const idx = new ConversationIndex(file);
    const a = idx.add({ ...base, at: '2026-12-20T09:00:00.000Z' });
    idx.remove(a.id);
    expect(new ConversationIndex(file).list()).toEqual([]);
  });

  it('stores only shortcut fields, never message content', () => {
    const file = tempFile('conversations.json');
    new ConversationIndex(file).add({ ...base, at: '2026-12-20T09:00:00.000Z' });
    const saved = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>[];
    expect(Object.keys(saved[0] ?? {}).sort()).toEqual(['agent', 'at', 'id', 'remoteId', 'title']);
  });

  it('recovers from a corrupt file with an empty list', () => {
    const file = tempFile('conversations.json');
    writeFileSync(file, 'not json');
    expect(new ConversationIndex(file).list()).toEqual([]);
  });

  it('drops malformed rows when loading', () => {
    const file = tempFile('conversations.json');
    writeFileSync(file, JSON.stringify([{ id: 'x', agent: 'nope', title: 't', remoteId: 'u', at: 'a' }, { foo: 1 }]));
    expect(new ConversationIndex(file).list()).toEqual([]);
  });

  it('exposes the exact deleted-conversation notice', () => {
    expect(GONE_MESSAGE).toBe('원본 대화가 삭제되어 불러올 수 없습니다');
  });
});

describe('ConversationIndex I/O errors', () => {
  it('starts empty when the path cannot be read', () => {
    const dir = tempFile('as-dir');
    mkdirSync(dir);
    expect(() => new ConversationIndex(dir)).not.toThrow();
    expect(new ConversationIndex(dir).list()).toEqual([]);
  });
});
