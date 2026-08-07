import { useEffect, useState } from "react";
import type { ExtractProgress, SourceInfo } from "../../shared/types.js";

function fmtDateTime(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}` : iso;
}

interface Props {
  sources: SourceInfo[];
  open: boolean;
}

export function SourcesPanel({ sources, open }: Props) {
  const [progress, setProgress] = useState<ExtractProgress | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const poll = async () => {
      try {
        const r = await fetch("/api/progress");
        const p = (await r.json()) as ExtractProgress;
        if (cancelled) return;
        setProgress(p);
        // Keep polling while the panel is visible or a run is active.
        if (open || p.running) timer = setTimeout(poll, 2000);
      } catch {
        if (!cancelled) timer = setTimeout(poll, 5000);
      }
    };
    void poll();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [open]);

  if (!open) return null;

  const pct =
    progress && progress.total > 0
      ? Math.round((progress.done / progress.total) * 100)
      : 0;

  return (
    <div className="sources-panel" data-testid="sources-panel">
      <table className="sources-table">
        <thead>
          <tr>
            <th>Чат</th>
            <th>Формат</th>
            <th>Экспортирован</th>
            <th>Последнее сообщение</th>
            <th>Сообщений</th>
            <th>Объявлений</th>
          </tr>
        </thead>
        <tbody>
          {sources.map((s) => (
            <tr key={s.id} data-testid="source-row">
              <td className="source-name">{s.name}</td>
              <td>
                <span className={`format-badge ${s.format}`}>
                  {s.format.toUpperCase()}
                </span>
              </td>
              <td>{fmtDateTime(s.exportedAt)}</td>
              <td>{fmtDateTime(s.lastMessageAt)}</td>
              <td>{s.messageCount}</td>
              <td>{s.postCount}</td>
            </tr>
          ))}
          {sources.length === 0 && (
            <tr>
              <td colSpan={6}>Источники не записаны — запустите npm run pipeline</td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="ai-progress">
        <div className="ai-progress-label" data-testid="ai-progress-text">
          AI-разбор:{" "}
          {progress == null || progress.total === 0
            ? "ещё не запускался"
            : progress.running
              ? `идёт — ${progress.done} из ${progress.total} (${pct}%)`
              : `готово — ${progress.done} из ${progress.total}${progress.failed ? `, ошибок: ${progress.failed}` : ""}`}
        </div>
        <div
          className="ai-progress-track"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          data-testid="ai-progress-bar"
        >
          <div
            className={`ai-progress-fill${progress?.running ? " running" : ""}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
