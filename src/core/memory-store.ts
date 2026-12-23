import { randomUUID } from 'node:crypto';
import { readJsonFile, writeJsonFile } from './json-file';
import { MAX_MEMORIES, MAX_MEMORY_LENGTH, type Memory } from './memory';
import { AGENT_IDS, type AgentId } from './types';

function parse(v: unknown): Memory | null {
  const m = v as Record<string, unknown> | null;
  if (typeof m !== 'object' || m === null || typeof m.id !== 'string' || typeof m.text !== 'string' || typeof m.at !== 'string') return null;
  return { id: m.id, text: m.text.slice(0, MAX_MEMORY_LENGTH), at: m.at, from: AGENT_IDS.includes(m.from as AgentId) ? (m.from as AgentId) : null };
}

export class MemoryStore {
  private items: Memory[];

  constructor(private readonly filePath: string) {
    const data = readJsonFile(filePath);
    this.items = Array.isArray(data) ? data.map(parse).filter((m): m is Memory => m !== null).slice(0, MAX_MEMORIES) : [];
  }

  /** 적은 순서 */
  list(): Memory[] { return [...this.items]; }

  add(text: string, from: AgentId | null, at: string): Memory {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean || clean.length > MAX_MEMORY_LENGTH) throw new Error('invalid memory');
    const same = this.items.find((m) => m.text === clean);
    if (same) return same;
    if (this.items.length >= MAX_MEMORIES) throw new Error('too many memories');
    const memory: Memory = { id: randomUUID(), text: clean, at, from };
    this.commit([...this.items, memory]);
    return memory;
  }

  remove(id: string): void { this.commit(this.items.filter((m) => m.id !== id)); }

  private commit(next: Memory[]): void {
    writeJsonFile(this.filePath, next);
    this.items = next;
  }
}
