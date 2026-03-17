export type CellState = "hidden" | "revealed" | "flagged";

export interface CellData {
  row: number;
  col: number;
  state: CellState;
  /** Number of adjacent mines (only meaningful when state === "revealed") */
  adjacentMines: number;
}

export interface Difficulty {
  name: string;
  rows: number;
  cols: number;
  mines: number;
}

export const DIFFICULTIES: Record<string, Difficulty> = {
  beginner: { name: "Beginner", rows: 9, cols: 9, mines: 10 },
  intermediate: { name: "Intermediate", rows: 16, cols: 16, mines: 40 },
  expert: { name: "Expert", rows: 16, cols: 30, mines: 99 },
};

export type GamePhase = "ready" | "playing" | "won" | "lost";

export interface BoardState {
  rows: number;
  cols: number;
  totalMines: number;
  cells: CellData[][];
  phase: GamePhase;
  flagCount: number;
  revealedCount: number;
  startTime: number | null;
  elapsed: number;
}

export interface ProbabilityResult {
  /** P(safe) for each hidden cell, keyed by "row,col" */
  probabilities: Map<string, number>;
  /** The maximum P(safe) across all hidden cells */
  maxPSafe: number;
  /** Set of cell keys with P(safe) === maxPSafe */
  optimalSet: Set<string>;
}

/** Messages sent to the probability worker */
export type WorkerRequest =
  | {
      type: "computeProbabilities";
      board: SerializedBoard;
    }
  | {
      type: "sampleConfiguration";
      board: SerializedBoard;
      safeCell: [number, number];
    };

/** Messages received from the probability worker */
export type WorkerResponse =
  | {
      type: "probabilities";
      result: SerializedProbabilityResult;
    }
  | {
      type: "configuration";
      /** true if cell at [row,col] is a mine */
      mineMap: boolean[][];
    };

/**
 * Serializable form of board state for passing to the worker.
 * Workers can't receive class instances or Maps.
 */
export interface SerializedBoard {
  rows: number;
  cols: number;
  totalMines: number;
  /** "hidden" | "revealed" | "flagged" for each cell */
  states: CellState[][];
  /** adjacentMines for each revealed cell (0 for non-revealed) */
  numbers: number[][];
}

export interface SerializedProbabilityResult {
  /** [row, col, pSafe] triples */
  entries: [number, number, number][];
  maxPSafe: number;
  /** [row, col] pairs in the optimal set */
  optimalCells: [number, number][];
}

export function cellKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function serializeBoard(board: BoardState): SerializedBoard {
  const states: CellState[][] = [];
  const numbers: number[][] = [];
  for (let r = 0; r < board.rows; r++) {
    states[r] = [];
    numbers[r] = [];
    for (let c = 0; c < board.cols; c++) {
      states[r][c] = board.cells[r][c].state;
      numbers[r][c] = board.cells[r][c].adjacentMines;
    }
  }
  return {
    rows: board.rows,
    cols: board.cols,
    totalMines: board.totalMines,
    states,
    numbers,
  };
}

export function deserializeProbabilityResult(
  ser: SerializedProbabilityResult,
): ProbabilityResult {
  const probabilities = new Map<string, number>();
  for (const [r, c, p] of ser.entries) {
    probabilities.set(cellKey(r, c), p);
  }
  const optimalSet = new Set<string>();
  for (const [r, c] of ser.optimalCells) {
    optimalSet.add(cellKey(r, c));
  }
  return {
    probabilities,
    maxPSafe: ser.maxPSafe,
    optimalSet,
  };
}

export function getNeighbors(
  row: number,
  col: number,
  rows: number,
  cols: number,
): [number, number][] {
  const result: [number, number][] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = row + dr;
      const nc = col + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        result.push([nr, nc]);
      }
    }
  }
  return result;
}
