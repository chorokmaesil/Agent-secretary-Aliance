import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { toFailure, type Credential, type Failure } from './adapter';

/**
 * 모델 목록을 요청해 키를 확인한다(답변을 만들지 않아 비용이 들지 않는다).
 * 키가 거부된 것이 분명할 때(401)와 연결이 안 될 때만 실패로 본다. 목록 권한만 없는 제한된 키는 통과시킨다.
 */
export async function verifyKey(kind: 'openai' | 'claude', baseURL: string, { key }: Credential, fetch: typeof globalThis.fetch): Promise<Failure | null> {
  const common = { apiKey: key, baseURL, fetch, timeout: 15_000, maxRetries: 1 };
  try {
    if (kind === 'claude') await new Anthropic({ ...common, authToken: null }).models.list({ limit: 1 });
    else await new OpenAI({ ...common, organization: null, project: null }).models.list();
    return null;
  } catch (e) {
    const f = toFailure(e);
    return ['invalid-key', 'network', 'timeout'].includes(f.reason) ? f : null;
  }
}
