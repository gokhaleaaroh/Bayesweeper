import type { SerializedBoard, SerializedProbabilityResult } from "./types.ts";
import { getNeighbors, cellKey } from "./types.ts";
import { binomial, bigintRatioToNumber } from "./bigint-math.ts";

interface BorderCell {
  row: number;
  col: number;
  key: string;
}

/**
 * For each component, we store per-mine-count aggregates:
 *   configsByMines[k] = number of configs with exactly k mines
 *   cellMineCountByMines[cellKey][k] = number of configs with k mines where that cell IS a mine
 */
interface ComponentResult {
  cells: BorderCell[];
  maxMines: number;
  configsByMines: bigint[];
  cellMineCountByMines: Map<string, bigint[]>;
}

export function computeProbabilities(
  board: SerializedBoard,
): SerializedProbabilityResult {
  const { rows, cols, totalMines, states, numbers } = board;

  const hiddenCells: [number, number][] = [];
  const revealedCells: [number, number][] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (states[r][c] === "hidden" || states[r][c] === "flagged") {
        hiddenCells.push([r, c]);
      } else if (states[r][c] === "revealed") {
        revealedCells.push([r, c]);
      }
    }
  }

  if (hiddenCells.length === 0) {
    return { entries: [], maxPSafe: 1, optimalCells: [] };
  }

  const flaggedCount = hiddenCells.filter(
    ([r, c]) => states[r][c] === "flagged",
  ).length;
  const effectiveMines = totalMines - flaggedCount;

  const borderSet = new Set<string>();
  const borderCells: BorderCell[] = [];

  for (const [r, c] of hiddenCells) {
    if (states[r][c] === "flagged") continue;
    const neighbors = getNeighbors(r, c, rows, cols);
    for (const [nr, nc] of neighbors) {
      if (states[nr][nc] === "revealed") {
        const key = cellKey(r, c);
        if (!borderSet.has(key)) {
          borderSet.add(key);
          borderCells.push({ row: r, col: c, key });
        }
        break;
      }
    }
  }

  const interiorCells: [number, number][] = hiddenCells.filter(
    ([r, c]) => states[r][c] !== "flagged" && !borderSet.has(cellKey(r, c)),
  );
  const interiorCount = interiorCells.length;

  if (borderCells.length === 0) {
    const pSafe =
      interiorCount > 0
        ? 1 - effectiveMines / interiorCount
        : 1;
    const entries: [number, number, number][] = interiorCells.map(([r, c]) => [
      r,
      c,
      pSafe,
    ]);
    return {
      entries,
      maxPSafe: pSafe,
      optimalCells: interiorCells.map(([r, c]) => [r, c]),
    };
  }

  const constraintMap = buildConstraintMap(
    revealedCells,
    states,
    numbers,
    rows,
    cols,
  );

  const components = findComponents(borderCells, constraintMap);
  const componentResults: ComponentResult[] = components.map((comp) =>
    enumerateComponent(comp, constraintMap, states, rows, cols),
  );

  return combineAndComputeProbabilities(
    componentResults,
    interiorCells,
    interiorCount,
    effectiveMines,
  );
}

/**
 * For each revealed cell, map its key to the constraint:
 *   { target: number (adjusted for flagged neighbors), hiddenNeighborKeys: string[] }
 */
interface Constraint {
  target: number;
  hiddenNeighborKeys: string[];
  hiddenNeighbors: [number, number][];
}

function buildConstraintMap(
  revealedCells: [number, number][],
  states: import("./types.ts").CellState[][],
  numbers: number[][],
  rows: number,
  cols: number,
): Map<string, Constraint> {
  const map = new Map<string, Constraint>();

  for (const [r, c] of revealedCells) {
    const neighbors = getNeighbors(r, c, rows, cols);
    let flaggedCount = 0;
    const hiddenNeighborKeys: string[] = [];
    const hiddenNeighbors: [number, number][] = [];

    for (const [nr, nc] of neighbors) {
      if (states[nr][nc] === "flagged") {
        flaggedCount++;
      } else if (states[nr][nc] === "hidden") {
        hiddenNeighborKeys.push(cellKey(nr, nc));
        hiddenNeighbors.push([nr, nc]);
      }
    }

    const target = numbers[r][c] - flaggedCount;
    if (hiddenNeighborKeys.length > 0) {
      map.set(cellKey(r, c), { target, hiddenNeighborKeys, hiddenNeighbors });
    }
  }

  return map;
}

/**
 * Find connected components among border cells.
 * Two border cells are connected if they share a revealed neighbor constraint.
 */
