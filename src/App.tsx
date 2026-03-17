import { Board } from "./components/Board.tsx";
import { GameControls } from "./components/GameControls.tsx";
import { GameStatus } from "./components/GameStatus.tsx";
import { useGame } from "./hooks/useGame.ts";

export default function App() {
  const [state, actions] = useGame();
  const {
    board,
    probabilities,
    computing,
    debugMode,
    difficultyKey,
    lastMoveOptimal,
  } = state;

  const minesRemaining = board.totalMines - board.flagCount;

  return (
    <div className="flex flex-col items-center py-8 px-4 min-h-screen">
      <header className="mb-6 text-center">
        <h1 className="text-4xl font-extrabold text-slate-100 tracking-tight">
          Bayesweeper
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          Bayesian Minesweeper &mdash; optimal play always wins
        </p>
      </header>

      <GameControls
        difficultyKey={difficultyKey}
        minesRemaining={minesRemaining}
        elapsed={board.elapsed}
        computing={computing}
        debugMode={debugMode}
        onNewGame={actions.newGame}
        onToggleDebug={actions.setDebugMode}
      />

      <div className="overflow-auto max-w-full pb-2">
        <Board
          board={board}
          probabilities={probabilities}
          debugMode={debugMode}
          onReveal={actions.revealCell}
          onFlag={actions.toggleFlag}
        />
      </div>

      <GameStatus
        phase={board.phase}
        elapsed={board.elapsed}
        lastMoveOptimal={lastMoveOptimal}
        maxPSafe={probabilities?.maxPSafe ?? null}
      />
    </div>
  );
}
