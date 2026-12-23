import type { Entry } from '../../src/core/history';
import { localTime, reportPrompt } from '../../src/core/report';
import { ReportStore } from '../../src/core/report-store';
import type { Todo } from '../../src/core/todo';
import { tempFile } from './helpers';

// 이 PC 시간대 기준으로 하루를 나누는지 보려고 현지 시각으로 만든다
const at = (h: number, m = 0, day = 22) => new Date(2026, 11, day, h, m).toISOString();
const entry = (c: Partial<Entry>): Entry => ({ id: 'e', agent: 'dots', kind: 'chat', prompt: '명령', at: at(9), state: 'done', answer: '답', truncated: false, error: null, endedAt: at(9), remoteId: null, ...c });
const todo = (text: string, c: Partial<Todo> = {}): Todo => ({ id: text, text, done: false, research: false, createdAt: at(1), doneAt: null, links: null, conversationId: null, ...c });

it('puts only today and the todos in the report request', () => {
  const p = reportPrompt(at(18), [
    entry({ prompt: '아침 일', at: at(0, 5), answer: '했음\n\n[기억] 제안' }), entry({ prompt: '어제 일', at: at(23, 59, 21) }),
    entry({ prompt: '일일 리포트', kind: 'report' }), entry({ agent: 'duet', prompt: '영상', at: at(10), state: 'failed', answer: null, error: '사용량 초과' }),
    entry({ id: 'r', kind: 'todo', agent: 'duet', prompt: '카메라 조사', at: at(8, 0, 20), answer: '추천은 A\n이유는 가벼움' }),
    entry({ agent: 'pickle', prompt: '예약 부탁', at: at(8, 0, 21), state: 'waiting', answer: null }),
  ], [todo('장보기'), todo('카메라 조사', { createdAt: at(1, 0, 20), conversationId: 'r', links: [{ title: '카메라', url: 'https://ko.wikipedia.org/wiki/A', note: '' }] }),
    todo('메일', { done: true, doneAt: at(11) }), todo('지난주 일', { done: true, doneAt: at(11, 0, 15) })]);
  expect(p).toContain('2026-12-22 일일 리포트');
  expect(p).toMatch(/오늘 기록 \(2건\)[\s\S]*\[00:05\] Dots\n명령: 아침 일\n결과: 했음\n[\s\S]*\[10:00\] Duet\n명령: 영상\n결과: 실패: 사용량 초과/);
  expect(p).not.toMatch(/어제 일|\[기억\]/);
  expect(p).toContain('남은 할 일 (2개) ===\n- 장보기 (오늘 추가)\n- 카메라 조사 (2026-12-20 추가)\n  자료: 카메라 https://ko.wikipedia.org/wiki/A\n  Duet의 조사 결과: 추천은 A\n  이유는 가벼움');
  expect(p).toContain('오늘 끝낸 할 일 (1개) ===\n- 메일');
  expect(p).not.toContain('지난주 일');
  expect(p).toContain('답을 기다리는 일 (1개) ===\n- Pickle: 예약 부탁 (2026-12-21 맡김)');
});

it('limits a busy day to the latest records', () => {
  const many = Array.from({ length: 200 }, (_, i) => entry({ prompt: `일${i}`, at: at(1 + Math.floor(i / 60), i % 60), answer: '가'.repeat(5000) }));
  const p = reportPrompt(at(18), many, []);
  expect(p.length).toBeLessThan(32_000);
  expect(p).toContain('일199\n');
  expect(p).toContain('200건 중 최근');
});

describe('ReportStore', () => {
  it('runs once a day after the chosen time, and remembers it after a restart', () => {
    const file = tempFile('report.json');
    const s = new ReportStore(file);
    expect(s.due(at(23))).toBeNull(); // 켜기 전에는 보내지 않는다
    s.set({ on: true, time: '18:00', agent: 'duet' }, at(9));
    expect([s.due(at(17, 59)), s.due(at(18))]).toEqual([null, 'duet']);
    s.markRun(at(18));
    const again = new ReportStore(file);
    expect([again.due(at(19)), again.due(at(18, 0, 23))]).toEqual([null, 'duet']);
  });
  it('starts tomorrow when the time has already passed, and rejects bad settings', () => {
    const s = new ReportStore(tempFile('report.json'));
    s.set({ on: true, time: '08:00', agent: 'dots' }, at(9));
    expect([s.due(at(10)), s.due(at(8, 0, 23))]).toEqual([null, 'dots']);
    s.set({ on: true, time: '20:00', agent: 'dots' }, at(9)); // 오늘 뒤 시각으로 다시 바꾸면 오늘 받는다
    expect(s.due(at(20))).toBe('dots');
    expect(() => s.set({ on: true, time: '25:00', agent: 'dots' }, at(9))).toThrow();
    expect(() => s.set({ on: true, time: '08:00', agent: 'x' as never }, at(9))).toThrow();
    expect(localTime(at(8, 5))).toEqual({ day: '2026-12-22', time: '08:05' });
  });
});
