import { createHash, randomUUID } from 'node:crypto';
import { toFailure, type AgentAdapter, type Failure, type LoadResult, type SendOptions, type SendResult } from './adapter';

/**
 * Pickle은 밖에서 직접 부르는 방법이 없다. 이용자의 구글 시트를 우편함으로 쓴다:
 * 앱이 시트에 요청을 적고 → Pickle이 스크립트의 주소를 불러 일을 가져가고 답을 보내고 → 앱이 그 답을 가져온다.
 * 스크립트는 구글에서 돌기 때문에 이용자의 PC를 인터넷에 열지 않는다.
 * MCP로 만들지 않은 이유: Apps Script는 응답을 302로 넘기는데 공식 MCP 클라이언트가 POST의 302를 따라가지 않는다.
 */
export interface SheetLink { url: string; token: string }
/** Pickle에서 직접 시킨 일의 기록 */
export interface PickleRecord { id: string; at: string; task: string; answer: string }
export interface PickleSync { results: Map<string, LoadResult>; records: PickleRecord[] }

const HEADERS = ['ID', '시각', '요청', '상태', '답변'];

/** Pickle에게 주는 열쇠. 맡긴 일을 읽고 답과 기록을 쓰는 것만 되고, 이 열쇠로 앱의 token을 알아낼 수 없다. */
const pickleKey = (token: string) => createHash('sha256').update(`${token}:pickle`).digest('hex').slice(0, 48);

/** 이용자가 자기 구글 시트의 Apps Script에 붙여넣는 코드. token을 모르면 아무 일도 하지 않는다. */
export function appsScript(token: string): string {
  return `// Agent Alliance와 Pickle을 잇는 우편함. 이 코드와 웹 앱 주소는 비밀번호처럼 다루세요.
var TOKEN = '${token}';
var PICKLE_KEY = '${pickleKey(token)}';
function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var s = ss.getSheetByName('Tasks') || ss.insertSheet('Tasks', 0);
  if (s.getLastRow() === 0) s.appendRow(${JSON.stringify(HEADERS)});
  return s;
}
function row_(s, id) {
  var n = s.getLastRow() - 1;
  if (n < 1) return 0;
  var ids = s.getRange(2, 1, n, 1).getDisplayValues();
  for (var i = n - 1; i >= 0; i--) if (ids[i][0] === id) return i + 2;
  return 0;
}
function run_(q) {
  if (q.token !== TOKEN) return { error: 'unauthorized' };
  var s = sheet_();
  if (q.action === 'ping') return { ok: true, tools: true, sync: true, sheetUrl: SpreadsheetApp.getActiveSpreadsheet().getUrl() };
  if (q.action === 'add') {
    var r = s.getRange(s.getLastRow() + 1, 1, 1, 5);
    r.setNumberFormat('@'); // 요청이 수식으로 실행되지 않게 글자로만 넣는다
    r.setValues([[q.id, new Date().toISOString(), q.task, '대기', '']]);
    return { ok: true };
  }
  if (q.action === 'sync') {
    var all = s.getLastRow() < 2 ? [] : s.getRange(2, 1, s.getLastRow() - 1, 5).getDisplayValues();
    return {
      rows: all.filter(function (v) { return q.ids.indexOf(v[0]) >= 0; }).map(function (v) { return { id: v[0], status: v[3], answer: v[4] }; }),
      records: all.filter(function (v) { return v[0].indexOf('p-') === 0; }).slice(-50).map(function (v) { return { id: v[0], at: v[1], task: v[2], answer: v[4] }; })
    };
  }
  var n = row_(s, q.id);
  if (!n) return { gone: true };
  var v = s.getRange(n, 4, 1, 2).getDisplayValues()[0];
  return { status: v[0], answer: v[1] };
}
// Pickle이 부르는 일: 맡긴 일 가져오기, 답 보내기, Pickle에서 직접 한 일 남기기
function tool_(name, a) {
  var s = sheet_();
  if (name === 'get_tasks') {
    var n = s.getLastRow() - 1, list = [];
    var v = n < 1 ? [] : s.getRange(2, 1, n, 5).getDisplayValues();
    for (var i = 0; i < v.length; i++) if (v[i][0] && v[i][3] !== '완료') {
      list.push({ id: v[i][0], requested_at: v[i][1], task: v[i][2], started: v[i][3] === '진행' });
      s.getRange(i + 2, 4, 1, 1).setValues([['진행']]);
    }
    return { tasks: list };
  }
  if (name === 'add_record') {
    if (!String(a.task || '').trim() || !String(a.answer || '').trim()) throw new Error('task or answer is empty');
    var c = s.getRange(s.getLastRow() + 1, 1, 1, 5);
    c.setNumberFormat('@');
    c.setValues([['p-' + Utilities.getUuid(), new Date().toISOString(), String(a.task).slice(0, 49000), '완료', String(a.answer).slice(0, 49000)]]);
    return { ok: true };
  }
  if (name !== 'submit_answer') throw new Error('unknown tool');
  var row = row_(s, String(a.id));
  if (!row) throw new Error('unknown id');
  if (!String(a.answer || '').trim()) throw new Error('answer is empty');
  var r = s.getRange(row, 4, 1, 2);
  r.setNumberFormat('@');
  r.setValues([['완료', String(a.answer).slice(0, 49000)]]); // 시트 한 칸의 한도는 5만 자
  return { ok: true };
}
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var out;
  try {
    var q = JSON.parse(e.postData.contents);
    var key = e.parameter && e.parameter.key;
    out = key === undefined ? run_(q) : key === PICKLE_KEY ? tool_(q.tool, q) : { error: 'unauthorized' };
  } catch (err) { out = { error: String(err) }; } finally { lock.releaseLock(); }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
`;
}

