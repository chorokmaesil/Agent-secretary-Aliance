import { mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import electronPath from 'electron';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';
import { vi } from 'vitest';

/** PC에 진짜 연결 도구가 있어도 자동 검증이 이용자 계정을 쓰지 않도록, 홈 폴더와 PATH를 검증용으로 바꿔 앱을 켠다. */
export async function launchApp(dir: string, config: object, env: Record<string, string> = {}): Promise<{ app: ElectronApplication; page: Page }> {
  const file = join(dir, 'test-config.json');
  writeFileSync(file, JSON.stringify(config));
  const home = join(dir, 'home');
  mkdirSync(home, { recursive: true });
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(path|claude.*|codex.*)$/i.test(k))) as Record<string, string>;
  const system = process.platform === 'win32' ? [join(process.env.SystemRoot!, 'System32'), join(process.env.SystemRoot!, 'System32', 'WindowsPowerShell', 'v1.0')] : ['/usr/bin', '/bin'];
  const app = await _electron.launch({
    executablePath: electronPath as unknown as string,
    args: [
      ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      '--ignore-certificate-errors', '--no-proxy-server', '--host-resolver-rules=MAP *.test 127.0.0.1',
      resolve(__dirname, '../..'),
    ],
    env: {
      ...base, HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, AGENT_ALLIANCE_TEST_CONFIG: file,
      PATH: [join(dir, 'bin'), ...system].join(delimiter), CODEX_HOME: home, CLAUDE_CONFIG_DIR: home, ...env,
    },
  });
  // 실제 브라우저를 띄우지 않고, 앱이 바깥으로 열려고 한 주소만 기록한다.
  await app.evaluate(({ shell }) => {
    const g = globalThis as unknown as { opened: string[] };
    g.opened = [];
    shell.openExternal = async (u: string) => { g.opened.push(u); };
  });
  const page = await vi.waitFor(() => {
    const main = app.windows().find((w) => w.url().startsWith('file:'));
    if (!main) throw new Error('main window not ready');
    return main;
  }, { timeout: 15_000 });
  page.setDefaultTimeout(8000);
  await page.getByRole('button', { name: 'To-do' }).waitFor();
  return { app, page };
}
