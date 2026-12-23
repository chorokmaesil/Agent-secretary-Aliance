import type { CliAgent } from './adapters/cli-tools';
import { readJsonFile, writeJsonFile } from './json-file';
import { DEFAULT_CHOICE, EFFORTS, MODEL_ID, type ModelChoice } from './model-choice';

const AGENTS: CliAgent[] = ['dots', 'muse', 'duet', 'gemini'];
const valid = (v: unknown): v is ModelChoice => {
  const c = v as ModelChoice | null | undefined;
  return !!c && EFFORTS.includes(c.effort) && (c.model === null || (typeof c.model === 'string' && MODEL_ID.test(c.model)));
};

/** 에이전트별 모델과 생각 깊이 */
export class ModelStore {
  private value: Record<CliAgent, ModelChoice>;

  constructor(private readonly file: string) {
    const v = (readJsonFile(file) ?? {}) as Record<string, unknown>;
    this.value = Object.fromEntries(AGENTS.map((id) => [id, valid(v[id]) ? v[id] : DEFAULT_CHOICE])) as Record<CliAgent, ModelChoice>;
  }

  all(): Record<CliAgent, ModelChoice> { return this.value; }

  set(id: CliAgent, choice: ModelChoice): void {
    if (!AGENTS.includes(id) || !valid(choice)) throw new Error('invalid model choice');
    const next = { ...this.value, [id]: { model: choice.model, effort: choice.effort } };
    writeJsonFile(this.file, next);
    this.value = next;
  }
}
