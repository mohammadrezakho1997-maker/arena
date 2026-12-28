import * as THREE from 'three';
import { CollisionType, HitRegion } from './types';

export interface Segment3D {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
}

export interface CollisionReport {
  type: CollisionType;
  region: HitRegion;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  penetration: number;
}

const _d1 = new THREE.Vector3();
const _d2 = new THREE.Vector3();
const _r = new THREE.Vector3();
const _c1 = new THREE.Vector3();
const _c2 = new THREE.Vector3();

/**
 * Closest distance squared between two 3D line segments (zero heap allocations).
 * Writes closest points into _c1 and _c2.
 */
function closestSegmentPair(
  a1x: number, a1y: number, a1z: number,
  a2x: number, a2y: number, a2z: number,
  b1x: number, b1y: number, b1z: number,
  b2x: number, b2y: number, b2z: number,
): number {
  _d1.set(a2x - a1x, a2y - a1y, a2z - a1z);
  _d2.set(b2x - b1x, b2y - b1y, b2z - b1z);
  _r.set(a1x - b1x, a1y - b1y, a1z - b1z);

  const a = _d1.dot(_d1);
  const e = _d2.dot(_d2);
  const f = _d2.dot(_r);

  let s = 0;
  let t = 0;
  const EPS = 1e-6;

  if (a <= EPS && e <= EPS) {
    _c1.set(a1x, a1y, a1z);
    _c2.set(b1x, b1y, b1z);
    return _c1.distanceToSquared(_c2);
  }
  if (a <= EPS) {
    s = 0;
    t = THREE.MathUtils.clamp(f / e, 0, 1);
  } else {
    const c = _d1.dot(_r);
    if (e <= EPS) {
      t = 0;
      s = THREE.MathUtils.clamp(-c / a, 0, 1);
    } else {
      const b = _d1.dot(_d2);
      const denom = a * e - b * b;
      s = denom !== 0 ? THREE.MathUtils.clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = THREE.MathUtils.clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = THREE.MathUtils.clamp((b - c) / a, 0, 1);
      }
    }
  }

  _c1.set(a1x + _d1.x * s, a1y + _d1.y * s, a1z + _d1.z * s);
  _c2.set(b1x + _d2.x * t, b1y + _d2.y * t, b1z + _d2.z * t);
  return _c1.distanceToSquared(_c2);
}

/**
 * Stage 8: CollisionSystem
 * Distinguishes ENEMY_WEAPON clash, ENEMY_BODY hit (with region HIGH/MID/LOW),
 * ENVIRONMENT solid arena wall/brazier impact, and MISS.
 */
export class CollisionSystem {
  public readonly report: CollisionReport = {
    type: CollisionType.NONE,
    region: HitRegion.MID,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    penetration: 0,
  };

  public readonly arenaRadius = 11.2;

  public testBlade(
    blade: Segment3D,
    bladeRadius: number,
    enemyPos: THREE.Vector3,
    enemyBodyRadius: number,
    enemyWeapon: Segment3D,
    enemyIsGuardingOrSwinging: boolean,
  ): CollisionReport {
    const rep = this.report;
    rep.type = CollisionType.MISS;
    rep.penetration = 0;

    // 1. Check solid arena wall (prevent blade passing through parapet stone!)
    const tipR = Math.hypot(blade.bx, blade.bz);
    if (tipR > this.arenaRadius - 0.35 && blade.by < 2.2) {
      const inv = tipR > 0.001 ? 1 / tipR : 1;
      rep.type = CollisionType.ENVIRONMENT;
      rep.region = HitRegion.MID;
      rep.point.set(blade.bx * inv * (this.arenaRadius - 0.35), blade.by, blade.bz * inv * (this.arenaRadius - 0.35));
      rep.normal.set(-blade.bx * inv, 0.15, -blade.bz * inv).normalize();
      rep.penetration = tipR - (this.arenaRadius - 0.35);
      return rep;
    }

    // 2. Check weapon-on-weapon clash first (if enemy is actively swinging or raising weapon)
    if (enemyIsGuardingOrSwinging) {
      const wDistSq = closestSegmentPair(
        blade.ax, blade.ay, blade.az, blade.bx, blade.by, blade.bz,
        enemyWeapon.ax, enemyWeapon.ay, enemyWeapon.az, enemyWeapon.bx, enemyWeapon.by, enemyWeapon.bz,
      );
      const thresh = bladeRadius + 0.14;
      if (wDistSq <= thresh * thresh) {
        rep.type = CollisionType.ENEMY_WEAPON;
        rep.point.copy(_c1).lerp(_c2, 0.5);
        rep.normal.copy(_c1).sub(_c2);
        if (rep.normal.lengthSq() < 1e-5) rep.normal.set(0, 1, 0);
        else rep.normal.normalize();
        rep.penetration = thresh - Math.sqrt(wDistSq);
        return rep;
      }
    }

    // 3. Check enemy body capsule (feet y=0.15 to helmet y=1.82)
    const bDistSq = closestSegmentPair(
      blade.ax, blade.ay, blade.az, blade.bx, blade.by, blade.bz,
      enemyPos.x, 0.18, enemyPos.z, enemyPos.x, 1.82, enemyPos.z,
    );
    const bodyThresh = bladeRadius + enemyBodyRadius;
    if (bDistSq <= bodyThresh * bodyThresh) {
      rep.type = CollisionType.ENEMY_BODY;
      rep.point.copy(_c1).lerp(_c2, 0.5);
      if (rep.point.y >= 1.48) rep.region = HitRegion.HIGH;
      else if (rep.point.y <= 0.78) rep.region = HitRegion.LOW;
      else rep.region = HitRegion.MID;
      rep.normal.copy(_c1).sub(_c2);
      if (rep.normal.lengthSq() < 1e-5) rep.normal.set(0, 0, 1);
      else rep.normal.normalize();
      rep.penetration = bodyThresh - Math.sqrt(bDistSq);
      return rep;
    }

    return rep;
  }

  /** Clamp warrior world position inside circular Persepolis sand ring. */
  public clampToArena(pos: THREE.Vector3, margin = 1.0): void {
    const r = Math.hypot(pos.x, pos.z);
    const maxR = this.arenaRadius - margin;
    if (r > maxR && r > 0.001) {
      const k = maxR / r;
      pos.x *= k;
      pos.z *= k;
    }
  }
}
