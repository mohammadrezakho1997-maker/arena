import {
  ATTACK_DEFINITIONS,
  AttackDefinition,
  AttackPhase,
  CombatIntent,
  CombatState,
  GestureRecognitionResult,
  GestureType,
  GuardMode,
  RawInputState,
} from './types';

/**
 * Stage 4: CombatIntentResolver
 * Unifies Free Blade Control and Gesture Recognition under a strict priority hierarchy:
 *  Priority 1: Defensive Mode when LT is held.
 *  Priority 2: Special / Charged attack (or Riposte when staggered enemy is open).
 *  Priority 3: Recognized intentional gesture (buffered & single-consumed by gestureId).
 *  Priority 4: Continuous Free Blade Control.
 */
export class CombatIntentResolver {
  private lastConsumedGestureId = -1;
  private bufferedAttack: AttackDefinition | null = null;
  private bufferedGestureId = -1;
  private bufferedExpiresMs = 0;
  private readonly bufferWindowMs = 240;

  public readonly intent: CombatIntent = {
    state: CombatState.FREE_BLADE,
    priority: 4,
    guardMode: GuardMode.NONE,
    attackToTrigger: null,
    triggeredGestureId: -1,
    deflectionGesture: GestureType.NONE,
    bufferedAttackName: null,
    freeBladeX: 0,
    freeBladeY: 0,
    freeBladeMag: 0,
    freeBladeVel: 0,
  };

  public reset(): void {
    this.lastConsumedGestureId = -1;
    this.bufferedAttack = null;
    this.bufferedGestureId = -1;
    this.bufferedExpiresMs = 0;
    this.intent.state = CombatState.FREE_BLADE;
    this.intent.priority = 4;
    this.intent.guardMode = GuardMode.NONE;
    this.intent.attackToTrigger = null;
    this.intent.triggeredGestureId = -1;
    this.intent.deflectionGesture = GestureType.NONE;
    this.intent.bufferedAttackName = null;
  }

  private resolveGuardMode(input: RawInputState, gesture: GestureRecognitionResult, minConf: number): GuardMode {
    const g = gesture.gesture;
    const isFreshDeflect =
      gesture.gestureId !== this.lastConsumedGestureId && gesture.confidence >= minConf;

    if (isFreshDeflect) {
      if (
        g === GestureType.FULL_CIRCLE_CW ||
        g === GestureType.FULL_CIRCLE_CCW ||
        g === GestureType.DOUBLE_CIRCLE_CW ||
        g === GestureType.DOUBLE_CIRCLE_CCW ||
        g === GestureType.SMALL_CIRCLE
      ) {
        return GuardMode.CIRCULAR_DEFLECTION;
      }
      if (g === GestureType.HALF_CIRCLE_CW || g === GestureType.HALF_CIRCLE_CCW || g === GestureType.REVERSE_CIRCLE) {
        return GuardMode.ROTATIONAL_DEFLECTION;
      }
    }

    if (input.stickMagnitude > 0.22) {
      const ang = (Math.atan2(input.stickY, input.stickX) * 180) / Math.PI;
      if (ang >= 55 && ang <= 125) return GuardMode.HIGH;
      if (ang <= -55 && ang >= -125) return GuardMode.LOW;
      if (ang > 125 || ang < -125) return GuardMode.LEFT;
      return GuardMode.RIGHT;
    }

    // Forward/retreating pressure from Left Stick / WASD
    if (input.moveY > 0.45) return GuardMode.FORWARD_PRESSURE;
    if (input.moveY < -0.45) return GuardMode.RETREATING;

    return GuardMode.RIGHT;
  }

