import * as THREE from 'three';
import { ArmIKPose } from '../combat/SwordMovementController';
import { AttackPhase, GuardMode } from '../combat/types';
import { CharacterInstance } from './CharacterModelLoader';

export type AnimationStateName =
  | 'IDLE'
  | 'LOCOMOTION'
  | 'GUARD'
  | 'ATTACK'
  | 'PARRY'
  | 'STAGGER'
  | 'RECOVERY';

export interface CombatPoseInput {
  attackId?: string;
  attackGesture?: string;
  attackDir?: string;
  attackPhase?: AttackPhase;
  attackProgress?: number;
  staggerTimer?: number;
  hitReactDirection?: number;
  hitImpactLevel?: 0 | 1 | 2 | 3;
  blockRecoilTimer?: number;
  clashRecoilTimer?: number;
  /** Local movement input relative to opponent-facing frame (+X right, +Y forward) */
  moveX?: number;
  moveY?: number;
  /** Free-blade / attack 3D IK target from SwordMovementController (+X right, +Y up, +Z forward) */
  ikPose?: ArmIKPose;
  /** True when player has an active parry flash window */
  isParry?: boolean;
  /** True when guard break stagger is active */
  isGuardBreak?: boolean;
}

export interface ChoreographyPose {
  yaw: number;
  pitch: number;
  lean: number;
  drop: number;
  forwardShift: number;
  sideShift: number;
  legCounter: number;
  legStrideOffset: number;
  offArmPitch: number;
  offArmYaw: number;
  headCounterYaw: number;
  headPitch: number;
}

interface SkeletalDeltas {
  hipsX: number; hipsY: number; hipsZ: number;
  hipsPosX: number; hipsPosY: number; hipsPosZ: number;
  spineX: number; spineY: number; spineZ: number;
  chestX: number; chestY: number; chestZ: number;
  neckX: number; neckY: number;
  headX: number; headY: number;
  lArmX: number; lArmY: number; lArmZ: number;
  lForeX: number;
  lUpLegX: number; lUpLegY: number; lUpLegZ: number;
  rUpLegX: number; rUpLegY: number; rUpLegZ: number;
  lLegX: number; rLegX: number;
  pivotYaw: number;
}

const ZERO_CHOREO: ChoreographyPose = {
  yaw: 0, pitch: 0, lean: 0, drop: 0, forwardShift: 0, sideShift: 0,
  legCounter: 0, legStrideOffset: 0, offArmPitch: 0, offArmYaw: 0,
  headCounterYaw: 0, headPitch: 0,
};

function zeroSkeletal(out: SkeletalDeltas): void {
  out.hipsX = 0; out.hipsY = 0; out.hipsZ = 0;
  out.hipsPosX = 0; out.hipsPosY = 0; out.hipsPosZ = 0;
  out.spineX = 0; out.spineY = 0; out.spineZ = 0;
  out.chestX = 0; out.chestY = 0; out.chestZ = 0;
  out.neckX = 0; out.neckY = 0;
  out.headX = 0; out.headY = 0;
  out.lArmX = 0; out.lArmY = 0; out.lArmZ = 0;
  out.lForeX = 0;
  out.lUpLegX = 0; out.lUpLegY = 0; out.lUpLegZ = 0;
  out.rUpLegX = 0; out.rUpLegY = 0; out.rUpLegZ = 0;
  out.lLegX = 0; out.rLegX = 0;
  out.pivotYaw = 0;
}

/**
 * Shared 7-phase full-body choreography solver used by procedural & static-GLB fallbacks.
 */
