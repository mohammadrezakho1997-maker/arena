import * as THREE from 'three';
import { Segment3D } from '../combat/CollisionSystem';
import { ArmIKPose } from '../combat/SwordMovementController';
import { AttackPhase, GuardMode } from '../combat/types';
import {
  AnimationDebugTelemetry,
  CharacterAnimationController,
  CharacterControllerConfig,
  ChoreographyPose,
  CombatPoseInput,
  solveAttackChoreography,
} from './CharacterAnimationController';
import { CharacterInstance } from './CharacterModelLoader';

export interface WarriorPalette {
  tunic: number;
  cape: number;
  armor: number;
  gold: number;
  skin: number;
  blade: number;
  hasShield: boolean;
}

const TRAIL_SAMPLES = 22;

const _up = new THREE.Vector3(0, 1, 0);
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _hiltWorld = new THREE.Vector3();
const _tipWorld = new THREE.Vector3();

/**
 * Composite multi-part articulated 3D Persian warrior rig.
 * - Grounded feet & legs with procedural stride footwork
 * - Layered cuirass, pectoral straps, pleated tunic, flowing cape/sash
 * - Crested Persian Immortal helmet & bearded bronze faceplate
 * - Left arm (balanced or holding a Persian round bronze shield)
 * - Right arm driven directly by SwordMovementController analytical 2-bone IK
 * - Curved shamshir sword (ExtrudeGeometry) + dynamic ribbon trail
 * - Diegetic guard / attack direction telegraph ring
 */
export class WarriorRig {
  public readonly root = new THREE.Group();
  private readonly yawGroup = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly customGroup = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly capeMesh: THREE.Mesh;
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private customInstance: CharacterInstance | null = null;
  private customAnim: CharacterAnimationController | null = null;
  private readonly choreo: ChoreographyPose = {
    yaw: 0,
    pitch: 0,
    lean: 0,
    drop: 0,
    forwardShift: 0,
    sideShift: 0,
    legCounter: 0,
    legStrideOffset: 0,
    offArmPitch: 0,
    offArmYaw: 0,
    headCounterYaw: 0,
    headPitch: 0,
  };

  // IK-driven right arm segments positioned between shoulder -> elbow -> wrist
  private readonly upperArmGroup = new THREE.Group();
  private readonly forearmGroup = new THREE.Group();
  private readonly wristGroup = new THREE.Group();
  private readonly swordRootMarker = new THREE.Object3D();
  private readonly swordTipMarker = new THREE.Object3D();

  // Dynamic blade trail ribbon (world-space BufferGeometry)
  public readonly trailMesh: THREE.Mesh;
  private readonly trailRootHist: Float32Array;
  private readonly trailTipHist: Float32Array;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private trailFilled = 0;

  // Diegetic telegraph / active guard indicator arc
  private readonly guardArcMesh: THREE.Mesh;
  private readonly guardArcMat: THREE.MeshBasicMaterial;

  // Hit/guard flash materials
  private readonly armorMat: THREE.MeshStandardMaterial;
  private readonly baseArmorColor: THREE.Color;
  private readonly flashColor = new THREE.Color(0xfff1d0);
  private readonly hitColor = new THREE.Color(0xd93829);
  private readonly parryColor = new THREE.Color(0x52b8e8);

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private stridePhase = 0;

