export type AgentId = 'pickle' | 'dots' | 'muse' | 'duet' | 'gemini';

export const AGENT_IDS: readonly AgentId[] = ['pickle', 'dots', 'muse', 'duet', 'gemini'];

export const AGENT_NAMES: Record<AgentId, string> = {
  pickle: 'Pickle',
  dots: 'Dots',
  muse: 'Muse',
  duet: 'Duet',
  gemini: 'Gemini',
};

export interface InstructionEntry {
  on: boolean;
  text: string;
}

export type InstructionSet = Record<'common' | AgentId, InstructionEntry>;

export interface PromptPart {
  label: string;
  text: string;
}
