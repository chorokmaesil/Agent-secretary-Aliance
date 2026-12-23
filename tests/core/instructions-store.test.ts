import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_INSTRUCTIONS, InstructionsStore } from '../../src/core/instructions-store';
import { tempFile } from './helpers';

describe('InstructionsStore', () => {
  it('returns defaults when the file is missing', () => {
    const store = new InstructionsStore(tempFile('instructions.json'));
    expect(store.load()).toEqual(DEFAULT_INSTRUCTIONS);
  });

  it('round-trips save and load', () => {
    const file = tempFile('instructions.json');
    const next = { ...DEFAULT_INSTRUCTIONS, dots: { on: false, text: '새 지침' } };
    new InstructionsStore(file).save(next);
    expect(new InstructionsStore(file).load()).toEqual(next);
  });

  it('recovers from corrupt JSON and keeps a .bak copy', () => {
    const file = tempFile('instructions.json');
    writeFileSync(file, '{broken');
    expect(() => new InstructionsStore(file).load()).not.toThrow();
    expect(new InstructionsStore(file).load()).toEqual(DEFAULT_INSTRUCTIONS);
    expect(existsSync(`${file}.bak`)).toBe(true);
    expect(readFileSync(`${file}.bak`, 'utf8')).toBe('{broken');
  });

  it('fills missing agent keys with defaults', () => {
    const file = tempFile('instructions.json');
    writeFileSync(file, JSON.stringify({ common: { on: false, text: '내 공통' } }));
    const loaded = new InstructionsStore(file).load();
    expect(loaded.common).toEqual({ on: false, text: '내 공통' });
    expect(loaded.pickle).toEqual(DEFAULT_INSTRUCTIONS.pickle);
    expect(loaded.duet).toEqual(DEFAULT_INSTRUCTIONS.duet);
  });

  it('replaces malformed entries with defaults', () => {
    const file = tempFile('instructions.json');
    writeFileSync(file, JSON.stringify({ dots: { on: 'yes', text: 3 } }));
    expect(new InstructionsStore(file).load().dots).toEqual(DEFAULT_INSTRUCTIONS.dots);
  });

  it('has defaults that are all enabled', () => {
    for (const entry of Object.values(DEFAULT_INSTRUCTIONS)) expect(entry.on).toBe(true);
  });
});

describe('InstructionsStore I/O errors', () => {
  // Review Important #4B: 읽기 오류로 앱 시작이 멈추지 않는다.
  it('returns defaults when the path cannot be read', () => {
    const dir = tempFile('as-dir');
    mkdirSync(dir);
    expect(new InstructionsStore(dir).load()).toEqual(DEFAULT_INSTRUCTIONS);
  });
});
