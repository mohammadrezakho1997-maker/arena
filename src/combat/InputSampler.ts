import { RawInputState, StickSample } from './types';

const BUFFER_CAPACITY = 128;

/** Normalize angle delta to [-PI, PI]. */
export function wrapAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Stage 1: Fixed-size zero-allocation circular input sampler.
 * Combines hardware Gamepad API (Right Stick + Left Stick + LT + buttons),
 * mouse/touch virtual right stick (direct drag or pad drag), and keyboard fallbacks.
 */
export class InputSampler {
  private readonly buffer: StickSample[];
  private writeIndex = 0;
  private count = 0;
  private prevX = 0;
  private prevY = 0;
  private prevAngle = 0;
  private prevValid = false;
  private prevTimestampMs = 0;

  // Held keyboard flags
  private keysHeld = new Set<string>();
  private pendingSpecial = false;
  private pendingLockOn = false;
  private pendingDodge = false;
  private prevLtHeld = false;
  private prevGpSpecial = false;
  private prevGpLockOn = false;
  private prevGpDodge = false;

  // Virtual stick driven by pointer pad or viewport drag
  private virtualStickX = 0;
  private virtualStickY = 0;
  private virtualStickActive = false;

  // Optional direct synthetic injection (used by headless unit tests)
  private syntheticMode = false;
  private synthX = 0;
  private synthY = 0;
  private synthLt = false;
  private synthSpecial = false;

  // Pre-allocated public output state
  public readonly state: RawInputState = {
    moveX: 0,
    moveY: 0,
    rawStickX: 0,
    rawStickY: 0,
    stickX: 0,
    stickY: 0,
    stickMagnitude: 0,
    stickAngle: 0,
    stickVelocity: 0,
    ltHeld: false,
    ltJustPressed: false,
    specialJustPressed: false,
    specialHeld: false,
    lockOnJustPressed: false,
    dodgeJustPressed: false,
    usingGamepad: false,
    directBladeActive: false,
    timestampMs: 0,
  };

  private deadzone = 0.14;
  private sensitivity = 1.0;

  constructor() {
    this.buffer = new Array<StickSample>(BUFFER_CAPACITY);
    for (let i = 0; i < BUFFER_CAPACITY; i++) {
      this.buffer[i] = {
        x: 0,
        y: 0,
        magnitude: 0,
        angle: 0,
        angularDelta: 0,
        velocity: 0,
        vx: 0,
        vy: 0,
        timestampMs: 0,
        valid: false,
      };
    }
  }

  public setDeadzone(dz: number): void {
    this.deadzone = Math.max(0.02, Math.min(0.45, dz));
  }

  public setSensitivity(s: number): void {
    this.sensitivity = Math.max(0.4, Math.min(2.2, s));
  }

  public resetBuffer(): void {
    this.writeIndex = 0;
    this.count = 0;
    this.prevX = 0;
    this.prevY = 0;
    this.prevAngle = 0;
    this.prevValid = false;
    this.prevTimestampMs = 0;
    for (let i = 0; i < BUFFER_CAPACITY; i++) {
      this.buffer[i].valid = false;
    }
  }

  public clearHeld(): void {
    this.keysHeld.clear();
    this.virtualStickX = 0;
    this.virtualStickY = 0;
    this.virtualStickActive = false;
    this.pendingSpecial = false;
    this.pendingLockOn = false;
    this.pendingDodge = false;
  }

  public onKeyDown(code: string): void {
    this.keysHeld.add(code);
    if (code === 'KeyE' || code === 'KeyQ') this.pendingSpecial = true;
    if (code === 'KeyF') this.pendingLockOn = true;
    if (code === 'ControlLeft' || code === 'ControlRight' || code === 'KeyC') {
      this.pendingDodge = true;
    }
  }

  public onKeyUp(code: string): void {
    this.keysHeld.delete(code);
  }

  public setVirtualStick(x: number, y: number, active: boolean): void {
    const len = Math.hypot(x, y);
    if (len > 1) {
      this.virtualStickX = x / len;
      this.virtualStickY = y / len;
    } else {
      this.virtualStickX = x;
      this.virtualStickY = y;
    }
    this.virtualStickActive = active;
  }

  public triggerSpecial(): void {
    this.pendingSpecial = true;
  }

  public triggerLockOn(): void {
    this.pendingLockOn = true;
  }

  public setMouseGuard(held: boolean): void {
    if (held) this.keysHeld.add('__MOUSE_LT__');
    else this.keysHeld.delete('__MOUSE_LT__');
  }

