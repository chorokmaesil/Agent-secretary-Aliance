import { readJsonFile, writeJsonFile } from './json-file';
import { localTime, type ReportSettings } from './report';
import { AGENT_IDS, type AgentId } from './types';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 일일 리포트 설정과, 자동으로 받은 마지막 날짜 */
export class ReportStore {
  private value: ReportSettings & { last: string | null };

  constructor(private readonly file: string) {
    const v = (readJsonFile(file) ?? {}) as Record<string, unknown>;
    this.value = {
      on: v.on === true, time: typeof v.time === 'string' && TIME.test(v.time) ? v.time : '18:00',
      agent: AGENT_IDS.includes(v.agent as AgentId) ? (v.agent as AgentId) : null, last: typeof v.last === 'string' ? v.last : null,
    };
  }

  get(): ReportSettings { const { on, time, agent } = this.value; return { on, time, agent }; }

  /** 이미 지난 시각으로 정하면 내일부터 받는다. */
  set(next: ReportSettings, now: string): void {
    if (typeof next?.on !== 'boolean' || typeof next.time !== 'string' || !TIME.test(next.time) || !(next.agent === null || AGENT_IDS.includes(next.agent))) throw new Error('invalid report settings');
    const { day, time } = localTime(now);
    this.commit({ on: next.on, time: next.time, agent: next.agent, last: time >= next.time ? day : this.value.last === day ? null : this.value.last });
  }

  due(now: string): AgentId | null {
    const { on, time, agent, last } = this.value;
    const t = localTime(now);
    return on && agent && last !== t.day && t.time >= time ? agent : null;
  }

  /** 실패해도 하루에 한 번만 시도한다. 사용량이 되풀이해 나가지 않게 한다. */
  markRun(now: string): void { this.commit({ ...this.value, last: localTime(now).day }); }

  private commit(next: ReportSettings & { last: string | null }): void {
    writeJsonFile(this.file, next);
    this.value = next;
  }
}
