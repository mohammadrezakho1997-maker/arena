import * as THREE from 'three';
import {
  AttackDefinition,
  AttackPhase,
  AttackWaypoint,
} from './types';

export interface AttackPoseSample {
  x: number;
  y: number;
  z: number;
  wristPitch: number;
  wristYaw: number;
  wristRoll: number;
  phase: AttackPhase;
  progress: number;
  isActiveHit: boolean;
  isCommittedHeavy: boolean;
  redirectAuthority: number;
  lungeSpeed: number;
}

/**
 * Stage 5: AttackExecutor
 * Executes all directional, diagonal, half-circle, full-circle, double-circle,
 * reverse-circle, small-circle, thrust, push-pull, special, and riposte attacks.
 * Manages the strict 6-phase lifecycle and prevents duplicate damage per swing.
 */
export class AttackExecutor {
  public activeAttack: AttackDefinition | null = null;
  public attackInstanceId = 0;
  public elapsed = 0;
  public phase: AttackPhase = AttackPhase.IDLE;
  public progress = 0;

  private readonly hitIds = new Set<string>();
  private lastTriggeredGestureId = -1;

  public readonly pose: AttackPoseSample = {
    x: 0.34,
    y: 1.22,
    z: 0.54,
    wristPitch: 0,
    wristYaw: 0,
    wristRoll: 0,
    phase: AttackPhase.IDLE,
    progress: 0,
    isActiveHit: false,
    isCommittedHeavy: false,
    redirectAuthority: 1,
    lungeSpeed: 0,
  };

  public startAttack(def: AttackDefinition, gestureId: number): boolean {
    // Guard against re-triggering the exact same gesture input
    if (gestureId > 0 && gestureId === this.lastTriggeredGestureId) {
      return false;
    }
    this.activeAttack = def;
    this.attackInstanceId++;
    this.elapsed = 0;
    this.progress = 0;
    this.phase = AttackPhase.PREPARATION;
    this.hitIds.clear();
    if (gestureId > 0) this.lastTriggeredGestureId = gestureId;
    return true;
  }

  public cancel(): void {
    this.activeAttack = null;
    this.elapsed = 0;
    this.progress = 0;
    this.phase = AttackPhase.IDLE;
    this.pose.phase = AttackPhase.IDLE;
    this.pose.isActiveHit = false;
    this.pose.isCommittedHeavy = false;
    this.pose.redirectAuthority = 1;
    this.pose.lungeSpeed = 0;
    this.hitIds.clear();
  }

  public hasHitEntity(entityId: string): boolean {
    return this.hitIds.has(entityId);
  }

  public markEntityHit(entityId: string): void {
    this.hitIds.add(entityId);
  }

  public getCurrentInterruptibility(): number {
    if (!this.activeAttack) return 1.0;
    // Early preparation & late recovery allow smoother cancels
    if (this.phase === AttackPhase.PREPARATION || this.phase === AttackPhase.RECOVERY) {
      return Math.min(1, this.activeAttack.interruptibility + 0.35);
    }
    if (this.phase === AttackPhase.FOLLOW_THROUGH) {
      return Math.min(1, this.activeAttack.interruptibility + 0.2);
    }
    return this.activeAttack.interruptibility;
  }

  private sampleWaypoints(wps: AttackWaypoint[], tNorm: number): void {
    const n = wps.length;
    if (n === 0) return;
    if (tNorm <= wps[0].t) {
      this.pose.x = wps[0].x;
      this.pose.y = wps[0].y;
      this.pose.z = wps[0].z;
      this.pose.wristPitch = wps[0].wristPitch;
      this.pose.wristYaw = wps[0].wristYaw;
      this.pose.wristRoll = wps[0].wristRoll;
      return;
    }
    if (tNorm >= wps[n - 1].t) {
      const last = wps[n - 1];
      this.pose.x = last.x;
      this.pose.y = last.y;
      this.pose.z = last.z;
      this.pose.wristPitch = last.wristPitch;
      this.pose.wristYaw = last.wristYaw;
      this.pose.wristRoll = last.wristRoll;
      return;
    }

    for (let i = 0; i < n - 1; i++) {
      const a = wps[i];
      const b = wps[i + 1];
      if (tNorm >= a.t && tNorm <= b.t) {
        const span = Math.max(0.0001, b.t - a.t);
        const u = (tNorm - a.t) / span;
        // Smoothstep easing for organic anticipation and snap
        const s = u * u * (3 - 2 * u);
        this.pose.x = THREE.MathUtils.lerp(a.x, b.x, s);
        this.pose.y = THREE.MathUtils.lerp(a.y, b.y, s);
        this.pose.z = THREE.MathUtils.lerp(a.z, b.z, s);
        this.pose.wristPitch = THREE.MathUtils.lerp(a.wristPitch, b.wristPitch, s);
        this.pose.wristYaw = THREE.MathUtils.lerp(a.wristYaw, b.wristYaw, s);
        this.pose.wristRoll = THREE.MathUtils.lerp(a.wristRoll, b.wristRoll, s);
        return;
      }
    }
  }

