import type { AgentId } from './types';

// 화면에서도 쓰는 타입과 함수. Node 모듈을 import하지 않는다.
export const MAX_MEMORY_LENGTH = 300;
export const MAX_MEMORIES = 200;

/** 모든 에이전트가 함께 쓰는 장기 기억 한 줄 */
export interface Memory {
  id: string;
  text: string;
  at: string;
  /** 제안한 에이전트. 이용자가 직접 적었으면 null */
  from: AgentId | null;
}

const ASK = '앞으로도 계속 쓸 만한 이용자의 새 정보(취향, 하는 일, 진행 중인 일)를 이용자의 말에서 알게 되면 답변 맨 끝에 한 줄에 하나씩 "[기억] 내용" 형식으로 적는다. 비밀번호와 결제 정보는 적지 않는다. 새로 알게 된 것이 없으면 이 형식을 쓰지 않는다.';

/** 명령 앞에 붙이는 글. 아는 내용을 알려 주고, 새로 기억할 것을 제안하게 한다. */
export function memoryText(memories: string[]): string {
  const known = memories.length ? `이용자에 대해 기억하고 있는 내용이다. 필요할 때만 참고하고, 지금 명령과 다르면 명령을 따른다.\n${memories.map((m) => `- ${m}`).join('\n')}\n\n` : '';
  return `[장기 기억]\n${known}${ASK}`;
}

const LINE = /^\s*(?:[-*]\s*)?\**\[기억\]\**:?\s*(.*)$/;

/** 답변 끝에 붙은 "[기억] …" 줄을 떼어 낸다. 본문 중간에 있는 것은 답변의 일부로 본다. */
export function splitMemories(answer: string): { text: string; suggestions: string[] } {
  const lines = answer.trimEnd().split(/\r?\n/);
  const suggestions: string[] = [];
  while (lines.length > 0) {
    const last = lines.at(-1)!;
    const m = LINE.exec(last);
    if (m) { if (m[1]!.trim()) suggestions.unshift(m[1]!.trim().slice(0, MAX_MEMORY_LENGTH)); }
    else if (last.trim() || suggestions.length === 0) break;
    lines.pop();
  }
  return suggestions.length ? { text: lines.join('\n').trimEnd(), suggestions: [...new Set(suggestions)].slice(0, 5) } : { text: answer, suggestions: [] };
}
