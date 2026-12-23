import { composeParts, flatten, isBlankCommand } from '../../src/core/compose';
import type { InstructionSet } from '../../src/core/types';

function set(overrides: Partial<InstructionSet> = {}): InstructionSet {
  return {
    common: { on: true, text: '공통 규칙' },
    pickle: { on: true, text: '피클 규칙' },
    dots: { on: true, text: '닷츠 규칙' },
    muse: { on: true, text: '뮤즈 규칙' },
    duet: { on: true, text: '듀엣 규칙' },
    gemini: { on: true, text: '제미나이 규칙' },
    ...overrides,
  };
}

describe('composeParts', () => {
  it('orders common, agent, command', () => {
    const parts = composeParts(set(), 'dots', '일정 정리해줘');
    expect(parts.map((p) => p.label)).toEqual(['공통 지침', 'Dots 지침', '답변 형식', '명령']);
    expect(parts.map((p) => p.text)).toEqual(['공통 규칙', '닷츠 규칙', expect.stringContaining('일반 텍스트'), '일정 정리해줘']);
  });

  it('skips disabled or empty instructions', () => {
    const parts = composeParts(
      set({ common: { on: false, text: '공통 규칙' }, dots: { on: true, text: '   ' } }),
      'dots',
      '명령문',
    );
    expect(parts.map((p) => p.label)).toEqual(['답변 형식', '명령']);
  });

  it('labels each agent by display name', () => {
    expect(composeParts(set(), 'pickle', 'x')[1]?.label).toBe('Pickle 지침');
    expect(composeParts(set(), 'muse', 'x')[1]?.label).toBe('Muse 지침');
    expect(composeParts(set(), 'duet', 'x')[1]?.label).toBe('Duet 지침');
  });
});

describe('flatten', () => {
  it('joins with a blank line', () => {
    expect(flatten([{ label: 'a', text: 'X' }, { label: 'b', text: 'Y' }])).toBe('X\n\nY');
  });
});

describe('isBlankCommand', () => {
  it.each(['', '   ', '\n', '\t \n'])('treats %j as blank', (v) => {
    expect(isBlankCommand(v)).toBe(true);
  });
  it('treats text as not blank', () => {
    expect(isBlankCommand('a')).toBe(false);
  });
});
