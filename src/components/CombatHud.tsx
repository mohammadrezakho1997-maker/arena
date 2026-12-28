import { Pause, RotateCcw, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { AttackPhase, DebugSnapshot } from '../combat/types';
import { VirtualRightStick } from './VirtualRightStick';

interface CombatHudProps {
  snap: DebugSnapshot;
  muted: boolean;
  debugOpen: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleDebug: () => void;
  onSwitchMode: (mode: 'duel' | 'training') => void;
  onReset: () => void;
  onStickInput: (x: number, y: number, active: boolean) => void;
  onGuardToggle: (held: boolean) => void;
  onSpecial: () => void;
}

function MeterBar({
  label,
  value,
  max,
  fillClass,
  alignRight = false,
}: {
  label: string;
  value: number;
  max: number;
  fillClass: string;
  alignRight?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div className={`flex flex-col gap-0.5 ${alignRight ? 'items-end' : 'items-start'}`}>
      <div className={`flex items-center gap-2 text-[11px] text-[#efe6d4]/85 ${alignRight ? 'flex-row-reverse' : ''}`}>
        <span className="tracking-wider uppercase font-medium">{label}</span>
        <span className="font-mono tabular-nums text-[#d8a64a]">{value}</span>
      </div>
      <div className="h-2 w-44 md:w-56 overflow-hidden rounded-[2px] bg-[#130f0b]/80 border border-[#d8a64a]/25">
        <div
          className={`h-full transition-[width] duration-100 ${fillClass} ${alignRight ? 'ml-auto' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function CombatHud({
  snap,
  muted,
  debugOpen,
  onToggleMute,
  onTogglePause,
  onToggleDebug,
  onSwitchMode,
  onReset,
  onStickInput,
  onGuardToggle,
  onSpecial,
}: CombatHudProps) {
  const banner = snap.banner;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 md:p-5">
      {/* Top Perimeter Row */}
      <div className="flex items-start justify-between gap-4">
        {/* Player Status */}
        <div className="flex flex-col gap-2 bg-[#130f0b]/72 border border-[#d8a64a]/30 rounded-sm px-3.5 py-2.5">
          <MeterBar
            label="Health"
            value={snap.playerHp}
            max={snap.playerMaxHp}
            fillClass="bg-[#c24030]"
          />
          <MeterBar
            label="Stamina"
            value={snap.playerStamina}
            max={snap.playerMaxStamina}
            fillClass="bg-[#d8a64a]"
          />
          <div className="flex items-center gap-3 pt-0.5 text-[11px] text-[#efe6d4]/75 font-mono tabular-nums">
            <span>Posture {snap.playerPosture}%</span>
            <span aria-hidden="true">·</span>
            <span>{snap.combatState.replace('_', ' ')}</span>
          </div>
        </div>

        {/* Center Compact Score / Round / Mode */}
        <div className="hidden sm:flex items-center gap-4 bg-[#130f0b]/72 border border-[#d8a64a]/25 rounded-sm px-4 py-1.5 text-xs">
          <span className="font-medium tracking-wider uppercase text-[#d8a64a]">
            {snap.mode === 'training' ? 'Training Lab' : `Round ${snap.round}`}
          </span>
          <span aria-hidden="true" className="text-[#efe6d4]/30">·</span>
          <span className="font-mono tabular-nums text-[#efe6d4]">Score {snap.score}</span>
          <span aria-hidden="true" className="text-[#efe6d4]/30">·</span>
          <span className="font-mono tabular-nums text-[#efe6d4]/85">Parries {snap.parriesLanded}</span>
        </div>

        {/* Enemy Status + Quick Icon Actions */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-col gap-2 bg-[#130f0b]/72 border border-[#d8a64a]/30 rounded-sm px-3.5 py-2.5">
            <div className="flex items-center justify-end gap-2 text-xs text-[#efe6d4]">
              <span className="font-medium tracking-wide">{snap.enemyName}</span>
              {snap.enemyAttackPhase === AttackPhase.WIND_UP && (
                <span className="text-[11px] font-mono text-[#ff876d] uppercase">
                  {snap.enemyAttackDir}
                </span>
              )}
            </div>
            <MeterBar
              label="Health"
              value={snap.enemyHp}
              max={snap.enemyMaxHp}
              fillClass="bg-[#a63427]"
              alignRight
            />
            <MeterBar
              label="Posture"
              value={snap.enemyPosture}
              max={snap.enemyMaxPosture}
              fillClass="bg-[#3989bd]"
              alignRight
            />
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleDebug}
              title="Toggle Debug & Calibration Lab (Tab)"
              className={`cursor-pointer flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-[11px] font-medium tracking-wide transition-colors ${
                debugOpen
                  ? 'border-[#5ab2df] bg-[#1e4a6e]/90 text-[#eaf7ff]'
                  : 'border-[#d8a64a]/35 bg-[#130f0b]/82 text-[#efe6d4]/90 hover:border-[#d8a64a]'
              }`}
            >
              <SlidersHorizontal size={13} />
              <span>Debug Lab</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Unmute audio' : 'Mute audio'}
              className="cursor-pointer rounded-sm border border-[#d8a64a]/35 bg-[#130f0b]/82 p-1.5 text-[#efe6d4]/85 hover:border-[#d8a64a]"
            >
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
            <button
              type="button"
              onClick={onTogglePause}
              title="Pause (Esc)"
              className="cursor-pointer rounded-sm border border-[#d8a64a]/35 bg-[#130f0b]/82 p-1.5 text-[#efe6d4]/85 hover:border-[#d8a64a]"
            >
              <Pause size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Transient center combat cue banner */}
      {banner && (
        <div className="pointer-events-none fixed left-1/2 top-[22%] -translate-x-1/2 text-center">
          <div
            className={`px-4 py-1.5 rounded-sm border bg-[#130f0b]/84 ${
              banner.tone === 'lapis'
                ? 'border-[#5ab2df] text-[#9de0ff]'
                : banner.tone === 'crimson'
                  ? 'border-[#c24030] text-[#ff9c8e]'
                  : banner.tone === 'gold'
                    ? 'border-[#e3b864] text-[#f5d388]'
                    : 'border-[#efe6d4]/30 text-[#efe6d4]'
            }`}
          >
            <div className="text-sm font-semibold tracking-[0.12em] uppercase whitespace-nowrap">
              {banner.label}
            </div>
            <div className="text-[11px] text-[#efe6d4]/80 whitespace-nowrap">
              {banner.sublabel}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Perimeter Row */}
      <div className="flex items-end justify-between gap-4">
        {/* Interactive Virtual Right-Stick Pad */}
        <VirtualRightStick
          stickX={snap.stickX}
          stickY={snap.stickY}
          ltHeld={snap.ltHeld}
          guardMode={snap.guardMode}
          recognizedGesture={snap.recognizedGesture}
          trail={snap.trail}
          onStickInput={onStickInput}
          onGuardToggle={onGuardToggle}
        />

        {/* Compact Center-Bottom Action Strip */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 bg-[#130f0b]/82 border border-[#d8a64a]/30 rounded-sm px-2.5 py-1.5">
          <button
            type="button"
            onClick={() => onSwitchMode('duel')}
            className={`cursor-pointer rounded-sm px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              snap.mode === 'duel'
                ? 'bg-[#c9953c] text-[#140e08]'
                : 'text-[#efe6d4]/80 hover:text-[#efe6d4]'
            }`}
          >
            Duel
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('training')}
            className={`cursor-pointer rounded-sm px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              snap.mode === 'training'
                ? 'bg-[#2a6b96] text-[#f2f8fc]'
                : 'text-[#efe6d4]/80 hover:text-[#efe6d4]'
            }`}
          >
            Training
          </button>
          <span aria-hidden="true" className="mx-1 h-4 w-px bg-[#d8a64a]/25" />
          <button
            type="button"
            onClick={onSpecial}
            className="cursor-pointer rounded-sm border border-[#d8a64a]/45 bg-[#2a1f13] px-3 py-1 text-xs font-medium text-[#f2cf7e] hover:border-[#e3b864] whitespace-nowrap"
          >
            {snap.riposteWindow ? 'Riposte (E)' : 'Special (E)'}
          </button>
          <button
            type="button"
            onClick={onReset}
            title="Reset Arena"
            className="cursor-pointer rounded-sm border border-[#efe6d4]/20 p-1.5 text-[#efe6d4]/80 hover:border-[#d8a64a]"
          >
            <RotateCcw size={13} />
          </button>
        </div>

        {/* Right spacer to keep bar balanced or hint */}
        <div className="hidden lg:block w-36 text-right text-[11px] text-[#efe6d4]/75 font-mono leading-snug">
          <div>{snap.usingGamepad ? 'Gamepad Active' : 'Mouse / Stick Active'}</div>
          <div className="text-[#d8a64a]/90">{snap.attackPhase}</div>
        </div>
      </div>
    </div>
  );
}