function findComponents(
  borderCells: BorderCell[],
  constraintMap: Map<string, Constraint>,
): BorderCell[][] {
  const cellToIdx = new Map<string, number>();
  borderCells.forEach((bc, i) => cellToIdx.set(bc.key, i));

  const parent = borderCells.map((_, i) => i);
  function find(x: number): number {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  }
  function union(a: number, b: number) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  }

  for (const constraint of constraintMap.values()) {
    const indices: number[] = [];
    for (const key of constraint.hiddenNeighborKeys) {
      const idx = cellToIdx.get(key);
      if (idx !== undefined) indices.push(idx);
    }
    for (let i = 1; i < indices.length; i++) {
      union(indices[0], indices[i]);
    }
  }

  const groups = new Map<number, BorderCell[]>();
  for (let i = 0; i < borderCells.length; i++) {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push(borderCells[i]);
  }

  return Array.from(groups.values());
}

/**
 * Enumerate all valid mine/safe assignments for a single connected component.
 * Uses backtracking with constraint propagation.
 */
function enumerateComponent(
  cells: BorderCell[],
  constraintMap: Map<string, Constraint>,
  _states: import("./types.ts").CellState[][],
  _rows: number,
  _cols: number,
): ComponentResult {
  const cellKeys = new Set(cells.map((c) => c.key));
  const relevantConstraints: Constraint[] = [];

  for (const constraint of constraintMap.values()) {
    if (constraint.hiddenNeighborKeys.some((k) => cellKeys.has(k))) {
      relevantConstraints.push(constraint);
    }
  }

  const maxPossibleMines = cells.length;
  const configsByMines: bigint[] = new Array(maxPossibleMines + 1).fill(0n);
  const cellMineCountByMines = new Map<string, bigint[]>();
  for (const cell of cells) {
    cellMineCountByMines.set(
      cell.key,
      new Array(maxPossibleMines + 1).fill(0n),
    );
  }

  const assignment = new Map<string, boolean>();

  function isConsistent(): boolean {
    for (const constraint of relevantConstraints) {
      let mineCount = 0;
      let unknownCount = 0;

      for (const key of constraint.hiddenNeighborKeys) {
        const val = assignment.get(key);
        if (val === true) {
          mineCount++;
        } else if (val === undefined) {
          if (cellKeys.has(key)) {
            unknownCount++;
          }
        }
      }

      if (mineCount > constraint.target) return false;
      if (mineCount + unknownCount < constraint.target) return false;
    }
    return true;
  }

  function isComplete(): boolean {
    for (const constraint of relevantConstraints) {
      let mineCount = 0;
      let hasUnknown = false;

      for (const key of constraint.hiddenNeighborKeys) {
        const val = assignment.get(key);
        if (val === true) {
          mineCount++;
        } else if (val === undefined) {
          if (cellKeys.has(key)) {
            hasUnknown = true;
            break;
          }
        }
      }

      if (hasUnknown) continue;
      if (mineCount !== constraint.target) return false;
    }
    return true;
  }

  function backtrack(idx: number, mineCount: number): void {
    if (idx === cells.length) {
      if (!isComplete()) return;
      configsByMines[mineCount] += 1n;
      for (const cell of cells) {
        if (assignment.get(cell.key) === true) {
          cellMineCountByMines.get(cell.key)![mineCount] += 1n;
        }
      }
      return;
    }

    const cell = cells[idx];

    // Try: cell is a mine
    assignment.set(cell.key, true);
    if (isConsistent()) {
      backtrack(idx + 1, mineCount + 1);
    }

    // Try: cell is safe
    assignment.set(cell.key, false);
    if (isConsistent()) {
      backtrack(idx + 1, mineCount);
    }

    assignment.delete(cell.key);
  }

  // Order cells for better pruning: cells with more constraints first
  const cellConstraintCount = new Map<string, number>();
  for (const cell of cells) {
    let count = 0;
    for (const constraint of relevantConstraints) {
      if (constraint.hiddenNeighborKeys.includes(cell.key)) count++;
    }
    cellConstraintCount.set(cell.key, count);
  }
  cells.sort(
    (a, b) =>
      (cellConstraintCount.get(b.key) ?? 0) -
      (cellConstraintCount.get(a.key) ?? 0),
  );

  backtrack(0, 0);

  return {
    cells,
    maxMines: maxPossibleMines,
    configsByMines,
    cellMineCountByMines,
  };
}

/**
 * Combine component results using DP convolution and compute final probabilities.
 */
