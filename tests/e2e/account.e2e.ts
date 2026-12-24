import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { installFakeCli } from '../core/fake-cli';
import { launchApp } from './launch';
import { startMockApi, type MockApi } from './mock-api';

// 내 계정 연결: 실제 앱 → 실제 프로세스 실행 → (흉내 낸) 공식 도구, 그리고 Pickle의 구글 시트 왕복
let mock: MockApi;
let app: ElectronApplication;
let page: Page;
let dir: string;
let home: string;
let installer: { file: string; args: string[] };
const button = (name: string | RegExp) => page.getByRole('button', { name });
const nav = (name: string) => page.getByRole('navigation').getByRole('button', { name }).click();
const clipboard = () => app.evaluate(({ clipboard: c }) => c.readText());
const calls = () => readFileSync(join(home, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const text = (c: { name: string; input: string }): string => (c.name === 'agy' ? JSON.parse(c.input).message.content : c.input);
const launch = async () => {
  ({ app, page } = await launchApp(dir, { userData: dir, sheetUrl: mock.url('sheet.test', '/exec'), installer }, { GEMINI_API_KEY: 'sk-env', OPENAI_API_KEY: 'sk-env', ANTHROPIC_API_KEY: 'sk-env' }));
};

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'agent 연결-'));
  home = join(dir, 'home');
  mkdirSync(home);
  mock = await startMockApi();
  // 실제 설치 명령 대신, 미리 만들어 둔 흉내 도구를 앱이 찾는 곳에 복사한다
  for (const n of ['codex', 'claude', 'muse', 'agy'] as const) installFakeCli(join(dir, 'stage'), n, home);
  installer = { file: process.execPath, args: ['-e', 
    // cpSync는 Windows에서 한글 경로를 처리하지 못하는 Node 버전이 있어 파일을 하나씩 복사한다
    'const fs = require("fs"), [, a, b] = process.argv; fs.mkdirSync(b, { recursive: true }); for (const f of fs.readdirSync(a)) fs.copyFileSync(a + "/" + f, b + "/" + f)', join(dir, 'stage'), join(dir, 'bin')] };
  await launch();
});
afterAll(async () => {
  await app?.close();
  mock?.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

it('links every agent with one button each: prepares the tool, signs in, done', async () => {
  await nav('Agents');
  for (const name of ['Dots', 'Muse', 'Duet', 'Gemini']) {
    await button('연결 다시 확인').click(); // 프로그램이 모두 설치된 뒤에도 로그인 전이면 연동하기로 보여야 한다
    await button(`${name} 연동하기`).click();
    await button(`${name} 다시 로그인`).waitFor({ timeout: 25_000 }).catch(async (e) => { throw new Error(`${await page.getByRole('main').innerText()}\n${e}`); });
  }
}, 100_000);

it('sends one command to four agents and shows every answer inside the app', async () => {
  const command = '따옴표 "a" \'b\' `c` $d %PATH% & calc\n둘째 줄 🎬';
  await nav('Overview');
  await page.getByRole('textbox').fill(command);
  await button('Dots 모델과 생각 깊이').click();
  await page.getByLabel('생각 깊이', { exact: true }).selectOption('high');
  await page.getByLabel('모델', { exact: true }).selectOption('gpt-a');
  await page.keyboard.press('Escape');
  for (const n of ['Dots', 'Muse', 'Duet', 'Gemini']) await button(`${n} 대상으로 선택`).click();
  await button('보내기').click();
  await page.getByRole('article', { name: 'Dots 답변' }).getByText('코덱스 답변 <b>글자</b>').waitFor();
  await page.getByRole('article', { name: 'Duet 답변' }).getByText('클로드 답변').waitFor();
  await page.getByRole('article', { name: 'Muse 답변' }).getByText('뮤즈 답변').waitFor();
  await page.getByRole('article', { name: 'Gemini 답변' }).getByText('제미나이 답변').waitFor();
  expect(calls().map((c) => c.name).sort()).toEqual(['agy', 'claude', 'codex', 'muse']);
  for (const c of calls()) {
    const input = text(c);
    expect(input.endsWith(command)).toBe(true);
    expect(input).toContain('항상 한국어로 답하고');
    expect(c.key).toBeNull(); // 유료 API로 바뀌어 결제되지 않는다
  }
  expect(calls().find((c) => c.name === 'codex').args.join(' ')).toContain('-m gpt-a -c model_reasoning_effort=high');
  // 명령과 답변이 이 PC의 기록 파일에 그대로 남는다
  const saved = readdirSync(join(dir, 'history')).flatMap((f) => JSON.parse(readFileSync(join(dir, 'history', f), 'utf8')));
  expect(saved).toHaveLength(4);
  for (const e of saved) expect(e).toMatchObject({ prompt: command, state: 'done', answer: expect.stringContaining('답변') });
});

it('keeps a suggested memory and shares it with the others, continuing the same conversation', async () => {
  await button('담백한 말투를 좋아한다 기억하기').click();
  await page.getByText('기억했습니다').waitFor();
  await page.getByText(/실제로 .*에게 전송되는 내용/).click();
  await page.getByRole('group', { name: '전송 미리보기' }).getByText('- 담백한 말투를 좋아한다').waitFor();
  await nav('Memory');
  await page.getByText('Duet의 제안').waitFor();
  await page.getByLabel('기억할 내용').fill('여행 릴스를 만든다');
  await page.locator('form').getByRole('button', { name: '기억하기' }).click();
  await page.getByText('직접 적음').waitFor();
  await nav('Overview');
  const before = calls().length;
  await button('보내기').click();
  await page.getByRole('article', { name: 'Dots 답변' }).waitFor();
  await page.getByRole('article', { name: 'Duet 답변' }).waitFor();
  await page.getByRole('article', { name: 'Muse 답변' }).waitFor();
  await page.getByRole('article', { name: 'Gemini 답변' }).waitFor();
  const next = calls().slice(before);
  expect(next).toHaveLength(4);
  for (const c of next) expect(text(c)).toMatch(/- 담백한 말투를 좋아한다\n- 여행 릴스를 만든다/);
  expect(next.filter((c) => ['resume', '--resume', '--conversation'].some((f) => c.args.includes(f))).map((c) => c.name).sort()).toEqual(['agy', 'claude', 'codex']);
}, 40_000);

it('hands a request to Pickle through the sheet and shows the answer when it comes', async () => {
  await nav('Agents');
  await button('Pickle 연결 방법').click();
  await button('연결 코드 복사').click();
  await page.getByText('연결 코드를 복사했습니다').waitFor();
  const token = /TOKEN = '(\w{48})'/.exec(await clipboard())![1]!;
  mock.sheet.token = token;
  const input = page.getByLabel('웹 앱 주소');
  await input.fill('https://evil.test/exec');
  await button('연결').and(page.locator('[type=submit]')).click();
  await page.getByText(/웹 앱 주소가 아닙니다/).waitFor();
  await input.fill(mock.url('sheet.test', '/exec'));
  await button('연결').and(page.locator('[type=submit]')).click();
  await page.getByText(/시트에 연결했습니다/).waitFor();
  await button('Pickle에게 보낼 부탁 복사').click();
  await vi.waitFor(async () => expect(await clipboard()).toContain('add_record'));
  expect(readFileSync(join(dir, 'keys.json'), 'utf8')).not.toContain(token);

  await nav('Overview');
  for (const n of ['Dots', 'Muse', 'Duet', 'Gemini', 'Pickle']) await button(`${n} 대상으로 선택`).click();
  await button('보내기').click();
  await page.getByText(/Pickle: 맡겼습니다/).waitFor();
  const [task] = [...mock.sheet.tasks.values()];
  expect(task!.task).toContain('둘째 줄 🎬');
  await nav('Output');
  task!.status = '진행';
  await page.getByText(/일을 가져가 처리하고/).waitFor({ timeout: 15_000 });
  // 화면을 그대로 두어도 답이 오면 바뀌고, Pickle에서 직접 시킨 일도 들어온다
  Object.assign(task!, { status: '완료', answer: '피클 답변' });
  mock.sheet.records.push({ id: 'p-1', at: new Date().toISOString(), task: '식당 예약해줘', answer: '예약했습니다' });
  await page.getByRole('article', { name: 'Pickle 답변' }).getByText('피클 답변').waitFor({ timeout: 15_000 });
  await page.getByText('식당 예약해줘').waitFor();
});

it('writes a daily report from the stored records, apart from the running conversation', async () => {
  await nav('To-do');
  await page.getByLabel('할 일', { exact: true }).fill('우유 사기');
  await button('추가').click();
  await page.getByText('우유 사기').waitFor();
  await nav('Output');
  await page.getByLabel('리포트를 쓸 에이전트').selectOption('duet');
  const before = calls().length;
  await button('지금 받기').click();
  await button('일일 리포트').click();
  await vi.waitFor(async () => expect(await page.getByRole('article').allInnerTexts()).toEqual([expect.stringContaining('클로드 답변')]), 8000);
  const [c] = calls().slice(before);
  expect(c.name).toBe('claude');
  expect(c.args).not.toContain('--resume');
  expect(c.input).toMatch(/오늘 기록[\s\S]*둘째 줄 🎬[\s\S]*남은 할 일 \(1개\) ===\n- 우유 사기 \(오늘 추가\)/);
});

it('still shows every command and answer after a restart, even when the tools deleted theirs', async () => {
  await app.close();
  rmSync(join(home, 'sessions'), { recursive: true });
  await launch();
  await page.getByRole('region', { name: '결과' }).getByRole('article').first().waitFor(); // Overview에도 최근 답변이 보인다
  await nav('Output');
  await page.getByRole('group', { name: '보기' }).getByRole('button', { name: 'Dots' }).click();
  await page.getByRole('article', { name: 'Pickle 답변' }).first().waitFor({ state: 'detached' }); // 목록이 Dots만 남을 때까지
  await page.getByRole('article', { name: 'Dots 답변' }).first().getByText('코덱스 답변').waitFor();
  expect(await page.locator('.asked').first().innerText()).toContain('둘째 줄 🎬');
});

it('uses the bundled NanumSquare Neo everywhere', async () => {
  await nav('Overview');
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return {
      loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family.replaceAll('"', '')} ${f.weight}`),
      used: [...new Set([...document.querySelectorAll('body *')].map((e) => getComputedStyle(e).fontFamily.split(',')[0]!.replaceAll('"', '')))],
    };
  });
  expect(fonts.loaded).toEqual(expect.arrayContaining(['NanumSquare Neo 400', 'NanumSquare Neo 700']));
  expect(fonts.used).toEqual(['NanumSquare Neo']);
});
