import type { AgentId } from './types';

// 화면에서도 쓰는 타입. Node 모듈을 import하지 않는다.
export type EntryKind = 'chat' | 'todo' | 'report';
/** running: 답변 만드는 중. waiting: 맡겼고 답은 나중에 온다(Pickle) */
export type EntryState = 'running' | 'waiting' | 'done' | 'failed';

/** 명령 하나와 그 답변. 이 PC에만 저장한다. */
export interface Entry {
  id: string;
  agent: AgentId;
  kind: EntryKind;
  prompt: string;
  /** 보낸 시각(ISO) */
  at: string;
  state: EntryState;
  answer: string | null;
  truncated: boolean;
  /** 실패한 이유. 화면에 그대로 보인다 */
  error: string | null;
  /** 답변이 오거나 실패한 시각 */
  endedAt: string | null;
  /** 서비스 쪽 대화 번호 */
  remoteId: string | null;
  /** waiting일 때, 에이전트가 일을 가져갔는지 */
  started?: boolean;
}

export interface HistoryQuery { agent: AgentId | null; kind: EntryKind | null; text: string; limit: number }
