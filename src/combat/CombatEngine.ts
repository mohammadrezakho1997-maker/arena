import * as THREE from 'three';
import { AttackExecutor } from './AttackExecutor';
import { BladeMomentum } from './BladeMomentum';
import { CollisionSystem, Segment3D } from './CollisionSystem';
import {
  CombatFacingController,
  DEFAULT_ENEMY_FACING,
  DEFAULT_PLAYER_FACING,
  wrapAngle,
} from './CombatFacingController';
import { CombatIntentResolver } from './CombatIntentResolver';
import {
  classifyEnemyAttackTier,
  classifyPlayerAttackTier,
  CombatReactionController,
  getEnemyReactionProfile,
  getPlayerReactionProfile,
} from './CombatReactionController';
import { DefensiveSystem } from './DefensiveSystem';
import { InputSampler } from './InputSampler';
import { SwordGestureRecognizer } from './SwordGestureRecognizer';
import { SwordMovementController } from './SwordMovementController';
import {
  ALL_TRAINABLE_GESTURES,
  AttackPhase,
  CollisionType,
  CombatEventBanner,
  CombatState,
  DebugSnapshot,
  DefenseOutcome,
  GESTURE_LABELS,
  GestureThresholds,
  GestureType,
  GuardMode,
  HitRegion,
  Vec3State,
} from './types';

export type EnemyAIState =
  | 'APPROACH'
  | 'CIRCLE_MEASURE'
  | 'RETREAT_SPACE'
  | 'GUARD_DEFEND'
  | 'COMMIT_STRIKE'
  | 'PUNISH_OPENING'
  | 'RECOVER';

export interface RuntimeDebugTelemetry {
  animationState: string;
  activeClip: string;
  attackClipWeight: number;
  walkClipWeight: number;
  ikInfluence: number;
  handWorldPos: Vec3State;
  bladeTipWorldPos: Vec3State;
}

export interface CombatCallbacks {
  onHitImpact?: (point: THREE.Vector3, isHeavy: boolean, isPlayerAttack: boolean) => void;
  onClash?: (point: THREE.Vector3, isPerfectParry: boolean) => void;
  onWallImpact?: (point: THREE.Vector3) => void;
  onSwing?: (velocity: number, isHeavy: boolean) => void;
  onGuardBreak?: (isEnemy: boolean) => void;
  onFootstep?: () => void;
  onOutcome?: (victory: boolean) => void;
  onShake?: (amount: number) => void;
  onHitstop?: (durationSec: number) => void;
}

export interface EnemyVisualState {
  position: THREE.Vector3;
  yaw: number;
  attackDir: 'HIGH' | 'LOW' | 'LEFT' | 'RIGHT' | 'THRUST' | 'SPIN';
  phase: AttackPhase;
  phaseProgress: number;
  staggerTimer: number;
  hitReactDirection: number;
  hitImpactLevel: 0 | 1 | 2 | 3;
  hitRegion: HitRegion;
  clashRecoilTimer: number;
  hitFlash: number;
  guardFlash: number;
  guardMode: GuardMode;
  swordController: SwordMovementController;
  moveSpeed: number;
  bladeSegment: Segment3D;
  weaponTrailColor: number;
  isSwinging: boolean;
}

export interface PlayerVisualState {
  position: THREE.Vector3;
  yaw: number;
  moveSpeed: number;
  hitFlash: number;
  guardFlash: number;
  guardMode: GuardMode;
  swordController: SwordMovementController;
  bladeSegment: Segment3D;
  weaponTrailColor: number;
  trailIntensity: number;
  isSwinging: boolean;
  staggerTimer: number;
  hitReactDirection: number;
  hitImpactLevel: 0 | 1 | 2 | 3;
  hitRegion: HitRegion;
  blockRecoilTimer: number;
  clashRecoilTimer: number;
}

const ENEMY_ATTACK_PATTERNS: Array<{
  dir: 'HIGH' | 'LOW' | 'LEFT' | 'RIGHT' | 'THRUST';
  name: string;
  damage: number;
  windup: number;
  active: number;
  recovery: number;
}> = [
  { dir: 'RIGHT', name: 'Right Horizontal', damage: 14, windup: 0.62, active: 0.24, recovery: 0.72 },
  { dir: 'LEFT', name: 'Left Backhand', damage: 14, windup: 0.62, active: 0.24, recovery: 0.72 },
  { dir: 'HIGH', name: 'Overhead Cleave', damage: 20, windup: 0.74, active: 0.22, recovery: 0.88 },
  { dir: 'LOW', name: 'Low Ankle Sweep', damage: 15, windup: 0.66, active: 0.24, recovery: 0.78 },
  { dir: 'THRUST', name: 'Spear Lunge', damage: 17, windup: 0.6, active: 0.22, recovery: 0.82 },
];

/**
 * Central Combat Engine wiring Stages 1 through 8 cleanly.
 * Decoupled from React and Three.js renderer so both the 3D scene and headless
 * verification suite can run it directly.
 */
export class CombatEngine {
  public readonly sampler = new InputSampler();
  public readonly recognizer = new SwordGestureRecognizer();
  public readonly resolver = new CombatIntentResolver();
  public readonly playerMomentum = new BladeMomentum();
  public readonly playerSword = new SwordMovementController(undefined, this.playerMomentum);
  public readonly attackExecutor = new AttackExecutor();
  public readonly defense = new DefensiveSystem();
  public readonly collision = new CollisionSystem();
  public readonly playerFacing = new CombatFacingController(Math.PI, DEFAULT_PLAYER_FACING);
  public readonly enemyFacing = new CombatFacingController(0, DEFAULT_ENEMY_FACING);
  public readonly playerReaction = new CombatReactionController();
  public readonly enemyReaction = new CombatReactionController();

  public readonly enemyMomentum = new BladeMomentum({ mass: 1.5 });
  public readonly enemySword = new SwordMovementController(undefined, this.enemyMomentum);

  public mode: 'title' | 'duel' | 'training' = 'title';
  public paused = false;
  public outcome: 'none' | 'victory' | 'defeat' = 'none';
  public round = 1;
  public score = 0;
  public lockedOn = true;
  public elapsedSec = 0;

  // Player stats
  public playerHp = 100;
  public playerMaxHp = 100;
  public playerPosture = 0;
  public playerMaxPosture = 100;
  public playerStamina = 100;
  public playerMaxStamina = 100;

  // Enemy stats
  public enemyName = 'Immortal Vanguard';
  public enemyHp = 140;
  public enemyMaxHp = 140;
  public enemyPosture = 0;
  public enemyMaxPosture = 100;

  // Session telemetry
  public parriesLanded = 0;
  public hitsLanded = 0;
  public currentCombo = 0;
  public maxCombo = 0;
  public lastCollision: CollisionType = CollisionType.NONE;
  public lastDefenseOutcome: DefenseOutcome = DefenseOutcome.NONE;
  public readonly testedGestures = new Set<GestureType>();

