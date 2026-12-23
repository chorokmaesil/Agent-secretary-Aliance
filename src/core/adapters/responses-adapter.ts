import OpenAI from 'openai';
import { toFailure, withSources, type AgentAdapter, type Answer, type Credential, type LoadResult, type SendOptions, type SendResult } from './adapter';

export interface ApiOptions {
  credential: () => Credential | null;
  baseURL: string;
  fetch?: typeof globalThis.fetch;
  /** 공식 웹 검색 도구를 지원하는지 */
  webSearch?: boolean;
}

const TIMEOUT_MS = 10 * 60_000;
const RELOAD_DELAY_MS = 1000;

type Result = { ok: true; answer: Answer } | { ok: false; reason: 'refused' | 'error'; detail?: string };

function read(res: OpenAI.Responses.Response): Result {
  let text = '';
  let refused = false;
  const sources: { title: string; url: string }[] = [];
  for (const item of res.output ?? []) {
    if (item.type !== 'message') continue;
    for (const part of item.content) {
      if (part.type === 'refusal') refused = true;
      if (part.type !== 'output_text') continue;
      text += part.text;
      for (const a of part.annotations ?? []) if (a.type === 'url_citation') sources.push({ title: a.title, url: a.url });
    }
  }
  if (!text.trim()) return refused ? { ok: false, reason: 'refused' } : { ok: false, reason: 'error', detail: res.error?.message ?? '빈 답변' };
  return { ok: true, answer: { text: withSources(text, sources), truncated: res.status === 'incomplete' } };
}

/** OpenAI와 Meta의 Responses API. 답변은 서비스에 저장(store)되고 앱은 ID만 기억한다. */
export class ResponsesAdapter implements AgentAdapter {
  readonly mode = 'api';
  constructor(private readonly opts: ApiOptions) {}

  private client(key: string): OpenAI {
    return new OpenAI({ apiKey: key, baseURL: this.opts.baseURL, fetch: this.opts.fetch, timeout: TIMEOUT_MS, maxRetries: 1, organization: null, project: null });
  }

  async send(text: string, { webSearch, signal }: SendOptions = {}): Promise<SendResult> {
    const cred = this.opts.credential();
    if (!cred) return { ok: false, reason: 'no-key' };
    try {
      const res = await this.client(cred.key).responses.create(
        { model: cred.model, input: text, store: true, ...(webSearch && this.opts.webSearch ? { tools: [{ type: 'web_search' }] } : {}) },
        { signal },
      );
      const r = read(res);
      return r.ok ? { ok: true, mode: 'answer', answer: r.answer, remoteId: res.id } : r;
    } catch (e) {
      return toFailure(e);
    }
  }

  async load(remoteId: string): Promise<LoadResult> {
    const cred = this.opts.credential();
    if (!cred) return { ok: false, reason: 'no-key' };
    for (let attempt = 0; ; attempt++) {
      try {
        return read(await this.client(cred.key).responses.retrieve(remoteId));
      } catch (e) {
        if (!(e instanceof OpenAI.NotFoundError)) return toFailure(e);
        // 방금 저장된 답변은 잠깐 404일 수 있어 한 번 더 확인한 뒤에 삭제로 본다
        if (attempt > 0) return { ok: false, reason: 'gone' };
        await new Promise((r) => setTimeout(r, RELOAD_DELAY_MS));
      }
    }
  }
}
