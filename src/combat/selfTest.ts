import { AttackExecutor } from './AttackExecutor';
import { BladeMomentum } from './BladeMomentum';
import { CombatFacingController, wrapAngle } from './CombatFacingController';
import { CombatIntentResolver } from './CombatIntentResolver';
import {
  classifyPlayerAttackTier,
  CombatReactionController,
  getEnemyReactionProfile,
} from './CombatReactionController';
import { DefensiveSystem } from './DefensiveSystem';
import { InputSampler } from './InputSampler';
import { SwordGestureRecognizer } from './SwordGestureRecognizer';
import {
  ATTACK_DEFINITIONS,
  AttackPhase,
  CombatState,
  DefenseOutcome,
  GestureType,
  GuardMode,
  TestCaseResult,
} from './types';

function feedPoints(
  sampler: InputSampler,
  recognizer: SwordGestureRecognizer,
  points: Array<{ x: number; y: number; dtMs: number }>,
  startMs = 1000,
): { emitted: GestureType[]; maxConf: number } {
  let t = startMs;
  const emitted: GestureType[] = [];
  let maxConf = 0;

  for (const pt of points) {
    t += pt.dtMs;
    sampler.injectSynthetic(pt.x, pt.y, false, false);
    const inp = sampler.sample(pt.dtMs / 1000, t);
    const res = recognizer.analyze(sampler, t);
    if (res.gesture !== GestureType.NONE && res.confidence > 0 && inp.timestampMs === t) {
      if (emitted[emitted.length - 1] !== res.gesture || res.timestampMs === t) {
        if (!emitted.includes(res.gesture)) emitted.push(res.gesture);
      }
      if (res.confidence > maxConf) maxConf = res.confidence;
    }
  }
  sampler.clearSynthetic();
  return { emitted, maxConf };
}

/**
 * Automated verification suite testing §12 requirements across all combat modules.
 */
