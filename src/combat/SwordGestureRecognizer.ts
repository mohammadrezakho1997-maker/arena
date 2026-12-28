import { InputSampler, wrapAngleDelta } from './InputSampler';
import {
  DEFAULT_GESTURE_THRESHOLDS,
  GestureMetrics,
  GestureRecognitionResult,
  GestureThresholds,
  GestureType,
} from './types';

const RAD_TO_DEG = 180 / Math.PI;

/**
 * Stage 3: SwordGestureRecognizer
 * Analyzes the fixed-size circular sample buffer without per-frame heap allocations.
 * Uses cumulative unwrapped angular displacement, path length, velocity, radial variance,
 * duration, and direction reversals to classify all 9 gesture families reliably.
 */
export class SwordGestureRecognizer {
  public thresholds: GestureThresholds;

  private lastGestureId = 0;
  private lastEmissionMs = -9999;
  private lastEmittedGesture: GestureType = GestureType.NONE;
  private activeSegmentStartMs = 0;
  private wasNeutral = true;

  // Pre-allocated result object (zero GC pressure)
  public readonly result: GestureRecognitionResult;

  constructor(thresholds?: Partial<GestureThresholds>) {
    this.thresholds = { ...DEFAULT_GESTURE_THRESHOLDS, ...thresholds };
    this.result = {
      gesture: GestureType.NONE,
      confidence: 0,
      gestureId: 0,
      timestampMs: 0,
      metrics: {
        magnitude: 0,
        angleDeg: 0,
        cumulativeAngleDeg: 0,
        absCumulativeAngleDeg: 0,
        pathLength: 0,
        durationMs: 0,
        peakVelocity: 0,
        meanRadius: 0,
        reversals: 0,
        rotationDir: 'NONE',
        chordDistance: 0,
        startX: 0,
        startY: 0,
        endX: 0,
        endY: 0,
      },
    };
  }

  public updateThresholds(partial: Partial<GestureThresholds>): void {
    Object.assign(this.thresholds, partial);
  }

  public reset(): void {
    this.lastEmissionMs = -9999;
    this.lastEmittedGesture = GestureType.NONE;
    this.activeSegmentStartMs = 0;
    this.wasNeutral = true;
    this.result.gesture = GestureType.NONE;
    this.result.confidence = 0;
    this.result.metrics.cumulativeAngleDeg = 0;
    this.result.metrics.absCumulativeAngleDeg = 0;
    this.result.metrics.pathLength = 0;
    this.result.metrics.durationMs = 0;
    this.result.metrics.peakVelocity = 0;
    this.result.metrics.reversals = 0;
    this.result.metrics.rotationDir = 'NONE';
  }

  private emit(gesture: GestureType, confidence: number, nowMs: number): GestureRecognitionResult {
    this.lastGestureId++;
    this.lastEmissionMs = nowMs;
    this.lastEmittedGesture = gesture;
    this.result.gesture = gesture;
    this.result.confidence = Math.max(0, Math.min(1, confidence));
    this.result.gestureId = this.lastGestureId;
    this.result.timestampMs = nowMs;
    return this.result;
  }

