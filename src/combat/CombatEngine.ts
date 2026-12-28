import * as THREE from 'three';
import { AttackExecutor } from './AttackExecutor';
import { BladeMomentum } from './BladeMomentum';
import { CollisionSystem, Segment3D } from './CollisionSystem';
import { CombatIntentResolver } from './CombatIntentResolver';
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
} from './types';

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
  hitFlash: number;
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
  blockRecoilTimer: number;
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
  private aiDecisionTimer = 1.4;
  private aiActivePatternIdx = -1;
  private aiAttackElapsed = 0;
  private aiDidHitPlayer = false;
  private enemyRiposteTimer = 0;
  private playerFootstepTimer = 0;
  private lastSwingSoundAttackId = -1;
  private lastBannerId = 0;
  private activeBanner: CombatEventBanner | null = null;
  private simTimeMs = 0;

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
      blockRecoilTimer: 0,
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
      hitFlash: 0,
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
    this.playerVis.yaw = Math.PI;
    this.playerVis.hitFlash = 0;
    this.playerVis.guardFlash = 0;
    this.playerVis.staggerTimer = 0;
    this.playerVis.hitReactDirection = 0;
    this.playerVis.hitImpactLevel = 0;
    this.playerVis.blockRecoilTimer = 0;

    this.enemyVis.position.set(0, 0, -2.55);
    this.enemyVis.yaw = 0;
    this.enemyVis.hitFlash = 0;
    this.enemyVis.staggerTimer = 0;
    this.enemyVis.hitReactDirection = 0;
    this.enemyVis.hitImpactLevel = 0;
    this.enemyVis.phase = AttackPhase.IDLE;
    this.enemyVis.phaseProgress = 0;
    this.enemyVis.isSwinging = false;
    this.aiActivePatternIdx = -1;
    this.aiDecisionTimer = mode === 'training' ? 2.4 : Math.max(0.85, 1.6 - (round - 1) * 0.22);
    this.aiAttackElapsed = 0;
    this.enemyRiposteTimer = 0;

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

    // Visual flash decays even while paused/title
    this.playerVis.hitFlash = Math.max(0, this.playerVis.hitFlash - dt * 4.5);
    this.playerVis.guardFlash = Math.max(0, this.playerVis.guardFlash - dt * 3.8);
    this.enemyVis.hitFlash = Math.max(0, this.enemyVis.hitFlash - dt * 4.5);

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

    // Timers
    if (this.playerVis.staggerTimer > 0) {
      this.playerVis.staggerTimer = Math.max(0, this.playerVis.staggerTimer - dt);
      if (this.playerVis.staggerTimer === 0) this.playerVis.hitImpactLevel = 0;
    }
    if (this.playerVis.blockRecoilTimer > 0) {
      this.playerVis.blockRecoilTimer = Math.max(0, this.playerVis.blockRecoilTimer - dt);
    }
    if (this.enemyVis.staggerTimer > 0) {
      this.enemyVis.staggerTimer = Math.max(0, this.enemyVis.staggerTimer - dt);
      if (this.enemyVis.staggerTimer === 0) this.enemyVis.hitImpactLevel = 0;
    }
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

    // ─── PLAYER MOVEMENT & LOCK-ON ───────────────────────────────────────
    const toEnemyX = this.enemyVis.position.x - this.playerVis.position.x;
    const toEnemyZ = this.enemyVis.position.z - this.playerVis.position.z;
    const distToEnemy = Math.hypot(toEnemyX, toEnemyZ);
    const desiredYaw = Math.atan2(toEnemyX, toEnemyZ);

    if (this.lockedOn) {
      let yawDiff = desiredYaw - this.playerVis.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.playerVis.yaw += yawDiff * (1 - Math.exp(-10 * dt));
    }

    const fwdX = Math.sin(this.playerVis.yaw);
    const fwdZ = Math.cos(this.playerVis.yaw);
    const rightX = -Math.cos(this.playerVis.yaw);
    const rightZ = Math.sin(this.playerVis.yaw);

    const moveMult = this.playerVis.staggerTimer > 0 ? 0.06 : input.ltHeld ? 0.62 : 1.0;
    const baseSpeed = 4.2 * moveMult;
    let pVelX = (fwdX * input.moveY + rightX * input.moveX) * baseSpeed;
    let pVelZ = (fwdZ * input.moveY + rightZ * input.moveX) * baseSpeed;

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
        const rep = this.collision.testBlade(
          this.playerVis.bladeSegment,
          atk.hitboxRadius,
          this.enemyVis.position,
          0.44,
          this.enemyVis.bladeSegment,
          this.enemyVis.isSwinging,
        );

        if (rep.type === CollisionType.ENVIRONMENT) {
          this.lastCollision = CollisionType.ENVIRONMENT;
          this.playerMomentum.applyCollisionImpulse(rep.normal.x, rep.normal.y, rep.normal.z, this.playerMomentum.config.wallReboundStrength);
          this.callbacks.onWallImpact?.(rep.point);
          this.callbacks.onShake?.(0.12);
          this.attackExecutor.markEntityHit(hitKey);
        } else if (rep.type === CollisionType.ENEMY_WEAPON && this.enemyVis.isSwinging && this.enemyRiposteTimer <= 0) {
          this.lastCollision = CollisionType.ENEMY_WEAPON;
          this.playerMomentum.applyCollisionImpulse(rep.normal.x, rep.normal.y, rep.normal.z, 5.2);
          this.enemyMomentum.applyCollisionImpulse(-rep.normal.x, -rep.normal.y, -rep.normal.z, 5.2);
          this.enemyPosture = Math.min(this.enemyMaxPosture, this.enemyPosture + atk.postureDamage * 0.6);
          this.enemyVis.hitReactDirection = Math.atan2(fwdX, fwdZ) - this.enemyVis.yaw;
          this.enemyVis.hitImpactLevel = 1;
          this.showBanner('Blade Clash', 'Steel Deflected', 'gold', 700);
          this.callbacks.onClash?.(rep.point, false);
          this.callbacks.onHitstop?.(0.048);
          this.callbacks.onShake?.(0.22);
          this.attackExecutor.markEntityHit(hitKey);
        } else if (rep.type === CollisionType.ENEMY_BODY) {
          this.lastCollision = CollisionType.ENEMY_BODY;
          const isRiposte = atk.id === 'atk_riposte';
          const impactTier: 1 | 2 | 3 =
            atk.isHeavy || isRiposte || atk.baseDamage >= 26
              ? 3
              : atk.baseDamage >= 19
                ? 2
                : 1;
          const dmg = isRiposte ? atk.baseDamage : atk.baseDamage * (this.enemyVis.staggerTimer > 0 ? 1.25 : 1.0);
          this.enemyHp = Math.max(0, this.enemyHp - dmg);
          this.enemyPosture = Math.min(this.enemyMaxPosture, this.enemyPosture + atk.postureDamage);
          this.enemyVis.hitFlash = 1.0;

          // Technical-action hit reaction: light/medium/heavy impacts scale stun,
          // recoil distance, hit-stop, and interrupt enemy attacks cleanly.
          const enemyHitStun = impactTier === 3 ? 0.42 : impactTier === 2 ? 0.3 : 0.22;
          this.enemyVis.staggerTimer = Math.max(this.enemyVis.staggerTimer, enemyHitStun);
          this.enemyVis.hitReactDirection = Math.atan2(fwdX, fwdZ) - this.enemyVis.yaw;
          this.enemyVis.hitImpactLevel = impactTier;
          if (this.aiActivePatternIdx >= 0) {
            this.aiActivePatternIdx = -1;
            this.enemyVis.phase = AttackPhase.IDLE;
            this.enemyVis.isSwinging = false;
          }

          this.hitsLanded++;
          this.currentCombo++;
          if (this.currentCombo > this.maxCombo) this.maxCombo = this.currentCombo;
          this.score += Math.round(dmg * 10);

          this.playerMomentum.applyCollisionImpulse(-fwdX, 0.1, -fwdZ, impactTier === 3 ? 3.8 : impactTier === 2 ? 2.6 : 1.9);
          this.enemyMomentum.applyCollisionImpulse(fwdX, 0.15, fwdZ, impactTier === 3 ? 5.2 : impactTier === 2 ? 4.0 : 3.0);
          const bodyRecoil = impactTier === 3 ? 0.22 : impactTier === 2 ? 0.12 : 0.075;
          this.enemyVis.position.x += fwdX * bodyRecoil;
          this.enemyVis.position.z += fwdZ * bodyRecoil;
          this.collision.clampToArena(this.enemyVis.position, 1.0);

          this.callbacks.onHitImpact?.(rep.point, impactTier === 3, true);
          this.callbacks.onHitstop?.(impactTier === 3 ? 0.072 : impactTier === 2 ? 0.046 : 0.032);
          this.callbacks.onShake?.(impactTier === 3 ? 0.32 : impactTier === 2 ? 0.2 : 0.13);
          this.attackExecutor.markEntityHit(hitKey);

          // Check posture break
          if (this.enemyPosture >= this.enemyMaxPosture) {
            this.enemyPosture = 0;
            this.enemyVis.staggerTimer = 2.0;
            this.enemyVis.hitImpactLevel = 3;
            this.enemyRiposteTimer = 2.0;
            this.aiActivePatternIdx = -1;
            this.enemyVis.phase = AttackPhase.IDLE;
            this.enemyVis.isSwinging = false;
            this.showBanner('Guard Break', 'Press E for Riposte', 'lapis', 1300);
            this.callbacks.onGuardBreak?.(true);
            this.callbacks.onHitstop?.(0.085);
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

  private updateEnemyAI(dt: number, distToPlayer: number, nowMs: number): void {
    const e = this.enemyVis;
    const toPx = this.playerVis.position.x - e.position.x;
    const toPz = this.playerVis.position.z - e.position.z;
    const targetYaw = Math.atan2(toPx, toPz);
    let yd = targetYaw - e.yaw;
    while (yd > Math.PI) yd -= Math.PI * 2;
    while (yd < -Math.PI) yd += Math.PI * 2;
    e.yaw += yd * (1 - Math.exp(-6.5 * dt));

    const fwdX = Math.sin(e.yaw);
    const fwdZ = Math.cos(e.yaw);
    const rightX = -Math.cos(e.yaw);
    const rightZ = Math.sin(e.yaw);

    if (e.staggerTimer > 0) {
      e.phase = AttackPhase.IDLE;
      e.isSwinging = false;
      e.moveSpeed = 0;
      this.enemySword.setTargetFromAttack(0.65, 0.72, 0.25, -0.5, -0.5, 0.4);
      this.enemySword.update(dt, false, true);
      return;
    }

    // Active enemy attack sequence with clear directional windup telegraph!
    if (this.aiActivePatternIdx >= 0) {
      const pat = ENEMY_ATTACK_PATTERNS[this.aiActivePatternIdx];
      const speedMult = this.mode === 'training' ? 0.85 : 1 + (this.round - 1) * 0.12;
      this.aiAttackElapsed += dt * speedMult;
      const total = pat.windup + pat.active + pat.recovery;
      e.attackDir = pat.dir;
      e.phaseProgress = Math.min(1, this.aiAttackElapsed / total);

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

          if (ev.outcome === DefenseOutcome.PERFECT_PARRY) {
            this.parriesLanded++;
            this.score += 180;
            this.playerStamina = Math.max(0, this.playerStamina - ev.staminaCost);
            this.playerVis.guardFlash = 1.0;
            this.enemyPosture = Math.min(this.enemyMaxPosture, this.enemyPosture + ev.enemyPostureDamage);
            this.enemyMomentum.applyCollisionImpulse(-fwdX, 0.4, -fwdZ, ev.reboundStrength);
            this.enemyVis.staggerTimer = 1.85;
            this.enemyRiposteTimer = 1.85;
            this.aiActivePatternIdx = -1;
            e.isSwinging = false;
            this.showBanner('Perfect Parry', 'Riposte Open (Press E)', 'lapis', 1200);
            this.callbacks.onClash?.(contactPt, true);
            this.callbacks.onHitstop?.(0.075);
            this.callbacks.onShake?.(0.28);
            return;
          } else if (ev.outcome === DefenseOutcome.WEAPON_DEFLECTION) {
            this.playerStamina = Math.max(0, this.playerStamina - ev.staminaCost);
            this.playerVis.guardFlash = 0.8;
            this.enemyPosture = Math.min(this.enemyMaxPosture, this.enemyPosture + ev.enemyPostureDamage);
            this.enemyMomentum.applyCollisionImpulse(-fwdX, 0.25, -fwdZ, ev.reboundStrength);
            this.showBanner('Deflected', 'Clean Directional Guard', 'gold', 750);
            this.callbacks.onClash?.(contactPt, false);
            this.callbacks.onHitstop?.(0.045);
            this.callbacks.onShake?.(0.16);
          } else if (ev.outcome === DefenseOutcome.NORMAL_BLOCK) {
            this.playerStamina = Math.max(0, this.playerStamina - ev.staminaCost);
            this.playerPosture = Math.min(this.playerMaxPosture, this.playerPosture + ev.playerPostureCost);
            this.playerHp = Math.max(1, this.playerHp - pat.damage * ev.hpDamageMult);
            this.playerVis.guardFlash = 0.55;
            // Keep active guard stance up while triggering a braced physical block recoil
            this.playerVis.blockRecoilTimer = Math.max(this.playerVis.blockRecoilTimer, 0.18);
            this.playerVis.hitReactDirection = Math.atan2(fwdX, fwdZ) - this.playerVis.yaw;
            this.playerVis.position.x += fwdX * 0.06;
            this.playerVis.position.z += fwdZ * 0.06;
            this.collision.clampToArena(this.playerVis.position, 1.0);
            this.showBanner('Blocked', `${pat.dir} Guard Matched`, 'stone', 650);
            this.callbacks.onClash?.(contactPt, false);
            this.callbacks.onShake?.(0.14);
          } else if (ev.outcome === DefenseOutcome.GUARD_BREAK) {
            this.playerStamina = 0;
            this.playerPosture = 0;
            this.playerVis.staggerTimer = 0.78;
            this.playerVis.hitReactDirection = Math.atan2(fwdX, fwdZ) - this.playerVis.yaw;
            this.playerVis.hitImpactLevel = 3;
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
            this.playerVis.hitFlash = 1.0;
            this.showBanner('Guard Broken', 'Out of Stamina', 'crimson', 1000);
            this.callbacks.onGuardBreak?.(false);
            this.callbacks.onHitstop?.(0.085);
            this.callbacks.onHitImpact?.(contactPt, true, false);
            this.callbacks.onShake?.(0.32);
          } else {
            // HIT BYPASS (guard absent or wrong direction!)
            this.currentCombo = 0;
            const dmg = this.mode === 'training' ? pat.damage * 0.25 : pat.damage * ev.hpDamageMult;
            this.playerHp = Math.max(0, this.playerHp - dmg);
            this.playerPosture = Math.min(this.playerMaxPosture, this.playerPosture + ev.playerPostureCost);
            this.playerVis.hitFlash = 1.0;
            // Clean body hits interrupt free-blade control and active attacks with tiered stun.
            const impactTier: 1 | 2 | 3 = pat.damage >= 18 ? 3 : pat.damage >= 16 ? 2 : 1;
            const playerHitStun = impactTier === 3 ? 0.52 : impactTier === 2 ? 0.4 : 0.32;
            this.playerVis.staggerTimer = Math.max(this.playerVis.staggerTimer, playerHitStun);
            this.playerVis.hitReactDirection = Math.atan2(fwdX, fwdZ) - this.playerVis.yaw;
            this.playerVis.hitImpactLevel = impactTier;
            const bodyRecoil = impactTier === 3 ? 0.19 : impactTier === 2 ? 0.12 : 0.085;
            this.playerVis.position.x += fwdX * bodyRecoil;
            this.playerVis.position.z += fwdZ * bodyRecoil;
            this.collision.clampToArena(this.playerVis.position, 1.0);
            if (this.attackExecutor.phase !== AttackPhase.IDLE) {
              this.attackExecutor.cancel();
              this.playerVis.isSwinging = false;
            }
            if (this.defense.activeMode !== GuardMode.NONE) {
              this.showBanner('Guard Bypassed', `Need ${pat.dir} Guard`, 'crimson', 950);
            }
            this.callbacks.onHitImpact?.(contactPt, impactTier === 3, false);
            this.callbacks.onHitstop?.(impactTier === 3 ? 0.075 : impactTier === 2 ? 0.055 : 0.042);
            this.callbacks.onShake?.(impactTier === 3 ? 0.28 : 0.2);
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

    // Circling / closing footwork when idle
    const desiredRange = 2.08;
    let vx = 0;
    let vz = 0;
    const strafeDir = Math.sin(this.elapsedSec * 0.7) > 0 ? 1 : -1;
    if (distToPlayer > desiredRange + 0.35) {
      vx = fwdX * 2.1 + rightX * strafeDir * 0.65;
      vz = fwdZ * 2.1 + rightZ * strafeDir * 0.65;
    } else if (distToPlayer < desiredRange - 0.35) {
      vx = -fwdX * 1.4 + rightX * strafeDir * 0.9;
      vz = -fwdZ * 1.4 + rightZ * strafeDir * 0.9;
    } else {
      vx = rightX * strafeDir * 1.25;
      vz = rightZ * strafeDir * 1.25;
    }

    e.position.x += vx * dt;
    e.position.z += vz * dt;
    e.moveSpeed = Math.hypot(vx, vz);

    this.enemySword.setTargetFromFreeBlade(Math.sin(this.elapsedSec * 1.8) * 0.22, 0.18, 0);
    this.enemySword.update(dt, false, false);

    // Initiate attack in duel mode (in training mode, spar gently only when close and on slow cadence)
    this.aiDecisionTimer -= dt;
    if (this.aiDecisionTimer <= 0 && distToPlayer <= 2.95) {
      if (this.mode === 'duel') {
        this.aiActivePatternIdx = Math.floor(Math.random() * ENEMY_ATTACK_PATTERNS.length);
        this.aiAttackElapsed = 0;
        this.aiDidHitPlayer = false;
        e.attackDir = ENEMY_ATTACK_PATTERNS[this.aiActivePatternIdx].dir;
      } else {
        // Gentle sparring cadence in Training mode
        this.aiDecisionTimer = 3.2;
      }
    }
  }

  public buildDebugSnapshot(): DebugSnapshot {
    this.sampler.writeTrail(this.trailBuffer, this.simTimeMs, 700);
    const g = this.recognizer.result;
    const m = g.metrics;
    const s = this.sampler.state;
    const ik = this.playerSword.ikPose;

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
      swordVelocity: this.playerMomentum.speed,
      angularVelocity: this.playerMomentum.angularSpeed,
      combatState: this.resolver.intent.state,
      guardMode: this.defense.activeMode,
      attackPhase: this.attackExecutor.phase,
      attackName: this.attackExecutor.activeAttack?.name ?? 'Free Blade',
      attackProgress: this.attackExecutor.progress,
      redirectAuthority: this.attackExecutor.pose.redirectAuthority,
      intentPriority: this.resolver.intent.priority,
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