/** Pickle에게 한 번 보내는 연결 부탁. 되돌리기 어려운 일은 하지 않게 한다. */
export function pickleApiPrompt({ url, token }: SheetLink, records = true): string {
  return `내 PC 프로그램 "Agent Alliance"와 연결해줘. 네 컴퓨터에서 아래 주소를 curl로 부르면 돼.
주소: ${url}?key=${pickleKey(token)}
주소에 열쇠가 들어 있어. 비밀번호처럼 다루고 다른 곳에 보여 주지 마.

맡긴 일 가져오기 (get_tasks):
curl -sL -H 'Content-Type: application/json' -d '{"tool":"get_tasks"}' '주소'
→ {"tasks":[{"id":"…","task":"할 일","started":false}]}

결과 보내기 (submit_answer):
curl -sL -H 'Content-Type: application/json' -d '{"tool":"submit_answer","id":"…","answer":"결과"}' '주소'
→ {"ok":true}
${records ? `
내가 너에게 직접 시킨 일 남기기 (add_record):
curl -sL -H 'Content-Type: application/json' -d '{"tool":"add_record","task":"내가 시킨 말","answer":"결과"}' '주소'
→ {"ok":true}

` : ''}-L은 꼭 넣고 -X POST는 넣지 마. 결과가 길거나 따옴표가 있으면 JSON 파일로 저장해서 -d @파일 로 보내줘.

5분마다, 그리고 내가 확인해 달라고 할 때 이렇게 해줘.
1. get_tasks로 맡긴 일을 가져온다.
2. 하나씩 처리하고, 끝날 때마다 바로 submit_answer로 id와 결과를 보낸다. 모아서 보내지 마.
3. 다 끝나면 get_tasks를 한 번 더 불러서, 그사이에 온 일이 있으면 이어서 처리한다.
${records ? `
내가 이 대화창에서 너에게 직접 시킨 일도 끝나면 add_record로 한 번만 남겨줘. PC 프로그램의 기록과 같아야 해. get_tasks로 받은 일, 이 연결에 대한 이야기, 비밀번호나 결제 정보는 남기지 마.
` : ''}
맡긴 일이 없으면 나에게 알리지 않아도 돼. 결제, 예약 확정, 메시지 발송처럼 되돌리기 어려운 일은 하지 말고, 확인이 필요하다고 결과에 적어줘.
지금 get_tasks가 되는지 확인하고 알려줘.`;
}

/** 이 기능이 없는 예전 연결 코드를 쓰는 시트에서 보내는 부탁 */
export function picklePrompt(sheetUrl: string): string {
  return `앞으로 5분마다 이 구글 시트의 "Tasks" 탭을 확인해줘.
${sheetUrl}

상태가 "대기"인 줄이 있으면 이렇게 해줘.
1. 상태를 "진행"으로 바꾼다.
2. "요청" 칸의 내용을 처리한다.
3. 결과를 같은 줄의 "답변" 칸에 적고, 마지막에 상태를 "완료"로 바꾼다.

"완료"인 줄은 건드리지 마. 결제, 예약 확정, 메시지 발송처럼 되돌리기 어려운 일은 하지 말고, 확인이 필요하다고 답변에 적어줘.`;
}

export class PickleSheetAdapter implements AgentAdapter {
  readonly mode = 'account';
  /** 시트의 코드가 예전 것이면 false. 다시 연결을 확인할 때까지 하나씩 묻는다 */
  private canSync = true;
  constructor(private readonly opts: { link: () => SheetLink | null; fetch: typeof globalThis.fetch }) {}

  private async call(link: SheetLink, body: object, signal?: AbortSignal): Promise<Record<string, unknown>> {
    const timeout = AbortSignal.timeout(40_000);
    const res = await this.opts.fetch(link.url, {
      method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: link.token, ...body }), signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    const text = await res.text();
    try { return JSON.parse(text) as Record<string, unknown>; } catch { throw new Error(explainPage(res.status, res.url, text)); }
  }

