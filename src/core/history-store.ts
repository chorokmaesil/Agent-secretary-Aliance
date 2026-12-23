import { randomUUID } from 'node:crypto';
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { SendResult } from './adapters/adapter';
import type { Entry, EntryKind, HistoryQuery } from './history';
import { readJsonFile, writeJsonFile } from './json-file';
import { failureText, INTERRUPTED_MESSAGE, NOT_SENT_MESSAGE } from './messages';
import { AGENT_IDS, type AgentId } from './types';

const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);

function parse(v: unknown): Entry | null {
  const e = v as Record<string, unknown> | null;
  if (typeof e !== 'object' || e === null || typeof e.id !== 'string' || typeof e.prompt !== 'string' || typeof e.at !== 'string' || !AGENT_IDS.includes(e.agent as AgentId)) return null;
  const base = {
    id: e.id, agent: e.agent as AgentId, prompt: e.prompt, at: e.at, answer: text(e.answer), truncated: e.truncated === true,
    kind: e.kind === 'todo' || e.kind === 'report' ? e.kind : 'chat', remoteId: text(e.remoteId), endedAt: text(e.endedAt),
  } as const;
  if (e.state === 'done' && base.answer !== null) return { ...base, state: 'done', error: null };
  if (e.state === 'waiting' && base.remoteId) return { ...base, state: 'waiting', error: null, started: e.started === true };
  // 답변을 받는 도중에 앱이 꺼졌다
  if (e.state === 'running') return { ...base, state: 'failed', error: INTERRUPTED_MESSAGE, endedAt: e.at };
  return { ...base, state: 'failed', error: text(e.error) ?? INTERRUPTED_MESSAGE };
}

/** 명령과 답변 기록. 하루에 파일 하나씩 두어, 기록이 쌓여도 오늘 파일만 다시 쓴다. */
export class HistoryStore {
  private readonly days = new Map<string, Entry[]>();
  /** 바뀔 때마다 늘어난다. 화면이 새로 읽을지 판단하는 데 쓴다. */
  version = 1;

  constructor(private readonly dir: string) {
    let files: string[] = [];
    try { files = readdirSync(dir); } catch { /* 아직 기록이 없다 */ }
    for (const f of files) {
      if (!/^\d{4}-\d{2}-\d{2}\.json$/.test(f)) continue;
      const data = readJsonFile(join(dir, f));
      if (Array.isArray(data)) this.days.set(f.slice(0, 10), data.map(parse).filter((e): e is Entry => e !== null));
    }
  }

  /** 최근 것부터 */
  list(): Entry[] {
    return [...this.days.values()].flat().sort((a, b) => b.at.localeCompare(a.at));
  }

  get(id: string): Entry | null {
    for (const day of this.days.values()) { const e = day.find((x) => x.id === id); if (e) return e; }
    return null;
  }

  search({ agent, kind, text: words, limit }: HistoryQuery): { entries: Entry[]; total: number } {
    const needle = words.trim().toLowerCase();
    const found = this.list().filter((e) => (!agent || e.agent === agent) && (!kind || e.kind === kind)
      && (!needle || `${e.prompt}\n${e.answer ?? ''}`.toLowerCase().includes(needle)));
    return { entries: found.slice(0, limit), total: found.length };
  }

  /** 보내기 전에 명령부터 저장한다. 도중에 앱이 꺼져도 무엇을 보냈는지 남는다. */
  start(e: { agent: AgentId; kind: EntryKind; prompt: string; at: string }): Entry {
    const entry: Entry = { ...e, id: randomUUID(), state: 'running', answer: null, truncated: false, error: null, endedAt: null, remoteId: null };
    const day = e.at.slice(0, 10);
    this.commit(day, [...(this.days.get(day) ?? []), entry]);
    return entry;
  }

  finish(id: string, result: SendResult, at: string): void {
    if (!result.ok) return this.patch(id, { state: 'failed', error: failureText(result), endedAt: at });
    if (result.mode === 'web') return this.patch(id, { state: 'failed', error: NOT_SENT_MESSAGE, endedAt: at });
    if (result.mode === 'pending') return this.patch(id, { state: 'waiting', remoteId: result.remoteId });
    this.patch(id, { state: 'done', answer: result.answer.text, truncated: result.answer.truncated, remoteId: result.remoteId, endedAt: at });
  }

  /** 맡긴 일을 에이전트가 가져갔다 */
  markStarted(id: string): void { if (!this.get(id)?.started) this.patch(id, { started: true }); }

  /** 기다리던 답을 받을 수 없게 됐다 */
  fail(id: string, error: string, at: string): void { this.patch(id, { state: 'failed', error, endedAt: at }); }

  remove(id: string): void {
    const day = this.get(id)?.at.slice(0, 10);
    if (day) this.commit(day, this.days.get(day)!.filter((e) => e.id !== id));
  }

  clear(): void { for (const day of [...this.days.keys()]) this.commit(day, []); }

  private patch(id: string, change: Partial<Entry>): void {
    const day = this.get(id)?.at.slice(0, 10);
    if (!day) return;
    const next = this.days.get(day)!.map((e) => (e.id === id ? { ...e, ...change } : e));
    try {
      this.commit(day, next);
    } catch (e) {
      // 받은 답변은 화면에라도 보여 준다. 다음에 저장할 때 파일에도 함께 들어간다.
      this.keep(day, next);
      throw e;
    }
  }

  /** 파일 저장에 성공했을 때만 메모리에 반영한다. */
  private commit(day: string, next: Entry[]): void {
    const file = join(this.dir, `${day}.json`);
    if (next.length) writeJsonFile(file, next);
    else rmSync(file, { force: true });
    this.keep(day, next);
  }

  private keep(day: string, next: Entry[]): void {
    if (next.length) this.days.set(day, next); else this.days.delete(day);
    this.version++;
  }
}