  // Visual bridge state read every frame by WarriorRig
  public readonly playerVis: PlayerVisualState;
  public readonly enemyVis: EnemyVisualState;

  // Enemy AI state
  public enemyAiState: EnemyAIState = 'CIRCLE_MEASURE';
  public enemyGuardMode: GuardMode = GuardMode.NONE;
  private aiDecisionTimer = 1.4;
  private aiActivePatternIdx = -1;
  private aiLastPatternIdx = -1;
  private aiAttackElapsed = 0;
  private aiDidHitPlayer = false;
  private enemyRiposteTimer = 0;
  private playerFootstepTimer = 0;
  private lastSwingSoundAttackId = -1;
  private lastBannerId = 0;
  private activeBanner: CombatEventBanner | null = null;
  private simTimeMs = 0;
  private aiStrafeDir = 1;
  private aiStrafeTimer = 1.6;
  private aiEvadeTimer = 0;
  private aiGuardTimer = 0;
  private aiRetreatTimer = 0;
  private readonly _moveOut = { x: 0, z: 0 };

  // Pre-allocated trail ring passed to UI debug stick canvas
  private readonly trailBuffer: Array<{ x: number; y: number; age: number }>;

  public callbacks: CombatCallbacks = {};

  constructor() {
    this.trailBuffer = new Array(42);
    for (let i = 0; i < this.trailBuffer.length; i++) {
      this.trailBuffer[i] = { x: 0, y: 0, age: 1.1 };
    }

    this.playerVis = {
      position: new THREE.Vector3(0, 0, 2.8),
      yaw: Math.PI, // facing -Z toward enemy
      moveSpeed: 0,
      hitFlash: 0,
      guardFlash: 0,
      guardMode: GuardMode.NONE,
      swordController: this.playerSword,
      bladeSegment: { ax: 0, ay: 1.2, az: 2.2, bx: 0, by: 1.2, bz: 1.1 },
      weaponTrailColor: 0xf4cf78,
      trailIntensity: 0,
      isSwinging: false,
      staggerTimer: 0,
      hitReactDirection: 0,
      hitImpactLevel: 0,
      hitRegion: HitRegion.MID,
      blockRecoilTimer: 0,
      clashRecoilTimer: 0,
    };

    this.enemyVis = {
      position: new THREE.Vector3(0, 0, -2.5),
      yaw: 0, // facing +Z toward player
      attackDir: 'RIGHT',
      phase: AttackPhase.IDLE,
      phaseProgress: 0,
      staggerTimer: 0,
      hitReactDirection: 0,
      hitImpactLevel: 0,
      hitRegion: HitRegion.MID,
      clashRecoilTimer: 0,
      hitFlash: 0,
      guardFlash: 0,
      guardMode: GuardMode.NONE,
      swordController: this.enemySword,
      moveSpeed: 0,
      bladeSegment: { ax: 0, ay: 1.2, az: -1.8, bx: 0, by: 1.2, bz: -0.7 },
      weaponTrailColor: 0xe3624b,
      isSwinging: false,
    };
  }

  public showBanner(label: string, sublabel: string, tone: CombatEventBanner['tone'], durationMs = 1100): void {
    this.lastBannerId++;
    this.activeBanner = {
      id: this.lastBannerId,
      label,
      sublabel,
      tone,
      expiresAtMs: this.simTimeMs + durationMs,
    };
  }

  public startMode(mode: 'title' | 'duel' | 'training', round = 1): void {
    this.mode = mode;
    this.paused = false;
    this.outcome = 'none';
    this.round = round;
    this.elapsedSec = 0;

    if (mode === 'duel' && round === 1) {
      this.score = 0;
      this.parriesLanded = 0;
      this.hitsLanded = 0;
      this.maxCombo = 0;
    }

    this.currentCombo = 0;
    this.playerHp = this.playerMaxHp;
    this.playerPosture = 0;
    this.playerStamina = this.playerMaxStamina;

    this.enemyMaxHp = mode === 'training' ? 240 : 120 + (round - 1) * 40;
    this.enemyHp = this.enemyMaxHp;
    this.enemyPosture = 0;
    this.enemyName =
      mode === 'training'
        ? 'Sparring Guardian'
        : round === 1
          ? 'Immortal Vanguard'
          : round === 2
            ? 'Satrap Champion'
            : 'Royal Anusiya';

    this.playerVis.position.set(0, 0, 2.75);
    this.playerFacing.reset(Math.PI);
    this.playerReaction.reset();
    this.playerVis.yaw = Math.PI;
    this.playerVis.hitFlash = 0;
    this.playerVis.guardFlash = 0;
    this.playerVis.staggerTimer = 0;
    this.playerVis.hitReactDirection = 0;
    this.playerVis.hitImpactLevel = 0;
    this.playerVis.hitRegion = HitRegion.MID;
    this.playerVis.blockRecoilTimer = 0;
    this.playerVis.clashRecoilTimer = 0;

    this.enemyVis.position.set(0, 0, -2.55);
    this.enemyFacing.reset(0);
    this.enemyReaction.reset();
    this.enemyVis.yaw = 0;
    this.enemyVis.hitFlash = 0;
    this.enemyVis.guardFlash = 0;
    this.enemyVis.guardMode = GuardMode.NONE;
    this.enemyVis.staggerTimer = 0;
    this.enemyVis.hitReactDirection = 0;
    this.enemyVis.hitImpactLevel = 0;
    this.enemyVis.hitRegion = HitRegion.MID;
    this.enemyVis.clashRecoilTimer = 0;
    this.enemyVis.phase = AttackPhase.IDLE;
    this.enemyVis.phaseProgress = 0;
    this.enemyVis.isSwinging = false;
    this.enemyAiState = 'CIRCLE_MEASURE';
    this.enemyGuardMode = GuardMode.NONE;
    this.aiActivePatternIdx = -1;
    this.aiLastPatternIdx = -1;
    this.aiDecisionTimer = mode === 'training' ? 2.4 : Math.max(0.85, 1.6 - (round - 1) * 0.22);
    this.aiAttackElapsed = 0;
    this.enemyRiposteTimer = 0;
    this.aiStrafeDir = 1;
    this.aiStrafeTimer = 1.6;
    this.aiEvadeTimer = 0;
    this.aiGuardTimer = 0;
    this.aiRetreatTimer = 0;

    this.attackExecutor.cancel();
    this.resolver.reset();
    this.recognizer.reset();
    this.defense.reset();
    this.playerSword.reset();
    this.enemySword.reset();
    this.sampler.resetBuffer();
    this.lastCollision = CollisionType.NONE;
    this.lastDefenseOutcome = DefenseOutcome.NONE;
    this.activeBanner = null;
  }

  public updateThresholds(partial: Partial<GestureThresholds>): void {
    this.recognizer.updateThresholds(partial);
    if (partial.deadzone !== undefined) this.sampler.setDeadzone(partial.deadzone);
  }

