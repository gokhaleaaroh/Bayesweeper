import type { GamePhase } from "../engine/types.ts";

interface GameStatusProps {
  phase: GamePhase;
  elapsed: number;
  lastMoveOptimal: boolean | null;
  maxPSafe: number | null;
}

export function GameStatus({
  phase,
  elapsed,
  lastMoveOptimal,
  maxPSafe,
}: GameStatusProps) {
  if (phase === "ready") {
    return (
      <p className="text-slate-500 text-sm mt-4 text-center max-w-md leading-relaxed">
        Click any cell to begin. Right-click to flag.
        <br />
        <span className="text-slate-600 text-xs">
          Always pick the cell with the highest P(safe). Optimal play is
          rewarded; suboptimal play is punished.
        </span>
      </p>
    );
  }

  if (phase === "won") {
    return (
      <div className="mt-4 text-center">
        <div className="text-emerald-400 text-xl font-bold tracking-tight">
          Victory
        </div>
        <p className="text-slate-400 text-sm mt-1">
          Completed in {elapsed}s with perfect Bayesian play.
        </p>
      </div>
    );
  }

  if (phase === "lost") {
    return (
      <div className="mt-4 text-center">
        <div className="text-red-400 text-xl font-bold tracking-tight">
          Game Over
        </div>
        {lastMoveOptimal === false && maxPSafe !== null ? (
          <p className="text-slate-400 text-sm mt-1">
            Suboptimal choice. Best P(safe) was{" "}
            <span className="text-sky-400 font-mono font-bold">
              {Math.round(maxPSafe * 100)}%
            </span>
            .
            <br />
            <span className="text-slate-500 text-xs">
              Green cells show the optimal choices.
            </span>
          </p>
        ) : (
          <p className="text-slate-400 text-sm mt-1">You hit a mine.</p>
        )}
      </div>
    );
  }

  // Playing
  if (maxPSafe !== null && maxPSafe < 1 - 1e-9) {
    return (
      <p className="text-slate-500 text-xs mt-3 font-mono">
        Best P(safe):{" "}
        <span className="text-sky-400 font-bold">
          {Math.round(maxPSafe * 100)}%
        </span>{" "}
        &mdash; choose wisely
      </p>
    );
  }

  if (maxPSafe !== null && maxPSafe >= 1 - 1e-9) {
    return (
      <p className="text-slate-600 text-xs mt-3">
        All reachable cells are deterministically safe.
      </p>
    );
  }

  return null;
}