export function solveAttackChoreography(
  phase: AttackPhase,
  progressRaw: number,
  gestureRaw: string,
  out: ChoreographyPose,
): ChoreographyPose {
  if (phase === AttackPhase.IDLE) {
    Object.assign(out, ZERO_CHOREO);
    return out;
  }

  const p = THREE.MathUtils.clamp(progressRaw, 0, 1);
  const g = gestureRaw.toUpperCase();

  let antic = 0, coil = 0, accel = 0, strike = 0, impact = 0, follow = 0;
  switch (phase) {
    case AttackPhase.PREPARATION: antic = 0.65; coil = 0.35; break;
    case AttackPhase.WIND_UP: antic = 0.25; coil = 1.0; break;
    case AttackPhase.EXECUTION: coil = 0.15; accel = 0.9; strike = 0.55; break;
    case AttackPhase.ACTIVE_HIT: accel = 0.5; strike = 1.0; break;
    case AttackPhase.IMPACT: strike = 0.92; impact = 1.0; follow = 0.35; break;
    case AttackPhase.FOLLOW_THROUGH: strike = 0.38; follow = 0.9; break;
    case AttackPhase.RECOVERY: follow = THREE.MathUtils.clamp((1 - p) / 0.22, 0, 1) * 0.32; break;
    default: break;
  }

  const drive = Math.min(1.2, accel * 0.45 + strike * 0.8 + impact * 0.55 + follow * 0.55);
  const totalCoil = antic * 0.45 + coil;

  let yaw = 0, pitch = 0, lean = 0, drop = 0, fwd = 0, side = 0;
  let legCounter = 0, legStride = 0, offPitch = 0, offYaw = 0;

  if (g.includes('DOUBLE')) {
    const sign = g.includes('CCW') ? -1 : 1;
    yaw = sign * (-0.65 * totalCoil + (Math.sin(p * Math.PI * 4.0) * 0.95 + sign * 0.55) * drive);
    pitch = -0.14 * totalCoil + 0.2 * drive + 0.08 * impact;
    lean = sign * (0.14 * totalCoil - 0.28 * drive);
    drop = 0.08 * totalCoil + 0.13 * drive;
    fwd = -0.05 * totalCoil + 0.22 * drive;
    side = sign * Math.cos(p * Math.PI * 4.0) * 0.1 * drive;
    legCounter = sign * 0.56 * drive;
    legStride = 0.26 * drive;
    offPitch = -0.4 * drive;
    offYaw = -sign * 0.6 * drive;
  } else if (g.includes('REVERSE')) {
    yaw = -0.92 * totalCoil + 1.08 * drive + 0.14 * impact;
    pitch = -0.16 * totalCoil + 0.2 * drive;
    lean = 0.22 * totalCoil - 0.24 * drive;
    drop = 0.08 * (totalCoil + drive * 0.7);
    fwd = -0.06 * totalCoil + 0.18 * drive;
    legCounter = -0.4 * totalCoil + 0.48 * drive;
    legStride = 0.24 * drive;
    offYaw = 0.55 * totalCoil - 0.65 * drive;
  } else if (g.includes('FULL_CIRCLE') || g.includes('SPIN')) {
    const sign = g.includes('CCW') ? -1 : 1;
    yaw = sign * (-0.68 * totalCoil + 1.15 * drive + 0.12 * impact);
    pitch = -0.12 * totalCoil + 0.18 * drive;
    lean = sign * (0.14 * totalCoil - 0.25 * drive);
    drop = 0.09 * totalCoil + 0.1 * drive;
    fwd = -0.04 * totalCoil + 0.2 * drive;
    legCounter = sign * (0.48 * drive - 0.24 * coil);
    legStride = 0.24 * drive;
    offYaw = -sign * 0.55 * drive;
  } else if (g.includes('THRUST') || g.includes('RIPOSTE') || g.includes('SMALL_CIRCLE')) {
    yaw = -0.42 * totalCoil + 0.24 * drive;
    pitch = -0.18 * totalCoil + 0.36 * drive + 0.06 * impact;
    lean = -0.08 * totalCoil + 0.1 * drive;
    drop = 0.04 * totalCoil + 0.12 * drive;
    fwd = -0.08 * totalCoil + 0.3 * drive;
    legStride = 0.38 * drive - 0.18 * totalCoil;
    offPitch = -0.42 * drive;
  } else if (g.includes('SPECIAL') || g.includes('OVERHEAD') || g.includes('FLICK_DOWN') || g === 'HIGH') {
    yaw = -0.18 * totalCoil + 0.14 * drive;
    pitch = -0.42 * totalCoil + 0.46 * drive + 0.1 * impact;
    drop = -0.02 * totalCoil + 0.15 * drive + 0.04 * impact;
    fwd = -0.08 * totalCoil + 0.24 * drive;
    legStride = 0.28 * drive - 0.14 * coil;
    offPitch = 0.24 * coil - 0.38 * drive;
  } else if (g.includes('FLICK_UP')) {
    yaw = 0.3 * totalCoil - 0.32 * drive;
    pitch = 0.32 * totalCoil - 0.38 * drive;
    drop = 0.16 * totalCoil - 0.04 * drive;
    fwd = -0.04 * coil + 0.2 * drive;
    legStride = 0.24 * drive;
  } else if (g.includes('LEFT') || g.includes('RIGHT') || g.includes('DIAGONAL') || g === 'LOW') {
    const sign = g.includes('LEFT') || g.includes('UL') || g.includes('DL') ? 1 : -1;
    yaw = -0.48 * sign * totalCoil + 0.62 * sign * drive + 0.08 * impact;
    pitch = g === 'LOW' ? 0.26 * (totalCoil + drive) : -0.1 * totalCoil + 0.16 * drive;
    lean = -0.1 * sign * totalCoil + 0.16 * sign * drive;
    drop = g === 'LOW' ? 0.2 * (totalCoil * 0.6 + drive) : 0.06 * totalCoil + 0.1 * drive;
    fwd = -0.04 * totalCoil + 0.2 * drive;
    legCounter = 0.3 * sign * drive - 0.2 * sign * totalCoil;
    legStride = 0.24 * drive;
    offYaw = -sign * 0.4 * drive;
  }

  out.yaw = yaw; out.pitch = pitch; out.lean = lean; out.drop = drop;
  out.forwardShift = fwd; out.sideShift = side;
  out.legCounter = legCounter; out.legStrideOffset = legStride;
  out.offArmPitch = offPitch; out.offArmYaw = offYaw;
  out.headCounterYaw = THREE.MathUtils.clamp(-yaw * 0.65, -0.75, 0.75);
  out.headPitch = THREE.MathUtils.clamp(-pitch * 0.4, -0.3, 0.3);
  return out;
}

/**
 * V5 Skeleton-Agnostic Animation & Sword IK Controller.
 *
 * Key repairs vs V4:
 *  1. Supports ALL 3 authored combat clips in /arenasoldier-animated.glb
 *     ("Sword_Regular_A", "Sword_Regular_B", "Sword_Regular_C") PLUS fallback
 *     clips in /untitled-rig-gltf.glb ("Walk", "Sword slash").
 *  2. Applies procedural deltas in CHARACTER-PIVOT SPACE via parent-quaternion
 *     conjugation (`inv(parentCharQ) * qChar * parentCharQ * curLocalQ`), so
 *     UE5 Z-up non-identity bone rolls rotate cleanly around anatomical axes!
 *  3. Fixes the mirrored X-axis bug between SwordMovementController combat space
 *     (+X = RIGHT) and Three.js right-handed character space (-X = RIGHT).
 *  4. Solves TRUE analytical 2-bone skeletal IK directly on rightArm -> rightForeArm
 *     -> rightHand so the real fused sword physically follows the right joystick,
 *     directional guards, parries, and attack trajectories!
 */
export class CharacterAnimationController {
  private readonly instance: CharacterInstance;
  public state: AnimationStateName = 'IDLE';

  // Authored AnimationActions (independent per character instance!)
  private readonly walkAction: THREE.AnimationAction | null = null;
  private readonly attackActions: Map<string, { action: THREE.AnimationAction; duration: number }> =
    new Map();
  private activeAttackClipKey: string | null = null;
  private activeAttackWeight = 0;
  private walkWeight = 0;
  private lastAttackPhase: AttackPhase = AttackPhase.IDLE;
  private lastAttackId = '';

  // Captured rest transforms to prevent drift when mixer blends out
  private readonly restQuats = new Map<THREE.Bone, THREE.Quaternion>();
  private readonly restHipsPos = new THREE.Vector3();
  private readonly allMappedBones: THREE.Bone[] = [];

