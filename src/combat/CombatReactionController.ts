import { HitRegion } from './types';

/**
 * Centralized hit-reaction, hit-stun, recoil, and deflection tier controller.
 * Keeps light, medium, heavy, parry, and clash feedback coherent across combat
 * simulation, character animations, camera impulse, and VFX.
 */
export type ImpactTier = 0 | 1 | 2 | 3;

export interface ReactionProfile {
  tier: ImpactTier;
  hitStunSec: number;
  bodyRecoilMeters: number;
  momentumImpulse: number;
  attackerRecoilImpulse: number;
  hitstopSec: number;
  cameraShake: number;
  fovPunch: number;
}

export function classifyPlayerAttackTier(
  isHeavy: boolean,
  isRiposte: boolean,
  baseDamage: number,
): 1 | 2 | 3 {
  if (isHeavy || isRiposte || baseDamage >= 26) return 3;
  if (baseDamage >= 19) return 2;
  return 1;
}

export function classifyEnemyAttackTier(damage: number): 1 | 2 | 3 {
  if (damage >= 18) return 3;
  if (damage >= 16) return 2;
  return 1;
}

export function getEnemyReactionProfile(tier: 1 | 2 | 3): ReactionProfile {
  if (tier === 3) {
    return {
      tier: 3,
      hitStunSec: 0.44,
      bodyRecoilMeters: 0.24,
      momentumImpulse: 5.4,
      attackerRecoilImpulse: 3.8,
      hitstopSec: 0.074,
      cameraShake: 0.34,
      fovPunch: 2.3,
    };
  }
  if (tier === 2) {
    return {
      tier: 2,
      hitStunSec: 0.31,
      bodyRecoilMeters: 0.13,
      momentumImpulse: 4.1,
      attackerRecoilImpulse: 2.6,
      hitstopSec: 0.048,
      cameraShake: 0.21,
      fovPunch: 1.0,
    };
  }
  return {
    tier: 1,
    hitStunSec: 0.22,
    bodyRecoilMeters: 0.08,
    momentumImpulse: 3.0,
    attackerRecoilImpulse: 1.9,
    hitstopSec: 0.032,
    cameraShake: 0.13,
    fovPunch: 0.0,
  };
}

export function getPlayerReactionProfile(tier: 1 | 2 | 3): ReactionProfile {
  if (tier === 3) {
    return {
      tier: 3,
      hitStunSec: 0.54,
      bodyRecoilMeters: 0.2,
      momentumImpulse: 5.0,
      attackerRecoilImpulse: 2.2,
      hitstopSec: 0.076,
      cameraShake: 0.3,
      fovPunch: 2.2,
    };
  }
  if (tier === 2) {
    return {
      tier: 2,
      hitStunSec: 0.4,
      bodyRecoilMeters: 0.13,
      momentumImpulse: 3.8,
      attackerRecoilImpulse: 1.8,
      hitstopSec: 0.056,
      cameraShake: 0.21,
      fovPunch: 1.0,
    };
  }
  return {
    tier: 1,
    hitStunSec: 0.31,
    bodyRecoilMeters: 0.085,
    momentumImpulse: 2.8,
    attackerRecoilImpulse: 1.4,
    hitstopSec: 0.042,
    cameraShake: 0.15,
    fovPunch: 0.0,
  };
}

export class CombatReactionController {
  public staggerTimer = 0;
  public hitReactDirection = 0;
  public hitImpactLevel: ImpactTier = 0;
  public hitRegion: HitRegion = HitRegion.MID;
  public blockRecoilTimer = 0;
  public clashRecoilTimer = 0;
  public hitFlash = 0;
  public guardFlash = 0;

  public reset(): void {
    this.staggerTimer = 0;
    this.hitReactDirection = 0;
    this.hitImpactLevel = 0;
    this.hitRegion = HitRegion.MID;
    this.blockRecoilTimer = 0;
    this.clashRecoilTimer = 0;
    this.hitFlash = 0;
    this.guardFlash = 0;
  }

  public decay(dt: number): void {
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);
    this.guardFlash = Math.max(0, this.guardFlash - dt * 3.8);

    if (this.staggerTimer > 0) {
      this.staggerTimer = Math.max(0, this.staggerTimer - dt);
      if (this.staggerTimer === 0) {
        this.hitImpactLevel = 0;
        this.hitRegion = HitRegion.MID;
      }
    }
    if (this.blockRecoilTimer > 0) {
      this.blockRecoilTimer = Math.max(0, this.blockRecoilTimer - dt);
    }
    if (this.clashRecoilTimer > 0) {
      this.clashRecoilTimer = Math.max(0, this.clashRecoilTimer - dt);
    }
  }

  public applyHit(
    localHitDirRad: number,
    tier: 1 | 2 | 3,
    stunSec: number,
    region: HitRegion = HitRegion.MID,
  ): void {
    this.hitReactDirection = localHitDirRad;
    this.hitImpactLevel = tier;
    this.hitRegion = region;
    this.staggerTimer = Math.max(this.staggerTimer, stunSec);
    this.hitFlash = 1.0;
  }

  public applyBlock(localHitDirRad: number, duration = 0.18, flash = 0.6): void {
    this.hitReactDirection = localHitDirRad;
    this.blockRecoilTimer = Math.max(this.blockRecoilTimer, duration);
    this.guardFlash = Math.max(this.guardFlash, flash);
  }

  public applyClash(localHitDirRad: number, isPerfectParry: boolean): void {
    this.hitReactDirection = localHitDirRad;
    this.clashRecoilTimer = Math.max(this.clashRecoilTimer, isPerfectParry ? 0.28 : 0.2);
    this.guardFlash = isPerfectParry ? 1.0 : Math.max(this.guardFlash, 0.72);
    if (!isPerfectParry && this.hitImpactLevel < 1) {
      this.hitImpactLevel = 1;
    }
  }
}
