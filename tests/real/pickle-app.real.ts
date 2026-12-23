import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { runCli } from '../../src/core/cli-process';
import { powershell } from '../../src/core/link-tool';
import { FIND_PICKLE, openPickleApp } from '../../src/main/pickle-app';

// 공식 설치 파일을 받아 평소처럼 설치한 뒤, 우리 앱이 찾아서 여는지 본다. 로그인은 하지 않는다.
it('finds and opens the official Pickle app', async () => {
  const ps = (script: string) => { const c = powershell(script); return runCli(c.file, c.args, { timeoutMs: 180_000 }); };
  expect(await openPickleApp(runCli)).toBe(false);
  const res = await fetch('https://pickle.com/download/windows');
  const file = join(mkdtempSync(join(tmpdir(), 'pickle-')), 'pickle.msix');
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  const added = await ps(`$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; Add-AppxPackage -Path '${file}'`);
  const found = await ps(`${FIND_PICKLE}; $a.Name + ' ' + $a.AppID`);
  console.log(`PICKLE ${JSON.stringify({ url: res.url, code: added.code, err: added.stderr.slice(0, 500), found: found.stdout.trim() })}`);
  expect(added.code).toBe(0);
  expect(await openPickleApp(runCli)).toBe(true);
});
