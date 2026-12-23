export interface LogEntry {
  id: number;
  at: string;
  kind: 'ok' | 'warn';
  message: string;
}

export function Console({ logs }: { logs: LogEntry[] }) {
  return (
    <section className="console" aria-label="전송 기록">
      {logs.length === 0 ? (
        <p>아직 기록이 없습니다. Overview에서 명령을 보내 보세요.</p>
      ) : (
        <ul>
          {logs.map((l) => (
            <li key={l.id}>
              <span className="t">{l.at}</span>
              <span className={`tag ${l.kind}`}>{l.kind === 'ok' ? 'OK' : 'WARN'}</span>
              <span>{l.message}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="small">이 기록은 앱을 닫으면 사라집니다.</p>
    </section>
  );
}
