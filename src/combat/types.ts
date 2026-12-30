export enum GestureType {
  NONE = 'NONE',
  FLICK_LEFT = 'FLICK_LEFT',
  FLICK_RIGHT = 'FLICK_RIGHT',
  FLICK_UP = 'FLICK_UP',
  FLICK_DOWN = 'FLICK_DOWN',
  DIAGONAL_UL = 'DIAGONAL_UL',
  DIAGONAL_UR = 'DIAGONAL_UR',
  DIAGONAL_DL = 'DIAGONAL_DL',
  DIAGONAL_DR = 'DIAGONAL_DR',
  HALF_CIRCLE_CW = 'HALF_CIRCLE_CW',
  HALF_CIRCLE_CCW = 'HALF_CIRCLE_CCW',
  FULL_CIRCLE_CW = 'FULL_CIRCLE_CW',
  FULL_CIRCLE_CCW = 'FULL_CIRCLE_CCW',
  DOUBLE_CIRCLE_CW = 'DOUBLE_CIRCLE_CW',
  DOUBLE_CIRCLE_CCW = 'DOUBLE_CIRCLE_CCW',
  REVERSE_CIRCLE = 'REVERSE_CIRCLE',
  SMALL_CIRCLE = 'SMALL_CIRCLE',
  STRAIGHT_THRUST = 'STRAIGHT_THRUST',
  PUSH_PULL = 'PUSH_PULL',
}

export enum CombatState {
  FREE_BLADE = 'FREE_BLADE',
  ATTACKING = 'ATTACKING',
  DEFENDING = 'DEFENDING',
  PARRY_RECOVERY = 'PARRY_RECOVERY',
  STAGGERED = 'STAGGERED',
  RIPOSTE = 'RIPOSTE',
}

export enum AttackPhase {
  IDLE = 'IDLE',
  PREPARATION = 'PREPARATION',
  WIND_UP = 'WIND_UP',
  EXECUTION = 'EXECUTION',
  ACTIVE_HIT = 'ACTIVE_HIT',
  IMPACT = 'IMPACT',
  FOLLOW_THROUGH = 'FOLLOW_THROUGH',
  RECOVERY = 'RECOVERY',
}

export enum GuardMode {
  NONE = 'NONE',
  HIGH = 'HIGH',
  LOW = 'LOW',
  LEFT = 'LEFT',
  RIGHT = 'RIGHT',
  FORWARD_PRESSURE = 'FORWARD_PRESSURE',
  RETREATING = 'RETREATING',
  CIRCULAR_DEFLECTION = 'CIRCULAR_DEFLECTION',
  ROTATIONAL_DEFLECTION = 'ROTATIONAL_DEFLECTION',
}

export enum CollisionType {
  NONE = 'NONE',
  ENEMY_BODY = 'ENEMY_BODY',
  ENEMY_WEAPON = 'ENEMY_WEAPON',
  ENVIRONMENT = 'ENVIRONMENT',
  MISS = 'MISS',
}

export enum HitRegion {
  HIGH = 'HIGH',
  MID = 'MID',
  LOW = 'LOW',
}

export enum DefenseOutcome {
  NONE = 'NONE',
  PERFECT_PARRY = 'PERFECT_PARRY',
  WEAPON_DEFLECTION = 'WEAPON_DEFLECTION',
  NORMAL_BLOCK = 'NORMAL_BLOCK',
  GUARD_BREAK = 'GUARD_BREAK',
  HIT_BYPASS = 'HIT_BYPASS',
}

export interface StickSample {
  x: number;
  y: number;
  magnitude: number;
  angle: number;
  angularDelta: number;
  velocity: number;
  vx: number;
  vy: number;
  timestampMs: number;
  valid: boolean;
}

