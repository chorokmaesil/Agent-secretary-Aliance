import { memoryText } from './memory';
import { AGENT_NAMES, type AgentId, type InstructionEntry, type InstructionSet, type PromptPart } from './types';

const PLAIN_ANSWER = '마크다운 기호(#, **, 표, 코드 블록 표시)를 쓰지 않고 일반 텍스트로 답한다.';

function active(entry: InstructionEntry): boolean {
  return entry.on && entry.text.trim().length > 0;
}

/** 공통 지침 → 에이전트 지침 → 장기 기억 → 답변 형식 → 명령 순서로 전송할 조각을 만든다. memories가 null이면 기억을 붙이지 않는다. */
export function composeParts(set: InstructionSet, agent: AgentId, command: string, memories: string[] | null = null): PromptPart[] {
  const parts: PromptPart[] = [];
  if (active(set.common)) parts.push({ label: '공통 지침', text: set.common.text });
  if (active(set[agent])) parts.push({ label: `${AGENT_NAMES[agent]} 지침`, text: set[agent].text });
  if (memories) parts.push({ label: '장기 기억', text: memoryText(memories) });
  parts.push({ label: '답변 형식', text: PLAIN_ANSWER });
  parts.push({ label: '명령', text: command });
  return parts;
}

export function flatten(parts: PromptPart[]): string {
  return parts.map((p) => p.text).join('\n\n');
}

export function isBlankCommand(command: string): boolean {
  return command.trim().length === 0;
}
