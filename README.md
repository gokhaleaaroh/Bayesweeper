# Bayesweeper

A Bayesian variant of Minesweeper where optimal probabilistic play is always rewarded and suboptimal play is always punished.

## How It Works

Unlike classic Minesweeper, there is no pre-generated mine layout. The board is defined by accumulated constraints (revealed cells and their numbers) plus a total mine count. On each move:

1. The engine computes exact P(safe) for every hidden cell using border enumeration with connected-component optimization.
2. **S** = the set of all cells with the maximum P(safe).
3. If you click a cell in **S**, the board "collapses" to a valid configuration where that cell is safe -- you're rewarded for optimal Bayesian reasoning.
4. If you click a cell outside **S**, the board collapses to a configuration where that cell is a mine -- game over.

Perfect Bayesian play guarantees a win every time. The game tests whether you can identify the probabilistically best choices.

## Running

```bash
npm install
npm run dev
```

Open http://localhost:5173 in your browser.

## Building

```bash
npm run build
npm run preview
```

## Tech Stack

- Vite + React + TypeScript
- Tailwind CSS v4
- Web Worker for off-thread probability computation
- No backend -- fully client-side