  /** 연결을 확인하고 시트 주소를 받는다. */
  async ping(link: SheetLink): Promise<{ ok: true; sheetUrl: string; tools: boolean; sync: boolean } | Failure> {
    try {
      // 구글이 가끔 일시 오류 페이지를 준다. 확인은 여러 번 해도 되므로 한 번 더 해 본다
      const r = await this.call(link, { action: 'ping' }).catch(() => this.call(link, { action: 'ping' }));
      return r.ok === true && typeof r.sheetUrl === 'string' ? { ok: true, sheetUrl: r.sheetUrl, tools: r.tools === true, sync: this.canSync = r.sync === true } : failure(r);
    } catch (e) { return offline(e); }
  }

  async send(text: string, { signal }: SendOptions = {}): Promise<SendResult> {
    const link = this.opts.link();
    if (!link) return { ok: false, reason: 'not-connected' };
    const id = randomUUID();
    try {
      const added = await this.call(link, { action: 'add', id, task: text }, signal);
      return added.ok === true ? { ok: true, mode: 'pending', remoteId: id } : failure(added);
    } catch (e) { return offline(e); }
  }

  /** 맡긴 일들의 상태와, Pickle에서 직접 한 일을 한 번에 가져온다. 시트의 코드가 예전 것이거나 연결 전이면 null */
  async sync(ids: string[]): Promise<PickleSync | null> {
    const link = this.opts.link();
    if (!link || !this.canSync) return null;
    const r = await this.call(link, { action: 'sync', ids });
    if (r.error) throw new Error(String(r.error));
    if (!Array.isArray(r.rows) || !Array.isArray(r.records)) { this.canSync = false; return null; }
    const found = new Map((r.rows as Record<string, unknown>[]).map((v) => [String(v.id), v]));
    return {
      results: new Map(ids.map((id) => [id, found.has(id) ? toResult(found.get(id)!) : { ok: false, reason: 'gone' }])),
      records: (r.records as Record<string, unknown>[]).map((v) => ({ id: String(v.id), at: String(v.at), task: String(v.task), answer: String(v.answer) })),
    };
  }

  async load(id: string): Promise<LoadResult> {
    const link = this.opts.link();
    if (!link) return { ok: false, reason: 'not-connected' };
    try {
      const r = await this.call(link, { action: 'get', id });
      if (r.gone) return { ok: false, reason: 'gone' };
      if (r.error) return failure(r);
      return toResult(r);
    } catch (e) { return offline(e); }
  }
}

/** 구글이 JSON 대신 안내 페이지를 주었을 때, 무엇을 고쳐야 하는지 알려 준다. */
function explainPage(status: number, url: string, html: string): string {
  const page = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/&[#\w]+;/g, ' ').replace(/\s+/g, ' ').trim();
  const why = /^https:\/\/accounts\.google\.com\//.test(url) || status === 401 || status === 403
    ? '구글이 로그인을 요구합니다. [배포 → 배포 관리 → 연필]에서 액세스 권한을 "모든 사용자"로 바꿔 주세요. "Google 계정이 있는 모든 사용자"는 안 됩니다'
    : /doPost/.test(page)
      ? '배포된 코드에 연결 코드가 없습니다. 붙여넣고 저장(Ctrl+S)한 뒤 [배포 관리 → 연필 → 버전: 새 버전 → 배포]를 눌러 주세요'
      : status === 404
        ? '이 주소의 배포가 없습니다. [배포 관리]에서 웹 앱 주소를 다시 복사해 2번에 넣어 주세요'
        : '구글이 시트 대신 안내 페이지를 보냈습니다. 잠시 뒤 다시 해 보고, 계속되면 [배포 관리]에서 액세스 권한과 주소를 확인해 주세요';
  return `${why} (구글 응답 ${status}: ${page.slice(0, 120) || '내용 없음'})`;
}

function toResult(r: Record<string, unknown>): LoadResult {
  const text = String(r.answer ?? '');
  return r.status === '완료' && text.trim() ? { ok: true, answer: { text, truncated: false } } : { ok: false, reason: 'pending', started: r.status === '진행' };
}

function failure(r: Record<string, unknown>): Failure {
  return r.error === 'unauthorized'
    ? { ok: false, reason: 'error', detail: '시트의 코드가 맞지 않습니다. 코드를 다시 복사해 붙여넣고 새 버전으로 배포해 주세요' }
    : { ok: false, reason: 'error', detail: String(r.error ?? '알 수 없는 응답').slice(0, 200) };
}

function offline(e: unknown): Failure {
  const f = toFailure(e);
  return e instanceof TypeError || /net::ERR/.test(f.detail ?? '') ? { ok: false, reason: 'network' } : f;
}

const SCRIPT_URL = /^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/;
export const isSheetUrl = (url: string) => SCRIPT_URL.test(url);