  // Smooth procedural locomotion / torso / reaction deltas
  private readonly targetD: SkeletalDeltas = {} as SkeletalDeltas;
  private readonly smoothD: SkeletalDeltas = {} as SkeletalDeltas;
  private readonly choreo: ChoreographyPose = { ...ZERO_CHOREO };
  private stridePhase = 0;
  private smoothYaw = 0;
  private smoothPitch = 0;
  private smoothLean = 0;
  private smoothDrop = 0;
  private smoothFwd = 0;
  private smoothSide = 0;
  private smoothIkAuth = 0.9;

  // Scratch math objects (zero GC per frame)
  private readonly _invPivotQ = new THREE.Quaternion();
  private readonly _invPivotMat = new THREE.Matrix4();
  private readonly _parentWorldQ = new THREE.Quaternion();
  private readonly _parentCharQ = new THREE.Quaternion();
  private readonly _parentCharInvQ = new THREE.Quaternion();
  private readonly _charDeltaQ = new THREE.Quaternion();
  private readonly _boneDeltaLocalQ = new THREE.Quaternion();
  private readonly _euler = new THREE.Euler();
  private readonly _shChar = new THREE.Vector3();
  private readonly _elChar = new THREE.Vector3();
  private readonly _haChar = new THREE.Vector3();
  private readonly _targetChar = new THREE.Vector3();
  private readonly _toTarget = new THREE.Vector3();
  private readonly _axis = new THREE.Vector3();
  private readonly _pole = new THREE.Vector3(-0.62, -0.68, -0.38).normalize(); // outward-RIGHT (-X), down, slightly back
  private readonly _bendDir = new THREE.Vector3();
  private readonly _desElbow = new THREE.Vector3();
  private readonly _desWrist = new THREE.Vector3();
  private readonly _curUpperDir = new THREE.Vector3();
  private readonly _desUpperDir = new THREE.Vector3();
  private readonly _curForeDir = new THREE.Vector3();
  private readonly _desForeDir = new THREE.Vector3();
  private readonly _handCharQ = new THREE.Quaternion();
  private readonly _curBladeChar = new THREE.Vector3();
  private readonly _desBladeChar = new THREE.Vector3();
  private readonly _hitColor = new THREE.Color(0xd93829);
  private readonly _parryColor = new THREE.Color(0x52b8e8);
  private readonly _flashEmissive = new THREE.Color(0xfff1d0);

  constructor(instance: CharacterInstance) {
    this.instance = instance;
    zeroSkeletal(this.targetD);
    zeroSkeletal(this.smoothD);

    if (instance.rigMode === 'skinned') {
      const bm = instance.boneMap;
      const list = [
        bm.hips, bm.spine, bm.spine1, bm.spine2, bm.neck, bm.head,
        bm.leftShoulder, bm.leftArm, bm.leftForeArm, bm.leftHand,
        bm.rightShoulder, bm.rightArm, bm.rightForeArm, bm.rightHand,
        bm.leftUpLeg, bm.leftLeg, bm.leftFoot, bm.leftToeBase,
        bm.rightUpLeg, bm.rightLeg, bm.rightFoot, bm.rightToeBase,
      ];
      for (const b of list) {
        if (b) {
          this.allMappedBones.push(b);
          this.restQuats.set(b, b.quaternion.clone());
        }
      }
      if (bm.hips) this.restHipsPos.copy(bm.hips.position);

      if (instance.mixer && instance.clips.length > 0) {
        for (const clip of instance.clips) {
          const n = clip.name;
          if (/walk|loco|run|move/i.test(n) && !this.walkAction) {
            this.walkAction = instance.mixer.clipAction(clip);
            this.walkAction.enabled = true;
            this.walkAction.loop = THREE.LoopRepeat;
            this.walkAction.setEffectiveWeight(0);
            this.walkAction.play();
          } else if (/sword_regular_a/i.test(n)) {
            this.registerAttackClip('A', clip);
          } else if (/sword_regular_b/i.test(n)) {
            this.registerAttackClip('B', clip);
          } else if (/sword_regular_c/i.test(n)) {
            this.registerAttackClip('C', clip);
          } else if (/slash|sword|attack|swing|strike/i.test(n)) {
            this.registerAttackClip('DEFAULT', clip);
          }
        }
      }
    }
  }

  private registerAttackClip(key: string, clip: THREE.AnimationClip): void {
    if (!this.instance.mixer) return;
    const action = this.instance.mixer.clipAction(clip);
    action.enabled = true;
    action.loop = THREE.LoopOnce;
    action.clampWhenFinished = true;
    action.setEffectiveWeight(0);
    action.play();
    this.attackActions.set(key, { action, duration: Math.max(0.2, clip.duration) });
  }

  public getAuthoredClipSummary(): {
    hasWalk: boolean;
    attackClipCount: number;
    attackClipKeys: string[];
    rigMode: string;
  } {
    return {
      hasWalk: this.walkAction !== null,
      attackClipCount: this.attackActions.size,
      attackClipKeys: Array.from(this.attackActions.keys()),
      rigMode: this.instance.rigMode,
    };
  }

  private chooseAttackClipKey(gestureRaw: string): string | null {
    if (this.attackActions.size === 0) return null;
    const g = gestureRaw.toUpperCase();
    if (
      g.includes('DOUBLE') ||
      g.includes('FULL_CIRCLE') ||
      g.includes('SPIN') ||
      g.includes('SPECIAL') ||
      g.includes('RIPOSTE')
    ) {
      if (this.attackActions.has('C')) return 'C';
    }
    if (
      g.includes('HALF_CIRCLE') ||
      g.includes('REVERSE') ||
      g.includes('PUSH_PULL') ||
      g.includes('FLICK_UP') ||
      g.includes('FLICK_DOWN')
    ) {
      if (this.attackActions.has('B')) return 'B';
    }
    if (this.attackActions.has('A')) return 'A';
    if (this.attackActions.has('DEFAULT')) return 'DEFAULT';
    return Array.from(this.attackActions.keys())[0] ?? null;
  }

  /**
   * Apply a rotation expressed in CHARACTER PIVOT SPACE (+X left, -X right, +Y up, +Z forward)
   * onto ANY bone regardless of exporter bone roll or Z-up armature root orientation!
   */
  private applyCharSpaceEuler(bone: THREE.Bone | null, rx: number, ry: number, rz: number): void {
    if (!bone) return;
    if (Math.abs(rx) + Math.abs(ry) + Math.abs(rz) < 0.0006) return;
    this._euler.set(rx, ry, rz, 'YXZ');
    this._charDeltaQ.setFromEuler(this._euler);
    this.applyCharSpaceQuat(bone, this._charDeltaQ);
  }

