/**
 * Single authoritative combat-facing controller.
 * Separates root character orientation from movement direction so both fighters
 * maintain a permanent, stable combat stance facing their opponent during active
 * duels (standing, strafing, retreating, advancing, attacking, defending, staggering,
 * and recovering) without jitter, oscillation, or sudden 180-degree flips.
 */
export interface CombatFacingConfig {
  /** Exponential damping stiffness (higher = snappier tracking) */
  trackingLambda: number;
  /** Hard cap on turning speed in radians/second */
  maxTurnSpeedRadPerSec: number;
  /** Below this horizontal distance, hold the previous stable yaw to avoid 180° flips */
  minValidDistance: number;
  /** Hysteresis buffer added when re-acquiring direction after very close contact */
  reacquireBuffer: number;
}

export const DEFAULT_PLAYER_FACING: CombatFacingConfig = {
  trackingLambda: 13.5,
  maxTurnSpeedRadPerSec: 11.5,
  minValidDistance: 0.28,
  reacquireBuffer: 0.08,
};

export const DEFAULT_ENEMY_FACING: CombatFacingConfig = {
  trackingLambda: 9.0,
  maxTurnSpeedRadPerSec: 7.5,
  minValidDistance: 0.28,
  reacquireBuffer: 0.08,
};

/** Wrap angle into [-PI, PI]. */
export function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export interface FacingBasis {
  yaw: number;
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
  distance: number;
}

export class CombatFacingController {
  public yaw: number;
  public config: CombatFacingConfig;

  private lastStableYaw: number;
  private insideDeadzone = false;

  public readonly basis: FacingBasis = {
    yaw: 0,
    fwdX: 0,
    fwdZ: 1,
    rightX: -1,
    rightZ: 0,
    distance: 0,
  };

  constructor(initialYaw = 0, config: Partial<CombatFacingConfig> = {}) {
    this.yaw = wrapAngle(initialYaw);
    this.lastStableYaw = this.yaw;
    this.config = { ...DEFAULT_PLAYER_FACING, ...config };
    this.updateBasis(0);
  }

  public reset(yaw: number): void {
    this.yaw = wrapAngle(yaw);
    this.lastStableYaw = this.yaw;
    this.insideDeadzone = false;
    this.updateBasis(0);
  }

  /**
   * Update root yaw to continuously face target XZ position.
   * Returns the updated yaw and refreshes `this.basis`.
   */
  public update(
    selfX: number,
    selfZ: number,
    targetX: number,
    targetZ: number,
    dt: number,
    enabled = true,
  ): number {
    const dx = targetX - selfX;
    const dz = targetZ - selfZ;
    const dist = Math.hypot(dx, dz);

    if (enabled) {
      const enterThresh = this.config.minValidDistance;
      const exitThresh = enterThresh + this.config.reacquireBuffer;

      if (this.insideDeadzone) {
        if (dist >= exitThresh) {
          this.insideDeadzone = false;
          this.lastStableYaw = Math.atan2(dx, dz);
        }
      } else if (dist < enterThresh) {
        this.insideDeadzone = true;
      } else {
        this.lastStableYaw = Math.atan2(dx, dz);
      }

      const desiredYaw = this.lastStableYaw;
      const delta = wrapAngle(desiredYaw - this.yaw);

      // Frame-rate-independent exponential smoothing capped by maxTurnSpeed
      const smoothStep = delta * (1 - Math.exp(-this.config.trackingLambda * dt));
      const maxStep = this.config.maxTurnSpeedRadPerSec * dt;
      const clampedStep = Math.max(-maxStep, Math.min(maxStep, smoothStep));
      this.yaw = wrapAngle(this.yaw + clampedStep);
    }

    this.updateBasis(dist);
    return this.yaw;
  }

  /**
   * Compute world-space XZ movement velocity strictly relative to opponent-facing basis.
   * Pressing left/right strafes laterally while facing opponent; pressing back retreats
   * without turning around; pressing forward advances toward opponent.
   */
  public computeMovementVelocity(
    moveX: number,
    moveY: number,
    speed: number,
    out: { x: number; z: number },
  ): void {
    out.x = (this.basis.fwdX * moveY + this.basis.rightX * moveX) * speed;
    out.z = (this.basis.fwdZ * moveY + this.basis.rightZ * moveX) * speed;
  }

  private updateBasis(distance: number): void {
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    this.basis.yaw = this.yaw;
    this.basis.fwdX = sinY;
    this.basis.fwdZ = cosY;
    // Screen-right when facing along (sinY, cosY) from behind-the-shoulder camera
    this.basis.rightX = -cosY;
    this.basis.rightZ = sinY;
    this.basis.distance = distance;
  }
}