  public injectSynthetic(x: number, y: number, ltHeld = false, special = false): void {
    this.syntheticMode = true;
    this.synthX = x;
    this.synthY = y;
    this.synthLt = ltHeld;
    this.synthSpecial = special;
  }

  public clearSynthetic(): void {
    this.syntheticMode = false;
  }

  /** Radial deadzone remapping preserving smooth 0..1 curve. */
  private applyRadialDeadzone(rx: number, ry: number): [number, number] {
    const mag = Math.hypot(rx, ry);
    if (mag < this.deadzone) return [0, 0];
    const clamped = Math.min(1, mag);
    const norm = (clamped - this.deadzone) / (1 - this.deadzone);
    const scaled = Math.min(1, norm * Math.min(1.35, 0.75 + this.sensitivity * 0.25));
    return [(rx / mag) * scaled, (ry / mag) * scaled];
  }

  public sample(dt: number, nowMs: number): RawInputState {
    const clampedDt = Math.max(0.001, Math.min(dt, 0.05));
    let moveX = 0;
    let moveY = 0;
    let rawStickX = 0;
    let rawStickY = 0;
    let ltHeld = false;
    let specialHeld = false;
    let specialJustPressed = this.pendingSpecial;
    let lockOnJustPressed = this.pendingLockOn;
    let dodgeJustPressed = this.pendingDodge;
    let usingGamepad = false;
    let directBladeActive = false;

    this.pendingSpecial = false;
    this.pendingLockOn = false;
    this.pendingDodge = false;

    if (this.syntheticMode) {
      rawStickX = this.synthX;
      rawStickY = this.synthY;
      ltHeld = this.synthLt;
      specialHeld = this.synthSpecial;
      if (this.synthSpecial) specialJustPressed = true;
      directBladeActive = Math.hypot(rawStickX, rawStickY) > this.deadzone;
    } else {
      // 1. Poll real Gamepad API if available
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        const pads = navigator.getGamepads();
        for (let i = 0; i < pads.length; i++) {
          const gp = pads[i];
          if (!gp || !gp.connected) continue;
          const lx = gp.axes[0] ?? 0;
          const ly = -(gp.axes[1] ?? 0);
          const rx = gp.axes[2] ?? 0;
          const ry = -(gp.axes[3] ?? 0); // +Y = push forward/up
          const rMag = Math.hypot(rx, ry);
          const lMag = Math.hypot(lx, ly);

          const gpLt = (gp.buttons[6]?.value ?? 0) > 0.35 || gp.buttons[6]?.pressed === true;
          const gpSpec = gp.buttons[3]?.pressed === true || (gp.buttons[7]?.value ?? 0) > 0.5;
          const gpLock = gp.buttons[11]?.pressed === true || gp.buttons[4]?.pressed === true;
          const gpDodge = gp.buttons[1]?.pressed === true || gp.buttons[0]?.pressed === true;

          if (rMag > this.deadzone || lMag > 0.18 || gpLt || gpSpec || gpLock || gpDodge) {
            usingGamepad = true;
          }
          if (lMag > 0.16) {
            moveX = lx;
            moveY = ly;
          }
          if (rMag > this.deadzone) {
            rawStickX = rx;
            rawStickY = ry;
            directBladeActive = true;
          }
          if (gpLt) ltHeld = true;
          if (gpSpec) {
            specialHeld = true;
            if (!this.prevGpSpecial) specialJustPressed = true;
          }
          if (gpLock && !this.prevGpLockOn) lockOnJustPressed = true;
          if (gpDodge && !this.prevGpDodge) dodgeJustPressed = true;
          this.prevGpSpecial = gpSpec;
          this.prevGpLockOn = gpLock;
          this.prevGpDodge = gpDodge;
          break;
        }
      }

      // 2. Keyboard movement (WASD)
      if (this.keysHeld.has('KeyA')) moveX -= 1;
      if (this.keysHeld.has('KeyD')) moveX += 1;
      if (this.keysHeld.has('KeyW')) moveY += 1;
      if (this.keysHeld.has('KeyS')) moveY -= 1;
      const moveLen = Math.hypot(moveX, moveY);
      if (moveLen > 1) {
        moveX /= moveLen;
        moveY /= moveLen;
      }

      // 3. Keyboard LT defensive guard
      if (
        this.keysHeld.has('Space') ||
        this.keysHeld.has('ShiftLeft') ||
        this.keysHeld.has('ShiftRight') ||
        this.keysHeld.has('__MOUSE_LT__')
      ) {
        ltHeld = true;
      }
      if (this.keysHeld.has('KeyE') || this.keysHeld.has('KeyQ')) {
        specialHeld = true;
      }

      // 4. Virtual right stick (mouse drag / touch pad / arrow keys)
      if (this.virtualStickActive) {
        rawStickX = this.virtualStickX;
        rawStickY = this.virtualStickY;
        directBladeActive = true;
      } else if (!usingGamepad) {
        let kx = 0;
        let ky = 0;
        if (this.keysHeld.has('ArrowLeft')) kx -= 1;
        if (this.keysHeld.has('ArrowRight')) kx += 1;
        if (this.keysHeld.has('ArrowUp')) ky += 1;
        if (this.keysHeld.has('ArrowDown')) ky -= 1;
        const kLen = Math.hypot(kx, ky);
        if (kLen > 0) {
          rawStickX = kx / kLen;
          rawStickY = ky / kLen;
          directBladeActive = true;
        }
      }
    }

