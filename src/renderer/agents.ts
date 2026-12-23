import { AGENT_IDS, AGENT_NAMES, type AgentId } from '../core/types';
import { PROVIDERS } from '../core/providers';
import type { AgentStatus } from '../main/ipc';

export interface AgentMeta {
  id: AgentId;
  name: string;
  service: string;
  role: string;
  color: string;
}

const META: Record<AgentId, Omit<AgentMeta, 'id' | 'name'>> = {
  pickle: { service: 'Pickle AI 에이전트', role: '작업 분배 · 총괄', color: '#4A8A2C' },
  dots: { service: 'ChatGPT 서비스', role: '일정 · 메시지', color: '#6462A0' },
  muse: { service: 'Meta AI 에이전트', role: '기획 · 아이디어', color: '#93703C' },
  duet: { service: 'Claude Duet', role: '제작 · 영상', color: '#B4661B' },
  gemini: { service: 'Gemini Tasks', role: '할 일 · 자료 정리', color: '#2C6CB0' },
};

export const AGENTS: AgentMeta[] = AGENT_IDS.map((id) => ({ id, name: AGENT_NAMES[id], ...META[id] }));

export type StatusKind = 'checking' | 'off' | 'running' | 'idle';

export function statusKind(s: AgentStatus | undefined): StatusKind {
  if (!s) return 'checking';
  if (s.running) return 'running';
  if (s.mode === 'api') return 'idle';
  if (s.tool === null && PROVIDERS[s.id].tool) return 'checking';
  return s.tool === 'ready' ? 'idle' : 'off';
}

export const STATUS_LABEL: Record<StatusKind, string> = {
  checking: '확인 중',
  off: '연결 필요',
  running: 'RUNNING',
  idle: 'IDLE',
};
