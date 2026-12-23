import type { AgentAdapter, LoadResult, SendResult } from './adapter';

/** API 키가 없는 서비스. 아무것도 보내지 않고, 사용자가 직접 붙여넣을 내용만 돌려준다. */
export const webAdapter: AgentAdapter = {
  mode: 'web',
  async send(text: string): Promise<SendResult> { return { ok: true, mode: 'web', text }; },
  async load(): Promise<LoadResult> { return { ok: false, reason: 'no-key' }; },
};