  public setSwordSensitivity(sens: number): void {
    this.playerSword.setSensitivity(sens);
    this.sampler.setSensitivity(sens);
  }

  public setMomentumMass(mass: number): void {
    this.playerMomentum.setMass(mass);
  }

  public triggerEnemyTestAttack(dir: 'HIGH' | 'LOW' | 'LEFT' | 'RIGHT' | 'THRUST'): void {
    const idx = ENEMY_ATTACK_PATTERNS.findIndex((p) => p.dir === dir);
    if (idx >= 0) {
      this.aiActivePatternIdx = idx;
      this.aiAttackElapsed = 0;
      this.aiDidHitPlayer = false;
      this.enemyVis.attackDir = dir;
    }
  }

  public resetTrainingProgress(): void {
    this.testedGestures.clear();
    this.enemyHp = this.enemyMaxHp;
    this.enemyPosture = 0;
    this.playerHp = this.playerMaxHp;
    this.playerStamina = this.playerMaxStamina;
    this.playerPosture = 0;
  }

  /** Advance the entire combat simulation by `rawDt` seconds. */
  public step(rawDt: number, nowMs: number): void {
    const dt = Math.max(0.001, Math.min(rawDt, 0.05));
    this.simTimeMs = nowMs;

    // Clear expired banner
    if (this.activeBanner && nowMs > this.activeBanner.expiresAtMs) {
      this.activeBanner = null;
    }

    // Reaction timers & flashes decay cleanly via CombatReactionController
    this.playerReaction.decay(dt);
    this.enemyReaction.decay(dt);
    this.syncVisualReactions();

    if (this.paused) return;

    // Title screen idle poised breathing stance
    if (this.mode === 'title') {
      this.elapsedSec += dt;
      const sway = Math.sin(this.elapsedSec * 1.4) * 0.08;
      this.playerSword.setTargetFromFreeBlade(sway, 0.05 + Math.cos(this.elapsedSec * 1.1) * 0.06, 0);
      this.playerSword.update(dt, false, false);
      this.enemySword.setTargetFromFreeBlade(-sway * 0.8, 0.14 + Math.sin(this.elapsedSec * 1.3) * 0.06, 0);
      this.enemySword.update(dt, false, false);
      return;
    }

    if (this.outcome !== 'none') return;

    this.elapsedSec += dt;

    // Stage 1: Sample Input into fixed ring buffer
    const input = this.sampler.sample(dt, nowMs);
    if (input.lockOnJustPressed) {
      this.lockedOn = !this.lockedOn;
    }

    // Stage 3: Analyze gesture history
    const gestureRes = this.recognizer.analyze(this.sampler, nowMs);
    if (gestureRes.gesture !== GestureType.NONE && gestureRes.confidence >= this.recognizer.thresholds.minIntentConfidence) {
      if (ALL_TRAINABLE_GESTURES.includes(gestureRes.gesture)) {
        this.testedGestures.add(gestureRes.gesture);
      }
    }

    // Riposte window timer
    if (this.enemyRiposteTimer > 0) this.enemyRiposteTimer = Math.max(0, this.enemyRiposteTimer - dt);

    // Passive stamina & posture regeneration
    const staminaRegen = input.ltHeld ? 7 : 22;
    if (this.attackExecutor.phase === AttackPhase.IDLE) {
      this.playerStamina = Math.min(this.playerMaxStamina, this.playerStamina + staminaRegen * dt);
    }
    this.playerPosture = Math.max(0, this.playerPosture - 9 * dt);
    if (this.enemyVis.staggerTimer <= 0) {
      this.enemyPosture = Math.max(0, this.enemyPosture - 7 * dt);
    }

    // Stage 4: Resolve Combat Intent (LT > Special > Gesture > Free Blade)
    const intent = this.resolver.resolve(
      input,
      gestureRes,
      this.recognizer.thresholds.minIntentConfidence,
      this.attackExecutor.phase,
      this.attackExecutor.getCurrentInterruptibility(),
      this.enemyRiposteTimer > 0,
      nowMs,
    );

    // Handle Defense switch canceling early attack
    if (intent.priority === 1 && this.attackExecutor.phase !== AttackPhase.IDLE) {
      this.attackExecutor.cancel();
    }

    // Trigger attack if resolved & player not staggered & has stamina
    if (intent.attackToTrigger && this.playerVis.staggerTimer <= 0) {
      const def = intent.attackToTrigger;
      const cost = this.mode === 'training' ? def.staminaCost * 0.3 : def.staminaCost;
      if (this.playerStamina >= cost * 0.5) {
        const started = this.attackExecutor.startAttack(def, intent.triggeredGestureId);
        if (started) {
          this.playerStamina = Math.max(0, this.playerStamina - cost);
          this.playerVis.weaponTrailColor = def.trailColor;
          this.showBanner(
            def.name,
            def.gesture === 'SPECIAL'
              ? 'Special Attack'
              : def.gesture === 'RIPOSTE'
                ? 'Riposte Counter'
                : GESTURE_LABELS[def.gesture],
            def.gesture === 'RIPOSTE' ? 'lapis' : def.isHeavy ? 'gold' : 'stone',
            900,
          );
          if (def.id === 'atk_riposte') {
            this.enemyRiposteTimer = 0;
          }
        }
      }
    }

    // Stage 7: Update Defensive Mode
    this.defense.update(intent.guardMode, input.ltJustPressed, intent.deflectionGesture, nowMs);
    this.playerVis.guardMode = this.defense.activeMode;

    // ─── AUTHORITATIVE PERMANENT OPPONENT-FACING & MOVEMENT ──────────────
    // Root character orientation ALWAYS tracks the opponent during an active duel,
    // cleanly separated from left-stick/WASD movement direction (strafe/retreat/advance).
    const activeDuel = this.mode === 'duel' || this.mode === 'training';
    this.playerVis.yaw = this.playerFacing.update(
      this.playerVis.position.x,
      this.playerVis.position.z,
      this.enemyVis.position.x,
      this.enemyVis.position.z,
      dt,
      activeDuel || this.lockedOn,
    );

    const { fwdX, fwdZ, rightX, rightZ, distance: distToEnemy } = this.playerFacing.basis;

    const moveMult = this.playerVis.staggerTimer > 0 ? 0.06 : input.ltHeld ? 0.62 : 1.0;
    const baseSpeed = 4.2 * moveMult;
    this.playerFacing.computeMovementVelocity(input.moveX, input.moveY, baseSpeed, this._moveOut);
    let pVelX = this._moveOut.x;
    let pVelZ = this._moveOut.z;

    // Apply attack lunge motion warping
    const atkPose = this.attackExecutor.step(dt, input.stickX, input.stickY);
    if (atkPose.phase !== AttackPhase.IDLE && distToEnemy > 1.35) {
      pVelX += fwdX * atkPose.lungeSpeed;
      pVelZ += fwdZ * atkPose.lungeSpeed;
    }

    // Small sidestep impulse on dodge key
    if (input.dodgeJustPressed && this.playerStamina >= 14 && this.playerVis.staggerTimer <= 0) {
      this.playerStamina -= 14;
      const dx = input.moveX !== 0 || input.moveY !== 0 ? fwdX * input.moveY + rightX * input.moveX : rightX;
      const dz = input.moveX !== 0 || input.moveY !== 0 ? fwdZ * input.moveY + rightZ * input.moveX : rightZ;
      this.playerVis.position.x += dx * 1.15;
      this.playerVis.position.z += dz * 1.15;
      this.callbacks.onFootstep?.();
    }

    this.playerVis.position.x += pVelX * dt;
    this.playerVis.position.z += pVelZ * dt;
    this.playerVis.moveSpeed = Math.hypot(pVelX, pVelZ);

    if (this.playerVis.moveSpeed > 1.4) {
      this.playerFootstepTimer -= dt;
      if (this.playerFootstepTimer <= 0) {
        this.playerFootstepTimer = 0.34;
        this.callbacks.onFootstep?.();
      }
    }

    // Soft actor separation so warriors never clip inside each other
    const sepMin = 1.38;
    const sx = this.playerVis.position.x - this.enemyVis.position.x;
    const sz = this.playerVis.position.z - this.enemyVis.position.z;
    const sDist = Math.hypot(sx, sz);
    if (sDist < sepMin && sDist > 0.001) {
      const push = (sepMin - sDist) * 0.5;
      this.playerVis.position.x += (sx / sDist) * push;
      this.playerVis.position.z += (sz / sDist) * push;
      this.enemyVis.position.x -= (sx / sDist) * push;
      this.enemyVis.position.z -= (sz / sDist) * push;
    }

    this.collision.clampToArena(this.playerVis.position, 1.0);
    this.collision.clampToArena(this.enemyVis.position, 1.0);

    // ─── STAGE 2 & 6: DRIVE PLAYER SWORD TARGET & MOMENTUM ───────────────
    if (this.playerVis.staggerTimer > 0) {
      this.playerSword.setTargetFromAttack(0.6, 0.92, 0.25, -0.35, -0.5, 0.4);
      this.playerSword.update(dt, false, true);
      this.playerVis.isSwinging = false;
      this.playerVis.trailIntensity = 0;
    } else if (this.defense.activeMode !== GuardMode.NONE) {
      this.playerSword.setTargetFromGuard(this.defense.activeMode, input.stickX, input.stickY, this.elapsedSec);
      this.playerSword.update(dt, false, false);
      this.playerVis.isSwinging = false;
      this.playerVis.weaponTrailColor =
        this.defense.activeMode === GuardMode.CIRCULAR_DEFLECTION ? 0x5ab2df : 0xd8a64a;
      this.playerVis.trailIntensity =
        this.defense.activeMode === GuardMode.CIRCULAR_DEFLECTION ? 0.85 : 0.2;
    } else if (atkPose.phase !== AttackPhase.IDLE) {
      this.playerSword.setTargetFromAttack(
        atkPose.x,
        atkPose.y,
        atkPose.z,
        atkPose.wristPitch,
        atkPose.wristYaw,
        atkPose.wristRoll,
      );
      this.playerSword.update(dt, atkPose.isCommittedHeavy, atkPose.phase === AttackPhase.FOLLOW_THROUGH);
      this.playerVis.isSwinging = atkPose.isActiveHit;
      this.playerVis.trailIntensity = atkPose.isActiveHit ? 1.0 : 0.45;

      // Trigger swoosh audio once per execution
      if (
        atkPose.phase === AttackPhase.EXECUTION &&
        this.attackExecutor.attackInstanceId !== this.lastSwingSoundAttackId
      ) {
        this.lastSwingSoundAttackId = this.attackExecutor.attackInstanceId;
        this.callbacks.onSwing?.(this.playerMomentum.speed, this.attackExecutor.activeAttack?.isHeavy ?? false);
      }
    } else {
      this.playerSword.setTargetFromFreeBlade(input.stickX, input.stickY, input.stickVelocity);
      this.playerSword.update(dt, false, false);
      this.playerVis.isSwinging = false;
      this.playerVis.trailIntensity = Math.min(0.55, this.playerMomentum.speed * 0.08);
    }

    // ─── ENEMY AI UPDATE ─────────────────────────────────────────────────
    this.updateEnemyAI(dt, distToEnemy, nowMs);

    // ─── STAGE 8: PLAYER WEAPON COLLISION DETECTION ──────────────────────
    if (this.playerVis.isSwinging && this.attackExecutor.activeAttack) {
      const atk = this.attackExecutor.activeAttack;
      const hitKey = `enemy_${this.attackExecutor.attackInstanceId}`;
      if (!this.attackExecutor.hasHitEntity(hitKey)) {
        const enemyWeaponActive =
          this.enemyVis.isSwinging || this.enemyVis.guardMode !== GuardMode.NONE;
        const rep = this.collision.testBlade(
          this.playerVis.bladeSegment,
          atk.hitboxRadius,
          this.enemyVis.position,
          0.44,
          this.enemyVis.bladeSegment,
          enemyWeaponActive,
        );

        if (rep.type === CollisionType.ENVIRONMENT) {
          this.lastCollision = CollisionType.ENVIRONMENT;
          this.playerMomentum.applyCollisionImpulse(rep.normal.x, rep.normal.y, rep.normal.z, this.playerMomentum.config.wallReboundStrength);
          this.callbacks.onWallImpact?.(rep.point);
          this.callbacks.onShake?.(0.12);
          this.attackExecutor.markEntityHit(hitKey);
        } else if (rep.type === CollisionType.ENEMY_WEAPON && enemyWeaponActive && this.enemyRiposteTimer <= 0) {
          this.lastCollision = CollisionType.ENEMY_WEAPON;
          const isGuardDeflect = this.enemyVis.guardMode !== GuardMode.NONE;
          this.playerMomentum.applyCollisionImpulse(rep.normal.x, rep.normal.y, rep.normal.z, isGuardDeflect ? 4.8 : 5.4);
          this.enemyMomentum.applyCollisionImpulse(-rep.normal.x, -rep.normal.y, -rep.normal.z, isGuardDeflect ? 4.2 : 5.4);
          this.enemyPosture = Math.min(this.enemyMaxPosture, this.enemyPosture + atk.postureDamage * (isGuardDeflect ? 0.52 : 0.65));
          const localEnemyHitDir = wrapAngle(Math.atan2(fwdX, fwdZ) - this.enemyVis.yaw);
          const localPlayerHitDir = wrapAngle(Math.atan2(-fwdX, -fwdZ) - this.playerVis.yaw);
          this.enemyReaction.applyClash(localEnemyHitDir, false);
          this.playerReaction.applyClash(localPlayerHitDir, false);
          this.aiRetreatTimer = 0.48;
          this.syncVisualReactions();
          this.showBanner(isGuardDeflect ? 'Guarded' : 'Blade Clash', 'Steel Deflected', 'gold', 700);
          this.callbacks.onClash?.(rep.point, false);
          this.callbacks.onHitstop?.(0.052);
          this.callbacks.onShake?.(0.24);
          this.attackExecutor.markEntityHit(hitKey);
        } else if (rep.type === CollisionType.ENEMY_BODY) {
          this.lastCollision = CollisionType.ENEMY_BODY;
          const isRiposte = atk.id === 'atk_riposte';
          const impactTier = classifyPlayerAttackTier(atk.isHeavy, isRiposte, atk.baseDamage);
          const profile = getEnemyReactionProfile(impactTier);
          const dmg = isRiposte ? atk.baseDamage : atk.baseDamage * (this.enemyVis.staggerTimer > 0 ? 1.25 : 1.0);
          this.enemyHp = Math.max(0, this.enemyHp - dmg);
          this.enemyPosture = Math.min(this.enemyMaxPosture, this.enemyPosture + atk.postureDamage);

          // Region-aware directional hit reaction driven by CombatReactionController
          const localHitDir = wrapAngle(Math.atan2(fwdX, fwdZ) - this.enemyVis.yaw);
          this.enemyReaction.applyHit(localHitDir, impactTier, profile.hitStunSec, rep.region);
          this.aiGuardTimer = 0;
          this.enemyGuardMode = GuardMode.NONE;
          this.enemyVis.guardMode = GuardMode.NONE;
          this.aiRetreatTimer = this.currentCombo >= 2 ? 0.62 : 0.25;
          this.syncVisualReactions();

          if (this.aiActivePatternIdx >= 0) {
            this.aiActivePatternIdx = -1;
            this.enemyVis.phase = AttackPhase.IDLE;
            this.enemyVis.isSwinging = false;
          }

          this.hitsLanded++;
          this.currentCombo++;
          if (this.currentCombo > this.maxCombo) this.maxCombo = this.currentCombo;
          this.score += Math.round(dmg * 10);

          this.playerMomentum.applyCollisionImpulse(-fwdX, 0.1, -fwdZ, profile.attackerRecoilImpulse);
          this.enemyMomentum.applyCollisionImpulse(fwdX, 0.15, fwdZ, profile.momentumImpulse);
          this.enemyVis.position.x += fwdX * profile.bodyRecoilMeters;
          this.enemyVis.position.z += fwdZ * profile.bodyRecoilMeters;
          this.collision.clampToArena(this.enemyVis.position, 1.0);

          this.callbacks.onHitImpact?.(rep.point, impactTier === 3, true);
          this.callbacks.onHitstop?.(profile.hitstopSec);
          this.callbacks.onShake?.(profile.cameraShake);
          this.attackExecutor.markEntityHit(hitKey);

          // Check posture break
          if (this.enemyPosture >= this.enemyMaxPosture) {
            this.enemyPosture = 0;
            this.enemyReaction.applyHit(localHitDir, 3, 2.0, rep.region);
            this.syncVisualReactions();
            this.enemyRiposteTimer = 2.0;
            this.aiActivePatternIdx = -1;
            this.enemyVis.phase = AttackPhase.IDLE;
            this.enemyVis.isSwinging = false;
            this.showBanner('Guard Break', 'Press E for Riposte', 'lapis', 1300);
            this.callbacks.onGuardBreak?.(true);
            this.callbacks.onHitstop?.(0.088);
          }

          // Training mode refills enemy HP cleanly when defeated
          if (this.enemyHp <= 0) {
            if (this.mode === 'training') {
              this.enemyHp = this.enemyMaxHp;
              this.showBanner('Dummy Reset', 'Continue Practicing', 'stone', 900);
            } else {
              this.outcome = 'victory';
              this.score += 500 * this.round;
              this.callbacks.onOutcome?.(true);
            }
          }
        }
      }
    }
  }