  constructor(palette: WarriorPalette, contactShadowTex: THREE.CanvasTexture) {
    const trackG = <T extends THREE.BufferGeometry>(g: T): T => {
      this.disposables.push(g);
      return g;
    };
    const trackM = <T extends THREE.Material>(m: T): T => {
      this.disposables.push(m);
      return m;
    };

    this.baseArmorColor = new THREE.Color(palette.armor);
    this.armorMat = trackM(
      new THREE.MeshStandardMaterial({
        color: palette.armor,
        roughness: 0.36,
        metalness: 0.82,
      }),
    );
    const goldMat = trackM(
      new THREE.MeshStandardMaterial({
        color: palette.gold,
        roughness: 0.24,
        metalness: 0.94,
      }),
    );
    const tunicMat = trackM(
      new THREE.MeshStandardMaterial({
        color: palette.tunic,
        roughness: 0.88,
        metalness: 0.02,
      }),
    );
    const capeMat = trackM(
      new THREE.MeshStandardMaterial({
        color: palette.cape,
        roughness: 0.84,
        metalness: 0.04,
        side: THREE.DoubleSide,
      }),
    );
    const skinMat = trackM(
      new THREE.MeshStandardMaterial({
        color: palette.skin,
        roughness: 0.72,
        metalness: 0.0,
      }),
    );
    const leatherMat = trackM(
      new THREE.MeshStandardMaterial({
        color: 0x452d1a,
        roughness: 0.86,
        metalness: 0.04,
      }),
    );
    const steelMat = trackM(
      new THREE.MeshPhysicalMaterial({
        color: palette.blade,
        roughness: 0.16,
        metalness: 0.96,
        clearcoat: 0.3,
      }),
    );

    // Soft grounded contact shadow plane
    const shadowGeo = trackG(new THREE.PlaneGeometry(1.9, 1.9));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = trackM(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.62,
      }),
    );
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.024;
    this.root.add(shadow);

    this.root.add(this.yawGroup);
    this.yawGroup.add(this.bodyGroup);
    this.yawGroup.add(this.customGroup);

    // ─── LEGS & GREAVES (grounded bottom-center at y=0) ──────────────────
    const thighGeo = trackG(new THREE.CylinderGeometry(0.11, 0.09, 0.44, 10));
    const greaveGeo = trackG(new THREE.CylinderGeometry(0.085, 0.068, 0.42, 10));
    const bootGeo = trackG(new THREE.BoxGeometry(0.14, 0.1, 0.28));

    const buildLeg = (pivot: THREE.Group, x: number) => {
      pivot.position.set(x, 0.88, 0);
      const thigh = new THREE.Mesh(thighGeo, tunicMat);
      thigh.position.y = -0.22;
      thigh.castShadow = true;
      pivot.add(thigh);

      const knee = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.085, 8, 8)), goldMat);
      knee.position.set(0, -0.44, 0.03);
      pivot.add(knee);

      const greave = new THREE.Mesh(greaveGeo, this.armorMat);
      greave.position.y = -0.64;
      greave.castShadow = true;
      pivot.add(greave);

      const boot = new THREE.Mesh(bootGeo, leatherMat);
      boot.position.set(0, -0.83, 0.06);
      boot.castShadow = true;
      pivot.add(boot);
      this.bodyGroup.add(pivot);
    };
    buildLeg(this.leftLegPivot, -0.15);
    buildLeg(this.rightLegPivot, 0.15);

    // Pleated skirt / armored pteruges tassets
    const skirtGeo = trackG(new THREE.CylinderGeometry(0.24, 0.34, 0.36, 12));
    const skirt = new THREE.Mesh(skirtGeo, tunicMat);
    skirt.position.y = 0.78;
    skirt.castShadow = true;
    this.bodyGroup.add(skirt);

    const belt = new THREE.Mesh(trackG(new THREE.TorusGeometry(0.24, 0.045, 8, 16)), goldMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 0.94;
    this.bodyGroup.add(belt);

    // ─── TORSO GROUP (twists with IK assist!) ────────────────────────────
    this.torsoGroup.position.set(0, 0.95, 0);
    this.bodyGroup.add(this.torsoGroup);

    const chest = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.25, 0.21, 0.56, 12)), this.armorMat);
    chest.scale.set(1.12, 1.0, 0.76);
    chest.position.y = 0.28;
    chest.castShadow = true;
    this.torsoGroup.add(chest);

    // Gilded Persian pectoral plate
    const pectoral = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.32, 0.2, 0.08)), goldMat);
    pectoral.position.set(0, 0.38, 0.18);
    this.torsoGroup.add(pectoral);

    // Layered bronze pauldrons
    const pauldronGeo = trackG(new THREE.SphereGeometry(0.145, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6));
    const leftP = new THREE.Mesh(pauldronGeo, goldMat);
    leftP.position.set(-0.27, 0.52, 0.0);
    leftP.rotation.z = 0.35;
    leftP.castShadow = true;
    this.torsoGroup.add(leftP);

    const rightP = new THREE.Mesh(pauldronGeo, goldMat);
    rightP.position.set(0.27, 0.52, 0.0);
    rightP.rotation.z = -0.35;
    rightP.castShadow = true;
    this.torsoGroup.add(rightP);

    // Flowing waist sash / shoulder cape
    const capeGeo = trackG(new THREE.PlaneGeometry(0.46, 0.88, 4, 8));
    this.capeMesh = new THREE.Mesh(capeGeo, capeMat);
    this.capeMesh.position.set(0, 0.08, -0.22);
    this.capeMesh.rotation.x = 0.22;
    this.capeMesh.castShadow = true;
    this.torsoGroup.add(this.capeMesh);

    // ─── HEAD & CRESTED PERSIAN IMMORTAL HELMET ──────────────────────────
    const headGroup = this.headGroup;
    headGroup.position.set(0, 0.7, 0.01);
    const neck = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.085, 0.095, 0.14, 10)), skinMat);
    neck.position.y = -0.09;
    headGroup.add(neck);

    const face = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.135, 12, 10)), skinMat);
    face.castShadow = true;
    headGroup.add(face);

    const helmet = new THREE.Mesh(
      trackG(new THREE.SphereGeometry(0.152, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.68)),
      this.armorMat,
    );
    helmet.position.y = 0.02;
    helmet.castShadow = true;
    headGroup.add(helmet);

    // Fluted tiara crown band
    const crown = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.155, 0.152, 0.075, 12)), goldMat);
    crown.position.y = 0.08;
    headGroup.add(crown);

    // Crest plume
    const plume = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.055, 0.17, 0.28)), capeMat);
    plume.position.set(0, 0.21, -0.04);
    plume.rotation.x = -0.2;
    plume.castShadow = true;
    headGroup.add(plume);

    // Styled bronze beard/jaw guard
    const beard = new THREE.Mesh(trackG(new THREE.ConeGeometry(0.08, 0.14, 8)), leatherMat);
    beard.rotation.x = Math.PI;
    beard.position.set(0, -0.1, 0.085);
    headGroup.add(beard);
    this.torsoGroup.add(headGroup);

    // ─── LEFT ARM (+ OPTIONAL PERSIAN ROUND SHIELD) ──────────────────────
    this.leftArmPivot.position.set(-0.27, 0.48, 0.02);
    const lUpper = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.068, 0.058, 0.32, 8)), tunicMat);
    lUpper.position.y = -0.16;
    lUpper.castShadow = true;
    this.leftArmPivot.add(lUpper);

    const lFore = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.058, 0.05, 0.32, 8)), this.armorMat);
    lFore.position.set(0.0, -0.34, 0.14);
    lFore.rotation.x = -1.1;
    lFore.castShadow = true;
    this.leftArmPivot.add(lFore);

    if (palette.hasShield) {
      const shield = new THREE.Group();
      shield.position.set(-0.14, -0.32, 0.28);
      shield.rotation.y = -0.35;
      shield.rotation.x = -0.2;
      const disc = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.42, 0.4, 0.05, 18)), this.armorMat);
      disc.rotation.x = Math.PI / 2;
      disc.castShadow = true;
      shield.add(disc);
      const rim = new THREE.Mesh(trackG(new THREE.TorusGeometry(0.41, 0.028, 8, 20)), goldMat);
      shield.add(rim);
      const boss = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.11, 10, 8)), goldMat);
      boss.scale.set(1, 1, 0.5);
      boss.position.z = 0.03;
      shield.add(boss);
      this.leftArmPivot.add(shield);
    }
    this.torsoGroup.add(this.leftArmPivot);

    // ─── RIGHT ARM (IK-DRIVEN BETWEEN SHOULDER, ELBOW, WRIST) ────────────
    const uArmMesh = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.068, 0.058, 1.0, 10)), tunicMat);
    uArmMesh.position.y = 0.5;
    uArmMesh.castShadow = true;
    this.upperArmGroup.add(uArmMesh);
    this.bodyGroup.add(this.upperArmGroup);

    const fArmMesh = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.058, 0.048, 1.0, 10)), this.armorMat);
    fArmMesh.position.y = 0.5;
    fArmMesh.castShadow = true;
    this.forearmGroup.add(fArmMesh);
    this.bodyGroup.add(this.forearmGroup);

    // ─── WRIST & COMPOSITE CURVED PERSIAN SHAMSHIR ───────────────────────
    const hand = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.058, 8, 8)), leatherMat);
    this.wristGroup.add(hand);

    const sword = new THREE.Group();
    // Wrapped leather grip
    const grip = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.024, 0.028, 0.22, 8)), leatherMat);
    grip.position.y = 0.02;
    sword.add(grip);

    // Lion-head gilded pommel
    const pommel = new THREE.Mesh(trackG(new THREE.OctahedronGeometry(0.045, 1)), goldMat);
    pommel.position.y = -0.11;
    sword.add(pommel);

    // Swept crossguard / quillons
    const guard = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.24, 0.036, 0.052)), goldMat);
    guard.position.y = 0.13;
    guard.castShadow = true;
    sword.add(guard);

    // Extruded beveled curved Persian Shamshir blade!
    const shape = new THREE.Shape();
    shape.moveTo(-0.028, 0);
    shape.quadraticCurveTo(-0.022, 0.42, -0.115, 0.88);
    shape.lineTo(-0.145, 0.98); // wicked curved tip
    shape.quadraticCurveTo(-0.015, 0.52, 0.028, 0.24);
    shape.lineTo(0.032, 0);
    shape.closePath();

    const bladeGeo = trackG(
      new THREE.ExtrudeGeometry(shape, {
        depth: 0.014,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.005,
        bevelSegments: 2,
      }),
    );
    bladeGeo.translate(0, 0, -0.007);
    bladeGeo.rotateY(Math.PI / 2); // blade curves forward/up cleanly in swing plane
    const bladeMesh = new THREE.Mesh(bladeGeo, steelMat);
    bladeMesh.position.y = 0.14;
    bladeMesh.castShadow = true;
    sword.add(bladeMesh);

    // Exact blade root & tip markers for collision segment and ribbon trail
    this.swordRootMarker.position.set(0, 0.16, 0);
    this.swordTipMarker.position.set(0, 1.08, 0.11);
    sword.add(this.swordRootMarker, this.swordTipMarker);

    // Point sword naturally forward/up from wrist
    sword.rotation.x = Math.PI * 0.22;
    this.wristGroup.add(sword);
    this.bodyGroup.add(this.wristGroup);

    // ─── DYNAMIC WORLD-SPACE BLADE TRAIL RIBBON ──────────────────────────
    this.trailRootHist = new Float32Array(TRAIL_SAMPLES * 3);
    this.trailTipHist = new Float32Array(TRAIL_SAMPLES * 3);
    const trailPos = new Float32Array((TRAIL_SAMPLES - 1) * 6 * 3);
    const trailAlpha = new Float32Array((TRAIL_SAMPLES - 1) * 6);
    const trailGeo = trackG(new THREE.BufferGeometry());
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
    trailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(trailAlpha, 1));

    this.trailMat = trackM(
      new THREE.MeshBasicMaterial({
        color: 0xf4cf78,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.trailMesh = new THREE.Mesh(trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;

    // ─── DIEGETIC DIRECTIONAL GUARD / TELEGRAPH ARC ──────────────────────
    const arcGeo = trackG(new THREE.RingGeometry(0.68, 0.82, 24, 1, -Math.PI * 0.35, Math.PI * 0.7));
    this.guardArcMat = trackM(
      new THREE.MeshBasicMaterial({
        color: 0xd8a64a,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.guardArcMesh = new THREE.Mesh(arcGeo, this.guardArcMat);
    this.guardArcMesh.position.set(0, 1.32, 0.65);
    this.yawGroup.add(this.guardArcMesh);
  }

  public attachCustomCharacter(
    instance: CharacterInstance,
    config?: CharacterControllerConfig,
  ): void {
    if (this.customInstance) {
      this.customGroup.remove(this.customInstance.root);
      this.customInstance.dispose();
    }
    this.customInstance = instance;
    this.customAnim = new CharacterAnimationController(instance, config);
    this.customGroup.add(instance.root);
    this.bodyGroup.visible = false;
    this.trailFilled = 0;
  }

  public hasCustomCharacter(): boolean {
    return this.customInstance !== null;
  }

  public getAnimationTelemetry(): AnimationDebugTelemetry {
    if (this.customAnim) return this.customAnim.getTelemetry();
    return {
      animationState: 'IDLE',
      activeClip: 'PROCEDURAL_RIG',
      attackClipWeight: 0,
      walkClipWeight: 0,
      ikInfluence: 1,
    };
  }

  public getHandWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    if (this.customInstance?.boneMap.rightHand) {
      return this.customInstance.boneMap.rightHand.getWorldPosition(out);
    }
    return this.wristGroup.getWorldPosition(out);
  }

  public getBladeTipWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    if (this.customInstance) {
      return this.customInstance.swordTipMarker.getWorldPosition(out);
    }
    return this.swordTipMarker.getWorldPosition(out);
  }

  private orientSegment(group: THREE.Group, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    _vA.set(ax, ay, az);
    _vB.set(bx, by, bz);
    _dir.subVectors(_vB, _vA);
    const len = _dir.length();
    group.position.copy(_vA);
    if (len > 0.0001) {
      _dir.divideScalar(len);
      group.quaternion.setFromUnitVectors(_up, _dir);
      group.scale.set(1, len, 1);
    }
  }

  public sync(
    position: THREE.Vector3,
    yaw: number,
    ik: ArmIKPose,
    moveSpeed: number,
    elapsedSec: number,
    hitFlash: number,
    guardFlash: number,
    trailColor: number,
    trailIntensity: number,
    bladeOut: Segment3D,
    guardMode: GuardMode,
    enemyTelegraphDir: 'HIGH' | 'LOW' | 'LEFT' | 'RIGHT' | 'THRUST' | 'SPIN' | null,
    enemyPhase: AttackPhase,
    dt: number,
    combatPose?: CombatPoseInput,
  ): void {
    this.root.position.copy(position);
    this.yawGroup.rotation.y = yaw;

    // ─── CUSTOM GLB CHARACTER PATH ───────────────────────────────────────
    if (this.customInstance && this.customAnim) {
      this.customAnim.update(
        dt,
        elapsedSec,
        moveSpeed,
        hitFlash,
        guardFlash,
        guardMode,
        combatPose,
      );
    } else {
      // ─── FALLBACK PROCEDURAL ARTICULATED RIG PATH ──────────────────────
      let baseBodyY = 0;
      if (moveSpeed > 0.2) {
        this.stridePhase += dt * moveSpeed * 2.3;
        const swing = Math.sin(this.stridePhase) * 0.42;
        this.leftLegPivot.rotation.x = swing;
        this.rightLegPivot.rotation.x = -swing;
        baseBodyY = Math.abs(Math.cos(this.stridePhase)) * 0.035;
      } else {
        this.leftLegPivot.rotation.x *= Math.exp(-10 * dt);
        this.rightLegPivot.rotation.x *= Math.exp(-10 * dt);
        baseBodyY = Math.sin(elapsedSec * 2.1) * 0.014;
      }

      const phase = combatPose?.attackPhase ?? AttackPhase.IDLE;
      const progress = THREE.MathUtils.clamp(combatPose?.attackProgress ?? 0, 0, 1);
      const gesture =
        combatPose?.attackGesture && combatPose.attackGesture !== 'NONE'
          ? combatPose.attackGesture
          : combatPose?.attackDir ?? '';
      solveAttackChoreography(phase, progress, gesture, this.choreo);

      const tier = combatPose?.hitImpactLevel ?? 0;
      const tierScale = tier === 3 ? 1.38 : tier === 2 ? 1.0 : tier === 1 ? 0.68 : 0.9;
      const stunNorm = THREE.MathUtils.clamp((combatPose?.staggerTimer ?? 0) / (tier === 3 ? 0.48 : 0.34), 0, 1);
      const hitDir = combatPose?.hitReactDirection ?? 0;
      const hitX = Math.sin(hitDir);
      const hitZ = Math.cos(hitDir);
      const hitPulse = stunNorm * (0.68 + 0.32 * Math.sin((combatPose?.staggerTimer ?? 0) * 18)) * tierScale;

      const blockNorm = THREE.MathUtils.clamp((combatPose?.blockRecoilTimer ?? 0) / 0.18, 0, 1);
      const blockPulse = blockNorm * 0.42;
      const clashNorm = THREE.MathUtils.clamp((combatPose?.clashRecoilTimer ?? 0) / 0.24, 0, 1);
      const clashPulse = clashNorm * 0.5;

      this.torsoGroup.rotation.y = ik.torsoYaw + this.choreo.yaw + hitX * 0.26 * hitPulse - 0.18 * clashPulse;
      this.torsoGroup.rotation.x = ik.torsoPitch + this.choreo.pitch + hitZ * 0.28 * hitPulse + hitZ * 0.14 * blockPulse + hitZ * 0.15 * clashPulse;
      this.torsoGroup.rotation.z = -ik.torsoLeanX + this.choreo.lean - hitX * 0.22 * hitPulse - hitX * 0.08 * blockPulse;

      this.headGroup.rotation.y = this.choreo.headCounterYaw * 0.6;
      this.headGroup.rotation.x = this.choreo.headPitch * 0.45;

      this.bodyGroup.position.x = this.choreo.sideShift + hitX * 0.08 * hitPulse + hitX * 0.03 * blockPulse;
      this.bodyGroup.position.z = this.choreo.forwardShift * 0.65 + hitZ * 0.075 * hitPulse + hitZ * 0.035 * blockPulse;
      this.bodyGroup.position.y = baseBodyY - this.choreo.drop - stunNorm * 0.06 * tierScale;

      this.leftArmPivot.rotation.x =
        -0.25 - ik.torsoPitch * 0.8 + Math.sin(this.stridePhase) * (moveSpeed > 0.2 ? 0.2 : 0) + this.choreo.offArmPitch - Math.abs(hitZ) * 0.28 * hitPulse;
      this.leftArmPivot.rotation.y = -ik.torsoYaw * 0.4 + this.choreo.offArmYaw;
      this.leftArmPivot.rotation.z = -Math.abs(hitX) * 0.22 * hitPulse;

      this.leftLegPivot.rotation.y = this.choreo.legCounter + hitX * 0.14 * hitPulse;
      this.rightLegPivot.rotation.y = -this.choreo.legCounter - hitX * 0.14 * hitPulse;
      this.leftLegPivot.rotation.z = -this.choreo.lean * 0.38;
      this.rightLegPivot.rotation.z = this.choreo.lean * 0.38;
      this.leftLegPivot.rotation.x += this.choreo.legStrideOffset;
      this.rightLegPivot.rotation.x -= this.choreo.legStrideOffset * 0.7;

      this.capeMesh.rotation.x =
        0.2 +
        Math.min(0.55, moveSpeed * 0.09 + Math.abs(this.choreo.pitch) * 0.5 + Math.abs(hitZ) * 0.45 * hitPulse) +
        Math.sin(elapsedSec * 3.4) * 0.06;
      this.capeMesh.rotation.z = -this.choreo.yaw * 0.22 - hitX * 0.25 * hitPulse;

      this.orientSegment(
        this.upperArmGroup,
        ik.shoulderPos.x, ik.shoulderPos.y, ik.shoulderPos.z,
        ik.elbowPos.x, ik.elbowPos.y, ik.elbowPos.z,
      );
      this.orientSegment(
        this.forearmGroup,
        ik.elbowPos.x, ik.elbowPos.y, ik.elbowPos.z,
        ik.wristPos.x, ik.wristPos.y, ik.wristPos.z,
      );

      this.wristGroup.position.set(ik.wristPos.x, ik.wristPos.y, ik.wristPos.z);
      this.wristGroup.rotation.order = 'YXZ';
      this.wristGroup.rotation.set(ik.wristPitch, ik.wristYaw, ik.wristRoll);

      if (hitFlash > 0.01) {
        this.armorMat.color.copy(this.baseArmorColor).lerp(this.hitColor, hitFlash * 0.78);
        this.armorMat.emissive.copy(this.hitColor);
        this.armorMat.emissiveIntensity = hitFlash * 0.55;
      } else if (guardFlash > 0.01) {
        this.armorMat.color.copy(this.baseArmorColor).lerp(this.parryColor, guardFlash * 0.55);
        this.armorMat.emissive.copy(this.flashColor);
        this.armorMat.emissiveIntensity = guardFlash * 0.45;
      } else {
        this.armorMat.color.copy(this.baseArmorColor);
        this.armorMat.emissiveIntensity = 0;
      }
    }

    // Diegetic guard arc (player) or directional attack telegraph arc (enemy)
    if (guardMode !== GuardMode.NONE) {
      this.guardArcMat.opacity = guardMode === GuardMode.CIRCULAR_DEFLECTION ? 0.65 : 0.4;
      this.guardArcMat.color.setHex(
        guardMode === GuardMode.CIRCULAR_DEFLECTION ? 0x5ab2df : 0xd8a64a,
      );
      if (guardMode === GuardMode.HIGH) this.guardArcMesh.rotation.z = Math.PI * 0.5;
      else if (guardMode === GuardMode.LOW) this.guardArcMesh.rotation.z = -Math.PI * 0.5;
      else if (guardMode === GuardMode.LEFT) this.guardArcMesh.rotation.z = Math.PI;
      else if (guardMode === GuardMode.RIGHT) this.guardArcMesh.rotation.z = 0;
      else if (guardMode === GuardMode.CIRCULAR_DEFLECTION) this.guardArcMesh.rotation.z = elapsedSec * 12;
      else this.guardArcMesh.rotation.z = Math.sin(elapsedSec * 7) * 0.8;
    } else if (enemyTelegraphDir && enemyPhase === AttackPhase.WIND_UP) {
      this.guardArcMat.opacity = 0.72;
      this.guardArcMat.color.setHex(0xe84830);
      if (enemyTelegraphDir === 'HIGH') this.guardArcMesh.rotation.z = Math.PI * 0.5;
      else if (enemyTelegraphDir === 'LOW') this.guardArcMesh.rotation.z = -Math.PI * 0.5;
      else if (enemyTelegraphDir === 'LEFT') this.guardArcMesh.rotation.z = Math.PI;
      else if (enemyTelegraphDir === 'RIGHT') this.guardArcMesh.rotation.z = 0;
      else this.guardArcMesh.rotation.z = elapsedSec * 14;
    } else {
      this.guardArcMat.opacity = 0;
    }

    // Compute exact world-space sword blade root & tip segment
    this.root.updateMatrixWorld(true);
    if (this.customInstance) {
      this.customInstance.swordRootMarker.getWorldPosition(_hiltWorld);
      this.customInstance.swordTipMarker.getWorldPosition(_tipWorld);
    } else {
      this.swordRootMarker.getWorldPosition(_hiltWorld);
      this.swordTipMarker.getWorldPosition(_tipWorld);
    }
    bladeOut.ax = _hiltWorld.x; bladeOut.ay = _hiltWorld.y; bladeOut.az = _hiltWorld.z;
    bladeOut.bx = _tipWorld.x; bladeOut.by = _tipWorld.y; bladeOut.bz = _tipWorld.z;

    // Update dynamic ribbon trail history
    this.trailRootHist.copyWithin(3, 0, (TRAIL_SAMPLES - 1) * 3);
    this.trailTipHist.copyWithin(3, 0, (TRAIL_SAMPLES - 1) * 3);
    this.trailRootHist[0] = _hiltWorld.x;
    this.trailRootHist[1] = _hiltWorld.y;
    this.trailRootHist[2] = _hiltWorld.z;
    this.trailTipHist[0] = _tipWorld.x;
    this.trailTipHist[1] = _tipWorld.y;
    this.trailTipHist[2] = _tipWorld.z;
    if (this.trailFilled < TRAIL_SAMPLES) this.trailFilled++;

    const posAttr = this.trailMesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    let wi = 0;
    for (let i = 0; i < TRAIL_SAMPLES - 1; i++) {
      const i0 = Math.min(i, this.trailFilled - 1) * 3;
      const i1 = Math.min(i + 1, this.trailFilled - 1) * 3;
      // tri 1: r0, t0, t1
      arr[wi++] = this.trailRootHist[i0]; arr[wi++] = this.trailRootHist[i0 + 1]; arr[wi++] = this.trailRootHist[i0 + 2];
      arr[wi++] = this.trailTipHist[i0]; arr[wi++] = this.trailTipHist[i0 + 1]; arr[wi++] = this.trailTipHist[i0 + 2];
      arr[wi++] = this.trailTipHist[i1]; arr[wi++] = this.trailTipHist[i1 + 1]; arr[wi++] = this.trailTipHist[i1 + 2];
      // tri 2: r0, t1, r1
      arr[wi++] = this.trailRootHist[i0]; arr[wi++] = this.trailRootHist[i0 + 1]; arr[wi++] = this.trailRootHist[i0 + 2];
      arr[wi++] = this.trailTipHist[i1]; arr[wi++] = this.trailTipHist[i1 + 1]; arr[wi++] = this.trailTipHist[i1 + 2];
      arr[wi++] = this.trailRootHist[i1]; arr[wi++] = this.trailRootHist[i1 + 1]; arr[wi++] = this.trailRootHist[i1 + 2];
    }
    posAttr.needsUpdate = true;
    this.trailMat.color.setHex(trailColor);
    this.trailMat.opacity = trailIntensity * 0.44;
  }

  public dispose(): void {
    if (this.customInstance) {
      this.customInstance.dispose();
      this.customInstance = null;
      this.customAnim = null;
    }
    for (const d of this.disposables) d.dispose();
  }
}
