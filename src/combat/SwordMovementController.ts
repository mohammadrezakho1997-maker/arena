import * as THREE from 'three';
import { BladeMomentum } from './BladeMomentum';
import {
  DEFAULT_SWORD_CONFIG,
  GuardMode,
  SwordTargetConfig,
} from './types';

export interface ArmIKPose {
  shoulderPos: { x: number; y: number; z: number };
  elbowPos: { x: number; y: number; z: number };
  wristPos: { x: number; y: number; z: number };
  wristPitch: number;
  wristYaw: number;
  wristRoll: number;
  torsoYaw: number;
  torsoPitch: number;
  torsoLeanX: number;
}

/**
 * Stage 2: SwordMovementController
 * Maintains a constrained 3D virtual sword-hand target relative to the warrior's torso.
 * Solves smooth damped transitions, wrist/shoulder angular limits, torso rotation assistance,
 * and an analytical 2-bone Arm IK solver (zero allocations per frame).
 */
export class SwordMovementController {
  public config: SwordTargetConfig;
  public readonly momentum: BladeMomentum;

  // Target in torso-local space (+X right, +Y up, +Z forward toward opponent)
  public targetX = 0.34;
  public targetY = 1.22;
  public targetZ = 0.54;
  public targetWristPitch = 0.08;
  public targetWristYaw = -0.1;
  public targetWristRoll = 0.12;

  // Current smoothed physical sword-hand state (never teleports!)
  public curX = 0.34;
  public curY = 1.22;
  public curZ = 0.54;
  public curWristPitch = 0.08;
  public curWristYaw = -0.1;
  public curWristRoll = 0.12;

  // Shoulder anchor in character local frame (right shoulder)
  public readonly shoulderX = 0.24;
  public readonly shoulderY = 1.44;
  public readonly shoulderZ = 0.02;
  public readonly upperArmLen = 0.34;
  public readonly forearmLen = 0.33;

  // Output IK pose written in-place
  public readonly ikPose: ArmIKPose = {
    shoulderPos: { x: 0.24, y: 1.44, z: 0.02 },
    elbowPos: { x: 0.34, y: 1.18, z: 0.2 },
    wristPos: { x: 0.34, y: 1.22, z: 0.54 },
    wristPitch: 0.08,
    wristYaw: -0.1,
    wristRoll: 0.12,
    torsoYaw: 0,
    torsoPitch: 0,
    torsoLeanX: 0,
  };

  // Scratch vectors (zero GC in loop)
  private readonly _toTarget = new THREE.Vector3();
  private readonly _axis = new THREE.Vector3();
  private readonly _pole = new THREE.Vector3(0.45, -0.78, -0.32).normalize();
  private readonly _bendDir = new THREE.Vector3();

  constructor(config?: Partial<SwordTargetConfig>, momentum?: BladeMomentum) {
    this.config = { ...DEFAULT_SWORD_CONFIG, ...config };
    this.momentum = momentum ?? new BladeMomentum();
  }

  public setSensitivity(s: number): void {
    this.config.sensitivity = Math.max(0.4, Math.min(2.2, s));
  }

  public reset(): void {
    this.targetX = this.curX = 0.34;
    this.targetY = this.curY = 1.22;
    this.targetZ = this.curZ = this.config.baseZ;
    this.targetWristPitch = this.curWristPitch = 0.08;
    this.targetWristYaw = this.curWristYaw = -0.1;
    this.targetWristRoll = this.curWristRoll = 0.12;
    this.momentum.reset();
    this.solveIK();
  }

