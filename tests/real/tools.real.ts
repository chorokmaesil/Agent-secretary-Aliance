import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { CliAdapter } from '../../src/core/adapters/cli-adapter';
import { CLI_TOOLS, type CliAgent } from '../../src/core/adapters/cli-tools';
import { findCommand, refreshPath, runCli } from '../../src/core/cli-process';
import { linkTool, powershell } from '../../src/core/link-tool';
import { PROVIDERS } from '../../src/core/providers';

// 실제 Windows에서 각 회사의 진짜 설치 명령을 창 없이 실행해 본다. 로그인은 하지 않으므로 계정이 필요 없다.
const work = mkdtempSync(join(tmpdir(), 'real-'));
it.concurrent.each(Object.keys(CLI_TOOLS) as CliAgent[])('%s: 연동하기 → 준비 → 로그인 대기', async (id) => {
  const tool = CLI_TOOLS[id];
  const find = () => findCommand(tool.command);
  const adapter = new CliAdapter(tool, find, runCli, work);
  const abort = new AbortController();
  let login: string | null = null;
  const result = await linkTool({
    find, installer: powershell(PROVIDERS[id].tool!.install), refresh: () => refreshPath(runCli),
    loginArgs: tool.loginArgs, hasStatus: tool.status !== null, state: () => adapter.state(), cwd: work,
    run: async (file, args, opts) => {
      if (args !== tool.loginArgs) return runCli(file, args, opts);
      const started = Date.now();
      setTimeout(() => abort.abort(), 15_000); // 브라우저 로그인을 기다리는지만 보고 멈춘다
      try {
        const r = await runCli(file, args, opts);
        login = `스스로 끝남 ${r.code} (${Date.now() - started}ms) ${(r.stderr + r.stdout).slice(-300)}`;
        return r;
      } catch (e) { login = '브라우저 로그인을 기다림'; throw e; }
    },
  }, abort.signal);
  expect(find(), `준비 실패: ${JSON.stringify(result)}`).not.toBeNull();
  const sent = await adapter.send('hi', { signal: AbortSignal.timeout(60_000) });
  const help = await runCli(find()!, id === 'dots' || id === 'muse' ? ['exec', '--help'] : ['--help'], { cwd: work, timeoutMs: 30_000 });
  const text = help.stdout + help.stderr;
  const models = await adapter.models().catch((e: unknown) => String(e));
  if (id === 'muse') console.log(`MUSEHELP ${text}\n${(await runCli(find()!, ['--help'], { cwd: work, timeoutMs: 30_000 })).stdout}`);
  console.log(`MODELS ${id} ${JSON.stringify(models).slice(0, 600)}`);
  for (const f of { dots: ['--model'], muse: ['--model', '--reasoning-effort'], duet: ['--model', '--effort', '--include-partial-messages'], gemini: ['--model', '--effort'] }[id]) expect(text).toContain(f);
  console.log(JSON.stringify({ id, file: find(), state: await adapter.state(), login, result, sent }));
  expect(find()).not.toBeNull();
  expect(login).toBe('브라우저 로그인을 기다림');
  expect(sent).toMatchObject({ ok: false, reason: 'not-logged-in' });
});