  private applyCharSpaceQuat(bone: THREE.Bone, charDeltaQ: THREE.Quaternion): void {
    const parent = bone.parent;
    if (!parent) {
      bone.quaternion.premultiply(charDeltaQ);
      return;
    }
    parent.getWorldQuaternion(this._parentWorldQ);
    this._parentCharQ.copy(this._invPivotQ).multiply(this._parentWorldQ);
    this._parentCharInvQ.copy(this._parentCharQ).invert();
    // Conjugate delta into bone parent frame, then premultiply current local rotation
    this._boneDeltaLocalQ
      .copy(this._parentCharInvQ)
      .multiply(charDeltaQ)
      .multiply(this._parentCharQ);
    bone.quaternion.premultiply(this._boneDeltaLocalQ);
    bone.updateMatrixWorld(true);
  }

  /**
   * True analytical 2-bone IK directly on the skeleton's rightArm, rightForeArm,
   * and rightHand bones, converting combat target space (+X right) into Three.js
   * character space (-X right). Guarantees the actual sword tracks the joystick!
   */
  private solveRightArmBoneIK(
    ik: ArmIKPose,
    authority: number,
  ): void {
    const bm = this.instance.boneMap;
    const armBind = this.instance.armBind;
    if (!bm.rightArm || !bm.rightForeArm || !bm.rightHand || !armBind || authority < 0.02) {
      return;
    }

    // Refresh modelPivot inverse transform after spine/pelvis adjustments
    this.instance.modelPivot.updateMatrixWorld(true);
    this._invPivotQ.setFromRotationMatrix(this.instance.modelPivot.matrixWorld).invert();
    this._invPivotMat.copy(this.instance.modelPivot.matrixWorld).invert();

    // Current shoulder, elbow, hand positions in character pivot space
    bm.rightArm.getWorldPosition(this._shChar).applyMatrix4(this._invPivotMat);
    bm.rightForeArm.getWorldPosition(this._elChar).applyMatrix4(this._invPivotMat);
    bm.rightHand.getWorldPosition(this._haChar).applyMatrix4(this._invPivotMat);

    // CRITICAL V5 FIX: Convert SwordMovementController combat space (+X = RIGHT)
    // to Three.js character space (-X = RIGHT, +Y = UP, +Z = FORWARD)!
    const targetScaleX = -1;
    // Scale target delta relative to anatomical arm span so short/tall GLBs match cleanly
    const l1 = armBind.upperArmLen;
    const l2 = armBind.foreArmLen;
    const totalLen = l1 + l2;
    const reachScale = THREE.MathUtils.clamp(totalLen / 0.67, 0.72, 1.38);

    const restCombatX = 0.34;
    const restCombatY = 1.22;
    const restCombatZ = 0.52;
    const relX = (ik.wristPos.x - restCombatX) * reachScale;
    const relY = (ik.wristPos.y - restCombatY) * reachScale;
    const relZ = (ik.wristPos.z - restCombatZ) * reachScale;

    // Anchor neutral hand naturally in front-right of the character's actual shoulder
    this._targetChar.set(
      this._shChar.x - 0.1 * reachScale + relX * targetScaleX,
      this._shChar.y - 0.2 * reachScale + relY,
      this._shChar.z + 0.42 * reachScale + relZ,
    );

    this._toTarget.subVectors(this._targetChar, this._shChar);
    const rawDist = this._toTarget.length();
    const minDist = Math.abs(l1 - l2) + totalLen * 0.1;
    const maxDist = totalLen * 0.985;
    const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

    if (rawDist > 0.0001) {
      this._axis.copy(this._toTarget).divideScalar(rawDist);
    } else {
      this._axis.set(0, 0, 1);
    }

    this._desWrist.copy(this._shChar).addScaledVector(this._axis, d);

    // Law of cosines for shoulder-to-elbow bend
    const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

    const poleDot = this._pole.dot(this._axis);
    this._bendDir.copy(this._pole).addScaledVector(this._axis, -poleDot);
    if (this._bendDir.lengthSq() < 0.0001) {
      this._bendDir.set(-0.7, -0.7, 0).normalize();
    } else {
      this._bendDir.normalize();
    }

    this._desElbow
      .copy(this._shChar)
      .addScaledVector(this._axis, l1 * cosA)
      .addScaledVector(this._bendDir, l1 * sinA);

    // 1. Aim upperarm_r toward desired elbow (character-space conjugation!)
    this._curUpperDir.subVectors(this._elChar, this._shChar);
    this._desUpperDir.subVectors(this._desElbow, this._shChar);
    if (this._curUpperDir.lengthSq() > 0.0001 && this._desUpperDir.lengthSq() > 0.0001) {
      this._curUpperDir.normalize();
      this._desUpperDir.normalize();
      this._charDeltaQ.setFromUnitVectors(this._curUpperDir, this._desUpperDir);
      this._charDeltaQ.slerp(IDENTITY_Q, 1 - authority);
      this.applyCharSpaceQuat(bm.rightArm, this._charDeltaQ);
    }

    // 2. Refresh elbow & hand positions, then aim lowerarm_r toward desired wrist
    bm.rightForeArm.getWorldPosition(this._elChar).applyMatrix4(this._invPivotMat);
    bm.rightHand.getWorldPosition(this._haChar).applyMatrix4(this._invPivotMat);
    this._curForeDir.subVectors(this._haChar, this._elChar);
    this._desForeDir.subVectors(this._desWrist, this._elChar);
    if (this._curForeDir.lengthSq() > 0.0001 && this._desForeDir.lengthSq() > 0.0001) {
      this._curForeDir.normalize();
      this._desForeDir.normalize();
      this._charDeltaQ.setFromUnitVectors(this._curForeDir, this._desForeDir);
      this._charDeltaQ.slerp(IDENTITY_Q, 1 - authority);
      this.applyCharSpaceQuat(bm.rightForeArm, this._charDeltaQ);
    }

    // 3. Aim actual fused blade along the joystick/wrist target orientation
    // so sword tip points UP when aiming up, RIGHT when aiming right, FORWARD on thrust!
    bm.rightHand.getWorldQuaternion(this._handCharQ);
    this._handCharQ.premultiply(this._invPivotQ);
    this._curBladeChar.copy(armBind.bladeDirHandLocal).applyQuaternion(this._handCharQ).normalize();

    // Desired blade pointing vector in Three.js character space (-X right, +Y up, +Z forward)
    const dirX = -THREE.MathUtils.clamp((ik.wristPos.x - restCombatX) * 1.1 - ik.wristYaw * 0.55, -0.95, 0.95);
    const dirY = THREE.MathUtils.clamp(0.32 + (ik.wristPos.y - restCombatY) * 1.15 + ik.wristPitch * 0.65, -0.85, 0.98);
    const dirZ = THREE.MathUtils.clamp(0.88 + (ik.wristPos.z - restCombatZ) * 0.55 - Math.abs(dirX) * 0.35, 0.25, 1.0);
    this._desBladeChar.set(dirX, dirY, dirZ).normalize();

    this._charDeltaQ.setFromUnitVectors(this._curBladeChar, this._desBladeChar);
    const wristAuth = authority * 0.92;
    this._charDeltaQ.slerp(IDENTITY_Q, 1 - wristAuth);
    this.applyCharSpaceQuat(bm.rightHand, this._charDeltaQ);
  }

