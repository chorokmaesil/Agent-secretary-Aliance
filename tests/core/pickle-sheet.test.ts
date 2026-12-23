import { runInNewContext } from 'node:vm';
import { appsScript, isSheetUrl, pickleApiPrompt, picklePrompt, PickleSheetAdapter } from '../../src/core/adapters/pickle-sheet';

/** 이용자가 붙여넣을 Apps Script를 그대로 실행하는 가짜 구글 시트 */
function fakeSheet(token: string) {
  const rows: string[][] = [];
  const range = (r: number, c: number, n = 1, m = 1) => ({
    getDisplayValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => rows[r - 1 + i]?.[c - 1 + j] ?? '')),
    setNumberFormat: () => {},
    setValues: (v: string[][]) => v.forEach((row, i) => { row.forEach((x, j) => { (rows[r - 1 + i] ??= [])[c - 1 + j] = x; }); }),
  });
  const sheet = { getLastRow: () => rows.length, appendRow: (r: string[]) => rows.push(r), getRange: range };
  const ctx: Record<string, unknown> = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet, getUrl: () => 'https://docs.google.com/spreadsheets/d/x' }) },
    Utilities: { getUuid: () => 'uuid' },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t: string) => ({ setMimeType: () => t }) },
  };
  runInNewContext(appsScript(token), ctx);
  const post = (body: string, key?: string) => (ctx.doPost as (e: unknown) => string)({ postData: { contents: body }, parameter: key === undefined ? {} : { key } });
  const tool = (key: string, body: object) => JSON.parse(post(JSON.stringify(body), key));
  return { rows, tool, fetch: (async (_u: string, init: RequestInit) => new Response(post(init.body as string))) as unknown as typeof fetch };
}
const link = { url: 'https://script.google.com/macros/s/AK/exec', token: 'secret' };

it('writes the request to the sheet, then reads the answer Pickle fills in', async () => {
  const s = fakeSheet('secret');
  const a = new PickleSheetAdapter({ link: () => link, fetch: s.fetch });
  expect(await a.ping(link)).toEqual({ ok: true, tools: true, sync: true, sheetUrl: 'https://docs.google.com/spreadsheets/d/x' });
  const sent = await a.send('일정 정리해줘');
  expect(sent).toMatchObject({ ok: true, mode: 'pending' });
  const id = sent.ok && sent.mode === 'pending' ? sent.remoteId : '';
  expect(s.rows[1]).toMatchObject({ 0: id, 2: '일정 정리해줘', 3: '대기' });
  expect(await a.load(id)).toEqual({ ok: false, reason: 'pending', started: false });
  s.rows[1]![4] = '정리했습니다';
  expect(await a.load(id)).toEqual({ ok: false, reason: 'pending', started: false }); // 완료로 바뀌기 전에는 쓰는 중이다
  s.rows[1]![3] = '완료';
  expect(await a.load(id)).toEqual({ ok: true, answer: { text: '정리했습니다', truncated: false } });
  s.rows.pop();
  expect(await a.load(id)).toEqual({ ok: false, reason: 'gone' });
});