  public resolve(
    input: RawInputState,
    gesture: GestureRecognitionResult,
    minConfidence: number,
    currentAttackPhase: AttackPhase,
    currentAttackInterruptibility: number,
    riposteAvailable: boolean,
    nowMs: number,
  ): CombatIntent {
    const out = this.intent;
    out.attackToTrigger = null;
    out.triggeredGestureId = -1;
    out.deflectionGesture = GestureType.NONE;
    out.freeBladeX = input.stickX;
    out.freeBladeY = input.stickY;
    out.freeBladeMag = input.stickMagnitude;
    out.freeBladeVel = input.stickVelocity;

    // Clear expired buffer
    if (this.bufferedAttack && nowMs > this.bufferedExpiresMs) {
      this.bufferedAttack = null;
      this.bufferedGestureId = -1;
    }

    const canInterruptForDefense =
      currentAttackPhase === AttackPhase.IDLE ||
      currentAttackPhase === AttackPhase.PREPARATION ||
      currentAttackPhase === AttackPhase.RECOVERY ||
      currentAttackPhase === AttackPhase.FOLLOW_THROUGH ||
      currentAttackInterruptibility >= 0.45;

    // ─── PRIORITY 1: DEFENSIVE MODE (LT HELD) ─────────────────────────────
    if (input.ltHeld && canInterruptForDefense) {
      const guardMode = this.resolveGuardMode(input, gesture, minConfidence);
      out.state = CombatState.DEFENDING;
      out.priority = 1;
      out.guardMode = guardMode;

      if (
        (guardMode === GuardMode.CIRCULAR_DEFLECTION || guardMode === GuardMode.ROTATIONAL_DEFLECTION) &&
        gesture.gestureId !== this.lastConsumedGestureId &&
        gesture.confidence >= minConfidence
      ) {
        out.deflectionGesture = gesture.gesture;
        this.lastConsumedGestureId = gesture.gestureId;
      }

      // Discard buffered attack when consciously switching to guard
      this.bufferedAttack = null;
      out.bufferedAttackName = null;
      return out;
    }

    out.guardMode = GuardMode.NONE;

    const canStartAttack =
      currentAttackPhase === AttackPhase.IDLE ||
      currentAttackPhase === AttackPhase.RECOVERY ||
      (currentAttackPhase === AttackPhase.FOLLOW_THROUGH && currentAttackInterruptibility >= 0.28);

    // ─── PRIORITY 2: SPECIAL / CHARGED / RIPOSTE ──────────────────────────
    if (input.specialJustPressed) {
      const chosen = riposteAvailable
        ? ATTACK_DEFINITIONS.RIPOSTE
        : ATTACK_DEFINITIONS.SPECIAL;

      if (canStartAttack) {
        out.state = riposteAvailable ? CombatState.RIPOSTE : CombatState.ATTACKING;
        out.priority = 2;
        out.attackToTrigger = chosen;
        out.bufferedAttackName = null;
        this.bufferedAttack = null;
        return out;
      } else {
        this.bufferedAttack = chosen;
        this.bufferedGestureId = -2;
        this.bufferedExpiresMs = nowMs + this.bufferWindowMs;
      }
    }

    // ─── PRIORITY 3: RECOGNIZED INTENTIONAL GESTURE ───────────────────────
    const isFreshGesture =
      gesture.gesture !== GestureType.NONE &&
      gesture.gestureId !== this.lastConsumedGestureId &&
      gesture.confidence >= minConfidence;

    if (isFreshGesture) {
      const def = ATTACK_DEFINITIONS[gesture.gesture];
      if (def) {
        this.lastConsumedGestureId = gesture.gestureId;
        if (canStartAttack) {
          out.state = CombatState.ATTACKING;
          out.priority = 3;
          out.attackToTrigger = def;
          out.triggeredGestureId = gesture.gestureId;
          out.bufferedAttackName = null;
          this.bufferedAttack = null;
          return out;
        } else {
          // Queue buffered/chained attack
          this.bufferedAttack = def;
          this.bufferedGestureId = gesture.gestureId;
          this.bufferedExpiresMs = nowMs + this.bufferWindowMs;
        }
      }
    }

    // Consume buffered attack once current attack enters cancel window
    if (canStartAttack && this.bufferedAttack) {
      out.state = this.bufferedAttack.id === 'atk_riposte' ? CombatState.RIPOSTE : CombatState.ATTACKING;
      out.priority = this.bufferedGestureId === -2 ? 2 : 3;
      out.attackToTrigger = this.bufferedAttack;
      out.triggeredGestureId = this.bufferedGestureId;
      this.bufferedAttack = null;
      this.bufferedGestureId = -1;
      out.bufferedAttackName = null;
      return out;
    }

    out.bufferedAttackName = this.bufferedAttack ? this.bufferedAttack.name : null;

    // ─── PRIORITY 4: CONTINUOUS FREE BLADE CONTROL ────────────────────────
    if (currentAttackPhase !== AttackPhase.IDLE) {
      out.state = CombatState.ATTACKING;
      out.priority = 4;
    } else {
      out.state = CombatState.FREE_BLADE;
      out.priority = 4;
    }
    return out;
  }
}
