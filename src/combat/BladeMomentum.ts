import { DEFAULT_MOMENTUM_CONFIG, MomentumConfig } from './types';

/**
 * Stage 6: BladeMomentum
 * Models physical sword inertia: linear velocity, angular velocity, wind-up coil,
 * follow-through carry, collision rebound, and commitment resistance so heavy
 * attacks cannot instantaneously snap backward.
 */
export class BladeMomentum {
  public config: MomentumConfig;

  public vx = 0;
  public vy = 0;
  public vz = 0;
  public angVx = 0;
  public angVy = 0;
  public angVz = 0;

  public speed = 0;
  public angularSpeed = 0;

  // Residual collision recoil offset decayed back toward 0
  public recoilX = 0;
  public recoilY = 0;
  public recoilZ = 0;

  constructor(config?: Partial<MomentumConfig>) {
    this.config = { ...DEFAULT_MOMENTUM_CONFIG, ...config };
  }

  public setMass(mass: number): void {
    this.config.mass = Math.max(0.5, Math.min(3.5, mass));
  }

  public reset(): void {
    this.vx = this.vy = this.vz = 0;
    this.angVx = this.angVy = this.angVz = 0;
    this.speed = 0;
    this.angularSpeed = 0;
    this.recoilX = this.recoilY = this.recoilZ = 0;
  }

  /** Apply an impulse from weapon clash, body hit, or stone wall rebound. */
  public applyCollisionImpulse(nx: number, ny: number, nz: number, strength: number): void {
    const invMass = 1 / this.config.mass;
    this.vx += nx * strength * invMass;
    this.vy += ny * strength * invMass;
    this.vz += nz * strength * invMass;
    this.recoilX += nx * 0.14 * Math.min(2, strength * 0.25);
    this.recoilY += ny * 0.1 * Math.min(2, strength * 0.25);
    this.recoilZ += nz * 0.16 * Math.min(2, strength * 0.25);
  }

  /**
   * Integrate blade velocity toward desired displacement with mass-scaled inertia.
   * When `isCommittedHeavy` is true, opposing velocity reversals are heavily resisted.
   */
  public step(
    curX: number,
    curY: number,
    curZ: number,
    targetX: number,
    targetY: number,
    targetZ: number,
    curPitch: number,
    curYaw: number,
    curRoll: number,
    tgtPitch: number,
    tgtYaw: number,
    tgtRoll: number,
    dt: number,
    isCommittedHeavy: boolean,
    followThroughActive: boolean,
  ): { x: number; y: number; z: number; pitch: number; yaw: number; roll: number } {
    const c = this.config;
    const clampedDt = Math.max(0.001, Math.min(dt, 0.05));
    const effectiveMass = isCommittedHeavy ? c.mass * 1.65 : c.mass;

    // Linear spring-damper acceleration (crisp free-blade tracking, heavy committed inertia)
    const stiffness = isCommittedHeavy ? 62 : 132;
    const dampingRatio = followThroughActive ? c.recoveryDamping * 0.72 : c.recoveryDamping * 1.42;

    let ax = (targetX + this.recoilX - curX) * stiffness - this.vx * dampingRatio;
    let ay = (targetY + this.recoilY - curY) * stiffness - this.vy * dampingRatio;
    let az = (targetZ + this.recoilZ - curZ) * stiffness - this.vz * dampingRatio;

    // Prevent instantaneous direction reversal during committed heavy swings
    if (isCommittedHeavy && this.speed > 1.8) {
      const dot = ax * this.vx + ay * this.vy + az * this.vz;
      if (dot < 0) {
        const resistance = 0.28;
        ax *= resistance;
        ay *= resistance;
        az *= resistance;
      }
    }

    const invM = 1 / effectiveMass;
    this.vx += ax * invM * clampedDt;
    this.vy += ay * invM * clampedDt;
    this.vz += az * invM * clampedDt;

    // Clamp max physical speed so sword never teleports
    const maxLinSpeed = isCommittedHeavy ? 14.0 : 12.5;
    this.speed = Math.hypot(this.vx, this.vy, this.vz);
    if (this.speed > maxLinSpeed) {
      const s = maxLinSpeed / this.speed;
      this.vx *= s;
      this.vy *= s;
      this.vz *= s;
      this.speed = maxLinSpeed;
    }

    // Angular spring-damper
    const angStiff = 96 / c.angularInertia;
    const angDamp = 12.0;
    this.angVx += ((tgtPitch - curPitch) * angStiff - this.angVx * angDamp) * clampedDt;
    this.angVy += ((tgtYaw - curYaw) * angStiff - this.angVy * angDamp) * clampedDt;
    this.angVz += ((tgtRoll - curRoll) * angStiff - this.angVz * angDamp) * clampedDt;
    this.angularSpeed = Math.hypot(this.angVx, this.angVy, this.angVz);

    // Decay collision recoil back toward zero
    const recoilDecay = Math.exp(-10.5 * clampedDt);
    this.recoilX *= recoilDecay;
    this.recoilY *= recoilDecay;
    this.recoilZ *= recoilDecay;

    const carry = followThroughActive ? 1 + c.followThroughCarry * 0.2 : 1;

    return {
      x: curX + this.vx * clampedDt * carry,
      y: curY + this.vy * clampedDt * carry,
      z: curZ + this.vz * clampedDt * carry,
      pitch: curPitch + this.angVx * clampedDt,
      yaw: curYaw + this.angVy * clampedDt,
      roll: curRoll + this.angVz * clampedDt,
    };
  }
}
