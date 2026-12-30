import { useEffect, useRef, useState } from 'react';
import { ChevronRight, RotateCcw, Swords, Wrench } from 'lucide-react';
import {
  CHARACTER_REGISTRY,
  CharacterDefinition,
  getCharacterById,
} from '../characters/characterRegistry';
import {
  CharacterSelectScene,
  CharacterSelectState,
} from '../scene/CharacterSelectScene';

interface CharacterSelectScreenProps {
  selectedCharacterId: string;
  onSelectCharacter: (id: string) => void;
  onStartFight: (characterId: string) => void;
  onStartTraining: (characterId: string) => void;
}

export function CharacterSelectScreen({
  selectedCharacterId,
  onSelectCharacter,
  onStartFight,
  onStartTraining,
}: CharacterSelectScreenProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CharacterSelectScene | null>(null);

  const [selectState, setSelectState] = useState<CharacterSelectState>({
    selectedId: selectedCharacterId,
    fighters: {},
  });

  const selectedDef: CharacterDefinition =
    getCharacterById(selectedCharacterId) ?? CHARACTER_REGISTRY[0];
  const selectedStatus = selectState.fighters[selectedDef.id];
  const isPlayable = Boolean(selectedStatus?.ready && !selectedStatus?.error);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const showcase = new CharacterSelectScene(el, selectedCharacterId, (nextState) => {
      setSelectState(nextState);
    });
    sceneRef.current = showcase;

    return () => {
      showcase.dispose();
      sceneRef.current = null;
    };
    // Mount dual-warrior showcase once; switching flows via setSelectedCharacter().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.setSelectedCharacter(selectedCharacterId);
  }, [selectedCharacterId]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0b0806] text-[#efe6d4]">
      {/* Full-Viewport Dual-Warrior 3D Stage */}
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing"
      />

      {/* Atmospheric top & bottom vignettes preserving wide-open center stage */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(9,6,4,0.82)_0%,rgba(9,6,4,0.0)_22%,rgba(9,6,4,0.0)_66%,rgba(9,6,4,0.92)_100%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0)_48%,rgba(6,4,2,0.68)_100%)]" />

      {/* Top Centered Fighting-Game Header */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col items-center pt-5 sm:pt-7">
        <div className="flex items-center gap-3">
          <span className="h-px w-8 bg-[#d8a64a]/50 sm:w-14" />
          <span className="font-mono text-[10px] uppercase tracking-[0.34em] text-[#d8a64a]/90">
            Character Select
          </span>
          <span className="h-px w-8 bg-[#d8a64a]/50 sm:w-14" />
        </div>
        <h1
          className="mt-1 text-3xl font-semibold tracking-[0.18em] text-[#f4d48a] sm:text-4xl"
          style={{ fontFamily: 'Cinzel, Georgia, serif' }}
        >
          PROJECT PERSIA
        </h1>
      </header>

      {/* Subtle Floating Selected Fighter Identity (lower-left, unobtrusive) */}
      <section className="pointer-events-none absolute bottom-[126px] left-5 z-10 max-w-sm sm:bottom-[122px] sm:left-10">
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.24em]">
          <span style={{ color: selectedDef.accent.primaryHex }}>
            {selectedDef.indexLabel}
          </span>
          <span className="text-[#efe6d4]/35">·</span>
          <span className="text-[#efe6d4]/68">{selectedDef.subtitle}</span>
        </div>
        <h2
          className="mt-1 text-2xl font-semibold tracking-[0.1em] text-[#f7e7c1] sm:text-3xl"
          style={{ fontFamily: 'Cinzel, Georgia, serif' }}
        >
          {selectedDef.name}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#efe6d4]/74 sm:text-[13px]">
          {selectedDef.description}
        </p>
        {selectedStatus?.error && (
          <p className="mt-2 text-xs text-[#e87a52]">
            Asset load failed: {selectedStatus.error}
          </p>
        )}
      </section>

      {/* Subtle Reset Camera Control (top-right corner) */}
      <button
        type="button"
        onClick={() => sceneRef.current?.resetView()}
        className="absolute right-5 top-5 z-10 flex cursor-pointer items-center gap-1.5 rounded-sm border border-[#efe6d4]/16 bg-[#140f0b]/78 px-3 py-1.5 text-[11px] tracking-[0.06em] text-[#efe6d4]/76 transition-colors hover:border-[#d8a64a]/65 hover:text-[#f4d48a] sm:right-9 sm:top-7"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Reset Angle</span>
      </button>

      {/* Bottom Fighting-Game Roster Dock */}
      <footer className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-3 px-5 pb-5 sm:flex-row sm:items-end sm:justify-between sm:px-10 sm:pb-6">
        {/* Exactly Two Fighter Selection Cards */}
        <div className="grid w-full grid-cols-2 gap-3 sm:w-auto sm:min-w-[460px]">
          {CHARACTER_REGISTRY.map((char) => {
            const active = char.id === selectedCharacterId;
            const st = selectState.fighters[char.id];
            const statusText = st?.error
              ? 'Error'
              : st?.ready
                ? 'Ready'
                : st && st.progress > 0
                  ? `Loading ${st.progress}%`
                  : 'Loading…';

            return (
              <button
                key={char.id}
                type="button"
                onClick={() => onSelectCharacter(char.id)}
                className={`group relative cursor-pointer overflow-hidden rounded-sm border px-4 py-3 text-left transition-all ${
                  active
                    ? 'bg-[#1f1711]/94'
                    : 'border-[#efe6d4]/16 bg-[#120d09]/84 hover:border-[#d8a64a]/50 hover:bg-[#1a130d]/92'
                }`}
                style={{
                  borderColor: active ? char.accent.primaryHex : undefined,
                }}
              >
                {/* Crisp top accent selection bar */}
                <div
                  className={`absolute inset-x-0 top-0 h-[2px] transition-opacity ${
                    active ? 'opacity-100' : 'opacity-0 group-hover:opacity-40'
                  }`}
                  style={{ backgroundColor: char.accent.primaryHex }}
                />

                <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.18em]">
                  <span
                    className="tabular-nums"
                    style={{
                      color: active
                        ? char.accent.primaryHex
                        : 'rgba(239,230,212,0.5)',
                    }}
                  >
                    {char.indexLabel}
                  </span>
                  <span
                    className={
                      st?.error
                        ? 'text-[#e87a52]'
                        : st?.ready
                          ? 'text-[#73cf9c]'
                          : 'text-[#efe6d4]/52'
                    }
                  >
                    {statusText}
                  </span>
                </div>

                <div
                  className={`mt-1.5 text-sm font-semibold tracking-[0.08em] sm:text-[15px] ${
                    active ? 'text-[#f8e9c6]' : 'text-[#efe6d4]/86'
                  }`}
                  style={{ fontFamily: 'Cinzel, Georgia, serif' }}
                >
                  {char.name}
                </div>
                <div className="mt-0.5 flex items-center justify-between text-[11px] text-[#efe6d4]/52">
                  <span className="truncate">{char.accent.label}</span>
                  {active && (
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: char.accent.primaryHex }}
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Actions: Secondary Training Lab + Primary START FIGHT */}
        <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-end">
          <div className="hidden text-[10px] uppercase tracking-[0.2em] text-[#efe6d4]/48 sm:block">
            Drag to Rotate · Scroll to Zoom
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={!isPlayable}
              onClick={() => onStartTraining(selectedDef.id)}
              className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-sm border border-[#d8a64a]/40 bg-[#17110c]/92 px-4 py-3.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#efe6d4]/88 transition-colors hover:border-[#e3b864] hover:bg-[#241b13] disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
            >
              <Wrench className="h-3.5 w-3.5 text-[#d8a64a]" />
              Training Lab
            </button>
            <button
              type="button"
              disabled={!isPlayable}
              onClick={() => onStartFight(selectedDef.id)}
              className="flex flex-1 cursor-pointer items-center justify-center gap-2.5 rounded-sm border border-[#f2cc7c] bg-[#c9953c] px-8 py-3.5 text-xs font-bold uppercase tracking-[0.18em] text-[#140e08] transition-colors hover:bg-[#e1ab4f] disabled:cursor-not-allowed disabled:border-[#efe6d4]/18 disabled:bg-[#281f17] disabled:text-[#efe6d4]/45 sm:flex-none"
            >
              <Swords className="h-4 w-4" />
              {!isPlayable && !selectedStatus?.error ? 'Loading…' : 'Start Fight'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
