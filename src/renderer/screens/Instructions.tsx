import { useEffect, useState } from 'react';
import { AGENT_IDS, AGENT_NAMES, type InstructionSet } from '../../core/types';
import { useApi } from '../api';

type Key = keyof InstructionSet;
const TABS: { key: Key; label: string }[] = [
  { key: 'common', label: '공통' },
  ...AGENT_IDS.map((id) => ({ key: id as Key, label: AGENT_NAMES[id] })),
];

const UNSAVED = '저장하지 않은 변경이 있습니다.';

export function Instructions({ draft, onDraft }: { draft: InstructionSet | null; onDraft: (d: InstructionSet | null) => void }) {
  const api = useApi();
  const [saved, setSaved] = useState<InstructionSet | null>(null);
  const [tab, setTab] = useState<Key>('common');
  const [status, setStatus] = useState(draft ? UNSAVED : '');

  useEffect(() => {
    let alive = true;
    void api['instructions:get']().then((s) => { if (alive) setSaved(s); });
    return () => { alive = false; };
  }, [api]);

  const set = draft ?? saved;
  if (!set) return <section className="panel" aria-busy="true">불러오는 중…</section>;
  const cur = set[tab];
  const label = `${TABS.find((t) => t.key === tab)?.label ?? ''} 지침`;
  const update = (patch: Partial<typeof cur>) => {
    onDraft({ ...set, [tab]: { ...cur, ...patch } });
    setStatus(UNSAVED);
  };

  async function save() {
    if (!set) return;
    try {
      await api['instructions:set'](set);
      setSaved(set);
      onDraft(null);
      setStatus('저장했습니다.');
    } catch {
      setStatus('저장하지 못했습니다. 다시 시도해 주세요.');
    }
  }

  return (
    <section className="panel" aria-label="지침 관리">
      <div className="row" role="group" aria-label="지침 대상">
        {TABS.map((t) => (
          <button key={t.key} type="button" className={tab === t.key ? 'pill on' : 'pill'} aria-pressed={tab === t.key} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="row between">
        <label htmlFor="itext" className="strong">{label}</label>
        <button type="button" className="secondary" aria-pressed={cur.on} onClick={() => update({ on: !cur.on })}>
          {cur.on ? '사용 중 (끄기)' : '꺼짐 (켜기)'}
        </button>
      </div>
      <textarea id="itext" rows={7} value={cur.text} onChange={(e) => update({ text: e.target.value })} />
      <div className="row">
        <button type="button" className="primary" onClick={() => void save()}>저장</button>
        <span role="status" className="message">{status}</span>
      </div>
      <p className="muted small">지침은 이 PC에만 저장되고, 명령을 보낼 때 앞에 자동으로 붙어서 전송됩니다.</p>
    </section>
  );
}
