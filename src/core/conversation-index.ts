import { randomUUID } from 'node:crypto';
import { readJsonFile, writeJsonFile } from './json-file';
import { AGENT_IDS, type AgentId } from './types';

/** 이어서 물을 수 있도록 남기는 서비스 쪽 대화 번호. 내용은 history-store에 있다. */
export interface ConversationRef {
  id: string;
  agent: AgentId;
  title: string;
  /** 서비스에 저장된 답변의 ID */
  remoteId: string;
  /** ISO 시각 */
  at: string;
}

function isRef(v: unknown): v is ConversationRef {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.id === 'string' && typeof r.title === 'string' && typeof r.remoteId === 'string' &&
    typeof r.at === 'string' && AGENT_IDS.includes(r.agent as AgentId)
  );
}

export class ConversationIndex {
  private refs: ConversationRef[];

  constructor(private readonly filePath: string) {
    const data = readJsonFile(filePath);
    this.refs = Array.isArray(data)
      ? data.filter(isRef).map(({ id, agent, title, remoteId, at }) => ({ id, agent, title, remoteId, at }))
      : [];
  }

  list(): ConversationRef[] {
    return [...this.refs].sort((a, b) => b.at.localeCompare(a.at));
  }

  add(ref: Omit<ConversationRef, 'id'>): ConversationRef {
    const existing = this.refs.find((r) => r.agent === ref.agent && r.remoteId === ref.remoteId);
    if (existing) {
      existing.at = ref.at;
      this.persist();
      return { ...existing };
    }
    const created: ConversationRef = { id: randomUUID(), agent: ref.agent, title: ref.title, remoteId: ref.remoteId, at: ref.at };
    this.refs.push(created);
    this.persist();
    return { ...created };
  }

  remove(id: string): void {
    this.refs = this.refs.filter((r) => r.id !== id);
    this.persist();
  }

  private persist(): void {
    writeJsonFile(this.filePath, this.refs);
  }
}