export interface GestureMetrics {
  magnitude: number;
  angleDeg: number;
  cumulativeAngleDeg: number;
  absCumulativeAngleDeg: number;
  pathLength: number;
  durationMs: number;
  peakVelocity: number;
  meanRadius: number;
  reversals: number;
  rotationDir: 'CW' | 'CCW' | 'NONE';
  chordDistance: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export interface GestureRecognitionResult {
  gesture: GestureType;
  confidence: number;
  gestureId: number;
  timestampMs: number;
  metrics: GestureMetrics;
}

export interface GestureThresholds {
  deadzone: number;
  minSampleMove: number;
  minIntentConfidence: number;
  flickVelocity: number;
  flickMinMagnitude: number;
  flickMaxDurationMs: number;
  halfCircleAngleDeg: number;
  fullCircleAngleDeg: number;
  doubleCircleAngleDeg: number;
  smallCircleMaxRadius: number;
  smallCircleMinRadius: number;
  reverseCircleMinFirstDeg: number;
  reverseCircleMinReturnDeg: number;
  thrustMinVelocity: number;
  thrustMinDeltaY: number;
  thrustMaxLateralDrift: number;
  pushPullMinDurationMs: number;
  pushPullMaxDurationMs: number;
  gestureCooldownMs: number;
  historyWindowMs: number;
}

export interface SwordTargetConfig {
  sensitivity: number;
  maxReachX: number;
  maxReachYMin: number;
  maxReachYMax: number;
  baseZ: number;
  maxForwardZ: number;
  maxRetractZ: number;
  moveSpeed: number;
  acceleration: number;
  deceleration: number;
  damping: number;
  shoulderYawLimitDeg: number;
  shoulderPitchLimitDeg: number;
  elbowMinDeg: number;
  elbowMaxDeg: number;
  wristLimitDeg: number;
  torsoAssistFactor: number;
}

export interface MomentumConfig {
  mass: number;
  angularInertia: number;
  retention: number;
  recoveryDamping: number;
  hitReboundStrength: number;
  wallReboundStrength: number;
  followThroughCarry: number;
}

export interface AttackWaypoint {
  /** Normalized phase progress [0..1] */
  t: number;
  /** Local target offset relative to torso shoulder frame */
  x: number;
  y: number;
  z: number;
  /** Wrist roll/pitch/yaw orientation offsets (radians) */
  wristPitch: number;
  wristYaw: number;
  wristRoll: number;
}

export interface AttackDefinition {
  id: string;
  name: string;
  gesture: GestureType | 'SPECIAL' | 'RIPOSTE';
  direction: 'HIGH' | 'LOW' | 'LEFT' | 'RIGHT' | 'THRUST' | 'SPIN';
  baseDamage: number;
  postureDamage: number;
  staminaCost: number;
  duration: number;
  /** Phase ratios summing to 1.0 */
  phaseRatios: [number, number, number, number, number, number];
  /** Reach multiplier */
  reach: number;
  /** Hitbox capsule radius */
  hitboxRadius: number;
  /** Attack speed scalar */
  speed: number;
  /** Recovery duration multiplier */
  recoveryDuration: number;
  /** 0 = fully committed, 1 = freely interruptible */
  interruptibility: number;
  /** How much free-blade input still bends the arc during wind-up / execution */
  redirectAuthority: number;
  /** Heavy attacks resist instant reversal */
  isHeavy: boolean;
  /** Trail tint hex */
  trailColor: number;
  waypoints: AttackWaypoint[];
}

export interface CombatIntent {
  state: CombatState;
  priority: 1 | 2 | 3 | 4;
  guardMode: GuardMode;
  attackToTrigger: AttackDefinition | null;
  triggeredGestureId: number;
  deflectionGesture: GestureType;
  bufferedAttackName: string | null;
  freeBladeX: number;
  freeBladeY: number;
  freeBladeMag: number;
  freeBladeVel: number;
}

export interface RawInputState {
  // Left stick / WASD movement
  moveX: number;
  moveY: number;
  // Right stick / virtual blade control (raw pre-deadzone + normalized)
  rawStickX?: number;
  rawStickY?: number;
  stickX: number;
  stickY: number;
  stickMagnitude: number;
  stickAngle: number;
  stickVelocity: number;
  // Edge-triggered and held buttons
  ltHeld: boolean;
  ltJustPressed: boolean;
  specialJustPressed: boolean;
  specialHeld: boolean;
  lockOnJustPressed: boolean;
  dodgeJustPressed: boolean;
  usingGamepad: boolean;
  directBladeActive: boolean;
  timestampMs: number;
}

export interface Vec3State {
  x: number;
  y: number;
  z: number;
}

export interface CombatEventBanner {
  id: number;
  label: string;
  sublabel: string;
  tone: 'gold' | 'crimson' | 'lapis' | 'stone';
  expiresAtMs: number;
}

export interface DebugSnapshot {
  mode: 'title' | 'duel' | 'training';
  paused: boolean;
  outcome: 'none' | 'victory' | 'defeat';
  round: number;
  score: number;
  playerHp: number;
  playerMaxHp: number;
  playerPosture: number;
  playerMaxPosture: number;
  playerStamina: number;
  playerMaxStamina: number;
  enemyName: string;
  enemyHp: number;
  enemyMaxHp: number;
  enemyPosture: number;
  enemyMaxPosture: number;
  enemyAttackDir: string;
  enemyAttackPhase: AttackPhase;
  riposteWindow: boolean;
  lockedOn: boolean;
  // Detailed combat telemetry
  rawStickX: number;
  rawStickY: number;
  stickX: number;
  stickY: number;
  stickMagnitude: number;
  stickVelocity: number;
  usingGamepad: boolean;
  ltHeld: boolean;
  recognizedGesture: GestureType;
  gestureConfidence: number;
  cumulativeAngleDeg: number;
  gestureDurationMs: number;
  pathLength: number;
  reversals: number;
  rotationDir: 'CW' | 'CCW' | 'NONE';
  swordTarget: Vec3State;
  swordPosition: Vec3State;
  handWorldPos: Vec3State;
  bladeTipWorldPos: Vec3State;
  swordVelocity: number;
  angularVelocity: number;
  combatState: CombatState;
  guardMode: GuardMode;
  attackId: string;
  attackPhase: AttackPhase;
  attackName: string;
  attackProgress: number;
  redirectAuthority: number;
  intentPriority: number;
  animationState: string;
  activeClip: string;
  attackClipWeight: number;
  walkClipWeight: number;
  ikInfluence: number;
  enemyAiState: string;
  lastCollision: CollisionType;
  lastDefenseOutcome: DefenseOutcome;
  // Session stats
  parriesLanded: number;
  hitsLanded: number;
  maxCombo: number;
  currentCombo: number;
  testedGestures: GestureType[];
  banner: CombatEventBanner | null;
  trail: Array<{ x: number; y: number; age: number }>;
  // Thresholds snapshot for sliders
  thresholds: GestureThresholds;
  swordSensitivity: number;
  momentumMass: number;
  elapsedSec: number;
}

export interface TestCaseResult {
  name: string;
  passed: boolean;
  detail: string;
}

export const DEFAULT_GESTURE_THRESHOLDS: GestureThresholds = {
  deadzone: 0.14,
  minSampleMove: 0.015,
  minIntentConfidence: 0.62,
  flickVelocity: 3.1,
  flickMinMagnitude: 0.56,
  flickMaxDurationMs: 260,
  halfCircleAngleDeg: 155,
  fullCircleAngleDeg: 300,
  doubleCircleAngleDeg: 610,
  smallCircleMaxRadius: 0.64,
  smallCircleMinRadius: 0.24,
  reverseCircleMinFirstDeg: 150,
  reverseCircleMinReturnDeg: 115,
  thrustMinVelocity: 3.0,
  thrustMinDeltaY: 0.62,
  thrustMaxLateralDrift: 0.34,
  pushPullMinDurationMs: 110,
  pushPullMaxDurationMs: 560,
  gestureCooldownMs: 210,
  historyWindowMs: 1150,
};

export const DEFAULT_SWORD_CONFIG: SwordTargetConfig = {
  sensitivity: 1.0,
  maxReachX: 1.05,
  maxReachYMin: 0.48,
  maxReachYMax: 1.92,
  baseZ: 0.52,
  maxForwardZ: 1.15,
  maxRetractZ: 0.16,
  moveSpeed: 9.5,
  acceleration: 48,
  deceleration: 26,
  damping: 11.5,
  shoulderYawLimitDeg: 85,
  shoulderPitchLimitDeg: 95,
  elbowMinDeg: 14,
  elbowMaxDeg: 152,
  wristLimitDeg: 75,
  torsoAssistFactor: 0.42,
};

export const DEFAULT_MOMENTUM_CONFIG: MomentumConfig = {
  mass: 1.35,
  angularInertia: 1.25,
  retention: 0.84,
  recoveryDamping: 8.5,
  hitReboundStrength: 3.8,
  wallReboundStrength: 4.5,
  followThroughCarry: 0.38,
};

export const GESTURE_LABELS: Record<GestureType, string> = {
  [GestureType.NONE]: 'Free Blade',
  [GestureType.FLICK_LEFT]: 'Left Flick',
  [GestureType.FLICK_RIGHT]: 'Right Flick',
  [GestureType.FLICK_UP]: 'High Flick',
  [GestureType.FLICK_DOWN]: 'Low Flick',
  [GestureType.DIAGONAL_UL]: 'Upper-Left Cut',
  [GestureType.DIAGONAL_UR]: 'Upper-Right Cut',
  [GestureType.DIAGONAL_DL]: 'Lower-Left Cut',
  [GestureType.DIAGONAL_DR]: 'Lower-Right Cut',
  [GestureType.HALF_CIRCLE_CW]: 'Half Circle CW',
  [GestureType.HALF_CIRCLE_CCW]: 'Half Circle CCW',
  [GestureType.FULL_CIRCLE_CW]: 'Full Circle CW',
  [GestureType.FULL_CIRCLE_CCW]: 'Full Circle CCW',
  [GestureType.DOUBLE_CIRCLE_CW]: 'Double Circle CW',
  [GestureType.DOUBLE_CIRCLE_CCW]: 'Double Circle CCW',
  [GestureType.REVERSE_CIRCLE]: 'Reverse Circle',
  [GestureType.SMALL_CIRCLE]: 'Small Circle',
  [GestureType.STRAIGHT_THRUST]: 'Straight Thrust',
  [GestureType.PUSH_PULL]: 'Push & Pull',
};

export const ALL_TRAINABLE_GESTURES: GestureType[] = [
  GestureType.FLICK_LEFT,
  GestureType.FLICK_RIGHT,
  GestureType.FLICK_UP,
  GestureType.FLICK_DOWN,
  GestureType.DIAGONAL_UR,
  GestureType.DIAGONAL_UL,
  GestureType.DIAGONAL_DR,
  GestureType.DIAGONAL_DL,
  GestureType.HALF_CIRCLE_CW,
  GestureType.HALF_CIRCLE_CCW,
  GestureType.FULL_CIRCLE_CW,
  GestureType.FULL_CIRCLE_CCW,
  GestureType.DOUBLE_CIRCLE_CW,
  GestureType.DOUBLE_CIRCLE_CCW,
  GestureType.REVERSE_CIRCLE,
  GestureType.SMALL_CIRCLE,
  GestureType.STRAIGHT_THRUST,
  GestureType.PUSH_PULL,
];

// Full procedural attack catalog covering every required gesture + special + riposte
export const ATTACK_DEFINITIONS: Record<string, AttackDefinition> = {
  [GestureType.FLICK_LEFT]: {
    id: 'atk_flick_left',
    name: 'Left Crescent Slash',
    gesture: GestureType.FLICK_LEFT,
    direction: 'LEFT',
    baseDamage: 16,
    postureDamage: 18,
    staminaCost: 11,
    duration: 0.56,
    phaseRatios: [0.12, 0.2, 0.16, 0.18, 0.16, 0.18],
    reach: 1.0,
    hitboxRadius: 0.22,
    speed: 1.15,
    recoveryDuration: 0.2,
    interruptibility: 0.55,
    redirectAuthority: 0.65,
    isHeavy: false,
    trailColor: 0xf4cf78,
    waypoints: [
      { t: 0.0, x: 0.55, y: 1.24, z: 0.45, wristPitch: 0.1, wristYaw: -0.45, wristRoll: -0.9 },
      { t: 0.28, x: 0.92, y: 1.3, z: 0.26, wristPitch: 0.15, wristYaw: -0.8, wristRoll: -1.1 },
      { t: 0.52, x: 0.02, y: 1.24, z: 1.05, wristPitch: 0.0, wristYaw: 0.0, wristRoll: -1.25 },
      { t: 0.72, x: -0.88, y: 1.16, z: 0.68, wristPitch: -0.1, wristYaw: 0.75, wristRoll: -1.05 },
      { t: 1.0, x: -0.45, y: 1.15, z: 0.42, wristPitch: 0.0, wristYaw: 0.35, wristRoll: -0.6 },
    ],
  },
  [GestureType.FLICK_RIGHT]: {
    id: 'atk_flick_right',
    name: 'Right Viper Slash',
    gesture: GestureType.FLICK_RIGHT,
    direction: 'RIGHT',
    baseDamage: 16,
    postureDamage: 18,
    staminaCost: 11,
    duration: 0.56,
    phaseRatios: [0.12, 0.2, 0.16, 0.18, 0.16, 0.18],
    reach: 1.0,
    hitboxRadius: 0.22,
    speed: 1.15,
    recoveryDuration: 0.2,
    interruptibility: 0.55,
    redirectAuthority: 0.65,
    isHeavy: false,
    trailColor: 0xf4cf78,
    waypoints: [
      { t: 0.0, x: -0.35, y: 1.24, z: 0.48, wristPitch: 0.1, wristYaw: 0.45, wristRoll: 0.95 },
      { t: 0.28, x: -0.78, y: 1.28, z: 0.3, wristPitch: 0.15, wristYaw: 0.85, wristRoll: 1.15 },
      { t: 0.52, x: 0.12, y: 1.22, z: 1.05, wristPitch: 0.0, wristYaw: -0.08, wristRoll: 1.28 },
      { t: 0.72, x: 0.96, y: 1.16, z: 0.66, wristPitch: -0.08, wristYaw: -0.78, wristRoll: 1.05 },
      { t: 1.0, x: 0.52, y: 1.16, z: 0.45, wristPitch: 0.0, wristYaw: -0.32, wristRoll: 0.55 },
    ],
  },
  [GestureType.FLICK_UP]: {
    id: 'atk_flick_up',
    name: 'Rising Sun Uppercut',
    gesture: GestureType.FLICK_UP,
    direction: 'HIGH',
    baseDamage: 18,
    postureDamage: 22,
    staminaCost: 13,
    duration: 0.58,
    phaseRatios: [0.12, 0.22, 0.16, 0.18, 0.16, 0.16],
    reach: 1.02,
    hitboxRadius: 0.22,
    speed: 1.1,
    recoveryDuration: 0.2,
    interruptibility: 0.5,
    redirectAuthority: 0.6,
    isHeavy: false,
    trailColor: 0xf7db92,
    waypoints: [
      { t: 0.0, x: 0.32, y: 0.72, z: 0.46, wristPitch: -0.5, wristYaw: -0.1, wristRoll: 0.1 },
      { t: 0.28, x: 0.24, y: 0.54, z: 0.32, wristPitch: -0.75, wristYaw: -0.05, wristRoll: 0.1 },
      { t: 0.54, x: 0.14, y: 1.38, z: 1.08, wristPitch: 0.2, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.74, x: 0.08, y: 1.88, z: 0.66, wristPitch: 0.65, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 1.0, x: 0.25, y: 1.56, z: 0.48, wristPitch: 0.28, wristYaw: 0.0, wristRoll: 0.0 },
    ],
  },
  [GestureType.FLICK_DOWN]: {
    id: 'atk_flick_down',
    name: 'Vertical Hew',
    gesture: GestureType.FLICK_DOWN,
    direction: 'HIGH',
    baseDamage: 21,
    postureDamage: 25,
    staminaCost: 14,
    duration: 0.62,
    phaseRatios: [0.12, 0.24, 0.16, 0.18, 0.14, 0.16],
    reach: 1.05,
    hitboxRadius: 0.23,
    speed: 1.05,
    recoveryDuration: 0.22,
    interruptibility: 0.42,
    redirectAuthority: 0.48,
    isHeavy: false,
    trailColor: 0xf4cf78,
    waypoints: [
      { t: 0.0, x: 0.22, y: 1.55, z: 0.45, wristPitch: 0.55, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.3, x: 0.14, y: 1.88, z: 0.28, wristPitch: 0.85, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.56, x: 0.08, y: 1.18, z: 1.12, wristPitch: 0.05, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.76, x: 0.04, y: 0.64, z: 0.78, wristPitch: -0.65, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 1.0, x: 0.26, y: 0.96, z: 0.48, wristPitch: -0.1, wristYaw: 0.0, wristRoll: 0.0 },
    ],
  },
  [GestureType.DIAGONAL_UR]: {
    id: 'atk_diag_ur',
    name: 'Lower-Left to Upper-Right',
    gesture: GestureType.DIAGONAL_UR,
    direction: 'RIGHT',
    baseDamage: 19,
    postureDamage: 20,
    staminaCost: 13,
    duration: 0.58,
    phaseRatios: [0.12, 0.22, 0.16, 0.18, 0.16, 0.16],
    reach: 1.02,
    hitboxRadius: 0.22,
    speed: 1.1,
    recoveryDuration: 0.2,
    interruptibility: 0.5,
    redirectAuthority: 0.58,
    isHeavy: false,
    trailColor: 0xf4cf78,
    waypoints: [
      { t: 0.0, x: -0.58, y: 0.72, z: 0.42, wristPitch: -0.35, wristYaw: 0.45, wristRoll: 0.72 },
      { t: 0.28, x: -0.78, y: 0.6, z: 0.28, wristPitch: -0.45, wristYaw: 0.6, wristRoll: 0.85 },
      { t: 0.54, x: 0.12, y: 1.24, z: 1.08, wristPitch: 0.05, wristYaw: -0.1, wristRoll: 0.78 },
      { t: 0.74, x: 0.88, y: 1.78, z: 0.62, wristPitch: 0.42, wristYaw: -0.65, wristRoll: 0.65 },
      { t: 1.0, x: 0.46, y: 1.38, z: 0.44, wristPitch: 0.15, wristYaw: -0.25, wristRoll: 0.35 },
    ],
  },
  [GestureType.DIAGONAL_UL]: {
    id: 'atk_diag_ul',
    name: 'Lower-Right to Upper-Left',
    gesture: GestureType.DIAGONAL_UL,
    direction: 'LEFT',
    baseDamage: 19,
    postureDamage: 20,
    staminaCost: 13,
    duration: 0.58,
    phaseRatios: [0.12, 0.22, 0.16, 0.18, 0.16, 0.16],
    reach: 1.02,
    hitboxRadius: 0.22,
    speed: 1.1,
    recoveryDuration: 0.2,
    interruptibility: 0.5,
    redirectAuthority: 0.58,
    isHeavy: false,
    trailColor: 0xf4cf78,
    waypoints: [
      { t: 0.0, x: 0.72, y: 0.72, z: 0.42, wristPitch: -0.35, wristYaw: -0.48, wristRoll: -0.75 },
      { t: 0.28, x: 0.88, y: 0.58, z: 0.28, wristPitch: -0.45, wristYaw: -0.65, wristRoll: -0.88 },
      { t: 0.54, x: 0.02, y: 1.24, z: 1.08, wristPitch: 0.05, wristYaw: 0.08, wristRoll: -0.8 },
      { t: 0.74, x: -0.78, y: 1.78, z: 0.62, wristPitch: 0.42, wristYaw: 0.65, wristRoll: -0.68 },
      { t: 1.0, x: -0.38, y: 1.38, z: 0.44, wristPitch: 0.15, wristYaw: 0.25, wristRoll: -0.35 },
    ],
  },
  [GestureType.DIAGONAL_DR]: {
    id: 'atk_diag_dr',
    name: 'Upper-Left Descending Cut',
    gesture: GestureType.DIAGONAL_DR,
    direction: 'LOW',
    baseDamage: 20,
    postureDamage: 22,
    staminaCost: 13,
    duration: 0.58,
    phaseRatios: [0.12, 0.22, 0.16, 0.18, 0.16, 0.16],
    reach: 1.03,
    hitboxRadius: 0.22,
    speed: 1.1,
    recoveryDuration: 0.2,
    interruptibility: 0.48,
    redirectAuthority: 0.56,
    isHeavy: false,
    trailColor: 0xf4cf78,
    waypoints: [
      { t: 0.0, x: -0.55, y: 1.66, z: 0.42, wristPitch: 0.42, wristYaw: 0.45, wristRoll: 0.7 },
      { t: 0.28, x: -0.72, y: 1.82, z: 0.28, wristPitch: 0.55, wristYaw: 0.6, wristRoll: 0.85 },
      { t: 0.54, x: 0.14, y: 1.14, z: 1.08, wristPitch: -0.08, wristYaw: -0.1, wristRoll: 0.78 },
      { t: 0.74, x: 0.88, y: 0.64, z: 0.65, wristPitch: -0.45, wristYaw: -0.65, wristRoll: 0.62 },
      { t: 1.0, x: 0.48, y: 0.96, z: 0.45, wristPitch: -0.12, wristYaw: -0.22, wristRoll: 0.3 },
    ],
  },
  [GestureType.DIAGONAL_DL]: {
    id: 'atk_diag_dl',
    name: 'Upper-Right Descending Cut',
    gesture: GestureType.DIAGONAL_DL,
    direction: 'LOW',
    baseDamage: 20,
    postureDamage: 22,
    staminaCost: 13,
    duration: 0.58,
    phaseRatios: [0.12, 0.22, 0.16, 0.18, 0.16, 0.16],
    reach: 1.03,
    hitboxRadius: 0.22,
    speed: 1.1,
    recoveryDuration: 0.2,
    interruptibility: 0.48,
    redirectAuthority: 0.56,
    isHeavy: false,
    trailColor: 0xf4cf78,
    waypoints: [
      { t: 0.0, x: 0.7, y: 1.66, z: 0.42, wristPitch: 0.42, wristYaw: -0.45, wristRoll: -0.7 },
      { t: 0.28, x: 0.88, y: 1.82, z: 0.28, wristPitch: 0.55, wristYaw: -0.62, wristRoll: -0.85 },
      { t: 0.54, x: 0.0, y: 1.14, z: 1.08, wristPitch: -0.08, wristYaw: 0.1, wristRoll: -0.78 },
      { t: 0.74, x: -0.78, y: 0.64, z: 0.65, wristPitch: -0.45, wristYaw: 0.65, wristRoll: -0.62 },
      { t: 1.0, x: -0.35, y: 0.96, z: 0.45, wristPitch: -0.12, wristYaw: 0.22, wristRoll: -0.3 },
    ],
  },
  [GestureType.HALF_CIRCLE_CW]: {
    id: 'atk_half_cw',
    name: 'Half-Circle Crescent CW',
    gesture: GestureType.HALF_CIRCLE_CW,
    direction: 'RIGHT',
    baseDamage: 26,
    postureDamage: 30,
    staminaCost: 18,
    duration: 0.76,
    phaseRatios: [0.1, 0.22, 0.18, 0.2, 0.16, 0.14],
    reach: 1.12,
    hitboxRadius: 0.26,
    speed: 1.0,
    recoveryDuration: 0.24,
    interruptibility: 0.35,
    redirectAuthority: 0.35,
    isHeavy: true,
    trailColor: 0xf4a948,
    waypoints: [
      { t: 0.0, x: -0.78, y: 1.12, z: 0.32, wristPitch: 0.1, wristYaw: 0.7, wristRoll: 1.0 },
      { t: 0.2, x: -0.5, y: 1.72, z: 0.38, wristPitch: 0.4, wristYaw: 0.45, wristRoll: 0.5 },
      { t: 0.42, x: 0.12, y: 1.82, z: 0.85, wristPitch: 0.32, wristYaw: -0.1, wristRoll: 0.0 },
      { t: 0.62, x: 0.98, y: 1.2, z: 1.04, wristPitch: 0.0, wristYaw: -0.82, wristRoll: 1.1 },
      { t: 0.8, x: 0.84, y: 0.78, z: 0.52, wristPitch: -0.35, wristYaw: -0.68, wristRoll: 0.85 },
      { t: 1.0, x: 0.38, y: 1.12, z: 0.48, wristPitch: 0.0, wristYaw: -0.2, wristRoll: 0.25 },
    ],
  },
  [GestureType.HALF_CIRCLE_CCW]: {
    id: 'atk_half_ccw',
    name: 'Half-Circle Crescent CCW',
    gesture: GestureType.HALF_CIRCLE_CCW,
    direction: 'LEFT',
    baseDamage: 26,
    postureDamage: 30,
    staminaCost: 18,
    duration: 0.76,
    phaseRatios: [0.1, 0.22, 0.18, 0.2, 0.16, 0.14],
    reach: 1.12,
    hitboxRadius: 0.26,
    speed: 1.0,
    recoveryDuration: 0.24,
    interruptibility: 0.35,
    redirectAuthority: 0.35,
    isHeavy: true,
    trailColor: 0xf4a948,
    waypoints: [
      { t: 0.0, x: 0.9, y: 1.12, z: 0.32, wristPitch: 0.1, wristYaw: -0.7, wristRoll: -1.0 },
      { t: 0.2, x: 0.6, y: 1.72, z: 0.38, wristPitch: 0.4, wristYaw: -0.45, wristRoll: -0.5 },
      { t: 0.42, x: -0.02, y: 1.82, z: 0.85, wristPitch: 0.32, wristYaw: 0.1, wristRoll: 0.0 },
      { t: 0.62, x: -0.88, y: 1.2, z: 1.04, wristPitch: 0.0, wristYaw: 0.82, wristRoll: -1.1 },
      { t: 0.8, x: -0.7, y: 0.78, z: 0.52, wristPitch: -0.35, wristYaw: 0.68, wristRoll: -0.85 },
      { t: 1.0, x: -0.28, y: 1.12, z: 0.48, wristPitch: 0.0, wristYaw: 0.2, wristRoll: -0.25 },
    ],
  },
  [GestureType.FULL_CIRCLE_CW]: {
    id: 'atk_full_cw',
    name: 'Solar Wheel Spin CW',
    gesture: GestureType.FULL_CIRCLE_CW,
    direction: 'SPIN',
    baseDamage: 34,
    postureDamage: 38,
    staminaCost: 24,
    duration: 0.88,
    phaseRatios: [0.08, 0.18, 0.22, 0.24, 0.14, 0.14],
    reach: 1.18,
    hitboxRadius: 0.3,
    speed: 1.1,
    recoveryDuration: 0.28,
    interruptibility: 0.22,
    redirectAuthority: 0.2,
    isHeavy: true,
    trailColor: 0xff9238,
    waypoints: [
      { t: 0.0, x: 0.5, y: 1.2, z: 0.38, wristPitch: 0.0, wristYaw: -0.4, wristRoll: 0.6 },
      { t: 0.18, x: 0.92, y: 0.92, z: 0.32, wristPitch: -0.25, wristYaw: -0.75, wristRoll: 1.05 },
      { t: 0.36, x: 0.0, y: 0.76, z: 0.95, wristPitch: -0.35, wristYaw: 0.0, wristRoll: 1.25 },
      { t: 0.52, x: -0.86, y: 1.32, z: 0.88, wristPitch: 0.18, wristYaw: 0.78, wristRoll: 1.15 },
      { t: 0.7, x: 0.12, y: 1.76, z: 1.12, wristPitch: 0.32, wristYaw: -0.1, wristRoll: 0.65 },
      { t: 0.85, x: 0.96, y: 1.12, z: 0.68, wristPitch: -0.05, wristYaw: -0.8, wristRoll: 1.0 },
      { t: 1.0, x: 0.4, y: 1.18, z: 0.48, wristPitch: 0.0, wristYaw: -0.2, wristRoll: 0.2 },
    ],
  },
  [GestureType.FULL_CIRCLE_CCW]: {
    id: 'atk_full_ccw',
    name: 'Solar Wheel Spin CCW',
    gesture: GestureType.FULL_CIRCLE_CCW,
    direction: 'SPIN',
    baseDamage: 34,
    postureDamage: 38,
    staminaCost: 24,
    duration: 0.88,
    phaseRatios: [0.08, 0.18, 0.22, 0.24, 0.14, 0.14],
    reach: 1.18,
    hitboxRadius: 0.3,
    speed: 1.1,
    recoveryDuration: 0.28,
    interruptibility: 0.22,
    redirectAuthority: 0.2,
    isHeavy: true,
    trailColor: 0xff9238,
    waypoints: [
      { t: 0.0, x: -0.38, y: 1.2, z: 0.38, wristPitch: 0.0, wristYaw: 0.4, wristRoll: -0.6 },
      { t: 0.18, x: -0.82, y: 0.92, z: 0.32, wristPitch: -0.25, wristYaw: 0.75, wristRoll: -1.05 },
      { t: 0.36, x: 0.12, y: 0.76, z: 0.95, wristPitch: -0.35, wristYaw: 0.0, wristRoll: -1.25 },
      { t: 0.52, x: 0.96, y: 1.32, z: 0.88, wristPitch: 0.18, wristYaw: -0.78, wristRoll: -1.15 },
      { t: 0.7, x: 0.04, y: 1.76, z: 1.12, wristPitch: 0.32, wristYaw: 0.1, wristRoll: -0.65 },
      { t: 0.85, x: -0.86, y: 1.12, z: 0.68, wristPitch: -0.05, wristYaw: 0.8, wristRoll: -1.0 },
      { t: 1.0, x: -0.3, y: 1.18, z: 0.48, wristPitch: 0.0, wristYaw: 0.2, wristRoll: -0.2 },
    ],
  },
  [GestureType.DOUBLE_CIRCLE_CW]: {
    id: 'atk_double_cw',
    name: 'Persepolis Tempest CW',
    gesture: GestureType.DOUBLE_CIRCLE_CW,
    direction: 'SPIN',
    baseDamage: 46,
    postureDamage: 52,
    staminaCost: 30,
    duration: 1.15,
    phaseRatios: [0.06, 0.14, 0.26, 0.28, 0.14, 0.12],
    reach: 1.24,
    hitboxRadius: 0.34,
    speed: 1.25,
    recoveryDuration: 0.32,
    interruptibility: 0.12,
    redirectAuthority: 0.12,
    isHeavy: true,
    trailColor: 0xff5a2e,
    waypoints: [
      { t: 0.0, x: 0.6, y: 1.2, z: 0.3, wristPitch: 0.1, wristYaw: -0.5, wristRoll: 1.0 },
      { t: 0.16, x: 0.0, y: 1.78, z: 0.9, wristPitch: 0.35, wristYaw: 0.0, wristRoll: 0.6 },
      { t: 0.32, x: -0.92, y: 1.15, z: 0.95, wristPitch: 0.0, wristYaw: 0.85, wristRoll: 1.25 },
      { t: 0.48, x: 0.15, y: 0.68, z: 1.08, wristPitch: -0.3, wristYaw: -0.1, wristRoll: 1.2 },
      { t: 0.64, x: 1.0, y: 1.48, z: 1.1, wristPitch: 0.22, wristYaw: -0.85, wristRoll: 0.95 },
      { t: 0.8, x: -0.68, y: 1.42, z: 1.12, wristPitch: 0.15, wristYaw: 0.68, wristRoll: 1.25 },
      { t: 0.9, x: 0.86, y: 0.98, z: 0.72, wristPitch: -0.15, wristYaw: -0.7, wristRoll: 0.9 },
      { t: 1.0, x: 0.38, y: 1.18, z: 0.48, wristPitch: 0.0, wristYaw: -0.15, wristRoll: 0.2 },
    ],
  },
  [GestureType.DOUBLE_CIRCLE_CCW]: {
    id: 'atk_double_ccw',
    name: 'Persepolis Tempest CCW',
    gesture: GestureType.DOUBLE_CIRCLE_CCW,
    direction: 'SPIN',
    baseDamage: 46,
    postureDamage: 52,
    staminaCost: 30,
    duration: 1.15,
    phaseRatios: [0.06, 0.14, 0.26, 0.28, 0.14, 0.12],
    reach: 1.24,
    hitboxRadius: 0.34,
    speed: 1.25,
    recoveryDuration: 0.32,
    interruptibility: 0.12,
    redirectAuthority: 0.12,
    isHeavy: true,
    trailColor: 0xff5a2e,
    waypoints: [
      { t: 0.0, x: -0.5, y: 1.2, z: 0.3, wristPitch: 0.1, wristYaw: 0.5, wristRoll: -1.0 },
      { t: 0.16, x: 0.1, y: 1.78, z: 0.9, wristPitch: 0.35, wristYaw: 0.0, wristRoll: -0.6 },
      { t: 0.32, x: 0.98, y: 1.15, z: 0.95, wristPitch: 0.0, wristYaw: -0.85, wristRoll: -1.25 },
      { t: 0.48, x: -0.05, y: 0.68, z: 1.08, wristPitch: -0.3, wristYaw: 0.1, wristRoll: -1.2 },
      { t: 0.64, x: -0.92, y: 1.48, z: 1.1, wristPitch: 0.22, wristYaw: 0.85, wristRoll: -0.95 },
      { t: 0.8, x: 0.78, y: 1.42, z: 1.12, wristPitch: 0.15, wristYaw: -0.68, wristRoll: -1.25 },
      { t: 0.9, x: -0.78, y: 0.98, z: 0.72, wristPitch: -0.15, wristYaw: 0.7, wristRoll: -0.9 },
      { t: 1.0, x: -0.28, y: 1.18, z: 0.48, wristPitch: 0.0, wristYaw: 0.15, wristRoll: -0.2 },
    ],
  },
  [GestureType.REVERSE_CIRCLE]: {
    id: 'atk_reverse_circle',
    name: 'Feint Reverse Sweep',
    gesture: GestureType.REVERSE_CIRCLE,
    direction: 'LEFT',
    baseDamage: 29,
    postureDamage: 34,
    staminaCost: 19,
    duration: 0.8,
    phaseRatios: [0.1, 0.24, 0.16, 0.2, 0.16, 0.14],
    reach: 1.1,
    hitboxRadius: 0.26,
    speed: 1.1,
    recoveryDuration: 0.22,
    interruptibility: 0.38,
    redirectAuthority: 0.4,
    isHeavy: true,
    trailColor: 0x5ab2df,
    waypoints: [
      { t: 0.0, x: 0.65, y: 1.32, z: 0.42, wristPitch: 0.2, wristYaw: -0.5, wristRoll: 0.6 },
      { t: 0.24, x: 0.88, y: 1.72, z: 0.34, wristPitch: 0.45, wristYaw: -0.65, wristRoll: 0.95 },
      { t: 0.44, x: 0.12, y: 0.82, z: 0.32, wristPitch: -0.4, wristYaw: 0.0, wristRoll: -0.85 },
      { t: 0.68, x: -0.88, y: 1.28, z: 1.08, wristPitch: 0.1, wristYaw: 0.82, wristRoll: -1.15 },
      { t: 0.86, x: 0.32, y: 1.34, z: 0.92, wristPitch: 0.12, wristYaw: -0.22, wristRoll: 0.9 },
      { t: 1.0, x: 0.36, y: 1.16, z: 0.46, wristPitch: 0.0, wristYaw: -0.15, wristRoll: 0.2 },
    ],
  },
  [GestureType.SMALL_CIRCLE]: {
    id: 'atk_small_circle',
    name: 'Flourish Bind Thrust',
    gesture: GestureType.SMALL_CIRCLE,
    direction: 'THRUST',
    baseDamage: 20,
    postureDamage: 26,
    staminaCost: 12,
    duration: 0.56,
    phaseRatios: [0.14, 0.22, 0.16, 0.2, 0.14, 0.14],
    reach: 1.1,
    hitboxRadius: 0.2,
    speed: 1.2,
    recoveryDuration: 0.18,
    interruptibility: 0.62,
    redirectAuthority: 0.7,
    isHeavy: false,
    trailColor: 0x6ec3e8,
    waypoints: [
      { t: 0.0, x: 0.34, y: 1.18, z: 0.48, wristPitch: 0.0, wristYaw: 0.0, wristRoll: 0.4 },
      { t: 0.22, x: 0.48, y: 1.38, z: 0.4, wristPitch: 0.22, wristYaw: -0.18, wristRoll: 0.8 },
      { t: 0.38, x: 0.18, y: 1.12, z: 0.36, wristPitch: -0.15, wristYaw: 0.15, wristRoll: -0.6 },
      { t: 0.62, x: 0.08, y: 1.22, z: 1.18, wristPitch: -0.82, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 1.0, x: 0.28, y: 1.18, z: 0.5, wristPitch: -0.1, wristYaw: 0.0, wristRoll: 0.0 },
    ],
  },
  [GestureType.STRAIGHT_THRUST]: {
    id: 'atk_thrust',
    name: 'Akinakes Lunge Thrust',
    gesture: GestureType.STRAIGHT_THRUST,
    direction: 'THRUST',
    baseDamage: 24,
    postureDamage: 28,
    staminaCost: 15,
    duration: 0.58,
    phaseRatios: [0.1, 0.2, 0.18, 0.2, 0.16, 0.16],
    reach: 1.22,
    hitboxRadius: 0.2,
    speed: 1.25,
    recoveryDuration: 0.22,
    interruptibility: 0.45,
    redirectAuthority: 0.45,
    isHeavy: false,
    trailColor: 0xffe4a0,
    waypoints: [
      { t: 0.0, x: 0.28, y: 1.18, z: 0.44, wristPitch: -0.35, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.28, x: 0.32, y: 1.14, z: 0.16, wristPitch: -0.78, wristYaw: -0.05, wristRoll: 0.05 },
      { t: 0.56, x: 0.04, y: 1.2, z: 1.26, wristPitch: -1.18, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.78, x: 0.04, y: 1.2, z: 1.12, wristPitch: -1.1, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 1.0, x: 0.3, y: 1.16, z: 0.5, wristPitch: -0.2, wristYaw: 0.0, wristRoll: 0.0 },
    ],
  },
  [GestureType.PUSH_PULL]: {
    id: 'atk_push_pull',
    name: 'Thrust & Draw Cut',
    gesture: GestureType.PUSH_PULL,
    direction: 'THRUST',
    baseDamage: 28,
    postureDamage: 32,
    staminaCost: 19,
    duration: 0.74,
    phaseRatios: [0.08, 0.16, 0.18, 0.24, 0.18, 0.16],
    reach: 1.18,
    hitboxRadius: 0.24,
    speed: 1.15,
    recoveryDuration: 0.24,
    interruptibility: 0.35,
    redirectAuthority: 0.38,
    isHeavy: true,
    trailColor: 0xf4b252,
    waypoints: [
      { t: 0.0, x: 0.28, y: 1.16, z: 0.24, wristPitch: -0.7, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.3, x: 0.04, y: 1.2, z: 1.24, wristPitch: -1.18, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.55, x: 0.42, y: 1.18, z: 0.92, wristPitch: -0.35, wristYaw: -0.45, wristRoll: 0.95 },
      { t: 0.78, x: 0.88, y: 1.1, z: 0.24, wristPitch: -0.1, wristYaw: -0.75, wristRoll: 1.1 },
      { t: 1.0, x: 0.38, y: 1.14, z: 0.48, wristPitch: 0.0, wristYaw: -0.2, wristRoll: 0.3 },
    ],
  },
  SPECIAL: {
    id: 'atk_special_cleave',
    name: 'Royal Lion Overhead',
    gesture: 'SPECIAL',
    direction: 'HIGH',
    baseDamage: 40,
    postureDamage: 48,
    staminaCost: 26,
    duration: 0.92,
    phaseRatios: [0.1, 0.28, 0.14, 0.18, 0.16, 0.14],
    reach: 1.22,
    hitboxRadius: 0.3,
    speed: 0.95,
    recoveryDuration: 0.3,
    interruptibility: 0.15,
    redirectAuthority: 0.18,
    isHeavy: true,
    trailColor: 0xff6b2e,
    waypoints: [
      { t: 0.0, x: 0.22, y: 1.56, z: 0.4, wristPitch: 0.65, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.34, x: 0.1, y: 1.98, z: 0.12, wristPitch: 1.15, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.56, x: 0.04, y: 1.18, z: 1.22, wristPitch: -0.15, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.76, x: 0.02, y: 0.52, z: 0.92, wristPitch: -0.82, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 1.0, x: 0.3, y: 1.12, z: 0.48, wristPitch: -0.1, wristYaw: 0.0, wristRoll: 0.0 },
    ],
  },
  RIPOSTE: {
    id: 'atk_riposte',
    name: 'Immortal Riposte',
    gesture: 'RIPOSTE',
    direction: 'THRUST',
    baseDamage: 52,
    postureDamage: 60,
    staminaCost: 14,
    duration: 0.68,
    phaseRatios: [0.08, 0.16, 0.16, 0.26, 0.18, 0.16],
    reach: 1.28,
    hitboxRadius: 0.26,
    speed: 1.35,
    recoveryDuration: 0.2,
    interruptibility: 0.15,
    redirectAuthority: 0.15,
    isHeavy: true,
    trailColor: 0x58d0ff,
    waypoints: [
      { t: 0.0, x: 0.22, y: 1.18, z: 0.2, wristPitch: -0.8, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.24, x: 0.18, y: 1.22, z: 0.1, wristPitch: -1.1, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.48, x: 0.0, y: 1.24, z: 1.32, wristPitch: -1.24, wristYaw: 0.0, wristRoll: 0.0 },
      { t: 0.76, x: 0.85, y: 1.28, z: 0.84, wristPitch: 0.0, wristYaw: -0.75, wristRoll: 1.15 },
      { t: 1.0, x: 0.35, y: 1.18, z: 0.48, wristPitch: 0.0, wristYaw: 0.0, wristRoll: 0.2 },
    ],
  },
};
