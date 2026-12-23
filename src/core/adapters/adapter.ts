export type SendFailure =
  | 'not-installed'
  | 'not-logged-in'
  | 'not-connected'
  | 'plan-limit'
  | 'no-key'
  | 'invalid-key'
  | 'forbidden'
  | 'no-credit'
  | 'rate-limited'
  | 'model-not-found'
  | 'refused'
  | 'network'
  | 'timeout'
  | 'cancelled'
  | 'busy'
  | 'error';

export interface Failure { ok: false; reason: SendFailure; detail?: string }

export interface Answer {
  text: string;
  /** 길이 제한 때문에 중간에 끊긴 답변 */
  truncated: boolean;
}

export type SendResult =
  /** 답변을 받았다. remoteId가 null이면 이어서 물을 수 없다. */
  | { ok: true; mode: 'answer'; answer: Answer; remoteId: string | null }
  /** 맡겼지만 답은 나중에 온다. remoteId로 불러온다. */
  | { ok: true; mode: 'pending'; remoteId: string }
  /** 보내지 않았다. 사용자가 text를 복사해 공식 사이트에 직접 붙여넣는다. */
  | { ok: true; mode: 'web'; text: string }
  | Failure;

export type LoadResult = { ok: true; answer: Answer } | { ok: false; reason: 'gone' } | { ok: false; reason: 'pending'; /** 에이전트가 가져가 처리하는 중인지 */ started?: boolean } | Failure;

export interface SendOptions {
  /** 웹 검색을 허용한다(자료조사) */
  webSearch?: boolean;
  signal?: AbortSignal;
  /** 이어서 답할 지난 대화. 지원하지 않는 연결에서는 새 대화로 시작한다. */
  continueFrom?: string;
  /** 지난 대화에 이어서 답할지. 대화 번호를 스스로 기억하는 연결에서 쓴다. */
  resume?: boolean;
  /** 리포트나 조사처럼 따로 묻는 것. 다음 명령이 이 대화를 잇지 않는다. */
  aside?: boolean;
  /** 답변을 쓰는 동안 지금까지 쓴 글을 알린다. 지원하지 않는 연결은 부르지 않는다. */
  onPartial?: (text: string) => void;
}

/** account: 이용자 계정으로 연결. api: 유료 API 키. web: 아직 연결 전이라 이용자가 직접 붙여넣는다. */
export type AgentMode = 'account' | 'api' | 'web';

/** 서비스 하나와 대화하는 방법. */
export interface AgentAdapter {
  readonly mode: AgentMode;
  send(text: string, opts?: SendOptions): Promise<SendResult>;
  /** 서비스에 저장된 답변을 다시 불러온다. */
  load(remoteId: string): Promise<LoadResult>;
}

export interface Credential { key: string; model: string }

/** 두 SDK의 오류(상태 코드와 이름이 같은 구조)를 사용자가 고칠 수 있는 이유로 바꾼다. */
export function toFailure(e: unknown): Failure {
  const err = e as { name?: string; constructor?: { name?: string }; status?: number; code?: unknown; type?: unknown; message?: string };
  const kind = err?.constructor?.name ?? '';
  if (kind === 'APIUserAbortError' || err?.name === 'AbortError') return { ok: false, reason: 'cancelled' };
  if (kind === 'APIConnectionTimeoutError' || err?.name === 'TimeoutError') return { ok: false, reason: 'timeout' };
  if (kind === 'APIConnectionError') return { ok: false, reason: 'network' };
  switch (err?.status) {
    case 401: return { ok: false, reason: 'invalid-key' }; // 메시지에 키 일부가 들어 있을 수 있어 detail을 남기지 않는다
    case 402: return { ok: false, reason: 'no-credit' };
    case 403: return { ok: false, reason: 'forbidden' };
    case 404: return { ok: false, reason: 'model-not-found' };
    case 429: return { ok: false, reason: err.code === 'insufficient_quota' ? 'no-credit' : 'rate-limited' };
  }
  if (err?.type === 'billing_error') return { ok: false, reason: 'no-credit' };
  return { ok: false, reason: 'error', detail: String(err?.message ?? e).slice(0, 300) };
}

/** 답변에 실제로 인용된 출처를 본문 뒤에 붙인다. 본문에 이미 있는 주소는 빼고, https/http만 남긴다. */
export function withSources(text: string, sources: { title: string; url: string }[]): string {
  const unique = new Map(sources.filter((s) => /^https?:\/\//.test(s.url) && !text.includes(s.url)).map((s) => [s.url, s.title]));
  if (unique.size === 0) return text;
  return `${text}\n\n출처\n${[...unique].map(([url, title]) => `- ${title || url}: ${url}`).join('\n')}`;
}
