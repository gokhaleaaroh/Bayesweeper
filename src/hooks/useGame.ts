import { useState, useCallback, useRef, useEffect } from "react";
import type {
  BoardState,
  CellData,
  Difficulty,
  ProbabilityResult,
  WorkerRequest,
  WorkerResponse,
} from "../engine/types.ts";
import {
  DIFFICULTIES,
  cellKey,
  serializeBoard,
  deserializeProbabilityResult,
  getNeighbors,
} from "../engine/types.ts";
import { sampleConfiguration } from "../engine/sampler.ts";
import { computeProbabilities as computeProbabilitiesSync } from "../engine/probability.ts";

function createEmptyBoard(difficulty: Difficulty): BoardState {
  const cells: CellData[][] = [];
  for (let r = 0; r < difficulty.rows; r++) {
    cells[r] = [];
    for (let c = 0; c < difficulty.cols; c++) {
      cells[r][c] = {
        row: r,
        col: c,
        state: "hidden",
        adjacentMines: 0,
      };
    }
  }
  return {
    rows: difficulty.rows,
    cols: difficulty.cols,
    totalMines: difficulty.mines,
    cells,
    phase: "ready",
    flagCount: 0,
    revealedCount: 0,
    startTime: null,
    elapsed: 0,
  };
}

export interface GameActions {
  revealCell: (row: number, col: number) => void;
  toggleFlag: (row: number, col: number) => void;
  newGame: (difficultyKey?: string) => void;
  setDebugMode: (on: boolean) => void;
}

export interface GameState {
  board: BoardState;
  probabilities: ProbabilityResult | null;
  computing: boolean;
  debugMode: boolean;
  difficultyKey: string;
  lastMoveOptimal: boolean | null;
}

