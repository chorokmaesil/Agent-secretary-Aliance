// 화면에서도 쓰는 타입과 값. Node 모듈을 import하지 않는다.
export const EFFORTS = ['low', 'medium', 'high', 'xhigh'] as const;
export type Effort = (typeof EFFORTS)[number];
export const EFFORT_LABEL: Record<Effort, string> = { low: '빠르게', medium: '보통', high: '깊게', xhigh: '아주 깊게' };

/** 에이전트마다 고른 모델과 생각 깊이. model이 null이면 서비스가 정한 기본 모델 */
export interface ModelChoice { model: string | null; effort: Effort }
export interface ModelOption { id: string; name: string }

export const DEFAULT_CHOICE: ModelChoice = { model: null, effort: 'low' };
/** 명령줄 인자로 넘기므로 정해진 글자만 받는다 */
export const MODEL_ID = /^\w[\w.:-]{0,99}$/;
