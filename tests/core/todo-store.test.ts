import { readFileSync, writeFileSync } from 'node:fs';
import { MAX_TODO_LENGTH, TodoStore } from '../../src/core/todo-store';
import { tempFile } from './helpers';

const AT = '2026-12-22T09:00:00.000Z';

describe('TodoStore', () => {
  it('adds, completes, reopens and persists', () => {
    const file = tempFile('todos.json');
    const s = new TodoStore(file);
    const a = s.add('  장비 가격 조사  ', true, AT);
    expect(a).toMatchObject({ text: '장비 가격 조사', research: true, done: false, links: null, conversationId: null });
    s.setDone(a.id, true, '2026-12-22T09:00:00.000Z');
    expect(new TodoStore(file).list()[0]?.done).toBe(true);
    s.setDone(a.id, false, '2026-12-22T09:00:00.000Z');
    expect(new TodoStore(file).list()[0]?.done).toBe(false);
  });

  it('lists open items first, newest first within each group', () => {
    const s = new TodoStore(tempFile('todos.json'));
    const a = s.add('a', false, '2026-12-20T00:00:00.000Z');
    const b = s.add('b', false, '2026-12-21T00:00:00.000Z');
    const c = s.add('c', false, '2026-12-22T00:00:00.000Z');
    s.setDone(c.id, true, '2026-12-22T09:00:00.000Z');
    expect(s.list().map((t) => t.id)).toEqual([b.id, a.id, c.id]);
  });

  it('rejects blank and over-long text', () => {
    const s = new TodoStore(tempFile('todos.json'));
    expect(() => s.add('   ', false, AT)).toThrow();
    expect(() => s.add('x'.repeat(MAX_TODO_LENGTH + 1), false, AT)).toThrow();
    expect(s.list()).toEqual([]);
  });

  it('stores found links and drops non-https links, on save and on load', () => {
    const file = tempFile('todos.json');
    const s = new TodoStore(file);
    const a = s.add('a', true, AT);
    s.setLinks(a.id, [
      { title: 'ok', url: 'https://ko.wikipedia.org/wiki/A', note: '' },
      { title: 'bad', url: 'javascript:alert(1)', note: '' },
      { title: 'file', url: 'file:///C:/Windows', note: '' },
    ]);
    expect(s.list()[0]?.links?.map((l) => l.title)).toEqual(['ok']);
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    raw[0].links.push({ title: 'x', url: 'javascript:1', note: '' });
    writeFileSync(file, JSON.stringify(raw));
    expect(new TodoStore(file).list()[0]?.links?.map((l) => l.title)).toEqual(['ok']);
  });

  it('removes items, and ignores links for an item that was removed meanwhile', () => {
    const s = new TodoStore(tempFile('todos.json'));
    const a = s.add('a', true, AT);
    s.remove(a.id);
    expect(s.setLinks(a.id, [])).toBeNull();
    expect(s.list()).toEqual([]);
  });

  it('drops malformed rows', () => {
    const file = tempFile('todos.json');
    writeFileSync(file, JSON.stringify([{ id: 1 }, null, 'x']));
    expect(new TodoStore(file).list()).toEqual([]);
  });
});
