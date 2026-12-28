interface TitleOverlayProps {
  onStartDuel: () => void;
  onStartTraining: () => void;
}

export function TitleOverlay({ onStartDuel, onStartTraining }: TitleOverlayProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-14">
      {/* Upper calm-sky title lockup with bespoke inline SVG Persian emblem */}
      <div className="max-w-xl">
        <div className="flex items-center gap-3 mb-3">
          <svg
            width="42"
            height="42"
            viewBox="0 0 48 48"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            {/* 8-pointed Achaemenid Star */}
            <path
              d="M24 3L28.5 14.5L40 10L35.5 21.5L45 24L35.5 28.5L40 40L28.5 35.5L24 45L19.5 35.5L8 40L12.5 28.5L3 24L12.5 19.5L8 8L19.5 12.5L24 3Z"
              stroke="#d8a64a"
              strokeWidth="1.6"
              fill="rgba(19,15,11,0.55)"
            />
            {/* Crossed Shamshir silhouette */}
            <path d="M13 33C18 26 24 20 35 13" stroke="#efe6d4" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M35 33C30 26 24 20 13 13" stroke="#efe6d4" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="24" cy="24" r="3.4" fill="#d8a64a" />
          </svg>
          <span
            className="text-xs tracking-[0.28em] uppercase text-[#d8a64a] font-medium"
            style={{ textShadow: '0 1px 8px rgba(0,0,0,0.65)' }}
          >
            Apadana Combat Prototype
          </span>
        </div>

        <h1
          className="font-[var(--font-display)] text-5xl md:text-7xl font-semibold tracking-[0.06em] text-[#f6efe0] leading-[1.02]"
          style={{
            fontFamily: 'Cinzel, Georgia, serif',
            textShadow: '0 4px 24px rgba(16,10,4,0.75)',
          }}
        >
          Project Persia
        </h1>

        <p
          className="mt-3 max-w-md text-sm md:text-base text-[#efe6d4]/90 leading-relaxed"
          style={{ textShadow: '0 2px 12px rgba(16,10,4,0.85)' }}
        >
          Hybrid right-analog sword control uniting continuous physical blade positioning with angular gesture recognition.
        </p>

        <div className="pointer-events-auto mt-7 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onStartDuel}
            className="cursor-pointer rounded-sm border border-[#e3b864] bg-[#c9953c] px-7 py-3 text-sm font-semibold tracking-[0.08em] uppercase text-[#140e08] transition-colors hover:bg-[#dfa94d] active:bg-[#b5832f] whitespace-nowrap"
          >
            Enter Duel
          </button>
          <button
            type="button"
            onClick={onStartTraining}
            className="cursor-pointer rounded-sm border border-[#d8a64a]/60 bg-[#130f0b]/82 px-6 py-3 text-sm font-medium tracking-[0.08em] uppercase text-[#f1e7d3] transition-colors hover:border-[#e3b864] hover:bg-[#1e1710]/90 whitespace-nowrap"
          >
            Training Lab
          </button>
        </div>
      </div>

      {/* Bottom flat control hint line */}
      <div
        className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#efe6d4]/85 tracking-wide"
        style={{ textShadow: '0 1px 8px rgba(0,0,0,0.85)' }}
      >
        <span>
          WASD Move · Drag / Right Stick Blade · Hold Space / LT Guard · E Special · Tab Debug Lab · Esc Pause
        </span>
      </div>
    </div>
  );
}
