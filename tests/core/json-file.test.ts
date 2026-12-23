import { existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { readJsonFile, renameWithRetry, writeJsonFile } from '../../src/core/json-file';
import { tempFile } from './helpers';

const err = (code: string) => Object.assign(new Error(code), { code });

it('retries a rename that Windows antivirus or sync briefly blocks', () => {
  let n = 0;
  renameWithRetry('a', 'b', () => { if (++n < 3) throw err('EPERM'); }, () => {});
  expect(n).toBe(3);
});
it('gives up on a lasting lock and on other errors at once', () => {
  let n = 0;
  expect(() => renameWithRetry('a', 'b', () => { n++; throw err('EBUSY'); }, () => {})).toThrow('EBUSY');
  expect(n).toBeGreaterThan(3);
  n = 0;
  expect(() => renameWithRetry('a', 'b', () => { n++; throw err('ENOSPC'); }, () => {})).toThrow('ENOSPC');
  expect(n).toBe(1);
});
it('keeps the first corrupt original when corruption happens twice', () => {
  const f = tempFile('x.json');
  writeFileSync(f, '{one'); readJsonFile(f);
  writeFileSync(f, '{two'); readJsonFile(f);
  const baks = readdirSync(dirname(f)).filter((n) => n.includes('.bak')).map((n) => readFileSync(`${dirname(f)}/${n}`, 'utf8'));
  expect(baks.sort()).toEqual(['{one', '{two']);
});
it('never overwrites data it could not read', () => {
  const f = tempFile('x.json');
  mkdirSync(f); // 읽을 수 없는 상태를 흉내 낸다
  expect(readJsonFile(f)).toBeNull();
  writeJsonFile(f, [1]);
  expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual([1]);
  expect(existsSync(`${f}.bak`)).toBe(true); // 원본은 옆으로 옮겨 보존
  rmdirSync(`${f}.bak`);
});
it('reads files saved with a BOM by Windows Notepad', () => {
  const f = tempFile('x.json');
  writeFileSync(f, '\uFEFF{"a":1}');
  expect(readJsonFile(f)).toEqual({ a: 1 });
});
