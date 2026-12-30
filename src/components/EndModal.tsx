import { DebugSnapshot } from '../combat/types';

interface EndModalProps {
  snap: DebugSnapshot;
  onResume: () => void;
  onNextRound: () => void;
  onRestart: () => void;
  onTraining: () => void;
  onTitle: () => void;
  onChangeFighter?: () => void;
}

export function EndModal({
  snap,
  onResume,
  onNextRound,
  onRestart,
  onTraining,
  onTitle,
  onChangeFighter,
}: EndModalProps) {
  const isPause = snap.paused && snap.outcome === 'none';
  const isVictory = snap.outcome === 'victory';

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#0d0906]/72 p-4">
      <div className="w-full max-w-sm rounded-sm border border-[#d8a64a]/55 bg-[#16110c] p-6 text-center text-[#efe6d4]">
        <h2
          className="text-3xl font-semibold tracking-[0.08em] text-[#f4d182]"
          style={{ fontFamily: 'Cinzel, Georgia, serif' }}
        >
          {isPause ? 'Paused' : isVictory ? 'Victory' : 'Defeated'}
        </h2>
        <p className="mt-1 text-xs uppercase tracking-[0.18em] text-[#efe6d4]/60">
          {isPause ? `Round ${snap.round}` : isVictory ? `${snap.enemyName} Bested` : 'Return to the Ring'}
        </p>

        <div className="mt-5 grid grid-cols-3 gap-2 border-y border-[#d8a64a]/20 py-3 font-mono tabular-nums text-xs">
          <div>
            <div className="text-[10px] uppercase text-[#efe6d4]/55">Score</div>
            <div className="mt-0.5 text-sm text-[#f2cf7e]">{snap.score}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#efe6d4]/55">Parries</div>
            <div className="mt-0.5 text-sm text-[#72d0ff]">{snap.parriesLanded}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#efe6d4]/55">Max Combo</div>
            <div className="mt-0.5 text-sm text-[#efe6d4]">{snap.maxCombo}</div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          {isPause ? (
            <button
              type="button"
              onClick={onResume}
              className="cursor-pointer rounded-sm border border-[#e3b864] bg-[#c9953c] py-2.5 text-xs font-semibold uppercase tracking-[0.1em] text-[#140e08] hover:bg-[#dfa94d]"
            >
              Resume
            </button>
          ) : isVictory ? (
            <button
              type="button"
              onClick={onNextRound}
              className="cursor-pointer rounded-sm border border-[#e3b864] bg-[#c9953c] py-2.5 text-xs font-semibold uppercase tracking-[0.1em] text-[#140e08] hover:bg-[#dfa94d]"
            >
              Next Challenger
            </button>
          ) : (
            <button
              type="button"
              onClick={onRestart}
              className="cursor-pointer rounded-sm border border-[#e3b864] bg-[#c9953c] py-2.5 text-xs font-semibold uppercase tracking-[0.1em] text-[#140e08] hover:bg-[#dfa94d]"
            >
              Duel Again
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onTraining}
              className="cursor-pointer rounded-sm border border-[#d8a64a]/35 bg-[#1e1710] py-2 text-xs font-medium text-[#efe6d4]/90 hover:border-[#d8a64a]"
            >
              Training Lab
            </button>
            <button
              type="button"
              onClick={onChangeFighter ?? onTitle}
              className="cursor-pointer rounded-sm border border-[#efe6d4]/20 bg-[#1e1710] py-2 text-xs font-medium text-[#efe6d4]/80 hover:border-[#d8a64a]"
            >
              {onChangeFighter ? 'Change Fighter' : 'Title Screen'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
