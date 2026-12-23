import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { CLI_PREFIX, CliAdapter } from '../../src/core/adapters/cli-adapter';
import { classify, CLI_TOOLS } from '../../src/core/adapters/cli-tools';
import { findCommand, runCli } from '../../src/core/cli-process';
import type { ModelChoice } from '../../src/core/model-choice';
import { installFakeCli } from './fake-cli';

const TEXT = '[공통 지침]\n따옴표 "a" \'b\' `c` $d %PATH% & calc | x\n둘째 줄 한글 🎬';
let home: string;
let bin: string;
let work: string;
const calls = () => readFileSync(join(home, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const adapter = (id: 'dots' | 'muse' | 'duet' | 'gemini', choice?: ModelChoice) =>
  new CliAdapter(CLI_TOOLS[id], () => findCommand(CLI_TOOLS[id].command, { PATH: bin }), runCli, work, choice && (() => choice));

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'aa 도구-')); // 빈칸과 한글이 있는 경로
  bin = join(home, 'bin');
  work = join(home, 'workspace');
  vi.stubEnv('CODEX_HOME', home);
  vi.stubEnv('CLAUDE_CONFIG_DIR', home);
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(home, { recursive: true, force: true, maxRetries: 5 }); });

describe('CliAdapter', () => {
  it('tells apart not installed, logged out and ready', async () => {
    expect(await adapter('dots').state()).toBe('not-installed');
    expect(await adapter('dots').send('x')).toEqual({ ok: false, reason: 'not-installed' });
    installFakeCli(bin, 'codex', home);
    installFakeCli(bin, 'claude', home);
    expect(await adapter('dots').state()).toBe('logged-out');
    expect(await adapter('duet').state()).toBe('logged-out');
    writeFileSync(join(home, 'codex-in'), '');
    writeFileSync(join(home, 'claude-in'), '');
    expect(await adapter('dots').state()).toBe('ready');
    expect(await adapter('duet').state()).toBe('ready');
  });

  it.each([['dots', 'codex', /^코덱스 답변/], ['duet', 'claude', /^클로드 답변/], ['muse', 'muse', /^뮤즈 답변$/]] as const)(
    '%s: passes the prompt unchanged, never as an argument, from an empty folder', async (id, cli, expected) => {
      installFakeCli(bin, cli, home);
      const r = await adapter(id).send(TEXT);
      expect(r).toMatchObject({ ok: true, mode: 'answer', answer: { text: expect.stringMatching(expected) } });
      const [call] = calls();
      expect(call.input).toBe(TEXT);
      expect(JSON.stringify(call.args)).not.toContain('둘째');
      expect(call.cwd.endsWith('workspace')).toBe(true);
      expect(readdirSync(work)).toEqual([]); // 명령을 담은 파일을 남기지 않는다
    });

  it.each([['dots', 'codex'], ['duet', 'claude']] as const)('%s: reloads the answer until the tool deletes it', async (id, cli) => {
    installFakeCli(bin, cli, home);
    const r = await adapter(id).send('hi');
    const remoteId = r.ok && r.mode === 'answer' ? r.remoteId! : '';
    expect(remoteId.startsWith(CLI_PREFIX)).toBe(true);
    expect(await adapter(id).load(remoteId)).toMatchObject({ ok: true, answer: { text: expect.stringContaining('답변') } });
    for (const d of ['sessions', 'projects']) rmSync(join(home, d), { recursive: true, force: true });
    expect(await adapter(id).load(remoteId)).toEqual({ ok: false, reason: 'gone' });
    expect(await adapter(id).load(`${CLI_PREFIX}../../secret`)).toEqual({ ok: false, reason: 'gone' });
  });

  it('turns off every tool that touches files or runs commands', () => {
    const o = { sessionId: 's', promptFile: 'p', settingsFile: 's', choice: [] };
    const codex = CLI_TOOLS.dots.args(o).join(' ');
    expect(codex).toContain('--sandbox read-only');
    for (const f of ['shell_tool', 'unified_exec', 'apps', 'plugins', 'hooks']) expect(codex).toContain(`--disable ${f}`);
    const claude = CLI_TOOLS.duet.args(o);
    expect(claude[claude.indexOf('--tools') + 1]).toBe('WebSearch');
    expect(claude).toContain('--strict-mcp-config');
    expect(CLI_TOOLS.muse.args(o)).toEqual(expect.arrayContaining(['--disable-shell', '--disable-write', '--disable-web-tools']));
  });

  it.each([['dots', 'codex', 'resume'], ['duet', 'claude', '--resume']] as const)('%s: continues a conversation the tool still has, otherwise starts a new one', async (id, cli, flag) => {
    installFakeCli(bin, cli, home);
    const first = await adapter(id).send('하나');
    const continueFrom = first.ok && first.mode === 'answer' ? first.remoteId! : '';
    await adapter(id).send('둘', { continueFrom });
    for (const d of ['sessions', 'projects']) rmSync(join(home, d), { recursive: true, force: true });
    await adapter(id).send('셋', { continueFrom });
    await adapter(id).send('넷', { continueFrom: 'resp_1' });
    const resumed = calls().map((c) => { const i = c.args.indexOf(flag); return i < 0 ? null : c.args[i + 1]; });
    expect(resumed).toEqual([null, continueFrom.slice(CLI_PREFIX.length), null, null]);
  }, 20_000);

  it('muse: counts as linked only after a login in the app, and not after the login is lost', async () => {
    installFakeCli(bin, 'muse', home);
    const m = adapter('muse');
    expect(await m.state()).toBe('logged-out'); // 프로그램만 있다고 연결된 것이 아니다
    m.markLinked();
    expect(await adapter('muse').state()).toBe('ready'); // 앱을 껐다 켜도 남는다
    const lost = new CliAdapter({ ...CLI_TOOLS.muse, parse: () => ({ ok: false, reason: 'not-logged-in' }) }, () => findCommand('muse', { PATH: bin }), runCli, work);
    await lost.send('하나');
    expect(await m.state()).toBe('logged-out');
  }, 20_000);

  it('gemini: sends one JSON line, blocks files and commands, and continues by itself', async () => {
    installFakeCli(bin, 'agy', home);
    expect(await adapter('gemini').state()).toBe('logged-out');
    // 로그인 전에는 진짜 도구가 답 없이 기다리므로 멈춘다
    expect(await adapter('gemini').send('영')).toEqual({ ok: false, reason: 'not-logged-in' });
    writeFileSync(join(home, 'agy-in'), '');
    const g = adapter('gemini');
    expect(await g.send(TEXT, { resume: true })).toEqual({ ok: true, mode: 'answer', answer: { text: '제미나이 답변\n', truncated: false }, remoteId: null });
    await adapter('gemini').send('둘', { resume: true }); // 앱을 껐다 켜도 이어진다
    await g.send('셋');
    await g.send('따로', { aside: true }); // 리포트는 이어 갈 대화를 바꾸지 않는다
    writeFileSync(join(home, 'agy-gone'), '');
    expect((await g.send('넷', { resume: true })).ok).toBe(true); // 지워진 대화면 새로 시작한다
    const c = calls();
    expect(JSON.parse(c[0].input)).toEqual({ event: 'user', message: { content: TEXT } });
    expect(c[0].input.trim().split('\n')).toHaveLength(1);
    expect(c.map((x) => x.args.includes('--conversation'))).toEqual([false, true, false, false, true, false]);
    const settings = JSON.parse(readFileSync(join(work, c[0].args[c[0].args.indexOf('--settings') + 1]), 'utf8'));
    expect(settings.permissions).toMatchObject({ allow: [], deny: expect.arrayContaining(['command(*)', 'write_file(*)', 'read_file(*)', 'mcp(*)']) });
  }, 20_000);

  it('uses the chosen model and depth, and reports the answer while it is written', async () => {
    installFakeCli(bin, 'claude', home);
    installFakeCli(bin, 'agy', home);
    writeFileSync(join(home, 'agy-in'), '');
    const seen: string[] = [];
    await adapter('duet').send('빨리', { onPartial: (t) => seen.push(t) });
    expect(seen.at(-1)).toBe('클로드 답변\n\n[기억] 담백한 말투를 좋아한다');
    await adapter('duet', { model: 'opus', effort: 'high' }).send('깊이');
    await adapter('gemini', { model: 'gemini-4-neon-high', effort: 'low' }).send('모델 이름에 깊이가 있다');
    await adapter('gemini').send('빨리', { onPartial: (t) => seen.push(t) });
    expect(seen.at(-1)).toBe('제미나이 답변');
    writeFileSync(join(home, 'no-effort'), '');
    expect((await adapter('gemini').send('이 모델은 빠른 설정이 없다')).ok).toBe(true);
    const flag = (a: string[], f: string) => (a.includes(f) ? a[a.indexOf(f) + 1] : null);
    expect(calls().map((c) => [flag(c.args, '--model'), flag(c.args, '--effort')])).toEqual([[null, 'low'], ['opus', 'high'], ['gemini-4-neon-high', null], [null, 'low'], [null, 'low'], [null, null]]);
    expect(await adapter('gemini').models()).toEqual([{ id: 'gemini-4-neon-low', name: 'Gemini Neon (Low)' }]);
    installFakeCli(bin, 'codex', home);
    expect(await adapter('dots').models()).toEqual([{ id: 'gpt-a', name: 'A' }, { id: 'gpt-b', name: 'B' }]);
  }, 20_000);

  it('explains a used-up plan', async () => {
    installFakeCli(bin, 'codex', home);
    installFakeCli(bin, 'claude', home);
    writeFileSync(join(home, 'limit'), '');
    expect(await adapter('dots').send('x')).toEqual({ ok: false, reason: 'plan-limit' });
    expect(await adapter('duet').send('x')).toEqual({ ok: false, reason: 'plan-limit' });
  });

  it('stops the running tool when cancelled', async () => {
    installFakeCli(bin, 'codex', home);
    writeFileSync(join(home, 'hang'), '');
    const abort = new AbortController();
    const sending = adapter('dots').send('x', { signal: abort.signal });
    await vi.waitFor(() => expect(existsSync(join(home, 'calls.jsonl'))).toBe(true), { timeout: 10_000 });
    abort.abort();
    expect(await sending).toEqual({ ok: false, reason: 'cancelled' });
  }, 20_000);
});

it('classifies the messages the tools print', () => {
  expect(classify('Error: Not logged in. Run `codex login` or set CODEX_API_KEY.')).toMatchObject({ reason: 'not-logged-in' });
  expect(classify('Not logged in · Please run /login')).toMatchObject({ reason: 'not-logged-in' });
  expect(classify('stream disconnected before completion')).toMatchObject({ reason: 'network' });
  expect(classify('뭔가 이상함')).toEqual({ ok: false, reason: 'error', detail: '뭔가 이상함' });
});

describe('cli-process', () => {
  it('ignores relative PATH entries, so a planted file in the current folder is never run', () => {
    installFakeCli(bin, 'codex', home);
    expect(findCommand('codex', { PATH: ['.', ''].join(delimiter) })).toBeNull();
    expect(findCommand('codex', { PATH: bin })).toContain('codex');
  });
  it('ends a tool that never finishes', async () => {
    mkdirSync(home, { recursive: true });
    await expect(runCli(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { timeoutMs: 300 })).rejects.toMatchObject({ name: 'TimeoutError' });
  });
});
