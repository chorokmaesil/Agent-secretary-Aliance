import type { ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { generate } from 'selfsigned';

export interface Received { host: string; method: string; path: string; key: string; cookie: string | undefined; leak: unknown; body: { model?: string; input?: string; store?: boolean; tools?: unknown; messages?: { content: string }[] } }

/** 로컬 HTTPS로 흉내 낸 공식 API들: OpenAI/Meta Responses API(dots.test, muse.test), Claude Messages API(duet.test), 위키백과(wiki.test) */
export interface MockApi {
  url(host: string, path?: string): string;
  /** 서버가 실제로 받은 요청 */
  received: Received[];
  wikiQueries: { query: string; cookie: string | undefined }[];
  /** 서비스에 저장된 답변. 지우면 "서비스에서 삭제된 대화"가 된다. */
  stored: Map<string, unknown>;
  /** 이 호스트는 답하지 않고 기다린다 */
  hang: Set<string>;
  validKey: string;
  /** 이용자의 구글 시트(Apps Script 웹 앱) */
  sheet: { token: string; tasks: Map<string, { task: string; status: string; answer: string }>; records: object[] };
  close(): void;
}

const ANSWER = '첫 줄 <img src=x onerror=alert(1)>\n참고 https://source.test/doc';

export async function startMockApi(): Promise<MockApi> {
  const pems = await generate([{ name: 'commonName', value: 'mock.test' }], { keySize: 2048 });
  const received: Received[] = [];
  const wikiQueries: MockApi['wikiQueries'] = [];
  const stored = new Map<string, unknown>();
  const hang = new Set<string>();
  const validKey = 'sk-e2e-0123456789';
  const sheet: MockApi['sheet'] = { token: '', tasks: new Map(), records: [] };
  let sheetReply = '';
  let next = 0;

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'x-should-retry': 'false', 'set-cookie': 'track=1; Secure' });
    res.end(JSON.stringify(body));
  };

  const server = createServer({ key: pems.private, cert: pems.cert }, async (req, res) => {
    const host = (req.headers.host ?? '').split(':')[0]!;
    const url = new URL(req.url ?? '/', `https://${req.headers.host}`);
    if (host === 'wiki.test') {
      wikiQueries.push({ query: url.searchParams.get('srsearch') ?? '', cookie: req.headers.cookie });
      return json(res, 200, { query: { search: [{ title: '디지털 카메라', snippet: '<span>카메라</span> 설명' }] } });
    }
    if (host === 'sheet.test' && url.pathname === '/echo') return void res.writeHead(200, { 'content-type': 'application/json' }).end(sheetReply);
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    if (host === 'sheet.test') {
      const q = JSON.parse(raw);
      const found = sheet.tasks.get(q.id);
      if (q.action === 'add') sheet.tasks.set(q.id, { task: q.task, status: '대기', answer: '' });
      sheetReply = JSON.stringify(q.token !== sheet.token ? { error: 'unauthorized' }
        : q.action === 'ping' ? { ok: true, tools: true, sync: true, sheetUrl: 'https://docs.google.com/spreadsheets/d/x' }
          : q.action === 'sync' ? { rows: q.ids.filter((id: string) => sheet.tasks.has(id)).map((id: string) => ({ id, ...sheet.tasks.get(id) })), records: sheet.records }
          : q.action === 'add' ? { ok: true } : found ? { status: found.status, answer: found.answer } : { gone: true });
      // 실제 Apps Script처럼 결과를 다른 주소로 넘긴다
      return void res.writeHead(302, { location: '/echo' }).end();
    }
    const key = String(req.headers.authorization ?? '').replace(/^Bearer /, '') || String(req.headers['x-api-key'] ?? '');
    received.push({ host, method: req.method!, path: url.pathname, key, cookie: req.headers.cookie, leak: req.headers['x-leak'], body: raw ? JSON.parse(raw) : {} });

    if (key !== validKey) return json(res, 401, { error: { type: 'authentication_error', message: `bad key ${key}` } });
    if (url.pathname === '/v1/models') return json(res, 200, { object: 'list', data: [], has_more: false });
    if (hang.has(host)) return;
    if (url.pathname === '/v1/responses') {
      const body = { id: `resp_${++next}`, object: 'response', status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: ANSWER, annotations: [] }] }] };
      stored.set(body.id, body);
      return json(res, 200, body);
    }
    if (url.pathname.startsWith('/v1/responses/')) {
      const found = stored.get(url.pathname.slice('/v1/responses/'.length));
      return found ? json(res, 200, found) : json(res, 404, { error: { message: 'not found' } });
    }
    if (url.pathname === '/v1/messages') {
      const events = [
        { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'm', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '클로드 ' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '답변' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } },
        { type: 'message_stop' },
      ];
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const e of events) {
        res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
        await new Promise((r) => setTimeout(r, 20));
      }
      return res.end();
    }
    json(res, 404, { error: { message: 'no route' } });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  return {
    received, wikiQueries, stored, hang, validKey, sheet,
    url: (host, path = '/') => `https://${host}:${port}${path}`,
    close: () => { server.closeAllConnections(); server.close(); },
  };
}
