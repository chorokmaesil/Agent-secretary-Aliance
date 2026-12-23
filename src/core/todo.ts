// 화면에서도 쓰는 타입과 상수. Node 모듈을 import하지 않는다.
export const MAX_TODO_LENGTH = 500;

export interface ResearchLink {
  title: string;
  url: string;
  note: string;
}

export interface Todo {
  id: string;
  text: string;
  done: boolean;
  /** 자료조사가 필요한 일인지 */
  research: boolean;
  createdAt: string;
  /** 완료로 표시한 시각. 남은 일이거나 언제 끝냈는지 모르면 null */
  doneAt: string | null;
  /** 미리 찾은 자료. null이면 아직 찾지 않음, 빈 배열이면 찾았지만 결과 없음 */
  links: ResearchLink[] | null;
  /** 에이전트에게 맡긴 조사의 기록 번호(Entry.id) */
  conversationId: string | null;
}
