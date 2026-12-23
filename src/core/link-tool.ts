import type { Failure } from './adapters/adapter';
import { toFailure } from './adapters/adapter';
import type { ToolState } from './adapters/cli-adapter';
import type { Run } from './cli-process';

export interface LinkDeps {
  find: () => string | null;
  /** 공식 설치 명령을 창 없이 실행하는 방법 */
  installer: { file: string; args: string[] };
  /** 방금 설치한 도구를 찾을 수 있게 PATH를 새로 읽는다 */
  refresh: () => Promise<void>;
  loginArgs: string[];
  /** 로그인 여부를 물을 수 있는 도구인지 */
  hasStatus: boolean;
  state: () => Promise<ToolState>;
  run: Run;
  cwd: string;
}

/**
 * 공식 설치 명령 하나를 PowerShell에서 창 없이 실행한다.
 * PowerShell 7에서 앱을 켜면 그 모듈 경로를 물려받아 Get-FileHash 같은 기본 명령을 못 찾으므로 Windows 기본 경로로 되돌린다.
 */
export const powershell = (script: string) => ({
  file: 'powershell.exe',
  args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `$env:PSModulePath=$PSHOME+'\\Modules;'+$env:ProgramFiles+'\\WindowsPowerShell\\Modules'; $ProgressPreference='SilentlyContinue'; ${script}`],
});

const failed = (detail: string): Failure => ({ ok: false, reason: 'error', detail });

/**
 * 버튼 하나로 연동한다: 공식 도구가 없으면 설치하고, 도구의 로그인 명령을 실행한다.
 * 브라우저를 열고 로그인을 처리하는 것은 공식 도구이며, 앱은 비밀번호나 로그인 정보를 받지 않는다.
 */
export async function linkTool(d: LinkDeps, signal: AbortSignal): Promise<{ ok: true } | Failure> {
  try {
    const existed = d.find() !== null;
    if (!existed) {
      const r = await d.run(d.installer.file, d.installer.args, { cwd: d.cwd, signal });
      await d.refresh();
      if (!d.find()) return failed(`연결 프로그램을 준비하지 못했습니다. ${(r.stderr || r.stdout).trim().slice(-200)}`.trim());
      // 예전에 로그인해 둔 PC라면 다시 묻지 않는다
      if (d.hasStatus && (await d.state()) === 'ready') return { ok: true };
    }
    const r = await d.run(d.find()!, d.loginArgs, { cwd: d.cwd, signal });
    const done = d.hasStatus ? (await d.state()) === 'ready' : r.code === 0;
    return done ? { ok: true } : failed('로그인이 끝나지 않았습니다');
  } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') return failed('로그인을 기다리다 시간이 지났습니다');
    return toFailure(e);
  }
}