  private dampD(dt: number, lambda: number): void {
    const k = 1 - Math.exp(-lambda * dt);
    const s = this.smoothD;
    const t = this.targetD;
    s.hipsX += (t.hipsX - s.hipsX) * k;
    s.hipsY += (t.hipsY - s.hipsY) * k;
    s.hipsZ += (t.hipsZ - s.hipsZ) * k;
    s.hipsPosX += (t.hipsPosX - s.hipsPosX) * k;
    s.hipsPosY += (t.hipsPosY - s.hipsPosY) * k;
    s.hipsPosZ += (t.hipsPosZ - s.hipsPosZ) * k;
    s.spineX += (t.spineX - s.spineX) * k;
    s.spineY += (t.spineY - s.spineY) * k;
    s.spineZ += (t.spineZ - s.spineZ) * k;
    s.chestX += (t.chestX - s.chestX) * k;
    s.chestY += (t.chestY - s.chestY) * k;
    s.chestZ += (t.chestZ - s.chestZ) * k;
    s.neckX += (t.neckX - s.neckX) * k;
    s.neckY += (t.neckY - s.neckY) * k;
    s.headX += (t.headX - s.headX) * k;
    s.headY += (t.headY - s.headY) * k;
    s.lArmX += (t.lArmX - s.lArmX) * k;
    s.lArmY += (t.lArmY - s.lArmY) * k;
    s.lArmZ += (t.lArmZ - s.lArmZ) * k;
    s.lForeX += (t.lForeX - s.lForeX) * k;
    s.lUpLegX += (t.lUpLegX - s.lUpLegX) * k;
    s.lUpLegY += (t.lUpLegY - s.lUpLegY) * k;
    s.lUpLegZ += (t.lUpLegZ - s.lUpLegZ) * k;
    s.rUpLegX += (t.rUpLegX - s.rUpLegX) * k;
    s.rUpLegY += (t.rUpLegY - s.rUpLegY) * k;
    s.rUpLegZ += (t.rUpLegZ - s.rUpLegZ) * k;
    s.lLegX += (t.lLegX - s.lLegX) * k;
    s.rLegX += (t.rLegX - s.rLegX) * k;
    s.pivotYaw += (t.pivotYaw - s.pivotYaw) * k;
  }

  public update(
    dt: number,
    elapsedSec: number,
    moveSpeed: number,
    hitFlash: number,
    guardFlash: number,
    guardMode: GuardMode,
    combatPose?: CombatPoseInput,
  ): void {
    const inst = this.instance;
    const phase = combatPose?.attackPhase ?? AttackPhase.IDLE;
    const progress = THREE.MathUtils.clamp(combatPose?.attackProgress ?? 0, 0, 1);
    const gestureKey =
      combatPose?.attackGesture && combatPose.attackGesture !== 'NONE'
        ? combatPose.attackGesture
        : combatPose?.attackDir ?? '';
    const stagger = combatPose?.staggerTimer ?? 0;
    const moveX = combatPose?.moveX ?? 0;
    const moveY = combatPose?.moveY ?? 0;
    const moveMag = Math.hypot(moveX, moveY);

    if (stagger > 0) this.state = 'STAGGER';
    else if (phase === AttackPhase.RECOVERY) this.state = 'RECOVERY';
    else if (phase !== AttackPhase.IDLE) this.state = 'ATTACK';
    else if (combatPose?.isParry) this.state = 'PARRY';
    else if (guardMode !== GuardMode.NONE) this.state = 'GUARD';
    else if (moveSpeed > 0.22 || moveMag > 0.14) this.state = 'LOCOMOTION';
    else this.state = 'IDLE';

    if (inst.rigMode === 'skinned') {
      this.updateSkinned(dt, elapsedSec, moveSpeed, moveX, moveY, guardMode, phase, progress, gestureKey, combatPose);
    } else {
      this.updateStaticFallback(dt, elapsedSec, moveSpeed, guardMode, phase, progress, gestureKey, combatPose);
    }

    // Independent material hit / parry emissive feedback (preserves opponent desaturation!)
    for (let i = 0; i < inst.materials.length; i++) {
      const mat = inst.materials[i];
      const baseColor = inst.baseColors[i];
      const baseEm = inst.baseEmissives[i];
      if (hitFlash > 0.01) {
        mat.color.copy(baseColor).lerp(this._hitColor, hitFlash * 0.52);
        mat.emissive.copy(this._hitColor);
        mat.emissiveIntensity = hitFlash * 0.45;
      } else if (guardFlash > 0.01) {
        mat.color.copy(baseColor).lerp(this._parryColor, guardFlash * 0.45);
        mat.emissive.copy(this._flashEmissive);
        mat.emissiveIntensity = guardFlash * 0.35;
      } else {
        mat.color.copy(baseColor);
        mat.emissive.copy(baseEm);
        mat.emissiveIntensity = 0;
      }
    }
  }

