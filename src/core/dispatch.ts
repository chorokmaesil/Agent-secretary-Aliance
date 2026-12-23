import { toFailure, type AgentAdapter, type SendOptions, type SendResult } from './adapters/adapter';
import type { EntryKind } from './history';
import type { HistoryStore } from './history-store';
import { composeParts, flatten, isBlankCommand } from './compose';
import type { ConversationIndex } from './conversation-index';
import type { AgentId, InstructionSet } from './types';

export interface DispatchDeps {
  adapterFor: (id: AgentId) => AgentAdapter;
  instructions: () => InstructionSet;
  /** 이어서 물을 대화 번호 */
  conversations: ConversationIndex;
  /** 명령과 답변을 이 PC에 남긴다 */
  history: HistoryStore;
  now: () => string;
  /** 모든 에이전트에게 알려 줄 장기 기억 */
  memories: () => string[];
}

export interface DispatchOutcome {
  agent: AgentId;
  result: SendResult;
  /** 이 PC에 저장한 기록의 번호. 보내지 않았거나 저장하지 못했으면 null */
  entryId: string | null;
}

const TITLE_LENGTH = 22;
/** 글자 단위(이모지 포함)로 앞부분을 자른다. */
function titleOf(cmd: string): string {
  return Array.from(cmd).slice(0, TITLE_LENGTH).join('');
}

export interface DispatchOptions extends Omit<SendOptions, 'onPartial'> {
  /** 답변을 쓰는 동안 지금까지 쓴 글 */
  onPartial?: (agent: AgentId, entryId: string | null, text: string) => void;
  kind?: EntryKind;
  /** 기록에 명령 대신 남길 말. 앱이 만든 긴 명령을 보낼 때 쓴다 */
  title?: string;
  /** 에이전트마다 가장 최근 대화에 이어서 보낸다 */
  resume?: boolean;
}

/**
 * 선택한 에이전트들에게 지침을 붙인 명령을 동시에 보낸다.
 * 하나가 실패해도 나머지는 계속한다. 명령과 답변은 이 PC에 저장하며, 저장에 실패해도 답변은 보여 준다.
 */
export async function dispatch(deps: DispatchDeps, targets: AgentId[], command: string, opts: DispatchOptions = {}): Promise<DispatchOutcome[]> {
  if (isBlankCommand(command)) return [];
  const cmd = command.trim();
  const instructions = deps.instructions();
  const memories = deps.memories();
  const { title, resume, kind = 'chat', onPartial, ...send } = opts;

  return Promise.all(
    [...new Set(targets)].map(async (agent): Promise<DispatchOutcome> => {
      let result: SendResult;
      let entryId: string | null = null;
      try { entryId = deps.history.start({ agent, kind, prompt: title ?? cmd, at: deps.now() }).id; } catch { /* 아래에서 null로 알린다 */ }
      try {
        result = await deps.adapterFor(agent).send(flatten(composeParts(instructions, agent, cmd, memories)), {
          ...send, resume, onPartial: onPartial && ((text) => onPartial(agent, entryId, text)), continueFrom: resume ? deps.conversations.list().find((r) => r.agent === agent)?.remoteId : undefined,
        });
      } catch (e) {
        result = toFailure(e);
      }
      if (entryId) try { deps.history.finish(entryId, result, deps.now()); } catch { entryId = null; }
      if (!send.aside && result.ok && result.mode !== 'web' && result.remoteId) {
        try {
          deps.conversations.add({ agent, title: titleOf(cmd), remoteId: result.remoteId, at: deps.now() });
        } catch {
          // 대화 번호 저장 실패(파일 잠김 등)는 답변을 보여 주는 것을 막지 않는다
        }
      }
      return { agent, result, entryId };
    }),
  );
}