  private syncVisualReactions(): void {
    this.playerVis.staggerTimer = this.playerReaction.staggerTimer;
    this.playerVis.hitReactDirection = this.playerReaction.hitReactDirection;
    this.playerVis.hitImpactLevel = this.playerReaction.hitImpactLevel;
    this.playerVis.hitRegion = this.playerReaction.hitRegion;
    this.playerVis.blockRecoilTimer = this.playerReaction.blockRecoilTimer;
    this.playerVis.clashRecoilTimer = this.playerReaction.clashRecoilTimer;
    this.playerVis.hitFlash = this.playerReaction.hitFlash;
    this.playerVis.guardFlash = this.playerReaction.guardFlash;

    this.enemyVis.staggerTimer = this.enemyReaction.staggerTimer;
    this.enemyVis.hitReactDirection = this.enemyReaction.hitReactDirection;
    this.enemyVis.hitImpactLevel = this.enemyReaction.hitImpactLevel;
    this.enemyVis.hitRegion = this.enemyReaction.hitRegion;
    this.enemyVis.clashRecoilTimer = this.enemyReaction.clashRecoilTimer;
    this.enemyVis.hitFlash = this.enemyReaction.hitFlash;
    this.enemyVis.guardFlash = this.enemyReaction.guardFlash;
  }

