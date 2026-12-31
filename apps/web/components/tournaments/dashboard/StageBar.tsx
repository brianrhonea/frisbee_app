import "./dashboard.css";

export interface StageBarProps {
  stages: string[];
  /** Zero-based index of the current stage. */
  current: number;
}

export function StageBar({ stages, current }: StageBarProps) {
  return (
    <ol className="dash-stages" aria-label="Event stages" tabIndex={0}>
      {stages.map((s, i) => {
        const state = i < current ? "done" : i === current ? "current" : "todo";
        return (
          <li key={s} className={`dash-stage dash-stage-${state}`} aria-current={state === "current" ? "step" : undefined}>
            <span className="dash-stage-dot" aria-hidden="true">
              {state === "done" ? "✓" : i + 1}
            </span>
            <span className="dash-stage-name">{s}</span>
            {state === "done" ? <span className="dash-sr">, done</span> : null}
            {state === "current" ? <span className="dash-sr">, current step</span> : null}
          </li>
        );
      })}
    </ol>
  );
}