  private updateSkinned(
    dt: number,
    elapsedSec: number,
    moveSpeed: number,
    moveX: number,
    moveY: number,
    guardMode: GuardMode,
    phase: AttackPhase,
    progress: number,
    gestureKey: string,
    combatPose?: CombatPoseInput,
  ): void {
    const inst = this.instance;
    const bm = inst.boneMap;
    zeroSkeletal(this.targetD);
    const td = this.targetD;

    // ─── 1. AUTHENTIC EMBEDDED ANIMATION CLIP BLENDING ───────────────────
    const hasWalkClip = this.walkAction !== null;
    let desiredWalkW = 0;
    let walkSpeedScale = 1.0;

    if (this.state === 'LOCOMOTION' && hasWalkClip) {
      desiredWalkW = THREE.MathUtils.clamp(Math.max(moveSpeed / 3.4, Math.hypot(moveX, moveY)), 0.3, 1.0);
      const isBackward = moveY < -0.25 && Math.abs(moveY) >= Math.abs(moveX) * 0.6;
      const baseRate = THREE.MathUtils.clamp(moveSpeed / 2.9, 0.72, 1.48);
      walkSpeedScale = isBackward ? -baseRate * 0.92 : baseRate;
    }

    const attackId = combatPose?.attackId ?? gestureKey;
    const isAttacking = phase !== AttackPhase.IDLE;
    let desiredAttackW = 0;

    if (isAttacking) {
      if (this.lastAttackPhase === AttackPhase.IDLE || attackId !== this.lastAttackId) {
        this.activeAttackClipKey = this.chooseAttackClipKey(gestureKey);
        const entry = this.activeAttackClipKey ? this.attackActions.get(this.activeAttackClipKey) : null;
        if (entry) entry.action.reset().play();
      }
      // Give authored Sword_Regular_A/B/C clips strong body power while preserving IK trajectory!
      desiredAttackW = phase === AttackPhase.RECOVERY ? THREE.MathUtils.clamp((1 - progress) * 2.2, 0, 0.6) : 0.92;
    }

    const blendRate = 1 - Math.exp(-14 * dt);
    this.walkWeight += (desiredWalkW - this.walkWeight) * blendRate;
    this.activeAttackWeight += (desiredAttackW - this.activeAttackWeight) * blendRate;

    if (this.walkAction) {
      this.walkAction.setEffectiveWeight(this.walkWeight);
      this.walkAction.timeScale = walkSpeedScale;
    }

    for (const [key, entry] of this.attackActions) {
      if (key === this.activeAttackClipKey) {
        entry.action.setEffectiveWeight(this.activeAttackWeight);
        if (isAttacking) {
          entry.action.time = THREE.MathUtils.clamp(progress * entry.duration, 0, entry.duration - 0.001);
          entry.action.paused = true; // exact sync to AttackExecutor hit windows!
        } else {
          entry.action.paused = false;
        }
      } else {
        // Fade out inactive clips cleanly
        const curW = entry.action.getEffectiveWeight();
        entry.action.setEffectiveWeight(curW * Math.exp(-16 * dt));
      }
    }
    this.lastAttackPhase = phase;
    this.lastAttackId = attackId;

    // ─── 2. ATHLETIC COMBAT STANCE & PROCEDURAL FOOTWORK ─────────────────
    // Used cleanly on rigs without a Walk/Idle clip (like arenasoldier-animated.glb)
    // and as subtle athletic layering on Walk-capable rigs!
    const breathe = Math.sin(elapsedSec * 2.2);
    const sway = Math.sin(elapsedSec * 1.15);
    const footScale = hasWalkClip ? 0.35 : 1.0;

    if (this.state === 'IDLE' || this.state === 'LOCOMOTION' || this.state === 'GUARD' || this.state === 'PARRY') {
      td.hipsPosY += (-0.022 + breathe * 0.005) * footScale;
      td.spineX += 0.09 + breathe * 0.018;
      td.chestX += 0.06 - breathe * 0.012;
      td.chestY += sway * 0.035;
      // Balanced Persian off-arm guard
      td.lArmX += -0.32;
      td.lArmZ += 0.28;
      td.lForeX += -0.58;
      // Grounded athletic stance knee bend
      td.lUpLegX += -0.18 * footScale;
      td.rUpLegX += -0.12 * footScale;
      td.lLegX += 0.24 * footScale;
      td.rLegX += 0.18 * footScale;
    }

    if (this.state === 'LOCOMOTION') {
      const mag = THREE.MathUtils.clamp(Math.hypot(moveX, moveY), 0, 1);
      const isBack = moveY < -0.2;
      this.stridePhase += dt * (isBack ? -1 : 1) * Math.max(1.2, moveSpeed) * 2.75;
      const swing = Math.sin(this.stridePhase) * 0.36 * mag * footScale;
      const liftL = Math.max(0, Math.cos(this.stridePhase)) * 0.28 * mag * footScale;
      const liftR = Math.max(0, -Math.cos(this.stridePhase)) * 0.28 * mag * footScale;

      td.hipsPosY += Math.abs(Math.cos(this.stridePhase)) * 0.018 * mag * footScale;
      td.lUpLegX += swing;
      td.rUpLegX += -swing;
      td.lLegX += liftL;
      td.rLegX += liftR;
      td.lArmX += -swing * 0.35;

      // Strafing hip-vs-chest separation (never turns back on opponent!)
      if (Math.abs(moveX) > 0.16) {
        const strafe = THREE.MathUtils.clamp(moveX, -1, 1);
        td.hipsY += -strafe * 0.24;
        td.chestY += strafe * 0.24;
        td.hipsZ += -strafe * 0.045;
        td.lUpLegZ += strafe * 0.16 * Math.abs(Math.sin(this.stridePhase));
        td.rUpLegZ += -strafe * 0.14 * Math.abs(Math.cos(this.stridePhase));
        td.headY += -strafe * 0.18;
      }
      if (isBack) {
        td.spineX += -0.1;
      } else if (moveY > 0.4) {
        td.spineX += 0.1;
      }
    }

    // ─── 3. TORSO COUNTERBALANCE COUPLED TO SWORD IK ─────────────────────
    let ikAuthTarget = 0.92;
    if (this.state === 'GUARD' || this.state === 'PARRY') {
      ikAuthTarget = 0.9;
      td.spineX += guardMode === GuardMode.LOW ? 0.22 : guardMode === GuardMode.HIGH ? -0.06 : 0.1;
      td.hipsPosY += guardMode === GuardMode.LOW ? -0.05 : -0.02;
      if (combatPose?.isParry) td.chestY += -0.32;
    } else if (this.state === 'ATTACK') {
      const g = gestureKey.toUpperCase();
      // Give directional flicks/thrusts higher IK fidelity so sword matches joystick trajectory;
      // let heavy authored spin combos (Sword_Regular_C) shine with blended IK steering!
      if (g.includes('DOUBLE') || g.includes('FULL_CIRCLE') || g.includes('SPIN')) {
        ikAuthTarget = 0.42;
      } else if (g.includes('THRUST') || g.includes('RIPOSTE') || g.includes('PUSH_PULL')) {
        ikAuthTarget = 0.86;
      } else {
        ikAuthTarget = 0.72;
      }
      // Also counter-yaw torso gently toward strike direction
      if (combatPose?.ikPose) {
        td.chestY += THREE.MathUtils.clamp(-combatPose.ikPose.torsoYaw * 0.55, -0.45, 0.45);
      }
    } else if (this.state === 'RECOVERY') {
      ikAuthTarget = 0.78;
    } else if (this.state === 'STAGGER') {
      ikAuthTarget = 0.12;
    }

    if (combatPose?.ikPose && (this.state === 'IDLE' || this.state === 'LOCOMOTION')) {
      // Natural torso rotation following continuous right joystick aiming (+X right -> -ry turn right!)
      const aimX = THREE.MathUtils.clamp((combatPose.ikPose.wristPos.x - 0.34) * 1.1, -0.8, 0.8);
      const aimZ = THREE.MathUtils.clamp((combatPose.ikPose.wristPos.z - 0.52) * 1.1, -0.4, 0.8);
      td.chestY += -aimX * 0.38;
      td.hipsY += -aimX * 0.12;
      td.spineX += aimZ * 0.22;
      td.headY += aimX * 0.3; // eyes stay locked on opponent!
    }

    // ─── 4. CASCADING MULTI-BONE DIRECTIONAL HIT REACTIONS ───────────────
    const stagger = combatPose?.staggerTimer ?? 0;
    const tier = combatPose?.hitImpactLevel ?? 0;
    const tierScale = tier === 3 ? 1.38 : tier === 2 ? 1.0 : tier === 1 ? 0.68 : 0.0;
    const stunNorm = THREE.MathUtils.clamp(stagger / (tier === 3 ? 0.48 : 0.34), 0, 1);
    const hitDir = combatPose?.hitReactDirection ?? 0;
    const hitX = Math.sin(hitDir);
    const hitZ = Math.cos(hitDir);
    const hitPulse = stunNorm * (0.68 + 0.32 * Math.sin(stagger * 18)) * tierScale;

    if (hitPulse > 0.01) {
      td.hipsPosX += -hitX * 0.04 * hitPulse;
      td.hipsPosZ += hitZ * 0.04 * hitPulse;
      td.hipsPosY += -0.045 * stunNorm * tierScale;
      td.hipsY += hitX * 0.18 * hitPulse;
      td.spineX += hitZ * 0.24 * hitPulse;
      td.spineZ += hitX * 0.18 * hitPulse;
      td.chestX += hitZ * 0.32 * hitPulse;
      td.chestY += hitX * 0.28 * hitPulse;
      td.chestZ += hitX * 0.22 * hitPulse;
      td.neckX += hitZ * 0.24 * hitPulse;
      td.headX += hitZ * 0.32 * hitPulse;
      td.headY += hitX * 0.26 * hitPulse;
      const armFlare = combatPose?.isGuardBreak ? 1.32 : 0.85;
      td.lArmZ += 0.56 * hitPulse * armFlare;
      td.lArmX += 0.22 * hitZ * hitPulse;
      td.lUpLegX += -0.26 * stunNorm * tierScale;
      td.rUpLegX += -0.18 * stunNorm * tierScale;
      td.lLegX += 0.38 * stunNorm * tierScale;
      td.rLegX += 0.28 * stunNorm * tierScale;
    }

    // ─── 5. BRACED BLOCK & CLASH RECOILS ─────────────────────────────────
    const blockPulse = THREE.MathUtils.clamp((combatPose?.blockRecoilTimer ?? 0) / 0.18, 0, 1) * 0.45;
    const clashPulse = THREE.MathUtils.clamp((combatPose?.clashRecoilTimer ?? 0) / 0.24, 0, 1) * 0.6;
    if (blockPulse > 0.01) {
      td.spineX += hitZ * 0.14 * blockPulse;
      td.chestX += hitZ * 0.18 * blockPulse;
      td.hipsPosZ += hitZ * 0.02 * blockPulse;
    }
    if (clashPulse > 0.01) {
      td.chestY += -0.26 * clashPulse;
      td.hipsPosZ += hitZ * 0.025 * clashPulse;
    }

    // Wrap spin yaw cleanly on exit
    if (this.targetD.pivotYaw === 0 && Math.abs(this.smoothD.pivotYaw) > Math.PI) {
      this.smoothD.pivotYaw =
        THREE.MathUtils.euclideanModulo(this.smoothD.pivotYaw + Math.PI, Math.PI * 2) - Math.PI;
    }

    this.dampD(dt, this.state === 'STAGGER' ? 24 : this.state === 'ATTACK' ? 20 : 15);
    this.smoothIkAuth += (ikAuthTarget - this.smoothIkAuth) * (1 - Math.exp(-16 * dt));

    // Reset all mapped bones to captured rest BEFORE mixer updates (zero drift!)
    for (const b of this.allMappedBones) {
      const rq = this.restQuats.get(b);
      if (rq) b.quaternion.copy(rq);
    }
    if (bm.hips) bm.hips.position.copy(this.restHipsPos);

    // Run Three.js AnimationMixer (blends real embedded clips cleanly!)
    if (inst.mixer) inst.mixer.update(dt);

    // Compute modelPivot inverse quaternion once for character-space bone conjugation
    inst.modelPivot.rotation.set(0, this.smoothD.pivotYaw, 0);
    inst.modelPivot.position.set(0, 0, 0);
    inst.modelPivot.updateMatrixWorld(true);
    this._invPivotQ.setFromRotationMatrix(inst.modelPivot.matrixWorld).invert();

    // Apply character-space procedural body/leg/torso deltas
    const sd = this.smoothD;
    if (bm.hips) {
      // Only shift pelvis position carefully (scale for UE5 Z-up root if needed!)
      if (inst.armBind?.hasNonIdentityRest) {
        // On Z-up armature root, hips local +Z is character UP, +Y is character BACK
        bm.hips.position.x += sd.hipsPosX;
        bm.hips.position.z += sd.hipsPosY;
        bm.hips.position.y -= sd.hipsPosZ;
      } else {
        bm.hips.position.x += sd.hipsPosX;
        bm.hips.position.y += sd.hipsPosY;
        bm.hips.position.z += sd.hipsPosZ;
      }
      this.applyCharSpaceEuler(bm.hips, sd.hipsX, sd.hipsY, sd.hipsZ);
    }
    this.applyCharSpaceEuler(bm.spine, sd.spineX, sd.spineY, sd.spineZ);
    this.applyCharSpaceEuler(bm.spine2 || bm.spine1, sd.chestX, sd.chestY, sd.chestZ);
    this.applyCharSpaceEuler(bm.neck, sd.neckX, sd.neckY, 0);
    this.applyCharSpaceEuler(bm.head, sd.headX, sd.headY, 0);
    this.applyCharSpaceEuler(bm.leftArm, sd.lArmX, sd.lArmY, sd.lArmZ);
    this.applyCharSpaceEuler(bm.leftForeArm, sd.lForeX, 0, 0);
    this.applyCharSpaceEuler(bm.leftUpLeg, sd.lUpLegX, sd.lUpLegY, sd.lUpLegZ);
    this.applyCharSpaceEuler(bm.rightUpLeg, sd.rUpLegX, sd.rUpLegY, sd.rUpLegZ);
    this.applyCharSpaceEuler(bm.leftLeg, sd.lLegX, 0, 0);
    this.applyCharSpaceEuler(bm.rightLeg, sd.rLegX, 0, 0);

    // SOLVE TRUE ANALYTICAL 2-BONE IK ON THE RIGHT SWORD ARM!
    // Executed AFTER mixer + torso rotation so the actual sword NEVER drifts from joystick control!
    if (combatPose?.ikPose && this.smoothIkAuth > 0.02) {
      this.solveRightArmBoneIK(combatPose.ikPose, this.smoothIkAuth);
    }
  }

