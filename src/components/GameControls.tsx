import { DIFFICULTIES } from "../engine/types.ts";

interface GameControlsProps {
  difficultyKey: string;
  minesRemaining: number;
  elapsed: number;
  computing: boolean;
  debugMode: boolean;
  onNewGame: (difficultyKey?: string) => void;
  onToggleDebug: (on: boolean) => void;
}

export function GameControls({
  difficultyKey,
  minesRemaining,
  elapsed,
  computing,
  debugMode,
  onNewGame,
  onToggleDebug,
}: GameControlsProps) {
  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  return (
    <div className="flex flex-wrap items-center justify-center gap-3 mb-5">
      <div className="flex gap-1 bg-slate-800/50 p-1 rounded-lg">
        {Object.entries(DIFFICULTIES).map(([key, diff]) => (
          <button
            key={key}
            onClick={() => onNewGame(key)}
            className={`px-3 py-1.5 text-sm rounded-md font-medium transition-all ${
              key === difficultyKey
                ? "bg-sky-600 text-white shadow-md shadow-sky-600/30"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-700/50"
            }`}
          >
            {diff.name}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1.5 bg-slate-800/50 px-3 py-1.5 rounded-lg font-mono text-sm">
        <span className="text-red-400">⚑</span>
        <span className="text-red-400 font-bold min-w-[2ch] text-right tabular-nums">
          {minesRemaining}
        </span>
      </div>

      <div className="flex items-center gap-1.5 bg-slate-800/50 px-3 py-1.5 rounded-lg font-mono text-sm">
        <span className="text-sky-400 text-xs">⏱</span>
        <span className="text-sky-400 font-bold tabular-nums">
          {formatTime(elapsed)}
        </span>
      </div>

      {computing && (
        <div className="flex items-center gap-1.5 text-amber-400 text-sm">
          <span className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          Thinking...
        </div>
      )}

      <button
        onClick={() => onNewGame()}
        className="px-3 py-1.5 text-sm rounded-lg font-medium text-slate-400 hover:text-slate-200 bg-slate-800/50 hover:bg-slate-700/50 transition-all"
      >
        New Game
      </button>

      <label className="flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer select-none ml-1">
        <input
          type="checkbox"
          checked={debugMode}
          onChange={(e) => onToggleDebug(e.target.checked)}
          className="accent-sky-500 w-3.5 h-3.5"
        />
        Show P(safe)
      </label>
    </div>
  );
}
