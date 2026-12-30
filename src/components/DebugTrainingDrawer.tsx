import { useState } from 'react';
import { Check, FlaskConical, Play, X } from 'lucide-react';
import { runCombatSelfTests } from '../combat/selfTest';
import {
  ALL_TRAINABLE_GESTURES,
  DebugSnapshot,
  GESTURE_LABELS,
  GestureThresholds,
  TestCaseResult,
} from '../combat/types';

interface DebugTrainingDrawerProps {
  snap: DebugSnapshot;
  showGizmos: boolean;
  onClose: () => void;
  onToggleGizmos: () => void;
  onUpdateThresholds: (partial: Partial<GestureThresholds>) => void;
  onSetSensitivity: (sens: number) => void;
  onSetMomentumMass: (mass: number) => void;
  onTriggerEnemyAttack: (dir: 'HIGH' | 'LOW' | 'LEFT' | 'RIGHT' | 'THRUST') => void;
  onResetTraining: () => void;
}

export function DebugTrainingDrawer({
  snap,
  showGizmos,
  onClose,
  onToggleGizmos,
  onUpdateThresholds,
  onSetSensitivity,
  onSetMomentumMass,
  onTriggerEnemyAttack,
  onResetTraining,
}: DebugTrainingDrawerProps) {
  const [tab, setTab] = useState<'telemetry' | 'tune' | 'gestures' | 'tests'>('telemetry');
  const [testResults, setTestResults] = useState<TestCaseResult[] | null>(null);

  const runTests = () => {
    setTestResults(runCombatSelfTests());
  };

  const passedCount = testResults ? testResults.filter((r) => r.passed).length : 0;

  return (
    <aside className="pointer-events-auto fixed right-3 top-28 bottom-16 z-30 flex w-[310px] max-w-[92vw] flex-col rounded-sm border border-[#d8a64a]/40 bg-[#130f0b]/92 text-[#efe6d4]">
      {/* Drawer Header */}
      <div className="flex items-center justify-between border-b border-[#d8a64a]/25 px-3 py-2">
        <span className="text-xs font-semibold tracking-[0.14em] uppercase text-[#d8a64a]">
          Combat Debug Lab
        </span>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-sm p-1 text-[#efe6d4]/70 hover:text-[#efe6d4]"
          title="Close Debug Lab (Tab)"
        >
          <X size={14} />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 border-b border-[#d8a64a]/20 text-[11px] font-medium">
        {(['telemetry', 'tune', 'gestures', 'tests'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`cursor-pointer py-1.5 capitalize transition-colors ${
              tab === t
                ? 'bg-[#d8a64a]/18 text-[#f2cf7e] border-b-2 border-[#d8a64a]'
                : 'text-[#efe6d4]/65 hover:text-[#efe6d4]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="persia-scroll flex-1 overflow-y-auto px-3 py-2.5 text-xs">
        {tab === 'telemetry' && (
          <div className="space-y-2.5 font-mono tabular-nums text-[11px]">
            <Row label="Raw Stick" value={`${snap.rawStickX.toFixed(2)}, ${snap.rawStickY.toFixed(2)}`} />
            <Row label="Stick (X, Y)" value={`${snap.stickX.toFixed(2)}, ${snap.stickY.toFixed(2)}`} />
            <Row label="Magnitude" value={snap.stickMagnitude.toFixed(2)} />
            <Row label="Stick Vel" value={`${snap.stickVelocity.toFixed(2)} /s`} />
            <Row label="Gesture" value={GESTURE_LABELS[snap.recognizedGesture]} highlight />
            <Row label="Confidence" value={`${Math.round(snap.gestureConfidence * 100)}%`} />
            <Row label="Angular Disp" value={`${snap.cumulativeAngleDeg.toFixed(0)}° (${snap.rotationDir})`} />
            <Row label="Duration" value={`${Math.round(snap.gestureDurationMs)} ms`} />
            <Row label="Path Length" value={snap.pathLength.toFixed(2)} />
            <Row label="Reversals" value={`${snap.reversals}`} />
            <div className="h-px bg-[#d8a64a]/20 my-1" />
            <Row
              label="Target 3D"
              value={`${snap.swordTarget.x.toFixed(2)}, ${snap.swordTarget.y.toFixed(2)}, ${snap.swordTarget.z.toFixed(2)}`}
            />
            <Row
              label="Hand IK"
              value={`${snap.swordPosition.x.toFixed(2)}, ${snap.swordPosition.y.toFixed(2)}, ${snap.swordPosition.z.toFixed(2)}`}
            />
            <Row
              label="Hand World"
              value={`${snap.handWorldPos.x.toFixed(2)}, ${snap.handWorldPos.y.toFixed(2)}, ${snap.handWorldPos.z.toFixed(2)}`}
            />
            <Row
              label="Blade Tip"
              value={`${snap.bladeTipWorldPos.x.toFixed(2)}, ${snap.bladeTipWorldPos.y.toFixed(2)}, ${snap.bladeTipWorldPos.z.toFixed(2)}`}
            />
            <Row label="Blade Speed" value={`${snap.swordVelocity.toFixed(2)} m/s`} />
            <Row label="Angular Vel" value={`${snap.angularVelocity.toFixed(2)} rad/s`} />
            <div className="h-px bg-[#d8a64a]/20 my-1" />
            <Row label="Priority" value={`P${snap.intentPriority} · ${snap.combatState}`} />
            <Row label="Guard Mode" value={snap.guardMode} />
            <Row label="Attack ID" value={snap.attackId} />
            <Row label="Attack Phase" value={snap.attackPhase} />
            <Row label="Anim State" value={snap.animationState} />
            <Row label="Active Clip" value={snap.activeClip} highlight />
            <Row
              label="Clip W (A/W)"
              value={`${snap.attackClipWeight.toFixed(2)} / ${snap.walkClipWeight.toFixed(2)}`}
            />
            <Row label="IK Influence" value={`${Math.round(snap.ikInfluence * 100)}%`} />
            <Row label="Redirect Auth" value={`${Math.round(snap.redirectAuthority * 100)}%`} />
            <Row label="Enemy AI" value={snap.enemyAiState} highlight />
            <Row label="Last Collision" value={snap.lastCollision} />
            <Row label="Last Defense" value={snap.lastDefenseOutcome} />

            <div className="pt-2 flex flex-col gap-1.5 font-sans">
              <button
                type="button"
                onClick={onToggleGizmos}
                className={`cursor-pointer w-full rounded-sm border py-1.5 text-[11px] font-medium transition-colors ${
                  showGizmos
                    ? 'border-[#5ab2df] bg-[#1e4a6e]/80 text-[#eaf7ff]'
                    : 'border-[#d8a64a]/35 bg-[#1a140f] text-[#efe6d4]/90 hover:border-[#d8a64a]'
                }`}
              >
                {showGizmos ? 'Hide 3D IK Target Gizmo' : 'Show 3D IK Target Gizmo'}
              </button>

              <div className="pt-1 text-[11px] text-[#d8a64a]">Test Enemy Incoming Strike:</div>
              <div className="grid grid-cols-3 gap-1">
                {(['HIGH', 'LOW', 'LEFT', 'RIGHT', 'THRUST'] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => onTriggerEnemyAttack(dir)}
                    className="cursor-pointer flex items-center justify-center gap-1 rounded-sm border border-[#c24030]/45 bg-[#291512] py-1 text-[10px] font-medium text-[#ffb0a4] hover:border-[#e05846]"
                  >
                    <Play size={9} />
                    {dir}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'tune' && (
          <div className="space-y-3">
            <Slider
              label="Blade Sensitivity"
              value={snap.swordSensitivity}
              min={0.5}
              max={1.8}
              step={0.05}
              display={snap.swordSensitivity.toFixed(2)}
              onChange={onSetSensitivity}
            />
            <Slider
              label="Blade Mass / Inertia"
              value={snap.momentumMass}
              min={0.6}
              max={2.6}
              step={0.05}
              display={`${snap.momentumMass.toFixed(2)} kg`}
              onChange={onSetMomentumMass}
            />
            <Slider
              label="Min Gesture Confidence"
              value={snap.thresholds.minIntentConfidence}
              min={0.35}
              max={0.92}
              step={0.02}
              display={`${Math.round(snap.thresholds.minIntentConfidence * 100)}%`}
              onChange={(v) => onUpdateThresholds({ minIntentConfidence: v })}
            />
            <Slider
              label="Flick Velocity"
              value={snap.thresholds.flickVelocity}
              min={1.6}
              max={6.0}
              step={0.1}
              display={snap.thresholds.flickVelocity.toFixed(1)}
              onChange={(v) => onUpdateThresholds({ flickVelocity: v })}
            />
            <Slider
              label="Half-Circle Angle"
              value={snap.thresholds.halfCircleAngleDeg}
              min={110}
              max={220}
              step={5}
              display={`${snap.thresholds.halfCircleAngleDeg}°`}
              onChange={(v) => onUpdateThresholds({ halfCircleAngleDeg: v })}
            />
            <Slider
              label="Full-Circle Angle"
              value={snap.thresholds.fullCircleAngleDeg}
              min={240}
              max={360}
              step={5}
              display={`${snap.thresholds.fullCircleAngleDeg}°`}
              onChange={(v) => onUpdateThresholds({ fullCircleAngleDeg: v })}
            />
            <Slider
              label="Stick Deadzone"
              value={snap.thresholds.deadzone}
              min={0.05}
              max={0.32}
              step={0.01}
              display={snap.thresholds.deadzone.toFixed(2)}
              onChange={(v) => onUpdateThresholds({ deadzone: v })}
            />
          </div>
        )}

        {tab === 'gestures' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#efe6d4]/75">
              <span>Verified {snap.testedGestures.length} / {ALL_TRAINABLE_GESTURES.length}</span>
              <button
                type="button"
                onClick={onResetTraining}
                className="cursor-pointer text-[#d8a64a] hover:underline"
              >
                Reset
              </button>
            </div>
            <div className="space-y-1">
              {ALL_TRAINABLE_GESTURES.map((g) => {
                const done = snap.testedGestures.includes(g);
                return (
                  <div
                    key={g}
                    className={`flex items-center justify-between rounded-sm border px-2 py-1 text-[11px] ${
                      done
                        ? 'border-[#5ab2df]/60 bg-[#1a394f]/60 text-[#d7f1ff]'
                        : 'border-[#efe6d4]/12 bg-[#1a140f]/60 text-[#efe6d4]/70'
                    }`}
                  >
                    <span>{GESTURE_LABELS[g]}</span>
                    {done && <Check size={12} className="text-[#72d0ff]" />}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'tests' && (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={runTests}
              className="cursor-pointer flex w-full items-center justify-center gap-2 rounded-sm border border-[#d8a64a] bg-[#c9953c] py-2 text-xs font-semibold text-[#140e08] hover:bg-[#dfa94d]"
            >
              <FlaskConical size={13} />
              Run Verification Suite
            </button>

            {testResults && (
              <>
                <div className="text-[11px] font-mono text-[#d8a64a]">
                  Result: {passedCount} / {testResults.length} Passed
                </div>
                <div className="space-y-1.5">
                  {testResults.map((r) => (
                    <div
                      key={r.name}
                      className={`rounded-sm border px-2 py-1.5 text-[11px] ${
                        r.passed
                          ? 'border-[#4da3d4]/50 bg-[#152d3d]/60 text-[#dff3ff]'
                          : 'border-[#c24030]/60 bg-[#2e1410]/70 text-[#ffb0a4]'
                      }`}
                    >
                      <div className="flex items-center justify-between font-medium">
                        <span>{r.name}</span>
                        <span className="font-mono text-[10px]">{r.passed ? 'PASS' : 'FAIL'}</span>
                      </div>
                      <div className="text-[10px] text-[#efe6d4]/70 mt-0.5">{r.detail}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

function Row({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[#efe6d4]/58">{label}</span>
      <span className={highlight ? 'text-[#f2cf7e] font-medium' : 'text-[#efe6d4]'}>{value}</span>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#efe6d4]/80">{label}</span>
        <span className="font-mono tabular-nums text-[#d8a64a]">{display}</span>
      </div>
      <input
        type="range"
        className="persia-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}