  public step(dt: number, freeStickX: number, freeStickY: number): AttackPoseSample {
    const atk = this.activeAttack;
    if (!atk) {
      this.phase = AttackPhase.IDLE;
      this.pose.phase = AttackPhase.IDLE;
      this.pose.progress = 0;
      this.pose.isActiveHit = false;
      this.pose.isCommittedHeavy = false;
      this.pose.redirectAuthority = 1;
      this.pose.lungeSpeed = 0;
      return this.pose;
    }

    this.elapsed += dt * atk.speed;
    const t = Math.min(1, this.elapsed / atk.duration);
    this.progress = t;

    const [pPrep, pWind, pExec, pActive, pFollow] = atk.phaseRatios;
    const c1 = pPrep;                      // 1. Anticipation (PREPARATION)
    const c2 = c1 + pWind;                 // 2. Wind-up (WIND_UP)
    const c3 = c2 + pExec;                 // 3. Acceleration (EXECUTION)
    const c4 = c3 + pActive * 0.72;        // 4. Active Strike (ACTIVE_HIT)
    const c4Impact = c3 + pActive;         // 5. Impact (IMPACT)
    const c5 = c4Impact + pFollow;         // 6. Follow-through (FOLLOW_THROUGH)
                                           // 7. Recovery (RECOVERY)

    let phase = AttackPhase.RECOVERY;
    let phaseAuth = 0.4;
    let lunge = 0;

    if (t < c1) {
      phase = AttackPhase.PREPARATION;
      phaseAuth = Math.min(0.85, atk.redirectAuthority + 0.35);
      lunge = 0.3;
    } else if (t < c2) {
      phase = AttackPhase.WIND_UP;
      phaseAuth = atk.redirectAuthority;
      lunge = -0.35; // deliberate coil back onto rear foot
    } else if (t < c3) {
      phase = AttackPhase.EXECUTION;
      phaseAuth = atk.redirectAuthority * 0.35;
      lunge = atk.isHeavy ? 3.1 : 2.3;
    } else if (t < c4) {
      phase = AttackPhase.ACTIVE_HIT;
      phaseAuth = atk.redirectAuthority * 0.2;
      lunge = atk.direction === 'THRUST' ? 3.5 : 1.9;
    } else if (t < c4Impact) {
      phase = AttackPhase.IMPACT;
      phaseAuth = atk.redirectAuthority * 0.1;
      lunge = atk.direction === 'THRUST' ? 1.4 : 0.85;
    } else if (t < c5) {
      phase = AttackPhase.FOLLOW_THROUGH;
      phaseAuth = atk.redirectAuthority * 0.45;
      lunge = 0.55;
    } else {
      phase = AttackPhase.RECOVERY;
      phaseAuth = 0.7;
      lunge = 0;
    }

    this.phase = phase;
    this.sampleWaypoints(atk.waypoints, t);

    // Blend subtle continuous player Free Blade steering according to phase redirectAuthority
    this.pose.x += freeStickX * 0.24 * phaseAuth;
    this.pose.y += freeStickY * 0.2 * phaseAuth;
    this.pose.phase = phase;
    this.pose.progress = t;
    this.pose.isActiveHit =
      phase === AttackPhase.ACTIVE_HIT ||
      phase === AttackPhase.EXECUTION ||
      phase === AttackPhase.IMPACT;
    this.pose.isCommittedHeavy =
      atk.isHeavy &&
      (phase === AttackPhase.EXECUTION ||
        phase === AttackPhase.ACTIVE_HIT ||
        phase === AttackPhase.IMPACT);
    this.pose.redirectAuthority = phaseAuth;
    this.pose.lungeSpeed = lunge;

    if (this.elapsed >= atk.duration) {
      this.activeAttack = null;
      this.phase = AttackPhase.IDLE;
      this.progress = 0;
    }

    return this.pose;
  }
}