  private mapAttackDirToGuardMode(dir: string): GuardMode {
    if (dir === 'HIGH') return GuardMode.HIGH;
    if (dir === 'LOW') return GuardMode.LOW;
    if (dir === 'LEFT') return GuardMode.RIGHT; // mirror relative to defender
    if (dir === 'RIGHT') return GuardMode.LEFT;
    return GuardMode.HIGH;
  }

  private updateEnemyAI(dt: number, distToPlayer: number, nowMs: number): void {
    const e = this.enemyVis;
    // Authoritative enemy opponent-facing (permanent combat stance!)
    e.yaw = this.enemyFacing.update(
      e.position.x,
      e.position.z,
      this.playerVis.position.x,
      this.playerVis.position.z,
      dt,
      true,
    );

    const { fwdX, fwdZ, rightX, rightZ } = this.enemyFacing.basis;

    if (e.staggerTimer > 0) {
      this.enemyAiState = 'RECOVER';
      this.enemyGuardMode = GuardMode.NONE;
      e.guardMode = GuardMode.NONE;
      e.phase = AttackPhase.IDLE;
      e.isSwinging = false;
      e.moveSpeed = 0;
      this.enemySword.setTargetFromAttack(0.65, 0.72, 0.25, -0.5, -0.5, 0.4);
      this.enemySword.update(dt, false, true);
      return;
    }

    // Active enemy attack sequence with clear directional windup telegraph!
    if (this.aiActivePatternIdx >= 0) {
      this.enemyGuardMode = GuardMode.NONE;
      e.guardMode = GuardMode.NONE;
      const pat = ENEMY_ATTACK_PATTERNS[this.aiActivePatternIdx];
      const speedMult = this.mode === 'training' ? 0.85 : 1 + (this.round - 1) * 0.12;
      this.aiAttackElapsed += dt * speedMult;
      const total = pat.windup + pat.active + pat.recovery;
      e.attackDir = pat.dir;
      e.phaseProgress = Math.min(1, this.aiAttackElapsed / total);
      this.enemyAiState = this.aiAttackElapsed < pat.windup + pat.active ? 'COMMIT_STRIKE' : 'RECOVER';

      if (this.aiAttackElapsed < pat.windup) {
        e.phase = AttackPhase.WIND_UP;
        e.isSwinging = false;
        // Distinct exaggerated telegraph pose matching attack direction
        if (pat.dir === 'HIGH') this.enemySword.setTargetFromAttack(0.15, 1.92, 0.22, 0.95, 0, 0);
        else if (pat.dir === 'LOW') this.enemySword.setTargetFromAttack(0.75, 0.54, 0.34, -0.65, -0.6, -0.9);
        else if (pat.dir === 'LEFT') this.enemySword.setTargetFromAttack(-0.78, 1.32, 0.34, 0.1, 0.75, 1.1);
        else if (pat.dir === 'RIGHT') this.enemySword.setTargetFromAttack(0.88, 1.32, 0.34, 0.1, -0.75, -1.1);
        else this.enemySword.setTargetFromAttack(0.24, 1.18, 0.16, -0.92, 0, 0);
        this.enemySword.update(dt, false, false);
      } else if (this.aiAttackElapsed < pat.windup + pat.active) {
        e.phase = AttackPhase.ACTIVE_HIT;
        e.isSwinging = true;
        // Step forward into range
        if (distToPlayer > 1.55) {
          e.position.x += fwdX * 3.1 * dt;
          e.position.z += fwdZ * 3.1 * dt;
        }

        if (pat.dir === 'HIGH') this.enemySword.setTargetFromAttack(0.06, 0.78, 1.06, -0.45, 0, 0);
        else if (pat.dir === 'LOW') this.enemySword.setTargetFromAttack(-0.68, 0.72, 0.98, -0.3, 0.65, -1.1);
        else if (pat.dir === 'LEFT') this.enemySword.setTargetFromAttack(0.85, 1.22, 0.98, 0, -0.72, 1.1);
        else if (pat.dir === 'RIGHT') this.enemySword.setTargetFromAttack(-0.76, 1.22, 0.98, 0, 0.72, -1.1);
        else this.enemySword.setTargetFromAttack(0.04, 1.22, 1.26, -1.2, 0, 0);
        this.enemySword.update(dt, true, false);

        // Evaluate hit vs player's Directional Defensive Guard!
        if (!this.aiDidHitPlayer && distToPlayer <= 2.45) {
          this.aiDidHitPlayer = true;
          const ev = this.defense.evaluateIncomingAttack(
            pat.dir,
            pat.damage,
            this.playerStamina,
            nowMs,
          );
          this.lastDefenseOutcome = ev.outcome;

          const contactPt = new THREE.Vector3(
            (this.playerVis.position.x + e.position.x) * 0.5,
            1.28,
            (this.playerVis.position.z + e.position.z) * 0.5,
          );

          const localPlayerHitDir = wrapAngle(Math.atan2(fwdX, fwdZ) - this.playerVis.yaw);
          const localEnemyHitDir = wrapAngle(Math.atan2(-fwdX, -fwdZ) - e.yaw);

          if (ev.outcome === DefenseOutcome.PERFECT_PARRY) {
            this.parriesLanded++;
            this.score += 180;
            this.playerStamina = Math.max(0, this.playerStamina - ev.staminaCost);
            this.playerReaction.applyClash(localPlayerHitDir, true);
            this.enemyPosture = Math.min(this.enemyMaxPosture, this.enemyPosture + ev.enemyPostureDamage);
            this.enemyMomentum.applyCollisionImpulse(-fwdX, 0.4, -fwdZ, ev.reboundStrength);
            const hitReg = pat.dir === 'HIGH' ? HitRegion.HIGH : pat.dir === 'LOW' ? HitRegion.LOW : HitRegion.MID;
            this.enemyReaction.applyHit(localEnemyHitDir, 3, 1.85, hitReg);
            this.syncVisualReactions();
            this.enemyRiposteTimer = 1.85;
            this.aiActivePatternIdx = -1;
            e.isSwinging = false;
            this.showBanner('Perfect Parry', 'Riposte Open (Press E)', 'lapis', 1200);
            this.callbacks.onClash?.(contactPt, true);
            this.callbacks.onHitstop?.(0.082);
            this.callbacks.onShake?.(0.3);
            return;
          } else if (ev.outcome === DefenseOutcome.WEAPON_DEFLECTION) {
            this.playerStamina = Math.max(0, this.playerStamina - ev.staminaCost);
            this.playerReaction.applyClash(localPlayerHitDir, false);
            this.enemyReaction.applyClash(localEnemyHitDir, false);
            this.syncVisualReactions();
            this.enemyPosture = Math.min(this.enemyMaxPosture, this.enemyPosture + ev.enemyPostureDamage);
            this.enemyMomentum.applyCollisionImpulse(-fwdX, 0.25, -fwdZ, ev.reboundStrength);
            this.showBanner('Deflected', 'Clean Directional Guard', 'gold', 750);
            this.callbacks.onClash?.(contactPt, false);
            this.callbacks.onHitstop?.(0.048);
            this.callbacks.onShake?.(0.18);
          } else if (ev.outcome === DefenseOutcome.NORMAL_BLOCK) {
            this.playerStamina = Math.max(0, this.playerStamina - ev.staminaCost);
            this.playerPosture = Math.min(this.playerMaxPosture, this.playerPosture + ev.playerPostureCost);
            this.playerHp = Math.max(1, this.playerHp - pat.damage * ev.hpDamageMult);
            this.playerReaction.applyBlock(localPlayerHitDir, 0.18, 0.58);
            this.syncVisualReactions();
            this.playerVis.position.x += fwdX * 0.06;
            this.playerVis.position.z += fwdZ * 0.06;
            this.collision.clampToArena(this.playerVis.position, 1.0);
            this.showBanner('Blocked', `${pat.dir} Guard Matched`, 'stone', 650);
            this.callbacks.onClash?.(contactPt, false);
            this.callbacks.onShake?.(0.14);
          } else if (ev.outcome === DefenseOutcome.GUARD_BREAK) {
            this.playerStamina = 0;
            this.playerPosture = 0;
            const gbReg = pat.dir === 'HIGH' ? HitRegion.HIGH : pat.dir === 'LOW' ? HitRegion.LOW : HitRegion.MID;
            this.playerReaction.applyHit(localPlayerHitDir, 3, 0.78, gbReg);
            this.syncVisualReactions();
            this.playerVis.position.x += fwdX * 0.22;
            this.playerVis.position.z += fwdZ * 0.22;
            this.collision.clampToArena(this.playerVis.position, 1.0);
            if (this.attackExecutor.phase !== AttackPhase.IDLE) {
              this.attackExecutor.cancel();
              this.playerVis.isSwinging = false;
            }
            this.currentCombo = 0;
            const dmg = this.mode === 'training' ? pat.damage * 0.2 : pat.damage * ev.hpDamageMult;
            this.playerHp = Math.max(0, this.playerHp - dmg);
            this.showBanner('Guard Broken', 'Out of Stamina', 'crimson', 1000);
            this.callbacks.onGuardBreak?.(false);
            this.callbacks.onHitstop?.(0.088);
            this.callbacks.onHitImpact?.(contactPt, true, false);
            this.callbacks.onShake?.(0.32);
          } else {
            // HIT BYPASS (guard absent or wrong direction!)
            this.currentCombo = 0;
            const dmg = this.mode === 'training' ? pat.damage * 0.25 : pat.damage * ev.hpDamageMult;
            this.playerHp = Math.max(0, this.playerHp - dmg);
            this.playerPosture = Math.min(this.playerMaxPosture, this.playerPosture + ev.playerPostureCost);
            const impactTier = classifyEnemyAttackTier(pat.damage);
            const profile = getPlayerReactionProfile(impactTier);
            const hitReg = pat.dir === 'HIGH' ? HitRegion.HIGH : pat.dir === 'LOW' ? HitRegion.LOW : HitRegion.MID;
            this.playerReaction.applyHit(localPlayerHitDir, impactTier, profile.hitStunSec, hitReg);
            this.syncVisualReactions();
            this.playerVis.position.x += fwdX * profile.bodyRecoilMeters;
            this.playerVis.position.z += fwdZ * profile.bodyRecoilMeters;
            this.collision.clampToArena(this.playerVis.position, 1.0);
            if (this.attackExecutor.phase !== AttackPhase.IDLE) {
              this.attackExecutor.cancel();
              this.playerVis.isSwinging = false;
            }
            if (this.defense.activeMode !== GuardMode.NONE) {
              this.showBanner('Guard Bypassed', `Need ${pat.dir} Guard`, 'crimson', 950);
            }
            this.callbacks.onHitImpact?.(contactPt, impactTier === 3, false);
            this.callbacks.onHitstop?.(profile.hitstopSec);
            this.callbacks.onShake?.(profile.cameraShake);
          }

          if (this.mode === 'duel' && this.playerHp <= 0) {
            this.outcome = 'defeat';
            this.callbacks.onOutcome?.(false);
          } else if (this.mode === 'training' && this.playerHp <= 10) {
            this.playerHp = this.playerMaxHp;
          }
        }
      } else if (this.aiAttackElapsed < total) {
        e.phase = AttackPhase.RECOVERY;
        e.isSwinging = false;
        this.enemySword.setTargetFromFreeBlade(0.1, 0.1, 0);
        this.enemySword.update(dt, false, true);
      } else {
        this.aiActivePatternIdx = -1;
        e.phase = AttackPhase.IDLE;
        e.isSwinging = false;
        this.aiDecisionTimer =
          this.mode === 'training'
            ? 3.0
            : Math.max(0.75, 1.45 - (this.round - 1) * 0.2 + Math.random() * 0.55);
      }
      e.moveSpeed = 0.4;
      return;
    }

    // ─── STATEFUL TACTICAL OPPONENT AI ───────────────────────────────────
    this.aiStrafeTimer -= dt;
    if (this.aiStrafeTimer <= 0) {
      this.aiStrafeDir = Math.random() > 0.5 ? 1 : -1;
      this.aiStrafeTimer = 1.15 + Math.random() * 1.25;
    }
    if (this.aiEvadeTimer > 0) this.aiEvadeTimer = Math.max(0, this.aiEvadeTimer - dt);
    if (this.aiGuardTimer > 0) this.aiGuardTimer = Math.max(0, this.aiGuardTimer - dt);
    if (this.aiRetreatTimer > 0) this.aiRetreatTimer = Math.max(0, this.aiRetreatTimer - dt);

    // 1. React deliberately to close player WIND_UP: guard matching incoming angle or sidestep!
    const playerAttackingClose =
      this.attackExecutor.phase === AttackPhase.WIND_UP && distToPlayer < 2.8;
    if (playerAttackingClose && this.aiGuardTimer <= 0 && this.aiEvadeTimer <= 0) {
      const incomingDir = this.attackExecutor.activeAttack?.direction ?? 'MID';
      this.enemyGuardMode = this.mapAttackDirToGuardMode(incomingDir);
      if (this.mode === 'duel') {
        this.aiGuardTimer = 0.55;
        this.aiStrafeDir *= -1;
      } else {
        // Sparring mode guards less persistently so players can test hits comfortably
        this.aiGuardTimer = 0.28;
      }
    }

    // 2. Recognize player vulnerability (recovery, stagger, or exhausted stamina)
    const playerVulnerable =
      this.playerVis.staggerTimer > 0 ||
      this.attackExecutor.phase === AttackPhase.RECOVERY ||
      this.playerStamina < 18;

    // Drop passive guard early if the player whiffs/finishes into RECOVERY so the AI contests openings
    if (
      this.mode === 'duel' &&
      this.aiGuardTimer > 0 &&
      this.attackExecutor.phase === AttackPhase.RECOVERY
    ) {
      this.aiGuardTimer = 0;
    }

    // 3. Determine explicit AI tactical state
    if (this.aiGuardTimer > 0) {
      this.enemyAiState = 'GUARD_DEFEND';
      e.guardMode = this.enemyGuardMode;
    } else {
      this.enemyGuardMode = GuardMode.NONE;
      e.guardMode = GuardMode.NONE;
      if (this.aiRetreatTimer > 0 || this.aiEvadeTimer > 0) {
        this.enemyAiState = 'RETREAT_SPACE';
      } else if (playerVulnerable && this.mode === 'duel' && distToPlayer < 3.4) {
        this.enemyAiState = 'PUNISH_OPENING';
      } else if (distToPlayer > 2.55) {
        this.enemyAiState = 'APPROACH';
      } else {
        this.enemyAiState = 'CIRCLE_MEASURE';
      }
    }

    // 4. Velocity driven by tactical AI state
    const desiredRange =
      this.enemyAiState === 'RETREAT_SPACE'
        ? 2.95
        : this.enemyAiState === 'PUNISH_OPENING'
          ? 1.95
          : this.enemyAiState === 'GUARD_DEFEND'
            ? 2.25
            : 2.15;

    let vx = 0;
    let vz = 0;
    if (this.enemyAiState === 'GUARD_DEFEND') {
      vx = -fwdX * 0.65 + rightX * this.aiStrafeDir * 0.85;
      vz = -fwdZ * 0.65 + rightZ * this.aiStrafeDir * 0.85;
    } else if (distToPlayer > desiredRange + 0.28) {
      const adv = this.enemyAiState === 'PUNISH_OPENING' ? 2.85 : 2.35;
      vx = fwdX * adv + rightX * this.aiStrafeDir * 0.68;
      vz = fwdZ * adv + rightZ * this.aiStrafeDir * 0.68;
    } else if (distToPlayer < desiredRange - 0.28) {
      const ret = this.enemyAiState === 'RETREAT_SPACE' ? 2.35 : 1.5;
      vx = -fwdX * ret + rightX * this.aiStrafeDir * 1.05;
      vz = -fwdZ * ret + rightZ * this.aiStrafeDir * 1.05;
    } else {
      vx = rightX * this.aiStrafeDir * 1.42;
      vz = rightZ * this.aiStrafeDir * 1.42;
    }

    e.position.x += vx * dt;
    e.position.z += vz * dt;
    e.moveSpeed = Math.hypot(vx, vz);

    if (this.enemyAiState === 'GUARD_DEFEND') {
      this.enemySword.setTargetFromGuard(this.enemyGuardMode, 0, 0, this.elapsedSec);
      this.enemySword.update(dt, false, false);
    } else {
      this.enemySword.setTargetFromFreeBlade(Math.sin(this.elapsedSec * 1.8) * 0.22, 0.18, 0);
      this.enemySword.update(dt, false, false);
    }

    // 5. Deliberate strike commitment (avoids repeating the same pattern back-to-back)
    const decisionDrain =
      this.enemyAiState === 'PUNISH_OPENING'
        ? dt * 2.1
        : this.enemyAiState === 'GUARD_DEFEND'
          ? dt * 0.35
          : dt;
    this.aiDecisionTimer -= decisionDrain;
    if (this.aiDecisionTimer <= 0 && distToPlayer <= 3.05 && this.enemyAiState !== 'GUARD_DEFEND') {
      if (this.mode === 'duel') {
        let nextIdx = -1;
        if (this.enemyAiState === 'PUNISH_OPENING') {
          nextIdx = this.aiLastPatternIdx === 4 ? 2 : 4; // alternate THRUST & HIGH overhead punish
        } else {
          const candidates = [0, 1, 2, 3, 4].filter((i) => i !== this.aiLastPatternIdx);
          nextIdx = candidates[Math.floor(Math.random() * candidates.length)];
        }
        this.aiActivePatternIdx = nextIdx;
        this.aiLastPatternIdx = nextIdx;
        this.aiAttackElapsed = 0;
        this.aiDidHitPlayer = false;
        this.enemyAiState = 'COMMIT_STRIKE';
        e.attackDir = ENEMY_ATTACK_PATTERNS[nextIdx].dir;
      } else {
        this.aiDecisionTimer = 3.2;
      }
    }
  }

