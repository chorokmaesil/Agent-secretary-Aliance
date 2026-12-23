import { composeParts } from '../../src/core/compose';
import { DEFAULT_INSTRUCTIONS } from '../../src/core/instructions-store';
import { splitMemories } from '../../src/core/memory';
import { MemoryStore } from '../../src/core/memory-store';
import { tempFile } from './helpers';

it('splits only the suggestions at the end of an answer', () => {
  expect(splitMemories('답변\n\n[기억] A\n- **[기억]** B\n')).toEqual({ text: '답변', suggestions: ['A', 'B'] });
  expect(splitMemories('[기억] 이라는 말을\n설명합니다')).toEqual({ text: '[기억] 이라는 말을\n설명합니다', suggestions: [] });
  expect(splitMemories('답변\n')).toEqual({ text: '답변\n', suggestions: [] });
  expect(splitMemories(`x\n[기억] ${'가'.repeat(500)}`).suggestions[0]).toHaveLength(300);
});

it('puts memories before the command', () => {
  const parts = composeParts(DEFAULT_INSTRUCTIONS, 'dots', '명령문', ['여행을 좋아한다']);
  expect(parts.map((p) => p.label).slice(-3)).toEqual(['장기 기억', '답변 형식', '명령']);
  expect(parts.at(-3)!.text).toContain('- 여행을 좋아한다');
});

it('keeps memories on disk as single lines, without duplicates', () => {
  const file = tempFile('memory.json');
  const s = new MemoryStore(file);
  s.add(' 여행을\n좋아한다 ', null, 't');
  s.add('여행을 좋아한다', 'dots', 't');
  expect(new MemoryStore(file).list().map((m) => m.text)).toEqual(['여행을 좋아한다']);
  expect(() => s.add('  ', null, 't')).toThrow();
});
