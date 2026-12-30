import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_PLAYABLE_CHARACTER_ID } from './characters/characterRegistry';
import { CharacterSelectScreen } from './components/CharacterSelectScreen';
import { CombatHud } from './components/CombatHud';
import { DebugTrainingDrawer } from './components/DebugTrainingDrawer';
import { EndModal } from './components/EndModal';
import { DebugSnapshot, GestureThresholds } from './combat/types';
import { PersiaScene } from './scene/PersiaScene';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PersiaScene | null>(null);

  const [screen, setScreen] = useState<'select' | 'arena'>('select');
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>(
    DEFAULT_PLAYABLE_CHARACTER_ID,
  );
  const [initialArenaMode, setInitialArenaMode] = useState<'duel' | 'training'>('duel');

  const [snap, setSnap] = useState<DebugSnapshot | null>(null);
  const [muted, setMuted] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [showGizmos, setShowGizmos] = useState(false);

  // Track direct viewport drag as a natural right-analog blade gesture input
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);

  // Mount PersiaScene ONLY after leaving Character Selection so the arena
  // is not initialized until the player clicks Start Fight or Training Lab.
  useEffect(() => {
    if (screen !== 'arena') return;
    const el = mountRef.current;
    if (!el) return;

    const scene = new PersiaScene(
      el,
      (nextSnap) => {
        setSnap(nextSnap);
      },
      selectedCharacterId,
    );
    sceneRef.current = scene;
    scene.setMuted(muted);
    scene.showGizmos = initialArenaMode === 'training' ? true : showGizmos;
    scene.startMode(initialArenaMode, 1);
    setSnap(scene.engine.buildDebugSnapshot());

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setDebugOpen((prev) => !prev);
      } else if (e.code === 'Escape') {
        if (scene.engine.mode !== 'title' && scene.engine.outcome === 'none') {
          scene.setPaused(!scene.engine.paused);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      scene.dispose();
      sceneRef.current = null;
      setSnap(null);
    };
    // Intentionally tied to screen + selectedCharacterId + initialArenaMode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, selectedCharacterId, initialArenaMode]);

  const handleLaunchFromSelect = (characterId: string, mode: 'duel' | 'training') => {
    setSelectedCharacterId(characterId);
    setInitialArenaMode(mode);
    if (mode === 'training') {
      setDebugOpen(true);
      setShowGizmos(true);
    } else {
      setDebugOpen(false);
    }
    setScreen('arena');
  };

  const handleReturnToSelect = () => {
    setDebugOpen(false);
    dragOriginRef.current = null;
    setScreen('select');
  };

  const handleStartTraining = () => {
    setDebugOpen(true);
    setShowGizmos(true);
    if (sceneRef.current) {
      sceneRef.current.showGizmos = true;
      sceneRef.current.startMode('training', 1);
    }
  };

  const handleSwitchMode = (mode: 'duel' | 'training') => {
    if (!sceneRef.current) return;
    if (mode === 'training') {
      setDebugOpen(true);
    }
    sceneRef.current.startMode(mode, 1);
  };

  const handleReset = () => {
    if (!sceneRef.current) return;
    const mode = sceneRef.current.engine.mode === 'title' ? 'duel' : sceneRef.current.engine.mode;
    sceneRef.current.startMode(mode, sceneRef.current.engine.round);
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      sceneRef.current?.setMuted(next);
      return next;
    });
  };

  const handleToggleGizmos = () => {
    setShowGizmos((prev) => {
      const next = !prev;
      if (sceneRef.current) sceneRef.current.showGizmos = next;
      return next;
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const scene = sceneRef.current;
    if (!scene || scene.engine.mode === 'title' || scene.engine.paused) return;
    scene.audio.unlock();

    // Right click acts as LT Defensive Guard hold
    if (e.button === 2) {
      scene.engine.sampler.setMouseGuard(true);
      return;
    }

    // Left click drag on arena acts as virtual Right Stick relative to press point
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOriginRef.current = { x: e.clientX, y: e.clientY };
    scene.engine.sampler.setVirtualStick(0, 0, true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const scene = sceneRef.current;
    const origin = dragOriginRef.current;
    if (!scene || !origin) return;
    const scale = 88;
    const nx = (e.clientX - origin.x) / scale;
    const ny = -(e.clientY - origin.y) / scale;
    scene.engine.sampler.setVirtualStick(nx, ny, true);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (e.button === 2) {
      scene.engine.sampler.setMouseGuard(false);
      return;
    }
    dragOriginRef.current = null;
    scene.engine.sampler.setVirtualStick(0, 0, false);
  };

  if (screen === 'select') {
    return (
      <CharacterSelectScreen
        selectedCharacterId={selectedCharacterId}
        onSelectCharacter={setSelectedCharacterId}
        onStartFight={(id) => handleLaunchFromSelect(id, 'duel')}
        onStartTraining={(id) => handleLaunchFromSelect(id, 'training')}
      />
    );
  }

  const showEndModal = snap && snap.mode !== 'title' && (snap.paused || snap.outcome !== 'none');

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#120e0a]"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Isolated WebGL Viewport Container */}
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full cursor-crosshair"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      {/* Active Low-Occlusion HUD */}
      {snap && snap.mode !== 'title' && (
        <CombatHud
          snap={snap}
          muted={muted}
          debugOpen={debugOpen}
          onToggleMute={handleToggleMute}
          onTogglePause={() => sceneRef.current?.setPaused(!snap.paused)}
          onToggleDebug={() => setDebugOpen((p) => !p)}
          onSwitchMode={handleSwitchMode}
          onReset={handleReset}
          onStickInput={(x, y, active) => sceneRef.current?.engine.sampler.setVirtualStick(x, y, active)}
          onGuardToggle={(held) => sceneRef.current?.engine.sampler.setMouseGuard(held)}
          onSpecial={() => sceneRef.current?.engine.sampler.triggerSpecial()}
        />
      )}

      {/* Optional Debug & Calibration Drawer */}
      {snap && snap.mode !== 'title' && debugOpen && (
        <DebugTrainingDrawer
          snap={snap}
          showGizmos={showGizmos}
          onClose={() => setDebugOpen(false)}
          onToggleGizmos={handleToggleGizmos}
          onUpdateThresholds={(p: Partial<GestureThresholds>) => sceneRef.current?.updateThresholds(p)}
          onSetSensitivity={(s) => sceneRef.current?.engine.setSwordSensitivity(s)}
          onSetMomentumMass={(m) => sceneRef.current?.engine.setMomentumMass(m)}
          onTriggerEnemyAttack={(dir) => sceneRef.current?.engine.triggerEnemyTestAttack(dir)}
          onResetTraining={() => sceneRef.current?.engine.resetTrainingProgress()}
        />
      )}

      {/* Pause / Victory / Defeat Modal */}
      {showEndModal && snap && (
        <EndModal
          snap={snap}
          onResume={() => sceneRef.current?.setPaused(false)}
          onNextRound={() => sceneRef.current?.startMode('duel', snap.round + 1)}
          onRestart={() => sceneRef.current?.startMode('duel', 1)}
          onTraining={handleStartTraining}
          onTitle={handleReturnToSelect}
          onChangeFighter={handleReturnToSelect}
        />
      )}
    </div>
  );
}
