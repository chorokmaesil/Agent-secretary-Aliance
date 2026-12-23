import { ClaudeAdapter } from '../../src/core/adapters/claude-adapter';
import { ResponsesAdapter } from '../../src/core/adapters/responses-adapter';

// 공식 SDK를 그대로 쓰고 네트워크만 가짜로 바꾼다.
interface Seen { url: string; body: Record<string, unknown>; auth: string }
function net(...replies: (Response | Error)[]) {
  const seen: Seen[] = [];
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    seen.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : {}, auth: h.get('authorization') ?? h.get('x-api-key') ?? '' });
    const r = replies.length > 1 ? replies.shift()! : replies[0]!;
    if (r instanceof Error) throw r;
    return r.clone();
  }) as typeof globalThis.fetch;
  return { fetch, seen };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-should-retry': 'false' } });
const response = (over = {}, part: object = { type: 'output_text', text: '답변', annotations: [] }) =>
  ({ id: 'resp_1', object: 'response', status: 'completed', output: [{ type: 'message', role: 'assistant', content: [part] }], ...over });
const cred = { key: 'sk-secret-123456', model: 'm-1' };
const dots = (n: ReturnType<typeof net>, credential = () => cred as typeof cred | null) => new ResponsesAdapter({ credential, baseURL: 'https://api.test/v1', fetch: n.fetch, webSearch: true });
const duet = (n: ReturnType<typeof net>, model = 'claude-opus-5-6') => new ClaudeAdapter({ credential: () => ({ ...cred, model }), baseURL: 'https://api.test', fetch: n.fetch, webSearch: true });

describe('ResponsesAdapter', () => {
  it('sends the text unchanged, stores it at the service, and returns the answer with its id', async () => {
    const n = net(json(200, response()));
    const text = 'a"b `c` ${d}\n둘째 줄';
    expect(await dots(n).send(text)).toEqual({ ok: true, mode: 'answer', answer: { text: '답변', truncated: false }, remoteId: 'resp_1' });
    expect(n.seen[0]).toMatchObject({ url: 'https://api.test/v1/responses', auth: `Bearer ${cred.key}`, body: { model: 'm-1', input: text, store: true } });
    expect(n.seen[0]!.body.tools).toBeUndefined();
  });
  it('uses web search only when asked, and lists the cited sources', async () => {
    const n = net(json(200, response({}, { type: 'output_text', text: '답변', annotations: [{ type: 'url_citation', title: 'T', url: 'https://a.test/1' }, { type: 'url_citation', title: 'X', url: 'javascript:1' }] })));
    const r = await dots(n).send('조사', { webSearch: true });
    expect(n.seen[0]!.body.tools).toEqual([{ type: 'web_search' }]);
    expect(r).toMatchObject({ answer: { text: '답변\n\n출처\n- T: https://a.test/1' } });
  });
  it('sends nothing without a key', async () => {
    const n = net(json(200, response()));
    expect(await dots(n, () => null).send('x')).toEqual({ ok: false, reason: 'no-key' });
    expect(n.seen).toEqual([]);
  });
  it.each([
    [401, {}, 'invalid-key'], [403, {}, 'forbidden'], [404, {}, 'model-not-found'],
    [429, { code: 'insufficient_quota' }, 'no-credit'], [429, {}, 'rate-limited'], [500, {}, 'error'],
  ])('maps http %i %j to %s without leaking the key', async (status, error, reason) => {
    const r = await dots(net(json(status, { error: { message: status === 401 ? `Incorrect key ${cred.key}` : 'msg', ...error } }))).send('x');
    expect(r).toMatchObject({ ok: false, reason });
    expect(JSON.stringify(r)).not.toContain(cred.key);
  });
  it('reports network failure, cancel, refusal and truncation', async () => {
    expect(await dots(net(new TypeError('fetch failed'))).send('x')).toMatchObject({ reason: 'network' });
    const c = new AbortController(); c.abort();
    expect(await dots(net(json(200, response()))).send('x', { signal: c.signal })).toMatchObject({ reason: 'cancelled' });
    expect(await dots(net(json(200, response({}, { type: 'refusal', refusal: 'no' })))).send('x')).toMatchObject({ reason: 'refused' });
    expect(await dots(net(json(200, response({ status: 'incomplete' })))).send('x')).toMatchObject({ answer: { truncated: true } });
  });
  it('loads a stored answer, and says gone only after checking twice', async () => {
    expect(await dots(net(json(200, response()))).load('resp_1')).toMatchObject({ ok: true, answer: { text: '답변' } });
    expect(await dots(net(json(404, {}), json(200, response()))).load('resp_1')).toMatchObject({ ok: true });
    const n = net(json(404, {}));
    expect(await dots(n).load('resp_1')).toEqual({ ok: false, reason: 'gone' });
    expect(n.seen).toHaveLength(2);
    expect(await dots(net(json(401, {}))).load('resp_1')).toMatchObject({ reason: 'invalid-key' });
  });
});

function sse(content: object[], stop_reason: string): Response {
  const ev = (e: { type: string }) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  const events: { type: string; [k: string]: unknown }[] = [
    { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'm', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } },
    ...content.flatMap((b, index) => {
      const { text, ...rest } = b as { text: string };
      return [
        { type: 'content_block_start', index, content_block: { ...rest, text: '' } },
        { type: 'content_block_delta', index, delta: { type: 'text_delta', text } },
        { type: 'content_block_stop', index },
      ];
    }),
    { type: 'message_delta', delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 5 } },
    { type: 'message_stop' },
  ];
  return new Response(events.map(ev).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
const block = (text: string, citations: object[] | null = null) => ({ type: 'text', text, citations });

describe('ClaudeAdapter', () => {
  it('returns the answer and says it is not stored at the service', async () => {
    const n = net(sse([block('안녕')], 'end_turn'));
    expect(await duet(n).send('hi')).toEqual({ ok: true, mode: 'answer', answer: { text: '안녕', truncated: false }, remoteId: null });
    expect(n.seen[0]).toMatchObject({ auth: `Bearer ${cred.key}`, body: { model: 'claude-opus-5-6', fallbacks: 'default', messages: [{ role: 'user', content: 'hi' }] } });
  });
  it('leaves out options that other models may reject', async () => {
    const n = net(sse([block('안녕')], 'end_turn'));
    await duet(n, 'claude-haiku-4-5').send('hi');
    expect(n.seen[0]!.body.fallbacks).toBeUndefined();
  });
  it('continues a paused web search and joins the text', async () => {
    const n = net(sse([block('앞 ')], 'pause_turn'), sse([block('뒤')], 'end_turn'));
    expect(await duet(n).send('조사', { webSearch: true })).toMatchObject({ answer: { text: '앞 뒤' } });
    expect(n.seen[1]!.body.messages).toHaveLength(2);
  });
  it('reports refusal, truncation and bad keys', async () => {
    expect(await duet(net(sse([block('중간')], 'refusal'))).send('x')).toMatchObject({ reason: 'refused' });
    expect(await duet(net(sse([block('중간')], 'max_tokens'))).send('x')).toMatchObject({ answer: { truncated: true } });
    expect(await duet(net(json(401, { type: 'error', error: { type: 'authentication_error', message: 'x' } }))).send('x')).toEqual({ ok: false, reason: 'invalid-key' });
  });
});
