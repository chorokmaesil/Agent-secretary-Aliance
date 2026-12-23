import type { Run } from '../core/cli-process';
import { powershell } from '../core/link-tool';

/** 시작 메뉴에 등록된 공식 Pickle PC 앱(MSIX 이름: Pickle.Desktop)을 찾는 명령 */
export const FIND_PICKLE = "$a = Get-StartApps | Where-Object { $_.AppID -like 'Pickle.Desktop_*' } | Select-Object -First 1";

/**
 * 설치된 Pickle PC 앱을 시작 메뉴에서 누른 것처럼 연다. 앱을 조작하거나 내용을 읽지는 않는다(Pickle 약관이 금지한다).
 * 설치되어 있지 않으면 false
 */
export async function openPickleApp(run: Run, platform = process.platform): Promise<boolean> {
  if (platform !== 'win32') return false;
  try {
    const { file, args } = powershell(`${FIND_PICKLE}; if ($a) { Start-Process ('shell:AppsFolder\\' + $a.AppID) } else { exit 3 }`);
    return (await run(file, args, { timeoutMs: 20_000 })).code === 0;
  } catch { return false; }
}
