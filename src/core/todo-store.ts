import { randomUUID } from 'node:crypto';
import { readJsonFile, writeJsonFile } from './json-file';
import { MAX_TODO_LENGTH, type ResearchLink, type Todo } from './todo';

export { MAX_TODO_LENGTH } from './todo';

const MAX_TODOS = 2000;

function isHttps(url: unknown): url is string {
  try {
    return typeof url === 'string' && new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

function cleanLinks(v: unknown): ResearchLink[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .filter((l): l is ResearchLink => typeof l === 'object' && l !== null && typeof l.title === 'string' && isHttps(l.url))
    .map((l) => ({ title: l.title, url: l.url, note: typeof l.note === 'string' ? l.note : '' }));
}

function parse(v: unknown): Todo | null {
  if (typeof v !== 'object' || v === null) return null;
  const t = v as Record<string, unknown>;
  if (typeof t.id !== 'string' || typeof t.text !== 'string' || typeof t.createdAt !== 'string') return null;
  return {
    id: t.id,
    text: t.text,
    done: t.done === true,
    research: t.research === true,
    createdAt: t.createdAt,
    doneAt: t.done === true && typeof t.doneAt === 'string' ? t.doneAt : null,
    links: cleanLinks(t.links),
    conversationId: typeof t.conversationId === 'string' ? t.conversationId : null,
  };
}

export class TodoStore {
  private items: Todo[];

  constructor(private readonly filePath: string) {
    const data = readJsonFile(filePath);
    this.items = Array.isArray(data) ? data.map(parse).filter((t): t is Todo => t !== null) : [];
  }

  /** 할 일이 먼저, 완료는 뒤로. 각각 최근에 적은 순서. */
  list(): Todo[] {
    return [...this.items].sort((a, b) => Number(a.done) - Number(b.done) || b.createdAt.localeCompare(a.createdAt));
  }

  get(id: string): Todo | null {
    return this.items.find((t) => t.id === id) ?? null;
  }

  add(text: string, research: boolean, at: string): Todo {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > MAX_TODO_LENGTH) throw new Error('invalid todo text');
    if (this.items.length >= MAX_TODOS) throw new Error('too many todos');
    const todo: Todo = { id: randomUUID(), text: trimmed, done: false, research, createdAt: at, doneAt: null, links: null, conversationId: null };
    this.commit([...this.items, todo]);
    return todo;
  }

  setDone(id: string, done: boolean, at: string): Todo | null { return this.patch(id, { done, doneAt: done ? at : null }); }
  setLinks(id: string, links: ResearchLink[]): Todo | null { return this.patch(id, { links: cleanLinks(links) }); }
  setConversation(id: string, conversationId: string): Todo | null { return this.patch(id, { conversationId }); }
  remove(id: string): void { this.commit(this.items.filter((t) => t.id !== id)); }

  private patch(id: string, change: Partial<Todo>): Todo | null {
    if (!this.get(id)) return null;
    this.commit(this.items.map((t) => (t.id === id ? { ...t, ...change } : t)));
    return this.get(id);
  }

  /** 저장에 성공했을 때만 메모리에 반영해서 화면과 파일이 어긋나지 않게 한다. */
  private commit(next: Todo[]): void {
    writeJsonFile(this.filePath, next);
    this.items = next;
  }
}
