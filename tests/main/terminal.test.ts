import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commandLine, openTerminal } from '../../src/main/terminal';

it('quotes the tool path', () => {
  expect(commandLine({ file: "C:\\Users\\O'Neil 김\\claude.exe", args: ['auth', 'login'] })).toBe("& 'C:\\Users\\O''Neil 김\\claude.exe' 'auth' 'login'");
});

it.runIf(process.platform === 'win32')('runs a piped script and a tool path with spaces in a new PowerShell window', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aa 창-'));
  const a = join(dir, 'a.txt');
  const b = join(dir, 'b.txt');
  openTerminal({ script: `'설치 ok' | Set-Content -Encoding utf8 '${a}'; [Environment]::Exit(0)` });
  openTerminal({ file: process.execPath, args: ['-e', `require('fs').writeFileSync(process.argv[1], 'login ok')`.replaceAll("'", '`'), b] });
  await vi.waitFor(() => {
    expect(readFileSync(a, 'utf8')).toContain('설치 ok');
    expect(readFileSync(b, 'utf8')).toBe('login ok');
  }, { timeout: 30_000, interval: 300 });
  expect(() => openTerminal({ script: 'a" & calc' })).toThrow();
}, 40_000);