  /** Clamp desired target position inside anatomically valid reach envelope. */
  public clampTarget(x: number, y: number, z: number): [number, number, number] {
    const c = this.config;
    const cx = THREE.MathUtils.clamp(x, -c.maxReachX * 0.85, c.maxReachX);
    const cy = THREE.MathUtils.clamp(y, c.maxReachYMin, c.maxReachYMax);
    const cz = THREE.MathUtils.clamp(z, c.maxRetractZ, c.maxForwardZ);

    // Spherical arm-reach envelope centered at right shoulder (+ subtle torso lean allowance)
    const maxSpherical = (this.upperArmLen + this.forearmLen) * 1.18;
    const dx = cx - this.shoulderX * 0.5;
    const dy = cy - this.shoulderY;
    const dz = cz - this.shoulderZ;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > maxSpherical && dist > 0.0001) {
      const k = maxSpherical / dist;
      return [this.shoulderX * 0.5 + dx * k, this.shoulderY + dy * k, this.shoulderZ + dz * k];
    }
    return [cx, cy, cz];
  }

  /** Set target from Free Blade Right Stick input (continuous 3D control). */
  public setTargetFromFreeBlade(stickX: number, stickY: number, stickVel: number): void {
    const c = this.config;
    const sens = c.sensitivity;

    // Subtle idle poised guard position when stick is neutral
    const restX = 0.34;
    const restY = 1.22;
    const restZ = c.baseZ;

    // Map stick horizontally -> viewer/combat lateral X (+X = RIGHT, -X = LEFT),
    // vertically -> height Y (+Y = UP, -Y = DOWN), and depth Z (pull back retracts, push forward extends)
    const desiredX = restX + stickX * 0.86 * sens;
    const desiredY = restY + stickY * 0.64 * sens;
    const forwardBonus = Math.max(0, stickY) * 0.38 + Math.min(0.24, stickVel * 0.045);
    const retractPenalty = Math.max(0, -stickY) * 0.28;
    const desiredZ = restZ + (forwardBonus - retractPenalty) * sens + Math.abs(stickX) * 0.06;

    const [cx, cy, cz] = this.clampTarget(desiredX, desiredY, desiredZ);
    this.targetX = cx;
    this.targetY = cy;
    this.targetZ = cz;

    // Natural wrist orientation angled directly along joystick direction
    const maxW = THREE.MathUtils.degToRad(c.wristLimitDeg);
    this.targetWristPitch = THREE.MathUtils.clamp(stickY * 0.62 - forwardBonus * 0.42, -maxW, maxW);
    this.targetWristYaw = THREE.MathUtils.clamp(-stickX * 0.72, -maxW, maxW);
    this.targetWristRoll = THREE.MathUtils.clamp(stickX * 0.78, -maxW, maxW);
  }

  /** Set target for active LT Defensive Guard posture (directional & circular deflection). */
  public setTargetFromGuard(guardMode: GuardMode, stickX: number, stickY: number, timeSec: number): void {
    let gx = 0.2;
    let gy = 1.3;
    let gz = 0.56;
    let wp = 0.15;
    let wy = 0.0;
    let wr = 0.9;

    switch (guardMode) {
      case GuardMode.HIGH:
        gx = 0.04; gy = 1.66; gz = 0.62; wp = 0.4; wy = 0.0; wr = 1.48;
        break;
      case GuardMode.LOW:
        gx = 0.08; gy = 0.82; gz = 0.62; wp = -0.35; wy = 0.0; wr = -1.2;
        break;
      case GuardMode.LEFT:
        gx = -0.36; gy = 1.28; gz = 0.58; wp = 0.12; wy = 0.55; wr = 0.12;
        break;
      case GuardMode.RIGHT:
        gx = 0.48; gy = 1.28; gz = 0.58; wp = 0.12; wy = -0.48; wr = -0.15;
        break;
      case GuardMode.FORWARD_PRESSURE:
        gx = 0.14; gy = 1.32; gz = 0.92; wp = -0.1; wy = -0.15; wr = 0.72;
        break;
      case GuardMode.RETREATING:
        gx = 0.26; gy = 1.36; gz = 0.34; wp = 0.25; wy = -0.2; wr = 0.55;
        break;
      case GuardMode.CIRCULAR_DEFLECTION: {
        const s = Math.sin(timeSec * 16);
        const co = Math.cos(timeSec * 16);
        gx = 0.14 + co * 0.42;
        gy = 1.3 + s * 0.42;
        gz = 0.72;
        wp = s * 0.35;
        wy = -co * 0.4;
        wr = 1.15;
        break;
      }
      case GuardMode.ROTATIONAL_DEFLECTION: {
        const s = Math.sin(timeSec * 14);
        gx = 0.18 + s * 0.45;
        gy = 1.32;
        gz = 0.72;
        wp = 0.1;
        wy = -s * 0.5;
        wr = s * 1.15;
        break;
      }
      default:
        break;
    }

    // Subtle fine control from stick even inside a guard direction
    const [cx, cy, cz] = this.clampTarget(gx + stickX * 0.14, gy + stickY * 0.14, gz);
    this.targetX = cx;
    this.targetY = cy;
    this.targetZ = cz;
    this.targetWristPitch = wp;
    this.targetWristYaw = wy;
    this.targetWristRoll = wr;
  }

  /** Set target directly from an AttackExecutor waypoint (already blended with free-blade influence). */
  public setTargetFromAttack(
    x: number,
    y: number,
    z: number,
    wristPitch: number,
    wristYaw: number,
    wristRoll: number,
  ): void {
    const [cx, cy, cz] = this.clampTarget(x, y, z);
    const maxW = THREE.MathUtils.degToRad(this.config.wristLimitDeg * 1.25);
    this.targetX = cx;
    this.targetY = cy;
    this.targetZ = cz;
    this.targetWristPitch = THREE.MathUtils.clamp(wristPitch, -maxW, maxW);
    this.targetWristYaw = THREE.MathUtils.clamp(wristYaw, -maxW, maxW);
    this.targetWristRoll = THREE.MathUtils.clamp(wristRoll, -maxW, maxW);
  }

  /** Advance smooth physical sword motion + update IK pose. */
  public update(dt: number, isCommittedHeavy: boolean, followThroughActive: boolean): void {
    const next = this.momentum.step(
      this.curX,
      this.curY,
      this.curZ,
      this.targetX,
      this.targetY,
      this.targetZ,
      this.curWristPitch,
      this.curWristYaw,
      this.curWristRoll,
      this.targetWristPitch,
      this.targetWristYaw,
      this.targetWristRoll,
      dt,
      isCommittedHeavy,
      followThroughActive,
    );

    const [cx, cy, cz] = this.clampTarget(next.x, next.y, next.z);
    this.curX = cx;
    this.curY = cy;
    this.curZ = cz;
    this.curWristPitch = next.pitch;
    this.curWristYaw = next.yaw;
    this.curWristRoll = next.roll;

    this.solveIK();
  }

  /** Analytical 2-bone Arm IK + Torso rotation assistance. Zero heap allocations. */
  private solveIK(): void {
    const p = this.ikPose;
    const assist = this.config.torsoAssistFactor;

    // Torso rotation follows sword azimuth and forward lunge naturally
    const rawYaw = -this.curX * assist * 0.95;
    const rawPitch = Math.max(-0.18, Math.min(0.28, (this.curZ - 0.5) * 0.42));
    p.torsoYaw = THREE.MathUtils.clamp(rawYaw, -0.72, 0.72);
    p.torsoPitch = rawPitch;
    p.torsoLeanX = THREE.MathUtils.clamp(this.curX * 0.12, -0.15, 0.15);

    // Shoulder shifts forward/around with torso yaw
    const cosY = Math.cos(p.torsoYaw);
    const sinY = Math.sin(p.torsoYaw);
    const shX = this.shoulderX * cosY + this.shoulderZ * sinY;
    const shZ = -this.shoulderX * sinY + this.shoulderZ * cosY;
    const shY = this.shoulderY - Math.abs(p.torsoPitch) * 0.08;

    p.shoulderPos.x = shX;
    p.shoulderPos.y = shY;
    p.shoulderPos.z = shZ;

    // Vector from shoulder to wrist target
    this._toTarget.set(this.curX - shX, this.curY - shY, this.curZ - shZ);
    const rawDist = this._toTarget.length();
    const l1 = this.upperArmLen;
    const l2 = this.forearmLen;
    const minDist = Math.abs(l1 - l2) + 0.04;
    const maxDist = l1 + l2 - 0.01;
    const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

    if (rawDist > 0.0001) {
      this._axis.copy(this._toTarget).divideScalar(rawDist);
    } else {
      this._axis.set(0, 0, 1);
    }

    // Clamp wrist position strictly to reachable arm span
    p.wristPos.x = shX + this._axis.x * d;
    p.wristPos.y = shY + this._axis.y * d;
    p.wristPos.z = shZ + this._axis.z * d;

    // Law of cosines for shoulder angle to elbow
    const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

    // Orthogonalize pole vector against shoulder-wrist axis for natural elbow bend
    const poleDot = this._pole.dot(this._axis);
    this._bendDir.copy(this._pole).addScaledVector(this._axis, -poleDot);
    if (this._bendDir.lengthSq() < 0.0001) {
      this._bendDir.set(0.7, -0.7, 0).normalize();
    } else {
      this._bendDir.normalize();
    }

    p.elbowPos.x = shX + this._axis.x * (l1 * cosA) + this._bendDir.x * (l1 * sinA);
    p.elbowPos.y = shY + this._axis.y * (l1 * cosA) + this._bendDir.y * (l1 * sinA);
    p.elbowPos.z = shZ + this._axis.z * (l1 * cosA) + this._bendDir.z * (l1 * sinA);

    p.wristPitch = this.curWristPitch;
    p.wristYaw = this.curWristYaw;
    p.wristRoll = this.curWristRoll;
  }
}
