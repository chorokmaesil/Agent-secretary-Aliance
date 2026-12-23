import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';

const MAX_OUTPUT = 20 * 1024 * 1024;

export interface RunResult { code: number | null; stdout: string; stderr: string }
export interface RunOptions { cwd?: string; input?: string; timeoutMs?: number; signal?: AbortSignal; /** 표준 출력이 나오는 대로 받는다 */ onOutput?: (text: string) => void }
export type Run = (file: string, args: string[], opts?: RunOptions) => Promise<RunResult>;

/** 설치된 실행 파일을 찾는다. 앱을 켠 뒤에 설치한 경우도 찾도록 기본 설치 위치를 함께 본다. */
export function findCommand(name: string, env: NodeJS.ProcessEnv = process.env, platform = process.platform): string | null {
  const win = platform === 'win32';
  const home = env.USERPROFILE ?? env.HOME ?? '';
  const dirs = [
    ...(env.PATH ?? env.Path ?? '').split(delimiter),
    ...(home ? [join(home, '.local', 'bin'), join(home, `.${name}`, 'bin')] : []),
    ...(win && env.APPDATA ? [join(env.APPDATA, 'npm')] : []),
    ...(win && env.LOCALAPPDATA ? [join(env.LOCALAPPDATA, 'Programs', 'OpenAI', 'Codex', 'bin'), join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'), join(env.LOCALAPPDATA, name, 'bin')] : []),
  ];
  for (const dir of dirs) {
    if (!isAbsolute(dir)) continue; // 현재 폴더에 놓인 가짜 실행 파일을 고르지 않는다
    for (const ext of win ? ['.exe', '.cmd'] : ['']) {
      const file = join(dir, name + ext);
      try { if (statSync(file).isFile()) return file; } catch { /* 다음 위치 */ }
    }
  }
  return null;
}

/** 앱을 켠 뒤에 설치한 도구도 찾도록, 설치 프로그램이 Windows에 새로 적은 PATH를 가져온다. */
export async function refreshPath(run: Run, env: NodeJS.ProcessEnv = process.env, platform = process.platform): Promise<void> {
  if (platform !== 'win32') return;
  try {
    const { code, stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "[Console]::OutputEncoding = [Text.Encoding]::UTF8; [Environment]::GetEnvironmentVariable('Path', 'User')"], { timeoutMs: 15_000 });
    if (code !== 0) return;
    const known = (env.PATH ?? '').split(';');
    env.PATH = [...known, ...stdout.trim().split(';').filter((d) => d && !known.includes(d))].join(';');
  } catch { /* 기본 설치 위치만 찾는다 */ }
}

/**
 * 도구를 창 없이 실행하고 출력을 모은다.
 * 명령 내용은 인자가 아니라 표준 입력으로만 넘긴다(.cmd는 cmd.exe를 거치므로 인자로 넘기면 명령이 섞일 수 있다).
 */
export const runCli: Run = (file, args, { cwd, input = '', timeoutMs = 600_000, signal, onOutput } = {}) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('aborted', 'AbortError'));
    const viaCmd = file.toLowerCase().endsWith('.cmd');
    if (viaCmd && !args.every((a) => /^[\w\-.,:=@/\\ ]*$/.test(a))) return reject(new Error('unsafe argument'));
    const child = viaCmd
      ? spawn(`"${file}" ${args.map((a) => `"${a}"`).join(' ')}`, { cwd, shell: true, windowsHide: true })
      : spawn(file, args, { cwd, windowsHide: true });

    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let size = 0;
    let stopped: Error | null = null;
    const stop = (reason: Error) => {
      stopped ??= reason;
      // Windows에서는 자식의 자식까지 끝내야 요청이 멈춘다
      if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }).on('error', () => child.kill());
      else child.kill();
    };
    const collect = (into: Buffer[]) => (b: Buffer) => {
      size += b.length;
      if (size > MAX_OUTPUT) stop(new Error('output too large'));
      else into.push(b);
    };
    const onAbort = () => stop(new DOMException('aborted', 'AbortError'));
    const timer = setTimeout(() => stop(new DOMException('timeout', 'TimeoutError')), timeoutMs);
    signal?.addEventListener('abort', onAbort);
    const finish = () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); };

    child.stdout.on('data', collect(out));
    if (onOutput) {
      const decoder = new StringDecoder('utf8'); // 한글이 조각 사이에서 잘려도 깨지지 않게 한다
      child.stdout.on('data', (b: Buffer) => onOutput(decoder.write(b)));
    }
    child.stderr.on('data', collect(err));
    child.on('error', (e) => { finish(); reject(stopped ?? e); });
    child.on('close', (code) => {
      finish();
      if (stopped) reject(stopped);
      else resolve({ code, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') });
    });
    child.stdin.on('error', () => { /* 입력을 다 읽기 전에 끝난 경우. 결과는 close에서 판단한다 */ });
    child.stdin.end(input);
  });
