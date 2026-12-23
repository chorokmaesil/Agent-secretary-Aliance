import type { AgentId } from './types';

// 화면에서도 쓰는 연결 정보. Node 모듈을 import하지 않는다.
export interface ApiInfo {
  label: string;
  defaultModel: string;
  /** 키를 발급받는 공식 페이지 */
  keyUrl: string;
  /** 공식 웹 검색 도구를 쓰는지 */
  webSearch: boolean;
}

export interface Provider {
  /** 연결 전에 쓰는 공식 웹사이트. Pickle은 설치된 PC 앱을 먼저 연다 */
  web: { url: string; name: string };
  /** 이용자 계정으로 연결하는 공식 도구 */
  tool: { label: string; install: string; guideUrl: string; note: string } | null;
  /** 유료 API(선택 기능) */
  api: ApiInfo | null;
}

/** 서비스 화면을 자동으로 조작하는 방식은 약관에 걸려 쓰지 않는다(docs/service-terms.md). */
export const PROVIDERS: Record<AgentId, Provider> = {
  pickle: { web: { url: 'https://pickle.com/ko', name: 'Pickle 앱' }, tool: null, api: null },
  dots: {
    web: { url: 'https://chatgpt.com/', name: 'ChatGPT' },
    tool: {
      label: 'OpenAI Codex CLI', install: 'irm https://chatgpt.com/codex/install.ps1 | iex', guideUrl: 'https://github.com/openai/codex',
      note: 'ChatGPT 계정으로 로그인합니다. 요금제에 포함된 사용량을 씁니다.',
    },
    api: { label: 'OpenAI API', defaultModel: 'gpt-6.3-astra', keyUrl: 'https://platform.openai.com/api-keys', webSearch: true },
  },
  muse: {
    web: { url: 'https://www.meta.ai/', name: 'Meta AI' },
    tool: {
      label: 'Meta Muse Code', install: 'irm https://dev.meta.ai/install.ps1 | iex', guideUrl: 'https://dev.meta.ai/docs/muse-code',
      note: 'Meta 개발자 계정으로 로그인합니다. 유료 요금제나 결제 수단이 필요할 수 있습니다. 웹 검색은 쓰지 않습니다.',
    },
    api: { label: 'Meta Model API', defaultModel: 'muse-spark-1.3', keyUrl: 'https://dev.meta.ai/', webSearch: false },
  },
  duet: {
    web: { url: 'https://claude.ai/', name: 'Claude' },
    tool: {
      label: 'Claude Code', install: 'irm https://claude.ai/install.ps1 | iex', guideUrl: 'https://code.claude.com/docs/en/setup',
      note: 'Claude 유료 구독 계정으로 로그인합니다. 구독에 포함된 사용량을 씁니다.',
    },
    api: { label: 'Claude API', defaultModel: 'claude-opus-5-6', keyUrl: 'https://platform.claude.com/settings/keys', webSearch: true },
  },
  gemini: {
    web: { url: 'https://gemini.google.com/app', name: 'Gemini' },
    tool: {
      label: 'Google Antigravity CLI', install: 'irm https://antigravity.google/cli/install.ps1 | iex', guideUrl: 'https://antigravity.google/docs/cli/overview',
      note: '개인 구글 계정으로 로그인합니다. 무료 계정도 정해진 사용량 안에서 쓸 수 있습니다. 보낸 내용은 Google이 서비스 개선에 쓸 수 있으니 민감한 정보는 보내지 마세요.',
    },
    api: null,
  },
};
