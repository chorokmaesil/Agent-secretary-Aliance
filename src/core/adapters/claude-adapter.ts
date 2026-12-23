import Anthropic from '@anthropic-ai/sdk';
import { toFailure, withSources, type AgentAdapter, type LoadResult, type SendOptions, type SendResult } from './adapter';
import type { ApiOptions } from './responses-adapter';

const TIMEOUT_MS = 10 * 60_000;
const MAX_TOKENS = 64_000;
/** 웹 검색이 길어지면 서버가 pause_turn으로 끊는다. 이어 달라고 요청하는 최대 횟수 */
const MAX_CONTINUES = 4;
/** 거절됐을 때 서버가 다른 모델로 한 번 더 시도하는 기능을 지원하는 모델 */
const FALLBACK_MODELS = new Set(['claude-opus-5-6', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-6', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5-1']);

/** Claude Messages API. 서비스가 대화를 저장하지 않으므로 답변은 지금 화면에서만 볼 수 있다. */
export class ClaudeAdapter implements AgentAdapter {
  readonly mode = 'api';
  constructor(private readonly opts: ApiOptions) {}

  async send(text: string, { webSearch, signal }: SendOptions = {}): Promise<SendResult> {
    const cred = this.opts.credential();
    if (!cred) return { ok: false, reason: 'no-key' };
    const client = new Anthropic({ apiKey: cred.key, authToken: null, baseURL: this.opts.baseURL, fetch: this.opts.fetch, timeout: TIMEOUT_MS, maxRetries: 1 });
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: text }];
    let answer = '';
    const sources: { title: string; url: string }[] = [];
    try {
      for (let turn = 0; ; turn++) {
        const res = await client.beta.messages.stream(
          {
            model: cred.model, max_tokens: MAX_TOKENS, messages,
            ...(FALLBACK_MODELS.has(cred.model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
            ...(webSearch && this.opts.webSearch ? { tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 5 }] } : {}),
          },
          { signal },
        ).finalMessage();
        if (res.stop_reason === 'refusal') return { ok: false, reason: 'refused' };
        for (const block of res.content) {
          if (block.type !== 'text') continue;
          answer += block.text;
          for (const c of block.citations ?? []) if (c.type === 'web_search_result_location') sources.push({ title: c.title ?? '', url: c.url });
        }
        if (res.stop_reason === 'pause_turn' && turn < MAX_CONTINUES) {
          messages.push({ role: 'assistant', content: res.content });
          continue;
        }
        if (!answer.trim()) return { ok: false, reason: 'error', detail: '빈 답변' };
        const truncated = res.stop_reason === 'max_tokens' || res.stop_reason === 'pause_turn';
        return { ok: true, mode: 'answer', answer: { text: withSources(answer, sources), truncated }, remoteId: null };
      }
    } catch (e) {
      return toFailure(e);
    }
  }

  async load(): Promise<LoadResult> {
    return { ok: false, reason: 'gone' };
  }
}
