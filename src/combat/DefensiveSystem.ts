import { DefenseOutcome, GestureType, GuardMode } from './types';

export interface DefenseEvaluation {
  outcome: DefenseOutcome;
  hpDamageMult: number;
  staminaCost: number;
  playerPostureCost: number;
  enemyPostureDamage: number;
  reboundStrength: number;
  opensRiposte: boolean;
}

/**
 * Stage 7: DefensiveSystem
 * Evaluates incoming attack direction and timing against the player's active
 * directional or rotational guard. There is NO universal protection — guarding
 * the wrong zone lets the strike bypass or break posture.
 */
export class DefensiveSystem {
  public activeMode: GuardMode = GuardMode.NONE;
  public guardEnteredMs = -9999;
  public lastDeflectionMs = -9999;
  public lastDeflectionType: GestureType = GestureType.NONE;

  public readonly perfectParryWindowMs = 210;
  public readonly deflectGestureWindowMs = 340;

  public reset(): void {
    this.activeMode = GuardMode.NONE;
    this.guardEnteredMs = -9999;
    this.lastDeflectionMs = -9999;
    this.lastDeflectionType = GestureType.NONE;
  }

  public update(
    guardMode: GuardMode,
    ltJustPressed: boolean,
    deflectionGesture: GestureType,
    nowMs: number,
  ): void {
    if (guardMode === GuardMode.NONE) {
      this.activeMode = GuardMode.NONE;
      return;
    }
    if (ltJustPressed || this.activeMode !== guardMode) {
      this.guardEnteredMs = nowMs;
    }
    this.activeMode = guardMode;

    if (deflectionGesture !== GestureType.NONE) {
      this.lastDeflectionMs = nowMs;
      this.lastDeflectionType = deflectionGesture;
    }
  }

  /**
   * Determine if the active guard protects against `incomingDirection`.
   * Returns 2 = exact match, 1 = partial/rotational match, 0 = uncovered direction.
   */
  public getDirectionMatch(
    incomingDirection: 'HIGH' | 'LOW' | 'LEFT' | 'RIGHT' | 'THRUST' | 'SPIN',
    mode: GuardMode,
  ): 0 | 1 | 2 {
    if (mode === GuardMode.NONE) return 0;

    // Circular deflection covers multi-angle sweeps and thrusts cleanly
    if (mode === GuardMode.CIRCULAR_DEFLECTION) return 2;
    if (mode === GuardMode.ROTATIONAL_DEFLECTION) {
      return incomingDirection === 'HIGH' ? 1 : 2;
    }

    switch (incomingDirection) {
      case 'HIGH':
        if (mode === GuardMode.HIGH) return 2;
        if (mode === GuardMode.FORWARD_PRESSURE || mode === GuardMode.RETREATING) return 1;
        return 0; // Low/left/right guard does NOT block an overhead high strike!
      case 'LOW':
        if (mode === GuardMode.LOW) return 2;
        if (mode === GuardMode.RETREATING) return 1;
        return 0;
      case 'LEFT':
        if (mode === GuardMode.LEFT) return 2;
        if (mode === GuardMode.FORWARD_PRESSURE) return 1;
        return 0;
      case 'RIGHT':
        if (mode === GuardMode.RIGHT) return 2;
        if (mode === GuardMode.FORWARD_PRESSURE) return 1;
        return 0;
      case 'THRUST':
        if (mode === GuardMode.LEFT || mode === GuardMode.RIGHT || mode === GuardMode.FORWARD_PRESSURE) return 2;
        if (mode === GuardMode.RETREATING) return 1;
        return 0;
      case 'SPIN':
        if (mode === GuardMode.HIGH || mode === GuardMode.RETREATING) return 1;
        return 0;
    }
  }

  public evaluateIncomingAttack(
    incomingDirection: 'HIGH' | 'LOW' | 'LEFT' | 'RIGHT' | 'THRUST' | 'SPIN',
    baseDamage: number,
    playerStamina: number,
    nowMs: number,
  ): DefenseEvaluation {
    if (this.activeMode === GuardMode.NONE) {
      return {
        outcome: DefenseOutcome.HIT_BYPASS,
        hpDamageMult: 1.0,
        staminaCost: 0,
        playerPostureCost: baseDamage * 0.85,
        enemyPostureDamage: 0,
        reboundStrength: 0,
        opensRiposte: false,
      };
    }

    const match = this.getDirectionMatch(incomingDirection, this.activeMode);
    const guardAge = nowMs - this.guardEnteredMs;
    const deflectAge = nowMs - this.lastDeflectionMs;
    const hasFreshDeflect = deflectAge <= this.deflectGestureWindowMs;

    // Direction mismatch -> strike slips past guard (no universal protection!)
    if (match === 0) {
      return {
        outcome: DefenseOutcome.HIT_BYPASS,
        hpDamageMult: 0.9,
        staminaCost: 6,
        playerPostureCost: baseDamage * 0.95,
        enemyPostureDamage: 0,
        reboundStrength: 0,
        opensRiposte: false,
      };
    }

    // Circular deflection gesture or exact-match timed LT tap -> PERFECT PARRY
    if (
      (this.activeMode === GuardMode.CIRCULAR_DEFLECTION && hasFreshDeflect) ||
      (this.activeMode === GuardMode.ROTATIONAL_DEFLECTION && hasFreshDeflect && match >= 1) ||
      (match === 2 && guardAge <= this.perfectParryWindowMs)
    ) {
      return {
        outcome: DefenseOutcome.PERFECT_PARRY,
        hpDamageMult: 0.0,
        staminaCost: 4,
        playerPostureCost: 0,
        enemyPostureDamage: 52,
        reboundStrength: 6.5,
        opensRiposte: true,
      };
    }

    // Fresh deflection / forward pressure with exact direction -> WEAPON DEFLECTION
    if (
      match === 2 &&
      (this.activeMode === GuardMode.FORWARD_PRESSURE || guardAge <= this.perfectParryWindowMs + 140)
    ) {
      return {
        outcome: DefenseOutcome.WEAPON_DEFLECTION,
        hpDamageMult: 0.0,
        staminaCost: 8,
        playerPostureCost: 4,
        enemyPostureDamage: 24,
        reboundStrength: 4.5,
        opensRiposte: false,
      };
    }

    // Guard break if stamina is exhausted
    const blockCost = match === 2 ? 14 : 22;
    if (playerStamina < blockCost * 0.5) {
      return {
        outcome: DefenseOutcome.GUARD_BREAK,
        hpDamageMult: 0.65,
        staminaCost: playerStamina,
        playerPostureCost: 42,
        enemyPostureDamage: 0,
        reboundStrength: 2.0,
        opensRiposte: false,
      };
    }

    // Normal Block
    return {
      outcome: DefenseOutcome.NORMAL_BLOCK,
      hpDamageMult: match === 2 ? 0.1 : 0.25,
      staminaCost: blockCost,
      playerPostureCost: match === 2 ? 12 : 20,
      enemyPostureDamage: 8,
      reboundStrength: 2.8,
      opensRiposte: false,
    };
  }
}