export function runCombatSelfTests(): TestCaseResult[] {
  const results: TestCaseResult[] = [];

  // 1. Slow joystick repositioning must NOT trigger accidental gestures
  {
    const s = new InputSampler();
    const r = new SwordGestureRecognizer();
    const pts: Array<{ x: number; y: number; dtMs: number }> = [];
    for (let i = 0; i <= 40; i++) {
      pts.push({ x: (i / 40) * 0.72, y: 0.1, dtMs: 30 });
    }
    const { emitted } = feedPoints(s, r, pts);
    results.push({
      name: 'Slow repositioning anti-false-positive',
      passed: emitted.length === 0,
      detail: emitted.length === 0 ? 'Maintained Free Blade' : `False trigger: ${emitted.join(', ')}`,
    });
  }

  // 2. Fast directional flick recognized once (no duplicate triggers)
  {
    const s = new InputSampler();
    const r = new SwordGestureRecognizer();
    const res = new CombatIntentResolver();
    const exec = new AttackExecutor();
    const pts = [
      { x: 0, y: 0, dtMs: 16 },
      { x: 0.25, y: 0.02, dtMs: 16 },
      { x: 0.62, y: 0.04, dtMs: 16 },
      { x: 0.94, y: 0.02, dtMs: 16 },
      { x: 0.96, y: 0.0, dtMs: 16 },
      { x: 0.95, y: 0.0, dtMs: 16 },
    ];
    let t = 1000;
    let triggers = 0;
    let hitRight = false;
    for (const p of pts) {
      t += p.dtMs;
      s.injectSynthetic(p.x, p.y);
      const inp = s.sample(0.016, t);
      const g = r.analyze(s, t);
      const intent = res.resolve(inp, g, r.thresholds.minIntentConfidence, exec.phase, exec.getCurrentInterruptibility(), false, t);
      if (intent.attackToTrigger) {
        triggers++;
        if (intent.attackToTrigger.gesture === GestureType.FLICK_RIGHT) hitRight = true;
        exec.startAttack(intent.attackToTrigger, intent.triggeredGestureId);
      }
    }
    results.push({
      name: 'Fast flick single-execution guarantee',
      passed: hitRight && triggers === 1,
      detail: hitRight && triggers === 1 ? 'FLICK_RIGHT fired exactly once' : `hitRight=${hitRight}, triggers=${triggers}`,
    });
  }

  // 3. Incomplete circle (< 150°) must NOT classify as full circle
  {
    const s = new InputSampler();
    const r = new SwordGestureRecognizer();
    const pts: Array<{ x: number; y: number; dtMs: number }> = [{ x: 0, y: 0, dtMs: 16 }];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * (Math.PI * 0.65); // ~117°
      pts.push({ x: Math.cos(a) * 0.9, y: Math.sin(a) * 0.9, dtMs: 16 });
    }
    const { emitted } = feedPoints(s, r, pts);
    const bad = emitted.includes(GestureType.FULL_CIRCLE_CCW) || emitted.includes(GestureType.FULL_CIRCLE_CW);
    results.push({
      name: 'Incomplete circle rejected',
      passed: !bad,
      detail: !bad ? 'No false full circle emitted' : `False trigger: ${emitted.join(', ')}`,
    });
  }

  // 4. Complete full circle (360° CW)
  {
    const s = new InputSampler();
    const r = new SwordGestureRecognizer();
    const pts: Array<{ x: number; y: number; dtMs: number }> = [{ x: 0, y: 0, dtMs: 16 }];
    for (let i = 0; i <= 26; i++) {
      const a = -(i / 26) * (Math.PI * 2.08);
      pts.push({ x: Math.cos(a) * 0.92, y: Math.sin(a) * 0.92, dtMs: 16 });
    }
    // Brief settle as thumb finishes the single loop
    pts.push({ x: 0.9, y: -0.1, dtMs: 16 }, { x: 0.88, y: -0.1, dtMs: 16 }, { x: 0.88, y: -0.1, dtMs: 16 });
    const { emitted } = feedPoints(s, r, pts);
    const ok = emitted.includes(GestureType.FULL_CIRCLE_CW);
    results.push({
      name: 'Complete 360° CW full circle',
      passed: ok,
      detail: ok ? 'Detected FULL_CIRCLE_CW' : `Got: ${emitted.join(', ') || 'NONE'}`,
    });
  }

  // 5. Reverse circle (CW arc then CCW reversal)
  {
    const s = new InputSampler();
    const r = new SwordGestureRecognizer();
    const pts: Array<{ x: number; y: number; dtMs: number }> = [{ x: 0, y: 0, dtMs: 16 }];
    for (let i = 0; i <= 14; i++) {
      const a = -(i / 14) * (Math.PI * 1.15);
      pts.push({ x: Math.cos(a) * 0.88, y: Math.sin(a) * 0.88, dtMs: 16 });
    }
    for (let i = 1; i <= 14; i++) {
      const a = -Math.PI * 1.15 + (i / 14) * (Math.PI * 1.05);
      pts.push({ x: Math.cos(a) * 0.88, y: Math.sin(a) * 0.88, dtMs: 16 });
    }
    const { emitted } = feedPoints(s, r, pts);
    const ok = emitted.includes(GestureType.REVERSE_CIRCLE);
    results.push({
      name: 'Reverse circle reversal detection',
      passed: ok,
      detail: ok ? 'Detected REVERSE_CIRCLE' : `Got: ${emitted.join(', ') || 'NONE'}`,
    });
  }

  // 6. Double circle (720° CW)
  {
    const s = new InputSampler();
    const r = new SwordGestureRecognizer();
    const pts: Array<{ x: number; y: number; dtMs: number }> = [{ x: 0, y: 0, dtMs: 16 }];
    for (let i = 0; i <= 42; i++) {
      const a = -(i / 42) * (Math.PI * 4.0);
      pts.push({ x: Math.cos(a) * 0.92, y: Math.sin(a) * 0.92, dtMs: 16 });
    }
    const { emitted } = feedPoints(s, r, pts);
    const ok = emitted.includes(GestureType.DOUBLE_CIRCLE_CW);
    results.push({
      name: 'Continuous double circle spin',
      passed: ok,
      detail: ok ? 'Detected DOUBLE_CIRCLE_CW' : `Got: ${emitted.join(', ') || 'NONE'}`,
    });
  }

  // 7. Small circle (low radius ~0.44)
  {
    const s = new InputSampler();
    const r = new SwordGestureRecognizer();
    const pts: Array<{ x: number; y: number; dtMs: number }> = [{ x: 0, y: 0, dtMs: 16 }];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * (Math.PI * 2.1);
      pts.push({ x: Math.cos(a) * 0.44, y: Math.sin(a) * 0.44, dtMs: 16 });
    }
    const { emitted } = feedPoints(s, r, pts);
    const ok = emitted.includes(GestureType.SMALL_CIRCLE);
    results.push({
      name: 'Small low-radius circle',
      passed: ok,
      detail: ok ? 'Detected SMALL_CIRCLE' : `Got: ${emitted.join(', ') || 'NONE'}`,
    });
  }

  // 8. Straight thrust forward
  {
    const s = new InputSampler();
    const r = new SwordGestureRecognizer();
    const pts = [
      { x: 0, y: 0, dtMs: 16 },
      { x: 0.01, y: 0.34, dtMs: 16 },
      { x: 0.02, y: 0.72, dtMs: 16 },
      { x: 0.01, y: 0.96, dtMs: 16 },
    ];
    const { emitted } = feedPoints(s, r, pts);
    const ok = emitted.includes(GestureType.STRAIGHT_THRUST);
    results.push({
      name: 'Straight forward thrust',
      passed: ok,
      detail: ok ? 'Detected STRAIGHT_THRUST' : `Got: ${emitted.join(', ') || 'NONE'}`,
    });
  }

  // 9. Push and pull draw cut
  {
    const s = new InputSampler();
    const r = new SwordGestureRecognizer();
    const pts = [
      { x: 0, y: 0, dtMs: 25 },
      { x: 0.02, y: 0.32, dtMs: 25 },
      { x: 0.02, y: 0.56, dtMs: 25 },
      { x: 0.01, y: 0.64, dtMs: 25 },
      { x: 0.0, y: 0.25, dtMs: 25 },
      { x: -0.01, y: -0.18, dtMs: 25 },
      { x: 0.0, y: -0.45, dtMs: 25 },
    ];
    const { emitted } = feedPoints(s, r, pts);
    const ok = emitted.includes(GestureType.PUSH_PULL);
    results.push({
      name: 'Push-and-pull draw cut',
      passed: ok,
      detail: ok ? 'Detected PUSH_PULL' : `Got: ${emitted.join(', ') || 'NONE'}`,
    });
  }

  // 9. LT Priority 1 overrides attack preparation
  {
    const s = new InputSampler();
    const r = new SwordGestureRecognizer();
    const res = new CombatIntentResolver();
    s.injectSynthetic(0, 0.9, true, true);
    const inp = s.sample(0.016, 1000);
    const g = r.analyze(s, 1000);
    const intent = res.resolve(inp, g, 0.6, AttackPhase.PREPARATION, 0.7, false, 1000);
    const ok = intent.priority === 1 && intent.state === CombatState.DEFENDING && intent.guardMode === GuardMode.HIGH;
    results.push({
      name: 'LT Priority 1 defense override',
      passed: ok,
      detail: ok ? 'HIGH guard took priority over Special' : `Got P${intent.priority} ${intent.state} ${intent.guardMode}`,
    });
  }

  // 10. Directional guard rejects wrong attack angle (no universal protection)
  {
    const def = new DefensiveSystem();
    def.update(GuardMode.LOW, true, GestureType.NONE, 1000);
    const ev = def.evaluateIncomingAttack('HIGH', 20, 100, 1080);
    const ok = ev.outcome === DefenseOutcome.HIT_BYPASS;
    results.push({
      name: 'Directional guard specificity (no universal block)',
      passed: ok,
      detail: ok ? 'HIGH strike bypassed LOW guard' : `Unexpected: ${ev.outcome}`,
    });
  }

  // 11. Momentum resists instantaneous reversal during committed heavy swing
  {
    const m = new BladeMomentum({ mass: 1.5 });
    m.vx = 9.0;
    const stepLight = m.step(0, 1.2, 0.6, -1.0, 1.2, 0.6, 0, 0, 0, 0, 0, 0, 0.016, false, false);
    const m2 = new BladeMomentum({ mass: 1.5 });
    m2.vx = 9.0;
    const stepHeavy = m2.step(0, 1.2, 0.6, -1.0, 1.2, 0.6, 0, 0, 0, 0, 0, 0, 0.016, true, false);
    const ok = m2.vx > m.vx && stepHeavy.x > stepLight.x;
    results.push({
      name: 'Heavy swing inertia & non-teleportation',
      passed: ok,
      detail: ok ? `Heavy v=${m2.vx.toFixed(2)} > Light v=${m.vx.toFixed(2)}` : `Inertia check failed`,
    });
  }

  // 12. Attack deduplication prevents double hit on same swing
  {
    const exec = new AttackExecutor();
    exec.startAttack(ATTACK_DEFINITIONS[GestureType.FLICK_LEFT], 42);
    exec.markEntityHit('enemy_1');
    const duplicate = exec.hasHitEntity('enemy_1');
    const retrigger = exec.startAttack(ATTACK_DEFINITIONS[GestureType.FLICK_LEFT], 42);
    results.push({
      name: 'Single-hit & single-gesture deduplication',
      passed: duplicate && !retrigger,
      detail: duplicate && !retrigger ? 'Duplicate hit and re-trigger blocked' : 'Deduplication error',
    });
  }

  // 13. Permanent opponent-facing keeps facing enemy while strafing/retreating
  {
    const facing = new CombatFacingController(Math.PI);
    // Player at (0, 2.75), enemy at (0, -2.55): facing should stay ~PI (-Z)
    let x = 0;
    let z = 2.75;
    const out = { x: 0, z: 0 };
    for (let i = 0; i < 30; i++) {
      facing.update(x, z, 0, -2.55, 0.016, true);
      // Strafe left (-1) and retreat (-1)
      facing.computeMovementVelocity(-1, -1, 4.0, out);
      x += out.x * 0.016;
      z += out.z * 0.016;
    }
    const desired = Math.atan2(0 - x, -2.55 - z);
    const err = Math.abs(wrapAngle(desired - facing.yaw));
    const movedBackAndLeft = x < -0.5 && z > 3.2;
    results.push({
      name: 'Permanent opponent-facing during strafe & retreat',
      passed: movedBackAndLeft && err < 0.08,
      detail: `pos=(${x.toFixed(2)},${z.toFixed(2)}) yawErr=${err.toFixed(3)}rad`,
    });
  }

  // 14. Close-distance facing deadzone prevents 180° flips
  {
    const facing = new CombatFacingController(Math.PI);
    const yawBefore = facing.yaw;
    // Target jittering right across self position inside minValidDistance
    facing.update(0, 0, 0.02, -0.02, 0.016, true);
    facing.update(0, 0, -0.02, 0.02, 0.016, true);
    facing.update(0, 0, 0.01, 0.01, 0.016, true);
    const flipErr = Math.abs(wrapAngle(facing.yaw - yawBefore));
    results.push({
      name: 'Close-contact facing stability (no 180° flip)',
      passed: flipErr < 0.001,
      detail: `delta=${flipErr.toFixed(4)}rad`,
    });
  }

  // 15. Tiered light/medium/heavy hit reactions scale stun & recoil distinctly
  {
    const tLight = classifyPlayerAttackTier(false, false, 16);
    const tMed = classifyPlayerAttackTier(false, false, 20);
    const tHeavy = classifyPlayerAttackTier(true, false, 34);
    const p1 = getEnemyReactionProfile(tLight);
    const p2 = getEnemyReactionProfile(tMed);
    const p3 = getEnemyReactionProfile(tHeavy);
    const rx = new CombatReactionController();
    rx.applyHit(0, tHeavy, p3.hitStunSec);
    const ok =
      tLight === 1 &&
      tMed === 2 &&
      tHeavy === 3 &&
      p1.hitStunSec < p2.hitStunSec &&
      p2.hitStunSec < p3.hitStunSec &&
      p1.bodyRecoilMeters < p2.bodyRecoilMeters &&
      p2.bodyRecoilMeters < p3.bodyRecoilMeters &&
      rx.hitImpactLevel === 3;
    results.push({
      name: 'Tiered light/medium/heavy hit reactions',
      passed: ok,
      detail: `stun=${p1.hitStunSec}/${p2.hitStunSec}/${p3.hitStunSec}s recoil=${p1.bodyRecoilMeters}/${p2.bodyRecoilMeters}/${p3.bodyRecoilMeters}m`,
    });
  }

  // 16. 7-phase AttackExecutor lifecycle includes IMPACT phase
  {
    const exec = new AttackExecutor();
    exec.startAttack(ATTACK_DEFINITIONS[GestureType.FLICK_RIGHT], 99);
    const seen = new Set<AttackPhase>();
    for (let i = 0; i < 80; i++) {
      const sample = exec.step(0.01, 0, 0);
      if (sample.phase !== AttackPhase.IDLE) seen.add(sample.phase);
    }
    const required = [
      AttackPhase.PREPARATION,
      AttackPhase.WIND_UP,
      AttackPhase.EXECUTION,
      AttackPhase.ACTIVE_HIT,
      AttackPhase.IMPACT,
      AttackPhase.FOLLOW_THROUGH,
      AttackPhase.RECOVERY,
    ];
    const ok = required.every((ph) => seen.has(ph));
    results.push({
      name: '7-phase attack lifecycle (incl. IMPACT)',
      passed: ok,
      detail: `phases=${Array.from(seen).join(' -> ')}`,
    });
  }

  return results;
}
