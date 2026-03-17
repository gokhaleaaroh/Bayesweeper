import { memo } from "react";
import type { CellData } from "../engine/types.ts";

const NUMBER_COLORS: Record<number, string> = {
  1: "#60a5fa",
  2: "#4ade80",
  3: "#f87171",
  4: "#a78bfa",
  5: "#fbbf24",
  6: "#22d3ee",
  7: "#f472b6",
  8: "#94a3b8",
};

interface CellProps {
  cell: CellData;
  onReveal: (row: number, col: number) => void;
  onFlag: (row: number, col: number) => void;
  probability?: number;
  isOptimal?: boolean;
  debugMode: boolean;
  gameOver: boolean;
  showOptimalHint: boolean;
}

export const Cell = memo(function Cell({
  cell,
  onReveal,
  onFlag,
  probability,
  isOptimal,
  debugMode,
  gameOver,
  showOptimalHint,
}: CellProps) {
  const handleClick = () => {
    if (gameOver) return;
    if (cell.state === "hidden") {
      onReveal(cell.row, cell.col);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (gameOver) return;
    if (cell.state === "hidden" || cell.state === "flagged") {
      onFlag(cell.row, cell.col);
    }
  };

  const isMineHit = cell.state === "revealed" && cell.adjacentMines === -1;
  const isRevealed = cell.state === "revealed" && !isMineHit;
  const isHidden = cell.state === "hidden";
  const isFlagged = cell.state === "flagged";

  let bg: string;
  let border: string;
  let cursor = "cursor-default";

  if (isMineHit) {
    bg = "bg-red-600/80";
    border = "border-red-500/60";
  } else if (isRevealed) {
    bg = "bg-slate-800/60";
    border = "border-slate-700/40";
  } else if (gameOver && showOptimalHint && isOptimal) {
    bg = "bg-emerald-600/40";
    border = "border-emerald-400/50";
    cursor = "cursor-default";
  } else if (debugMode && isOptimal && !isFlagged) {
    bg = "bg-sky-800/30";
    border = "border-sky-600/40";
    cursor = "cursor-pointer";
  } else {
    bg = "bg-slate-500/70 hover:bg-slate-400/70";
    border = "border-t-slate-300/40 border-l-slate-300/40 border-b-slate-700/60 border-r-slate-700/60";
    if (isHidden) cursor = "cursor-pointer";
  }

  const className = [
    "w-8 h-8 text-xs font-bold flex items-center justify-center select-none",
    "border transition-all duration-75 rounded-[2px]",
    bg,
    border,
    cursor,
  ].join(" ");

  let content: React.ReactNode = null;

  if (isFlagged) {
    content = <span className="text-red-400 text-sm leading-none">⚑</span>;
  } else if (isMineHit) {
    content = <span className="text-white text-sm leading-none">✸</span>;
  } else if (isRevealed && cell.adjacentMines > 0) {
    content = (
      <span
        className="font-extrabold text-[13px] leading-none"
        style={{ color: NUMBER_COLORS[cell.adjacentMines] ?? "#fff" }}
      >
        {cell.adjacentMines}
      </span>
    );
  } else if (isHidden && debugMode && probability !== undefined) {
    const pct = Math.round(probability * 100);
    content = (
      <span className="text-[8px] font-mono font-normal text-slate-300/70 leading-none">
        {pct}
      </span>
    );
  }

  return (
    <div
      className={className}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      role="button"
      tabIndex={-1}
      aria-label={`Cell ${cell.row},${cell.col}${isRevealed ? `, ${cell.adjacentMines}` : ""}`}
    >
      {content}
    </div>
  );
});
