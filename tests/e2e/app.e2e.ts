import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { launchApp } from './launch';
import { startMockApi, type MockApi } from './mock-api';

// 빌드된 앱을 실제 Electron으로 실행한다. 화면 → preload → IPC → 메인 → 공식 SDK → 서버까지 모두 진짜 경로다.
let mock: MockApi;
let app: ElectronApplication;
let page: Page;
let dir: string;
const dataFile = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'));

async function launch(): Promise<void> {
  ({ app, page } = await launchApp(dir, {
    userData: dir, wikipediaApi: mock.url('wiki.test', '/w/api.php'),
    apiBase: { dots: mock.url('dots.test', '/v1'), muse: mock.url('muse.test', '/v1'), duet: mock.url('duet.test', '').replace(/\/$/, '') },
  }, { OPENAI_CUSTOM_HEADERS: 'X-Leak: 1', ANTHROPIC_CUSTOM_HEADERS: 'X-Leak: 1' }));
}

const opened = () => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened);
const clipboard = () => app.evaluate(({ clipboard: c }) => c.readText());
const nav = (name: string) => page.getByRole('navigation').getByRole('button', { name }).click();
const button = (name: string | RegExp) => page.getByRole('button', { name });
const sent = () => mock.received.filter((r) => r.method === 'POST');