  public analyze(sampler: InputSampler, nowMs: number): GestureRecognitionResult {
    const t = this.thresholds;
    const newest = sampler.getSampleByAge(0);
    const m: GestureMetrics = this.result.metrics;

    if (!newest) {
      this.result.gesture = GestureType.NONE;
      this.result.confidence = 0;
      return this.result;
    }

    m.magnitude = newest.magnitude;
    m.angleDeg = newest.angle * RAD_TO_DEG;

    const count = sampler.getCount();
    const minWindowTime = Math.max(nowMs - t.historyWindowMs, this.activeSegmentStartMs);

    // Find oldest sample inside the active analysis window
    let oldestAge = 0;
    let activeSamples = 0;
    let peakVel = 0;
    let sumRadius = 0;
    let pathLen = 0;

    // For angular accumulation & reversal tracking
    let cumAngle = 0;
    let absCumAngle = 0;
    let maxPositiveRun = 0;
    let maxNegativeRun = 0;
    let curPosRun = 0;
    let curNegRun = 0;
    let reversals = 0;
    let prevSign = 0;
    let firstRotSign = 0;
    let firstRotAngle = 0;
    let reverseAngleAfterPeak = 0;

    // For push-pull & straight thrust detection
    let minY = newest.y;
    let maxY = newest.y;
    let maxAbsX = Math.abs(newest.x);
    let yTrendSign = 0;
    let yReversals = 0;
    let yPushPeak = -2;
    let yPullAfterPush = 2;

    for (let age = 0; age < count; age++) {
      const s = sampler.getSampleByAge(age);
      if (!s || s.timestampMs < minWindowTime) break;
      oldestAge = age;
    }

    // Track neutral exit to isolate clean gesture segments
    if (newest.magnitude < t.deadzone * 0.9) {
      this.wasNeutral = true;
    } else if (this.wasNeutral) {
      this.wasNeutral = false;
      this.activeSegmentStartMs = Math.max(nowMs - 40, this.lastEmissionMs);
      oldestAge = 0;
      for (let age = 0; age < count; age++) {
        const s = sampler.getSampleByAge(age);
        if (!s || s.timestampMs < this.activeSegmentStartMs) break;
        oldestAge = age;
      }
    }

    // Walk forward chronologically (oldestAge -> 0) without allocating
    let prev = sampler.getSampleByAge(oldestAge);
    if (!prev) return this.result;

    const startX = prev.x;
    const startY = prev.y;
    const startMs = prev.timestampMs;
    minY = prev.y;
    maxY = prev.y;
    maxAbsX = Math.abs(prev.x);
    yPushPeak = prev.y;
    yPullAfterPush = prev.y;

    let lastValidAngle = prev.magnitude >= t.smallCircleMinRadius * 0.7 ? prev.angle : NaN;

    for (let age = oldestAge - 1; age >= 0; age--) {
      const cur = sampler.getSampleByAge(age);
      if (!cur) continue;
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      const segLen = Math.hypot(dx, dy);
      if (segLen >= t.minSampleMove * 0.5) {
        pathLen += segLen;
      }
      if (cur.velocity > peakVel) peakVel = cur.velocity;
      if (cur.magnitude >= t.deadzone) {
        sumRadius += cur.magnitude;
        activeSamples++;
      }

      if (cur.y < minY) minY = cur.y;
      if (cur.y > maxY) maxY = cur.y;
      const ax = Math.abs(cur.x);
      if (ax > maxAbsX) maxAbsX = ax;

      // Track vertical push-then-pull wave
      if (cur.y > yPushPeak) {
        yPushPeak = cur.y;
        yPullAfterPush = cur.y;
      } else if (cur.y < yPullAfterPush) {
        yPullAfterPush = cur.y;
      }

      if (Math.abs(dy) > 0.03) {
        const sgn = dy > 0 ? 1 : -1;
        if (yTrendSign !== 0 && sgn !== yTrendSign) yReversals++;
        yTrendSign = sgn;
      }

      // Track unwrapped angular movement (only when magnitude is meaningfully off center)
      if (cur.magnitude >= t.smallCircleMinRadius * 0.72) {
        if (!Number.isNaN(lastValidAngle)) {
          const dAng = wrapAngleDelta(cur.angle - lastValidAngle);
          const absD = Math.abs(dAng);
          if (absD > 0.025 && absD < 1.35) {
            // Note: in right-stick coordinates (+Y up, +X right), negative dAng is Clockwise (CW)
            cumAngle += dAng;
            absCumAngle += absD;
            const sgn = dAng > 0 ? 1 : -1;
            if (firstRotSign === 0 && absCumAngle > 0.45) {
              firstRotSign = sgn;
            }
            if (sgn > 0) {
              curPosRun += dAng;
              curNegRun = Math.max(0, curNegRun - absD * 0.25);
              if (curPosRun > maxPositiveRun) maxPositiveRun = curPosRun;
            } else {
              curNegRun += -dAng;
              curPosRun = Math.max(0, curPosRun - absD * 0.25);
              if (curNegRun > maxNegativeRun) maxNegativeRun = curNegRun;
            }
            if (prevSign !== 0 && sgn !== prevSign && absD > 0.05) {
              reversals++;
            }
            prevSign = sgn;

            if (firstRotSign !== 0) {
              if (sgn === firstRotSign) {
                firstRotAngle += absD;
              } else {
                reverseAngleAfterPeak += absD;
              }
            }
          }
        }
        lastValidAngle = cur.angle;
      }
      prev = cur;
    }

    const durationMs = Math.max(0, nowMs - startMs);
    const meanRadius = activeSamples > 0 ? sumRadius / activeSamples : newest.magnitude;
    const chord = Math.hypot(newest.x - startX, newest.y - startY);
    const cumAngleDeg = cumAngle * RAD_TO_DEG;
    const absCumAngleDeg = absCumAngle * RAD_TO_DEG;
    const maxRunDeg = Math.max(maxPositiveRun, maxNegativeRun) * RAD_TO_DEG;
    const firstRotDeg = firstRotAngle * RAD_TO_DEG;
    const returnRotDeg = reverseAngleAfterPeak * RAD_TO_DEG;
    const netRotDir: 'CW' | 'CCW' | 'NONE' =
      cumAngleDeg < -20 ? 'CW' : cumAngleDeg > 20 ? 'CCW' : 'NONE';

    m.cumulativeAngleDeg = cumAngleDeg;
    m.absCumulativeAngleDeg = absCumAngleDeg;
    m.pathLength = pathLen;
    m.durationMs = durationMs;
    m.peakVelocity = peakVel;
    m.meanRadius = meanRadius;
    m.reversals = reversals;
    m.rotationDir = netRotDir;
    m.chordDistance = chord;
    m.startX = startX;
    m.startY = startY;
    m.endX = newest.x;
    m.endY = newest.y;

    // Cooldown prevents one continuous motion from spamming attacks
    if (nowMs - this.lastEmissionMs < t.gestureCooldownMs) {
      return this.result;
    }

    // Hold still / gentle repositioning gate (anti-false-positive!)
    if (peakVel < 1.35 && absCumAngleDeg < t.halfCircleAngleDeg) {
      this.result.gesture = GestureType.NONE;
      this.result.confidence = 0;
      return this.result;
    }

    // Evaluate higher-order gestures BEFORE simple flicks (highest specificity first)

    // 1. DOUBLE CIRCLE (cumulative >= 610° in one dominant direction)
    if (
      Math.abs(cumAngleDeg) >= t.doubleCircleAngleDeg &&
      meanRadius >= t.smallCircleMinRadius &&
      pathLen >= 4.2 &&
      peakVel >= 1.8
    ) {
      const g = cumAngleDeg < 0 ? GestureType.DOUBLE_CIRCLE_CW : GestureType.DOUBLE_CIRCLE_CCW;
      const conf = Math.min(1, 0.72 + (Math.abs(cumAngleDeg) - t.doubleCircleAngleDeg) / 220);
      this.activeSegmentStartMs = nowMs;
      return this.emit(g, conf, nowMs);
    }

    // 2. REVERSE CIRCLE (significant arc in one direction, then decisive reversal in opposite)
    if (
      firstRotDeg >= t.reverseCircleMinFirstDeg &&
      returnRotDeg >= t.reverseCircleMinReturnDeg &&
      meanRadius >= t.smallCircleMinRadius &&
      pathLen >= 2.1 &&
      peakVel >= 1.9
    ) {
      const conf = Math.min(1, 0.72 + (returnRotDeg - t.reverseCircleMinReturnDeg) / 160);
      this.activeSegmentStartMs = nowMs;
      return this.emit(GestureType.REVERSE_CIRCLE, conf, nowMs);
    }

    // 3. SMALL CIRCLE (tight low-radius complete loop)
    if (
      Math.abs(cumAngleDeg) >= t.fullCircleAngleDeg * 0.88 &&
      meanRadius >= t.smallCircleMinRadius &&
      meanRadius <= t.smallCircleMaxRadius &&
      peakVel >= 1.6
    ) {
      const conf = Math.min(1, 0.7 + (t.smallCircleMaxRadius - meanRadius) * 0.6);
      this.activeSegmentStartMs = nowMs;
      return this.emit(GestureType.SMALL_CIRCLE, conf, nowMs);
    }

    // Compute tangential vs radial velocity ratio on newest sample to detect active curving motion
    const radialSpeed = newest.magnitude > 0.05
      ? (newest.x * newest.vx + newest.y * newest.vy) / newest.magnitude
      : newest.velocity;
    const tangentialSpeed = newest.magnitude > 0.05
      ? Math.abs(newest.x * newest.vy - newest.y * newest.vx) / newest.magnitude
      : 0;
    const isActivelyCurving =
      tangentialSpeed > 1.25 && tangentialSpeed > Math.abs(radialSpeed) * 0.45;

    // 4. FULL CIRCLE (large-radius complete loop >= 300°)
    // Wait briefly if player is still spinning briskly (>= 360°/s) toward a double circle
    const angularSpeedDegPerSec = durationMs > 40 ? (absCumAngleDeg / durationMs) * 1000 : 0;
    const stillSpinningFast =
      (newest.velocity > 2.8 || isActivelyCurving) &&
      angularSpeedDegPerSec >= 340 &&
      Math.abs(cumAngleDeg) >= t.fullCircleAngleDeg &&
      Math.abs(cumAngleDeg) < t.doubleCircleAngleDeg &&
      durationMs < 950;
    if (
      Math.abs(cumAngleDeg) >= t.fullCircleAngleDeg &&
      meanRadius > t.smallCircleMaxRadius * 0.85 &&
      pathLen >= 2.2 &&
      peakVel >= 1.8 &&
      !stillSpinningFast
    ) {
      const g = cumAngleDeg < 0 ? GestureType.FULL_CIRCLE_CW : GestureType.FULL_CIRCLE_CCW;
      const conf = Math.min(1, 0.74 + (Math.abs(cumAngleDeg) - t.fullCircleAngleDeg) / 200);
      this.activeSegmentStartMs = nowMs;
      return this.emit(g, conf, nowMs);
    }

    // 5. PUSH-AND-PULL (forward impulse + pullback near 180° reversal along Y axis)
    if (
      durationMs >= t.pushPullMinDurationMs &&
      durationMs <= t.pushPullMaxDurationMs &&
      yPushPeak >= 0.56 &&
      yPushPeak - yPullAfterPush >= 0.85 &&
      yReversals >= 1 &&
      maxAbsX <= 0.45 &&
      peakVel >= 2.4
    ) {
      const conf = Math.min(1, 0.7 + (yPushPeak - yPullAfterPush - 0.85) * 0.3);
      this.activeSegmentStartMs = nowMs;
      return this.emit(GestureType.PUSH_PULL, conf, nowMs);
    }

    // 6. HALF CIRCLE (155°..299° continuous sweep with low reversals)
    const waitingForFull =
      (newest.velocity > 2.4 || isActivelyCurving) &&
      durationMs < 480 &&
      Math.abs(cumAngleDeg) < t.fullCircleAngleDeg;
    if (
      Math.abs(cumAngleDeg) >= t.halfCircleAngleDeg &&
      Math.abs(cumAngleDeg) < t.fullCircleAngleDeg &&
      maxRunDeg >= t.halfCircleAngleDeg * 0.9 &&
      pathLen >= 1.25 &&
      peakVel >= 2.0 &&
      !waitingForFull
    ) {
      const g = cumAngleDeg < 0 ? GestureType.HALF_CIRCLE_CW : GestureType.HALF_CIRCLE_CCW;
      const conf = Math.min(1, 0.66 + (Math.abs(cumAngleDeg) - t.halfCircleAngleDeg) / 180);
      this.activeSegmentStartMs = nowMs;
      return this.emit(g, conf, nowMs);
    }

    // Never fire a linear flick or thrust while the stick is actively sweeping along a curved arc!
    if (isActivelyCurving || absCumAngleDeg > 42) {
      this.result.gesture = GestureType.NONE;
      this.result.confidence = 0;
      return this.result;
    }

    // 7. STRAIGHT THRUST (rapid straight forward +Y lunge with tight lateral drift)
    const deltaY = newest.y - startY;
    if (
      deltaY >= t.thrustMinDeltaY &&
      newest.y >= 0.72 &&
      maxAbsX <= t.thrustMaxLateralDrift &&
      peakVel >= t.thrustMinVelocity &&
      durationMs <= t.flickMaxDurationMs + 80 &&
      absCumAngleDeg < 42
    ) {
      const conf = Math.min(1, 0.72 + (deltaY - t.thrustMinDeltaY) * 0.35 + (t.thrustMaxLateralDrift - maxAbsX) * 0.4);
      this.activeSegmentStartMs = nowMs;
      return this.emit(GestureType.STRAIGHT_THRUST, conf, nowMs);
    }

    // 8 & 9. DIRECTIONAL & DIAGONAL FLICKS (require settled straight-line impulse, not circle launch ramp or push-pull apex)
    const isShortForwardApex = newest.y > 0.45 && Math.abs(newest.x) < 0.32 && newest.magnitude < 0.85 && durationMs < 140;
    const settledEdge =
      newest.magnitude >= 0.88 &&
      radialSpeed <= 2.2 &&
      tangentialSpeed <= 1.2;
    if (
      !isShortForwardApex &&
      newest.magnitude >= t.flickMinMagnitude &&
      peakVel >= t.flickVelocity &&
      durationMs >= 32 &&
      durationMs <= t.flickMaxDurationMs &&
      absCumAngleDeg < 42 &&
      chord >= 0.45 &&
      (settledEdge || radialSpeed < peakVel * 0.45)
    ) {
      const ang = Math.atan2(newest.y, newest.x) * RAD_TO_DEG; // -180..180
      let flick: GestureType = GestureType.NONE;

      if (ang >= -22.5 && ang < 22.5) flick = GestureType.FLICK_RIGHT;
      else if (ang >= 22.5 && ang < 67.5) flick = GestureType.DIAGONAL_UR;
      else if (ang >= 67.5 && ang < 112.5) flick = GestureType.FLICK_UP;
      else if (ang >= 112.5 && ang < 157.5) flick = GestureType.DIAGONAL_UL;
      else if (ang >= 157.5 || ang < -157.5) flick = GestureType.FLICK_LEFT;
      else if (ang >= -157.5 && ang < -112.5) flick = GestureType.DIAGONAL_DL;
      else if (ang >= -112.5 && ang < -67.5) flick = GestureType.FLICK_DOWN;
      else flick = GestureType.DIAGONAL_DR;

      const conf = Math.min(1, 0.65 + (peakVel - t.flickVelocity) * 0.08 + (newest.magnitude - t.flickMinMagnitude) * 0.3);
      if (conf >= t.minIntentConfidence) {
        this.activeSegmentStartMs = nowMs;
        return this.emit(flick, conf, nowMs);
      }
    }

    this.result.gesture = GestureType.NONE;
    this.result.confidence = 0;
    return this.result;
  }

  public getLastEmittedGesture(): GestureType {
    return this.lastEmittedGesture;
  }
}