  public buildDebugSnapshot(runtime?: RuntimeDebugTelemetry): DebugSnapshot {
    this.sampler.writeTrail(this.trailBuffer, this.simTimeMs, 700);
    const g = this.recognizer.result;
    const m = g.metrics;
    const s = this.sampler.state;
    const ik = this.playerSword.ikPose;
    const fallbackHand: Vec3State = { x: ik.wristPos.x, y: ik.wristPos.y, z: ik.wristPos.z };
    const fallbackTip: Vec3State = {
      x: this.playerVis.bladeSegment.bx,
      y: this.playerVis.bladeSegment.by,
      z: this.playerVis.bladeSegment.bz,
    };

    return {
      mode: this.mode,
      paused: this.paused,
      outcome: this.outcome,
      round: this.round,
      score: this.score,
      playerHp: Math.round(this.playerHp),
      playerMaxHp: this.playerMaxHp,
      playerPosture: Math.round(this.playerPosture),
      playerMaxPosture: this.playerMaxPosture,
      playerStamina: Math.round(this.playerStamina),
      playerMaxStamina: this.playerMaxStamina,
      enemyName: this.enemyName,
      enemyHp: Math.round(this.enemyHp),
      enemyMaxHp: this.enemyMaxHp,
      enemyPosture: Math.round(this.enemyPosture),
      enemyMaxPosture: this.enemyMaxPosture,
      enemyAttackDir: this.enemyVis.phase === AttackPhase.WIND_UP || this.enemyVis.phase === AttackPhase.ACTIVE_HIT
        ? this.enemyVis.attackDir
        : 'IDLE',
      enemyAttackPhase: this.enemyVis.phase,
      riposteWindow: this.enemyRiposteTimer > 0,
      lockedOn: this.lockedOn,
      rawStickX: s.rawStickX ?? s.stickX,
      rawStickY: s.rawStickY ?? s.stickY,
      stickX: s.stickX,
      stickY: s.stickY,
      stickMagnitude: s.stickMagnitude,
      stickVelocity: s.stickVelocity,
      usingGamepad: s.usingGamepad,
      ltHeld: s.ltHeld,
      recognizedGesture: g.gesture,
      gestureConfidence: g.confidence,
      cumulativeAngleDeg: m.cumulativeAngleDeg,
      gestureDurationMs: m.durationMs,
      pathLength: m.pathLength,
      reversals: m.reversals,
      rotationDir: m.rotationDir,
      swordTarget: {
        x: this.playerSword.targetX,
        y: this.playerSword.targetY,
        z: this.playerSword.targetZ,
      },
      swordPosition: {
        x: ik.wristPos.x,
        y: ik.wristPos.y,
        z: ik.wristPos.z,
      },
      handWorldPos: runtime?.handWorldPos ?? fallbackHand,
      bladeTipWorldPos: runtime?.bladeTipWorldPos ?? fallbackTip,
      swordVelocity: this.playerMomentum.speed,
      angularVelocity: this.playerMomentum.angularSpeed,
      combatState: this.resolver.intent.state,
      guardMode: this.defense.activeMode,
      attackId: this.attackExecutor.activeAttack?.id ?? 'free_blade',
      attackPhase: this.attackExecutor.phase,
      attackName: this.attackExecutor.activeAttack?.name ?? 'Free Blade',
      attackProgress: this.attackExecutor.progress,
      redirectAuthority: this.attackExecutor.pose.redirectAuthority,
      intentPriority: this.resolver.intent.priority,
      animationState: runtime?.animationState ?? 'IDLE',
      activeClip: runtime?.activeClip ?? 'NONE',
      attackClipWeight: runtime?.attackClipWeight ?? 0,
      walkClipWeight: runtime?.walkClipWeight ?? 0,
      ikInfluence: runtime?.ikInfluence ?? 0,
      enemyAiState: this.enemyAiState,
      lastCollision: this.lastCollision,
      lastDefenseOutcome: this.lastDefenseOutcome,
      parriesLanded: this.parriesLanded,
      hitsLanded: this.hitsLanded,
      maxCombo: this.maxCombo,
      currentCombo: this.currentCombo,
      testedGestures: Array.from(this.testedGestures),
      banner: this.activeBanner,
      trail: this.trailBuffer.map((p) => ({ x: p.x, y: p.y, age: p.age })),
      thresholds: { ...this.recognizer.thresholds },
      swordSensitivity: this.playerSword.config.sensitivity,
      momentumMass: this.playerMomentum.config.mass,
      elapsedSec: this.elapsedSec,
    };
  }
}
