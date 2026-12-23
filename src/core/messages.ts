import type { Failure, SendFailure } from './adapters/adapter';

// 화면(renderer)에서도 쓰는 문구. Node 모듈을 import하지 않는다.
export const GONE_MESSAGE = '원본 대화가 삭제되어 불러올 수 없습니다';
/** 맡긴 일을 바로 보게 하려고 Pickle 앱에 붙여넣는 말 */
export const PICKLE_NUDGE = 'Agent Alliance에 맡긴 일이 있어. get_tasks로 확인해서 지금 처리하고, 결과는 submit_answer로 보내줘.';
export const PENDING_MESSAGE = '아직 답변이 오지 않았습니다';
export const INTERRUPTED_MESSAGE = '답변을 받기 전에 앱이 종료되었습니다';
export const NOT_SENT_MESSAGE = '연결되지 않아 보내지 않았습니다. Agents에서 연결해 주세요';
export const BLANK_COMMAND_MESSAGE = '명령을 입력해 주세요.';
export const NO_TARGET_MESSAGE = '보낼 에이전트를 한 명 이상 선택해 주세요.';

export const FAILURE_MESSAGES: Record<SendFailure, string> = {
  'not-installed': '아직 연동되지 않았습니다. Agents에서 연동해 주세요',
  'not-logged-in': '로그인이 필요합니다. Agents에서 로그인해 주세요',
  'not-connected': '아직 연결되지 않았습니다. Agents에서 연결해 주세요',
  'plan-limit': '구독에 포함된 사용량을 다 썼습니다. 시간이 지난 뒤 다시 시도해 주세요',
  'no-key': 'API 키가 없습니다. Agents에서 등록해 주세요',
  'invalid-key': 'API 키가 올바르지 않습니다. Agents에서 다시 등록해 주세요',
  forbidden: '이 키로는 사용할 수 없습니다. 권한이나 이용 가능 국가를 확인해 주세요',
  'no-credit': 'API 사용 금액이 부족합니다. 서비스의 결제 설정을 확인해 주세요',
  'rate-limited': '요청이 많아 잠시 막혔습니다. 조금 뒤에 다시 보내 주세요',
  'model-not-found': '모델 이름을 찾을 수 없습니다. Agents에서 모델을 확인해 주세요',
  refused: '서비스가 이 요청에 답하지 않았습니다. 내용을 바꿔 보세요',
  network: '서비스에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요',
  timeout: '답변이 너무 오래 걸려 멈췄습니다',
  cancelled: '중지했습니다',
  busy: '이전 요청이 아직 진행 중입니다',
  error: '오류가 발생했습니다',
};

export function failureText(f: Failure | { reason: 'gone' | 'pending'; detail?: undefined }): string {
  if (f.reason === 'gone') return GONE_MESSAGE;
  if (f.reason === 'pending') return PENDING_MESSAGE;
  return f.detail ? `${FAILURE_MESSAGES[f.reason]} (${f.detail})` : FAILURE_MESSAGES[f.reason];
}
