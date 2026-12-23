import { useEffect, useRef, useState } from 'react';
import type { CliAgent } from '../../core/adapters/cli-tools';
import { EFFORT_LABEL, EFFORTS, type Effort, type ModelChoice, type ModelOption } from '../../core/model-choice';
import { AGENT_NAMES } from '../../core/types';
import { useApi } from '../api';

/** 카드 이름 옆의 작은 아이콘. 누르면 모델과 생각 깊이를 고른다. */
export function ModelPicker({ agent }: { agent: CliAgent }) {
  const api = useApi();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<ModelChoice | null>(null);
  const [options, setOptions] = useState<ModelOption[] | null>(null);
  const [failed, setFailed] = useState(false);
  const name = AGENT_NAMES[agent];

  useEffect(() => {
    if (!open) return;
    let alive = true;
    api['models:get']().then((all) => { if (alive) setChoice(all[agent]); }, () => { if (alive) setFailed(true); });
    api['models:list'](agent).then((list) => { if (alive) setOptions(list); }, () => { if (alive) setOptions([]); });
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { alive = false; document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [api, agent, open]);

  const save = (next: ModelChoice) => {
    const before = choice;
    setChoice(next);
    setFailed(false);
    api['models:set'](agent, next).catch(() => { setChoice(before); setFailed(true); });
  };
  // 목록에서 사라진 모델도 지금 고른 것은 보여 준다
  const shown = choice?.model && !options?.some((o) => o.id === choice.model) ? [{ id: choice.model, name: choice.model }, ...(options ?? [])] : options ?? [];
  // Gemini는 모델 이름에 생각 깊이가 들어 있다(예: … High)
  const inModel = agent === 'gemini' && choice?.model != null;

  return (
    <div className="picker" ref={box}>
      <button type="button" className="icon" aria-label={`${name} 모델과 생각 깊이`} title="모델과 생각 깊이" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 8h9M19 8h1M4 16h1M11 16h9" /><circle cx="16" cy="8" r="2.6" /><circle cx="8" cy="16" r="2.6" />
        </svg>
      </button>
      {open && (
        <div className="popover" role="group" aria-label={`${name} 설정`}>
          <label>모델
            <select aria-label="모델" value={choice?.model ?? ''} disabled={!choice} onChange={(e) => save({ ...choice!, model: e.target.value || null })}>
              <option value="">기본 모델</option>
              {shown.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          {options === null && <span role="status" className="muted small">모델 목록을 불러오는 중…</span>}
          {options?.length === 0 && <span className="muted small">모델 목록을 가져오지 못했습니다.</span>}
          {inModel ? <span className="muted small">생각 깊이는 모델 이름에 들어 있습니다.</span> : (
            <label>생각 깊이
              <select aria-label="생각 깊이" value={choice?.effort ?? 'low'} disabled={!choice} onChange={(e) => save({ ...choice!, effort: e.target.value as Effort })}>
                {EFFORTS.map((x) => <option key={x} value={x}>{EFFORT_LABEL[x]}</option>)}
              </select>
            </label>
          )}
          {failed && <span role="alert" className="fail small">저장하지 못했습니다. 다시 시도해 주세요.</span>}
        </div>
      )}
    </div>
  );
}