export function useGame(): [GameState, GameActions] {
  const [difficultyKey, setDifficultyKey] = useState("beginner");
  const [board, setBoard] = useState<BoardState>(() =>
    createEmptyBoard(DIFFICULTIES[difficultyKey]),
  );
  const [probabilities, setProbabilities] = useState<ProbabilityResult | null>(
    null,
  );
  const [computing, setComputing] = useState(false);
  const [debugMode, setDebugMode] = useState(false);
  const [lastMoveOptimal, setLastMoveOptimal] = useState<boolean | null>(null);
  const [needsProb, setNeedsProb] = useState(0);

  const workerRef = useRef<Worker | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const boardRef = useRef(board);
  boardRef.current = board;

  // Initialize worker
  useEffect(() => {
    try {
      const worker = new Worker(
        new URL("../engine/worker.ts", import.meta.url),
        { type: "module" },
      );
      workerRef.current = worker;
      return () => worker.terminate();
    } catch {
      workerRef.current = null;
    }
  }, []);

  // Timer
  useEffect(() => {
    if (board.phase === "playing" && board.startTime !== null) {
      timerRef.current = setInterval(() => {
        setBoard((prev) => ({
          ...prev,
          elapsed: Math.floor(
            (Date.now() - (prev.startTime ?? Date.now())) / 1000,
          ),
        }));
      }, 1000);
      return () => {
        if (timerRef.current) clearInterval(timerRef.current);
      };
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  }, [board.phase, board.startTime]);

  // Probability computation effect
  useEffect(() => {
    if (needsProb === 0) return;
    const currentBoard = boardRef.current;
    if (currentBoard.phase !== "playing") return;

    const serialized = serializeBoard(currentBoard);
    const worker = workerRef.current;

    if (worker) {
      setComputing(true);
      const handler = (e: MessageEvent<WorkerResponse>) => {
        if (e.data.type === "probabilities") {
          worker.removeEventListener("message", handler);
          setProbabilities(deserializeProbabilityResult(e.data.result));
          setComputing(false);
        }
      };
      worker.addEventListener("message", handler);
      const msg: WorkerRequest = {
        type: "computeProbabilities",
        board: serialized,
      };
      worker.postMessage(msg);
    } else {
      setComputing(true);
      const result = computeProbabilitiesSync(serialized);
      setProbabilities(deserializeProbabilityResult(result));
      setComputing(false);
    }
  }, [needsProb]);

  const revealCell = useCallback(
    (row: number, col: number) => {
      setBoard((prev) => {
        if (prev.phase === "won" || prev.phase === "lost") return prev;
        const cell = prev.cells[row][col];
        if (cell.state !== "hidden") return prev;

        const isFirstMove = prev.phase === "ready";
        const newBoard = deepCloneBoard(prev);

        if (isFirstMove) {
          newBoard.phase = "playing";
          newBoard.startTime = Date.now();

          const serialized = serializeBoard(newBoard);
          const mineMap = sampleConfiguration(serialized, [row, col]);
          cascadeReveal(newBoard, row, col, mineMap);

          setLastMoveOptimal(true);

          const safeTotal =
            newBoard.rows * newBoard.cols - newBoard.totalMines;
          if (newBoard.revealedCount >= safeTotal) {
            newBoard.phase = "won";
            newBoard.elapsed = 0;
          } else {
            setNeedsProb((n) => n + 1);
          }

          return newBoard;
        }

        // Subsequent moves: need probabilities
        if (!probabilities) return prev;

        const key = cellKey(row, col);
        const isOptimal = probabilities.optimalSet.has(key);

        if (!isOptimal) {
          newBoard.cells[row][col] = {
            ...newBoard.cells[row][col],
            state: "revealed",
            adjacentMines: -1,
          };
          newBoard.phase = "lost";
          newBoard.elapsed = Math.floor(
            (Date.now() - (newBoard.startTime ?? Date.now())) / 1000,
          );
          setLastMoveOptimal(false);
          return newBoard;
        }

        const serialized = serializeBoard(newBoard);
        const mineMap = sampleConfiguration(serialized, [row, col]);
        cascadeReveal(newBoard, row, col, mineMap);
        setLastMoveOptimal(true);

        const safeTotal = newBoard.rows * newBoard.cols - newBoard.totalMines;
        if (newBoard.revealedCount >= safeTotal) {
          newBoard.phase = "won";
          newBoard.elapsed = Math.floor(
            (Date.now() - (newBoard.startTime ?? Date.now())) / 1000,
          );
        } else {
          setProbabilities(null);
          setNeedsProb((n) => n + 1);
        }

        return newBoard;
      });
    },
    [probabilities],
  );

  const toggleFlag = useCallback((row: number, col: number) => {
    setBoard((prev) => {
      if (prev.phase !== "playing" && prev.phase !== "ready") return prev;
      const cell = prev.cells[row][col];
      if (cell.state === "revealed") return prev;

      const newBoard = deepCloneBoard(prev);

      if (cell.state === "hidden") {
        newBoard.cells[row][col] = { ...cell, state: "flagged" };
        newBoard.flagCount++;
      } else {
        newBoard.cells[row][col] = { ...cell, state: "hidden" };
        newBoard.flagCount--;
      }

      return newBoard;
    });
  }, []);

  const newGame = useCallback(
    (key?: string) => {
      const dk = key ?? difficultyKey;
      if (key) setDifficultyKey(key);
      const difficulty = DIFFICULTIES[dk];
      setBoard(createEmptyBoard(difficulty));
      setProbabilities(null);
      setComputing(false);
      setLastMoveOptimal(null);
    },
    [difficultyKey],
  );

  const state: GameState = {
    board,
    probabilities,
    computing,
    debugMode,
    difficultyKey,
    lastMoveOptimal,
  };

  const actions: GameActions = {
    revealCell,
    toggleFlag,
    newGame,
    setDebugMode,
  };

  return [state, actions];
}

function deepCloneBoard(board: BoardState): BoardState {
  return {
    ...board,
    cells: board.cells.map((row) => row.map((cell) => ({ ...cell }))),
  };
}

function cascadeReveal(
  board: BoardState,
  row: number,
  col: number,
  mineMap: boolean[][],
): void {
  const stack: [number, number][] = [[row, col]];

  while (stack.length > 0) {
    const [r, c] = stack.pop()!;
    if (board.cells[r][c].state === "revealed") continue;
    if (board.cells[r][c].state === "flagged") continue;

    const neighbors = getNeighbors(r, c, board.rows, board.cols);
    let adjacentMines = 0;
    for (const [nr, nc] of neighbors) {
      if (mineMap[nr][nc]) adjacentMines++;
    }

    board.cells[r][c] = {
      ...board.cells[r][c],
      state: "revealed",
      adjacentMines,
    };
    board.revealedCount++;

    if (adjacentMines === 0) {
      for (const [nr, nc] of neighbors) {
        if (board.cells[nr][nc].state === "hidden" && !mineMap[nr][nc]) {
          stack.push([nr, nc]);
        }
      }
    }
  }
}