    const [sx, sy] = this.syntheticMode
      ? [rawStickX, rawStickY]
      : this.applyRadialDeadzone(rawStickX, rawStickY);
    const mag = Math.min(1, Math.hypot(sx, sy));
    const angle = mag > 0.001 ? Math.atan2(sy, sx) : this.prevAngle;

    const sampleDt = this.prevTimestampMs > 0
      ? Math.max(0.001, Math.min((nowMs - this.prevTimestampMs) / 1000, 0.05))
      : clampedDt;
    const vx = (sx - this.prevX) / sampleDt;
    const vy = (sy - this.prevY) / sampleDt;
    const velocity = Math.hypot(vx, vy);

    let angularDelta = 0;
    if (this.prevValid && mag > this.deadzone * 0.85) {
      angularDelta = wrapAngleDelta(angle - this.prevAngle);
    }

    // Write into fixed ring buffer without allocation
    const slot = this.buffer[this.writeIndex];
    slot.x = sx;
    slot.y = sy;
    slot.magnitude = mag;
    slot.angle = angle;
    slot.angularDelta = angularDelta;
    slot.velocity = velocity;
    slot.vx = vx;
    slot.vy = vy;
    slot.timestampMs = nowMs;
    slot.valid = true;

    this.writeIndex = (this.writeIndex + 1) % BUFFER_CAPACITY;
    if (this.count < BUFFER_CAPACITY) this.count++;

    this.prevX = sx;
    this.prevY = sy;
    if (mag > this.deadzone * 0.85) {
      this.prevAngle = angle;
      this.prevValid = true;
    } else if (mag < this.deadzone * 0.35) {
      this.prevValid = false;
    }
    this.prevTimestampMs = nowMs;

    const ltJustPressed = ltHeld && !this.prevLtHeld;
    this.prevLtHeld = ltHeld;

    this.state.moveX = moveX;
    this.state.moveY = moveY;
    this.state.rawStickX = rawStickX;
    this.state.rawStickY = rawStickY;
    this.state.stickX = sx;
    this.state.stickY = sy;
    this.state.stickMagnitude = mag;
    this.state.stickAngle = angle;
    this.state.stickVelocity = velocity;
    this.state.ltHeld = ltHeld;
    this.state.ltJustPressed = ltJustPressed;
    this.state.specialJustPressed = specialJustPressed;
    this.state.specialHeld = specialHeld;
    this.state.lockOnJustPressed = lockOnJustPressed;
    this.state.dodgeJustPressed = dodgeJustPressed;
    this.state.usingGamepad = usingGamepad;
    this.state.directBladeActive = directBladeActive;
    this.state.timestampMs = nowMs;
    return this.state;
  }

  public getCapacity(): number {
    return BUFFER_CAPACITY;
  }

  public getCount(): number {
    return this.count;
  }

  /** Access sample by age: 0 = newest, 1 = previous, etc. Zero allocation. */
  public getSampleByAge(age: number): StickSample | null {
    if (age < 0 || age >= this.count) return null;
    const idx = (this.writeIndex - 1 - age + BUFFER_CAPACITY) % BUFFER_CAPACITY;
    const s = this.buffer[idx];
    return s.valid ? s : null;
  }

  /** Copy recent trail coordinates into caller-owned array for UI rendering. */
  public writeTrail(out: Array<{ x: number; y: number; age: number }>, nowMs: number, windowMs = 650): void {
    let n = 0;
    const maxLen = out.length;
    for (let i = 0; i < this.count && n < maxLen; i++) {
      const s = this.getSampleByAge(i);
      if (!s) break;
      const ageMs = nowMs - s.timestampMs;
      if (ageMs > windowMs) break;
      out[n].x = s.x;
      out[n].y = s.y;
      out[n].age = ageMs / windowMs;
      n++;
    }
    // Truncate remaining slots visually
    for (let i = n; i < maxLen; i++) {
      out[i].age = 1.1;
    }
  }
}
