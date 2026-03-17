import type { SerializedBoard, CellState } from "./types.ts";
import { getNeighbors, cellKey } from "./types.ts";
import { binomial } from "./bigint-math.ts";

/**
 * Sample a complete mine layout consistent with the board's constraints,
 * conditioned on `safeCell` not being a mine.
 *
 * For the first move (no revealed cells), generates a layout
 * where safeCell and its neighbors are safe (opening guarantee).
 */
export function sampleConfiguration(
  board: SerializedBoard,
  safeCell: [number, number],
): boolean[][] {
  const { rows, cols, totalMines, states, numbers } = board;
  const [safeR, safeC] = safeCell;

  const hasRevealed = states.some((row) => row.some((s) => s === "revealed"));

  if (!hasRevealed) {
    return sampleFirstMove(rows, cols, totalMines, safeR, safeC);
  }

  return sampleConstrainedConfiguration(
    rows,
    cols,
    totalMines,
    states,
    numbers,
    safeR,
    safeC,
  );
}

function sampleFirstMove(
  rows: number,
  cols: number,
  totalMines: number,
  safeR: number,
  safeC: number,
): boolean[][] {
  const mineMap: boolean[][] = Array.from({ length: rows }, () =>
    new Array(cols).fill(false),
  );

  // Protect the clicked cell and its neighbors
  const protected_ = new Set<string>();
  protected_.add(cellKey(safeR, safeC));
  for (const [nr, nc] of getNeighbors(safeR, safeC, rows, cols)) {
    protected_.add(cellKey(nr, nc));
  }

  const candidates: [number, number][] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!protected_.has(cellKey(r, c))) {
        candidates.push([r, c]);
      }
    }
  }

  // Fisher-Yates shuffle and pick first totalMines
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const minesToPlace = Math.min(totalMines, candidates.length);
  for (let i = 0; i < minesToPlace; i++) {
    const [r, c] = candidates[i];
    mineMap[r][c] = true;
  }

  return mineMap;
}