function combineAndComputeProbabilities(
  components: ComponentResult[],
  interiorCells: [number, number][],
  interiorCount: number,
  totalMines: number,
): SerializedProbabilityResult {
  const n = components.length;

  // Prefix convolution: prefix[i][j] = total configs for components 0..i with j border mines
  const maxBorderMines = components.reduce((s, c) => s + c.maxMines, 0);
  const prefixDp: bigint[][] = [];

  prefixDp[0] = new Array(maxBorderMines + 1).fill(0n);
  for (
    let k = 0;
    k <= components[0].maxMines && k <= maxBorderMines;
    k++
  ) {
    prefixDp[0][k] = components[0].configsByMines[k] ?? 0n;
  }

  for (let i = 1; i < n; i++) {
    prefixDp[i] = new Array(maxBorderMines + 1).fill(0n);
    for (let j = 0; j <= maxBorderMines; j++) {
      for (let k = 0; k <= components[i].maxMines && k <= j; k++) {
        const compVal = components[i].configsByMines[k] ?? 0n;
        if (compVal === 0n) continue;
        prefixDp[i][j] += prefixDp[i - 1][j - k] * compVal;
      }
    }
  }

  // Suffix convolution: suffix[i][j] = total configs for components i..n-1 with j border mines
  const suffixDp: bigint[][] = [];
  suffixDp[n - 1] = new Array(maxBorderMines + 1).fill(0n);
  for (
    let k = 0;
    k <= components[n - 1].maxMines && k <= maxBorderMines;
    k++
  ) {
    suffixDp[n - 1][k] = components[n - 1].configsByMines[k] ?? 0n;
  }

  for (let i = n - 2; i >= 0; i--) {
    suffixDp[i] = new Array(maxBorderMines + 1).fill(0n);
    for (let j = 0; j <= maxBorderMines; j++) {
      for (let k = 0; k <= components[i].maxMines && k <= j; k++) {
        const compVal = components[i].configsByMines[k] ?? 0n;
        if (compVal === 0n) continue;
        suffixDp[i][j] += suffixDp[i + 1][j - k] * compVal;
      }
    }
  }

  // Total weight: sum over all valid border mine counts
  const totalDp = prefixDp[n - 1];
  let totalWeight = 0n;
  for (let j = 0; j <= Math.min(maxBorderMines, totalMines); j++) {
    const interiorMines = totalMines - j;
    if (interiorMines < 0 || interiorMines > interiorCount) continue;
    totalWeight += totalDp[j] * binomial(interiorCount, interiorMines);
  }

  if (totalWeight === 0n) {
    return { entries: [], maxPSafe: 0, optimalCells: [] };
  }

  const entries: [number, number, number][] = [];

  // Compute border cell probabilities
  for (let ci = 0; ci < n; ci++) {
    const comp = components[ci];

    // "others" convolution: all components except ci
    // Convolve prefix[ci-1] with suffix[ci+1]
    const othersMaxMines = maxBorderMines - comp.maxMines;
    const others: bigint[] = new Array(othersMaxMines + 1).fill(0n);

    if (n === 1) {
      others[0] = 1n;
    } else if (ci === 0) {
      for (let j = 0; j <= othersMaxMines; j++) {
        others[j] = suffixDp[1][j] ?? 0n;
      }
    } else if (ci === n - 1) {
      for (let j = 0; j <= othersMaxMines; j++) {
        others[j] = prefixDp[n - 2][j] ?? 0n;
      }
    } else {
      for (let j = 0; j <= othersMaxMines; j++) {
        for (let a = 0; a <= j; a++) {
          const pv = prefixDp[ci - 1][a] ?? 0n;
          if (pv === 0n) continue;
          const sv = suffixDp[ci + 1][j - a] ?? 0n;
          if (sv === 0n) continue;
          others[j] += pv * sv;
        }
      }
    }

    for (const cell of comp.cells) {
      const cellMineCounts = comp.cellMineCountByMines.get(cell.key)!;

      let mineWeight = 0n;
      for (let k = 0; k <= comp.maxMines; k++) {
        const mineInComp = cellMineCounts[k] ?? 0n;
        if (mineInComp === 0n) continue;

        for (
          let otherMines = 0;
          otherMines <= othersMaxMines;
          otherMines++
        ) {
          const ov = others[otherMines] ?? 0n;
          if (ov === 0n) continue;

          const borderMines = k + otherMines;
          const interiorMines = totalMines - borderMines;
          if (interiorMines < 0 || interiorMines > interiorCount) continue;

          mineWeight +=
            mineInComp * ov * binomial(interiorCount, interiorMines);
        }
      }

      const pSafe = 1 - bigintRatioToNumber(mineWeight, totalWeight);
      entries.push([cell.row, cell.col, pSafe]);
    }
  }

  // Interior cell probability (all interior cells have the same P(safe))
  if (interiorCount > 0) {
    let interiorMineWeight = 0n;
    for (let j = 0; j <= Math.min(maxBorderMines, totalMines); j++) {
      const interiorMines = totalMines - j;
      if (interiorMines < 0 || interiorMines > interiorCount) continue;
      // P(specific interior cell is mine) contributes interiorMines/interiorCount of the weight
      interiorMineWeight +=
        totalDp[j] *
        binomial(interiorCount - 1, interiorMines - 1);
    }
    const pSafe = 1 - bigintRatioToNumber(interiorMineWeight, totalWeight);

    for (const [r, c] of interiorCells) {
      entries.push([r, c, pSafe]);
    }
  }

  // Find optimal set
  let maxPSafe = 0;
  for (const [, , p] of entries) {
    if (p > maxPSafe) maxPSafe = p;
  }

  const EPS = 1e-12;
  const optimalCells: [number, number][] = entries
    .filter(([, , p]) => Math.abs(p - maxPSafe) < EPS)
    .map(([r, c]) => [r, c]);

  return { entries, maxPSafe, optimalCells };
}
