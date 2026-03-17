import { memo } from "react";
import type { BoardState, ProbabilityResult } from "../engine/types.ts";
import { cellKey } from "../engine/types.ts";
import { Cell } from "./Cell.tsx";

interface BoardProps {
  board: BoardState;
  probabilities: ProbabilityResult | null;
  debugMode: boolean;
  onReveal: (row: number, col: number) => void;
  onFlag: (row: number, col: number) => void;
}

export const Board = memo(function Board({
  board,
  probabilities,
  debugMode,
  onReveal,
  onFlag,
}: BoardProps) {
  const gameOver = board.phase === "won" || board.phase === "lost";
  const showOptimalHint = board.phase === "lost";

  return (
    <div
      className="board-container inline-grid gap-[2px] p-3 bg-slate-900/80 rounded-xl board-glow"
      style={{
        gridTemplateColumns: `repeat(${board.cols}, 2rem)`,
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {board.cells.flat().map((cell) => {
        const key = cellKey(cell.row, cell.col);
        const prob = probabilities?.probabilities.get(key);
        const isOptimal = probabilities?.optimalSet.has(key);

        return (
          <Cell
            key={key}
            cell={cell}
            onReveal={onReveal}
            onFlag={onFlag}
            probability={prob}
            isOptimal={isOptimal}
            debugMode={debugMode}
            gameOver={gameOver}
            showOptimalHint={showOptimalHint}
          />
        );
      })}
    </div>
  );
});
