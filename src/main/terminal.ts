import { spawn } from 'node:child_process';

export type Task = { script: string } | { file: string; args: string[] };

/** PowerShell에 넘길 한 줄. 도구의 경로는 따옴표로 감싼다. */
export function commandLine(task: Task): string {
  const quote = (s: string) => `'${s.replaceAll("'", "''")}'`;
  return 'script' in task ? task.script : `& ${[task.file, ...task.args].map(quote).join(' ')}`;
}

/** 이용자가 볼 수 있는 터미널 창에서 공식 설치·로그인 명령을 실행한다. 명령은 앱에 정해 둔 것뿐이다. */
export function openTerminal(task: Task): void {
  if (process.platform !== 'win32') { // 개발할 때만 쓰는 경로
    if ('file' in task) spawn(task.file, task.args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    return;
  }
  const line = commandLine(task);
  if (/["%\r\n]/.test(line)) throw new Error('unsafe command'); // cmd.exe가 다르게 해석할 수 있는 글자
  spawn('cmd.exe', ['/d', '/s', '/c', `"start "Agent Alliance" powershell.exe -NoLogo -NoExit -ExecutionPolicy Bypass -Command "${line}""`], {
    windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore',
  }).on('error', () => {});
}
