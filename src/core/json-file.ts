import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const RETRYABLE = new Set(['EPERM', 'EBUSY', 'EACCES']);
const RETRY_DELAYS_MS = [20, 50, 100, 200];

/** 존재하지만 읽지 못한 파일. 덮어쓰기 전에 원본을 옆으로 옮겨 보존한다. */
const unreadable = new Set<string>();

function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Windows에서는 백신이나 동기화 프로그램이 파일을 잠깐 잡아 rename이 실패할 수 있어 짧게 다시 시도한다. */
export function renameWithRetry(
  from: string,
  to: string,
  rename: (from: string, to: string) => void = renameSync,
  sleep: (ms: number) => void = pause,
): void {
  for (let attempt = 0; ; attempt++) {
    try {
      return rename(from, to);
    } catch (e) {
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined || !RETRYABLE.has((e as NodeJS.ErrnoException).code ?? '')) throw e;
      sleep(delay);
    }
  }
}

function backupPath(file: string): string {
  let path = `${file}.bak`;
  for (let n = 2; existsSync(path); n++) path = `${file}.${n}.bak`;
  return path;
}

/**
 * JSON 파일을 읽는다. 없거나 쓸 수 없는 상태면 null(앱 시작을 막지 않는다).
 * 내용이 깨졌으면 원본을 `.bak`으로 옮겨 보존한다. 이전 백업은 덮어쓰지 않는다.
 */
export function readJsonFile(file: string): unknown | null {
  if (!existsSync(file)) return null;
  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch {
    unreadable.add(file);
    return null;
  }
  unreadable.delete(file);
  try {
    return JSON.parse(raw.replace(/^\uFEFF/, '')) as unknown;
  } catch {
    try { renameWithRetry(file, backupPath(file)); } catch { unreadable.add(file); }
    return null;
  }
}

/**
 * 임시 파일에 쓴 뒤 rename으로 교체해서, 저장 도중 꺼져도 파일이 깨지지 않게 한다.
 * 읽지 못한 원본을 옮길 수 없으면 덮어쓰지 않고 오류를 낸다.
 */
export function writeJsonFile(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  if (unreadable.has(file)) {
    if (existsSync(file)) renameWithRetry(file, backupPath(file));
    unreadable.delete(file);
  }
  renameWithRetry(tmp, file);
}