  private updateStaticFallback(
    dt: number,
    elapsedSec: number,
    moveSpeed: number,
    guardMode: GuardMode,
    phase: AttackPhase,
    progress: number,
    gestureKey: string,
    combatPose?: CombatPoseInput,
  ): void {
    const inst = this.instance;
    solveAttackChoreography(phase, progress, gestureKey, this.choreo);

    let strideBob = 0;
    let strideTilt = 0;
    let strideTwist = 0;
    if (moveSpeed > 0.18) {
      this.stridePhase += dt * moveSpeed * 2.4;
      strideBob = Math.abs(Math.cos(this.stridePhase)) * 0.036;
      strideTilt = Math.sin(this.stridePhase) * 0.045;
      strideTwist = Math.sin(this.stridePhase) * 0.055;
    } else {
      strideBob = Math.sin(elapsedSec * 2.15) * 0.012;
      strideTilt = Math.sin(elapsedSec * 1.1) * 0.012;
    }

    const tier = combatPose?.hitImpactLevel ?? 0;
    const tierScale = tier === 3 ? 1.4 : tier === 2 ? 1.0 : tier === 1 ? 0.68 : 0.0;
    const stunNorm = THREE.MathUtils.clamp((combatPose?.staggerTimer ?? 0) / (tier === 3 ? 0.48 : 0.34), 0, 1);
    const hitDir = combatPose?.hitReactDirection ?? 0;
    const hitX = Math.sin(hitDir);
    const hitZ = Math.cos(hitDir);
    const hitPulse = stunNorm * (0.68 + 0.32 * Math.sin((combatPose?.staggerTimer ?? 0) * 18)) * tierScale;
    const blockPulse = THREE.MathUtils.clamp((combatPose?.blockRecoilTimer ?? 0) / 0.18, 0, 1) * 0.42;
    const clashPulse = THREE.MathUtils.clamp((combatPose?.clashRecoilTimer ?? 0) / 0.24, 0, 1) * 0.55;

    const k = 1 - Math.exp(-18 * dt);
    this.smoothYaw = THREE.MathUtils.lerp(this.smoothYaw, this.choreo.yaw + strideTwist + hitX * 0.28 * hitPulse - 0.22 * clashPulse, k);
    this.smoothPitch = THREE.MathUtils.lerp(this.smoothPitch, this.choreo.pitch + (guardMode !== GuardMode.NONE ? 0.08 : 0) + hitZ * 0.3 * hitPulse + hitZ * 0.14 * blockPulse + hitZ * 0.16 * clashPulse, k);
    this.smoothLean = THREE.MathUtils.lerp(this.smoothLean, this.choreo.lean + strideTilt - hitX * 0.24 * hitPulse, k);
    this.smoothDrop = THREE.MathUtils.lerp(this.smoothDrop, this.choreo.drop + stunNorm * 0.075 * tierScale, k);
    this.smoothFwd = THREE.MathUtils.lerp(this.smoothFwd, this.choreo.forwardShift + hitZ * 0.085 * hitPulse, k);
    this.smoothSide = THREE.MathUtils.lerp(this.smoothSide, this.choreo.sideShift + hitX * 0.085 * hitPulse, k);

    inst.modelPivot.rotation.order = 'YXZ';
    inst.modelPivot.rotation.set(this.smoothPitch * 0.72, this.smoothYaw, this.smoothLean * 0.85);
    inst.modelPivot.position.set(this.smoothSide, Math.max(-0.04, strideBob - this.smoothDrop * 0.35), this.smoothFwd);
  }
}

const IDENTITY_Q = new THREE.Quaternion();
