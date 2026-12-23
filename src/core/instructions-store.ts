import { readJsonFile, writeJsonFile } from './json-file';
import type { InstructionEntry, InstructionSet } from './types';

export const DEFAULT_INSTRUCTIONS: InstructionSet = {
  common: { on: true, text: '항상 한국어로 답하고, 결과는 짧은 요약부터 보여줘. 확인이 필요한 건 먼저 물어봐.' },
  pickle: { on: true, text: '전체 작업을 단계로 나누고 각 단계의 담당 에이전트를 정해줘.' },
  dots: { on: true, text: '일정과 메시지 초안을 작성해줘. 보내기 전에 반드시 확인받아.' },
  muse: { on: true, text: '아이디어는 3가지로 제안하고 각각 한 줄 근거를 붙여줘.' },
  duet: { on: true, text: '영상 제작 단계를 스크립트, 장면, 자막 순서로 정리해줘.' },
  gemini: { on: true, text: '할 일을 바로 실행할 수 있는 작은 단계로 나누고, 필요한 자료를 찾아 정리해줘.' },
};

function isEntry(v: unknown): v is InstructionEntry {
  return (
    typeof v === 'object' && v !== null &&
    typeof (v as InstructionEntry).on === 'boolean' &&
    typeof (v as InstructionEntry).text === 'string'
  );
}

export class InstructionsStore {
  constructor(private readonly filePath: string) {}

  load(): InstructionSet {
    const data = readJsonFile(this.filePath);
    const src = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    const result = { ...DEFAULT_INSTRUCTIONS };
    for (const key of Object.keys(DEFAULT_INSTRUCTIONS) as (keyof InstructionSet)[]) {
      const v = src[key];
      if (isEntry(v)) result[key] = { on: v.on, text: v.text };
    }
    return result;
  }

  save(set: InstructionSet): void {
    writeJsonFile(this.filePath, set);
  }
}