async function registerKey(name: string, key: string): Promise<void> {
  await openKeys();
  await button(`${name} API 키 등록`).click();
  await page.getByLabel('API 키', { exact: true }).fill(key);
  await button('확인하고 연결').click();
}
/** 접혀 있는 유료 API 구역을 편다 */
async function openKeys(): Promise<void> {
  if (!(await page.locator('details').getAttribute('open').then((v) => v !== null))) await page.locator('summary').click();
}
async function select(...names: string[]): Promise<void> {
  for (const n of names) await button(`${n} 대상으로 선택`).click();
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'agent-alliance-e2e-'));
  mock = await startMockApi();
  await launch();
});
afterAll(async () => {
  await app?.close();
  mock?.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

it('before connecting: sends nothing by itself, copies the composed text and opens the official site', async () => {
  await page.getByRole('textbox').fill('첫 명령');
  await select('Muse');
  await button('보내기').click();
  await page.getByText(/연결되지 않아 보내지 않았습니다/).waitFor();
  expect(await opened()).toEqual([]);
  await button('복사하고 Meta AI 열기').click();
  await vi.waitFor(async () => expect(await opened()).toEqual(['https://www.meta.ai/']));
  expect((await clipboard()).replaceAll('\r', '')).toMatch(/항상 한국어로 답하고[\s\S]*첫 명령$/);
  expect(mock.received).toEqual([]);
  await select('Muse');
});

it('checks the key with the service before saving, and never writes it in plain text or shows it to the page', async () => {
  await nav('Agents');
  await registerKey('Dots', 'sk-wrong-0123456789');
  await page.getByText(/API 키가 올바르지 않습니다/).waitFor();
  expect(existsSync(join(dir, 'keys.json'))).toBe(false);
  await button('취소').click();
  for (const name of ['Dots', 'Duet']) {
    await registerKey(name, mock.validKey);
    await button(`${name} 키 삭제`).waitFor();
  }
  const file = readFileSync(join(dir, 'keys.json'), 'utf8');
  expect(file).not.toContain(mock.validKey);
  expect(file).not.toContain(Buffer.from(mock.validKey).toString('base64'));
  const status = await page.evaluate(() => (window as never as { api: Record<string, () => Promise<unknown>> }).api['agents:status']!());
  expect(JSON.stringify(status)).not.toContain(mock.validKey);
  expect(sent()).toEqual([]); // 확인만으로는 답변을 만들지 않는다
});

it('delivers instructions + command unchanged to both APIs and shows the answers as text', async () => {
  const command = '따옴표 "a" \'b\' `c` ${d} \\n\n둘째 줄 <b>태그</b>';
  await nav('Overview');
  await page.getByRole('textbox').fill(command);
  await select('Dots', 'Duet');
  await button('보내기').click();
  const dots = page.getByRole('article', { name: 'Dots 답변' });
  await dots.getByText('첫 줄 <img src=x onerror=alert(1)>').waitFor(); // HTML로 해석하지 않는다
  expect(await dots.locator('img').count()).toBe(0);
  await page.getByRole('article', { name: 'Duet 답변' }).getByText('클로드 답변').waitFor();

  const [a, b] = ['dots.test', 'duet.test'].map((h) => sent().find((r) => r.host === h)!);
  for (const text of [a!.body.input!, b!.body.messages![0]!.content]) {
    expect(text.endsWith(command)).toBe(true);
    expect(text).toContain('항상 한국어로 답하고');
  }
  expect(a!.body.store).toBe(true);
  expect(mock.received.every((r) => r.cookie === undefined && r.leak === undefined)).toBe(true);

  await dots.getByRole('link').click();
  await vi.waitFor(async () => expect((await opened()).at(-1)).toBe('https://source.test/doc'));
  await dots.getByRole('button', { name: '답변 복사' }).click();
  await dots.getByText('복사했습니다.').waitFor();
  expect(await clipboard()).toContain('첫 줄 <img');
});

it('stores the command and answers on this PC only, in the history folder', async () => {
  const refs = dataFile('conversations.json');
  expect(refs).toHaveLength(1); // Claude API는 이어서 물을 대화 번호가 없다
  expect(Object.keys(refs[0]).sort()).toEqual(['agent', 'at', 'id', 'remoteId', 'title']);
  const saved = readdirSync(join(dir, 'history')).map((f) => readFileSync(join(dir, 'history', f), 'utf8')).join();
  expect(saved).toContain('둘째 줄');
  expect(saved).toContain('첫 줄 <img');
  expect(saved).not.toContain(mock.validKey);
});

it('stops a request that is still waiting', async () => {
  mock.hang.add('dots.test');
  await select('Duet');
  await button('보내기').click();
  await page.getByText('Dots 답변을 기다리고 있습니다.').waitFor();
  await button('중지').click();
  await page.getByText('Dots: 중지했습니다').waitFor();
  mock.hang.clear();
});

it('finds links for a research todo ahead of time and hands it to an agent with web search', async () => {
  await nav('To-do');
  await page.getByLabel('할 일', { exact: true }).fill('촬영 카메라 가격 조사');
  await button('추가').click();
  await page.getByRole('link', { name: /디지털 카메라/ }).click();
  await vi.waitFor(async () => expect((await opened()).at(-1)).toContain('https://ko.wikipedia.org/wiki/'));
  expect(mock.wikiQueries).toEqual([{ query: '촬영 카메라 가격', cookie: undefined }]);
  await page.getByRole('link', { name: /네이버 검색/ }).click();
  await vi.waitFor(async () => expect((await opened()).at(-1)).toContain('https://search.naver.com/'));

  await page.getByRole('group', { name: /조사 맡기기/ }).getByRole('button', { name: 'Dots' }).click();
  await page.getByRole('article', { name: 'Dots 답변' }).waitFor();
  expect(sent().at(-1)!.body).toMatchObject({ input: expect.stringContaining('할 일: 촬영 카메라 가격 조사'), tools: [{ type: 'web_search' }] });
});

it('keeps keys, todos and answers after a restart, without asking the service again', async () => {
  await app.close();
  mock.stored.clear(); // 서비스에서 지워져도 이 PC의 기록은 남는다
  await launch();
  const before = mock.received.length;
  await nav('To-do');
  await button('조사 결과 보기').click();
  await page.getByRole('article', { name: 'Dots 답변' }).getByText('첫 줄').waitFor();
  expect(mock.received).toHaveLength(before);
});

it('deletes the history from disk after a confirmation', async () => {
  await nav('Output');
  await button('모든 기록 삭제').click();
  await button('모든 기록 삭제 확인').click();
  await page.getByText(/아직 답변이 없습니다/).waitFor();
  expect(readdirSync(join(dir, 'history'))).toEqual([]);
  expect(dataFile('conversations.json')).toEqual([]);
});

it('goes back to direct open after the key is deleted', async () => {
  await nav('Agents');
  await openKeys();
  await button('Dots 키 삭제').click();
  await button('Dots 키 삭제 확인').click();
  await button('Dots API 키 등록').waitFor();
  expect(Object.keys(dataFile('keys.json'))).toEqual(['duet']);
});

it('keeps the app window locked down', async () => {
  const count = (await opened()).length;
  const [globals, permission] = await page.evaluate(async () => {
    window.open('ms-settings:privacy');
    location.href = 'https://evil.test/';
    return [[typeof (window as never as { require: unknown }).require, typeof (window as never as { process: unknown }).process].join(), await Notification.requestPermission()];
  });
  expect([globals, permission]).toEqual(['undefined,undefined', 'denied']);
  expect(page.url()).toMatch(/^file:/);
  expect(await opened()).toHaveLength(count);
});