it('lets Pickle take tasks and answer and nothing else', async () => {
  const s = fakeSheet('secret');
  const a = new PickleSheetAdapter({ link: () => link, fetch: s.fetch });
  const prompt = pickleApiPrompt(link);
  const key = /exec\?key=([0-9a-f]{48})\n/.exec(prompt)![1]!;
  expect(prompt).not.toContain('secret');
  const sent = await a.send('=1+1 일정 정리');
  const id = sent.ok && sent.mode === 'pending' ? sent.remoteId : '';
  const call = (tool: string, args: object = {}) => s.tool(key, { tool, ...args });
  expect(call('get_tasks').tasks).toMatchObject([{ id, task: '=1+1 일정 정리', started: false }]);
  expect(call('get_tasks').tasks).toMatchObject([{ id, started: true }]); // 끝내지 못한 일은 다시 준다
  expect((await a.sync([id, 'zz']))!.results).toEqual(new Map([[id, { ok: false, reason: 'pending', started: true }], ['zz', { ok: false, reason: 'gone' }]]));
  expect(call('submit_answer', { id: 'other', answer: 'x' }).error).toContain('unknown id');
  expect(call('submit_answer', { id, answer: '정리했습니다' })).toEqual({ ok: true });
  expect(await a.load(id)).toEqual({ ok: true, answer: { text: '정리했습니다', truncated: false } });
  expect(call('get_tasks').tasks).toEqual([]);
  expect(call('add_record', { task: ' ', answer: 'x' }).error).toContain('empty');
  expect(call('add_record', { task: '식당 예약', answer: '했습니다' })).toEqual({ ok: true });
  expect(await a.sync([id])).toMatchObject({ results: new Map([[id, { ok: true, answer: { text: '정리했습니다', truncated: false } }]]), records: [{ id: 'p-uuid', task: '식당 예약', answer: '했습니다' }] });
  expect(call('get_tasks').tasks).toEqual([]); // 기록은 할 일로 다시 주지 않는다
  expect(pickleApiPrompt(link, false)).not.toContain('add_record');
  // 틀린 열쇠로는 아무것도 못 하고, Pickle의 열쇠로는 앱인 척할 수 없다
  for (const k of ['', 'secret', 'x']) expect(s.tool(k, { tool: 'get_tasks' })).toEqual({ error: 'unauthorized' });
  expect(await new PickleSheetAdapter({ link: () => ({ ...link, token: key }), fetch: s.fetch }).send('x')).toMatchObject({ ok: false });
});

it('does nothing for a caller without the token', async () => {
  const s = fakeSheet('other');
  const a = new PickleSheetAdapter({ link: () => link, fetch: s.fetch });
  expect(await a.send('x')).toMatchObject({ ok: false, reason: 'error', detail: expect.stringContaining('코드') });
  expect(s.rows).toEqual([]);
});

it('asks one by one when the sheet still has the old code', async () => {
  let n = 0;
  const a = new PickleSheetAdapter({ link: () => link, fetch: (async () => { n++; return new Response('{"gone":true}'); }) as unknown as typeof fetch });
  expect([await a.sync(['x']), await a.sync(['x']), n]).toEqual([null, null, 1]);
});

it('explains a missing link, a wrong deployment and no network', async () => {
  const make = (f: () => Promise<Response>) => new PickleSheetAdapter({ link: () => link, fetch: f as unknown as typeof fetch });
  expect(await new PickleSheetAdapter({ link: () => null, fetch }).send('x')).toEqual({ ok: false, reason: 'not-connected' });
  const page = (html: string, status = 200, url = link.url) => async () => Object.defineProperty(new Response(html, { status }), 'url', { value: url });
  expect(await make(page('<title>로그인</title>', 200, 'https://accounts.google.com/v3/signin')).ping(link)).toMatchObject({ detail: expect.stringContaining('"모든 사용자"로 바꿔') });
  expect(await make(page('<p>스크립트 함수를 찾을 수 없음: doPost</p>')).ping(link)).toMatchObject({ detail: expect.stringContaining('새 버전') });
  expect(await make(page('<p>없음</p>', 404)).ping(link)).toMatchObject({ detail: expect.stringContaining('배포가 없습니다') });
  expect(await make(page('<style>x{}</style><p>잠시 오류</p>', 500)).send('x')).toMatchObject({ detail: expect.stringContaining('(구글 응답 500: 잠시 오류)') });
  let n = 0;
  expect(await make(async () => new Response(n++ ? '{"ok":true,"sheetUrl":"u"}' : '<p>오류</p>')).ping(link)).toMatchObject({ ok: true }); // 일시 오류는 다시 해 본다
  expect(await make(async () => { throw new TypeError('fetch failed'); }).send('x')).toEqual({ ok: false, reason: 'network' });
});

it('accepts only Google Apps Script addresses', () => {
  expect(isSheetUrl(link.url)).toBe(true);
  for (const u of ['http://script.google.com/macros/s/AK/exec', 'https://script.google.com.evil.test/macros/s/AK/exec', 'https://script.google.com/macros/s/AK/exec#x', 'https://evil.test/']) expect(isSheetUrl(u)).toBe(false);
  expect(picklePrompt('https://docs.google.com/x')).toContain('https://docs.google.com/x');
});