function sampleConstrainedConfiguration(
  rows: number,
  cols: number,
  totalMines: number,
  states: CellState[][],
  numbers: number[][],
  safeR: number,
  safeC: number,
): boolean[][] {
  const safeCellKey = cellKey(safeR, safeC);

  // Find border and interior cells
  const borderSet = new Set<string>();
  const borderCells: [number, number][] = [];
  const interiorCells: [number, number][] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (states[r][c] !== "hidden") continue;
      const neighbors = getNeighbors(r, c, rows, cols);
      let isBorder = false;
      for (const [nr, nc] of neighbors) {
        if (states[nr][nc] === "revealed") {
          isBorder = true;
          break;
        }
      }
      const key = cellKey(r, c);
      if (isBorder) {
        borderSet.add(key);
        borderCells.push([r, c]);
      } else {
        interiorCells.push([r, c]);
      }
    }
  }

  // Adjust for flagged cells
  let flaggedMines = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (states[r][c] === "flagged") flaggedMines++;
    }
  }
  const effectiveMines = totalMines - flaggedMines;

  // Build constraints from revealed cells
  interface Constraint {
    target: number;
    keys: string[];
  }
  const constraints: Constraint[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (states[r][c] !== "revealed") continue;
      const neighbors = getNeighbors(r, c, rows, cols);
      let flagged = 0;
      const hiddenKeys: string[] = [];
      for (const [nr, nc] of neighbors) {
        if (states[nr][nc] === "flagged") flagged++;
        else if (states[nr][nc] === "hidden") hiddenKeys.push(cellKey(nr, nc));
      }
      if (hiddenKeys.length > 0) {
        constraints.push({ target: numbers[r][c] - flagged, keys: hiddenKeys });
      }
    }
  }

  const borderKeySet = new Set(borderCells.map(([r, c]) => cellKey(r, c)));

  // Enumerate valid border configs where safeCell is safe
  interface BorderConfig {
    assignment: Map<string, boolean>;
    mineCount: number;
  }

  const validConfigs: BorderConfig[] = [];
  const assignment = new Map<string, boolean>();
  const borderKeyList = borderCells.map(([r, c]) => cellKey(r, c));

  function isConsistent(): boolean {
    for (const constraint of constraints) {
      let mines = 0;
      let unknowns = 0;
      for (const key of constraint.keys) {
        const val = assignment.get(key);
        if (val === true) mines++;
        else if (val === undefined && borderKeySet.has(key)) unknowns++;
      }
      if (mines > constraint.target) return false;
      if (mines + unknowns < constraint.target) return false;
    }
    return true;
  }

  function isCompleteAndValid(): boolean {
    for (const constraint of constraints) {
      let mines = 0;
      let hasUnknown = false;
      for (const key of constraint.keys) {
        const val = assignment.get(key);
        if (val === true) mines++;
        else if (val === undefined && borderKeySet.has(key)) {
          hasUnknown = true;
          break;
        }
      }
      if (hasUnknown) continue;
      if (mines !== constraint.target) return false;
    }
    return true;
  }

  function enumerate(idx: number, mineCount: number): void {
    if (idx === borderKeyList.length) {
      if (!isCompleteAndValid()) return;
      if (mineCount > effectiveMines) return;
      const interiorMinesNeeded = effectiveMines - mineCount;
      if (interiorMinesNeeded > interiorCells.length) return;
      if (interiorMinesNeeded < 0) return;
      validConfigs.push({
        assignment: new Map(assignment),
        mineCount,
      });
      return;
    }

    const key = borderKeyList[idx];

    // If this is the safe cell, it must be safe
    if (key === safeCellKey) {
      assignment.set(key, false);
      if (isConsistent()) {
        enumerate(idx + 1, mineCount);
      }
      assignment.delete(key);
      return;
    }

    // Try mine
    assignment.set(key, true);
    if (isConsistent()) {
      enumerate(idx + 1, mineCount + 1);
    }

    // Try safe
    assignment.set(key, false);
    if (isConsistent()) {
      enumerate(idx + 1, mineCount);
    }

    assignment.delete(key);
  }

  enumerate(0, 0);

  if (validConfigs.length === 0) {
    // Fallback: no valid config found, create empty mine map
    return Array.from({ length: rows }, () => new Array(cols).fill(false));
  }

  // Weight each config by C(interiorCount, effectiveMines - borderMines)
  const intCount = BigInt(interiorCells.length);
  const weights: bigint[] = validConfigs.map((config) => {
    const interiorMines = effectiveMines - config.mineCount;
    return binomial(Number(intCount), interiorMines);
  });

  const totalWeight = weights.reduce((a, b) => a + b, 0n);

  // Sample proportionally
  let rand = BigInt(Math.floor(Math.random() * Number.MAX_SAFE_INTEGER));
  rand = (rand * totalWeight) / BigInt(Number.MAX_SAFE_INTEGER);

  let chosen = 0;
  let cumulative = 0n;
  for (let i = 0; i < weights.length; i++) {
    cumulative += weights[i];
    if (cumulative > rand) {
      chosen = i;
      break;
    }
  }

  const chosenConfig = validConfigs[chosen];

  // Build mine map
  const mineMap: boolean[][] = Array.from({ length: rows }, () =>
    new Array(cols).fill(false),
  );

  // Place border mines
  for (const [key, isMine] of chosenConfig.assignment) {
    if (isMine) {
      const [rStr, cStr] = key.split(",");
      mineMap[Number(rStr)][Number(cStr)] = true;
    }
  }

  // Place flagged cells as mines
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (states[r][c] === "flagged") mineMap[r][c] = true;
    }
  }

  // Place interior mines randomly
  const interiorMinesNeeded = effectiveMines - chosenConfig.mineCount;
  if (interiorMinesNeeded > 0) {
    // Exclude safeCell from interior mine placement
    const availableInterior = interiorCells.filter(
      ([r, c]) => cellKey(r, c) !== safeCellKey,
    );

    // Fisher-Yates partial shuffle
    for (let i = availableInterior.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [availableInterior[i], availableInterior[j]] = [
        availableInterior[j],
        availableInterior[i],
      ];
    }

    for (let i = 0; i < interiorMinesNeeded && i < availableInterior.length; i++) {
      const [r, c] = availableInterior[i];
      mineMap[r][c] = true;
    }
  }

  return mineMap;
}
