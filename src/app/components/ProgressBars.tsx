import type { ExtractProgress } from "../../shared/types.js";

function Bar({
  label,
  pct,
  running,
  small,
  testid,
}: {
  label: string;
  pct: number;
  running: boolean;
  small?: boolean;
  testid?: string;
}) {
  return (
    <div className={small ? "bar-row small" : "bar-row"} data-testid={testid}>
      <div className="ai-progress-label">{label}</div>
      <div
        className="ai-progress-track"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`ai-progress-fill${running ? " running" : ""}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function ExtractionProgressView({
  progress,
}: {
  progress: ExtractProgress | null;
}) {
  if (!progress || progress.total === 0) {
    return (
      <div className="ai-progress" data-testid="ai-progress">
        <div className="ai-progress-label">AI-разбор: ещё не запускался</div>
      </div>
    );
  }
  const pct = Math.round((progress.done / progress.total) * 100);
  const sources = Object.entries(progress.perSource ?? {});

  return (
    <div className="ai-progress" data-testid="ai-progress">
      <Bar
        label={`AI-разбор: ${progress.done} из ${progress.total} (${pct}%)${
          progress.running ? "" : " · готово"
        }${progress.failed > 0 ? ` · ошибок: ${progress.failed}` : ""}`}
        pct={pct}
        running={progress.running}
        testid="ai-progress-total"
      />
      {sources.map(([id, s]) => (
        <Bar
          key={id}
          small
          label={`${s.name}: ${s.done}/${s.total}${
            s.failed > 0 ? ` · ошибок: ${s.failed}` : ""
          }`}
          pct={s.total > 0 ? Math.round((s.done / s.total) * 100) : 0}
          running={progress.running && s.done < s.total}
          testid={`source-progress-${id}`}
        />
      ))}
    </div>
  );
}
