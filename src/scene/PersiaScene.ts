import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CombatAudio } from '../audio/CombatAudio';
import { loadCharacterBundle } from '../characters/CharacterAdapter';
import {
  CharacterAnimationInventory,
  CharacterDefinition,
  DEFAULT_PLAYABLE_CHARACTER_ID,
  getCharacterById,
  getDefaultPlayableCharacter,
} from '../characters/characterRegistry';
import { CombatEngine, RuntimeDebugTelemetry } from '../combat/CombatEngine';
import { DebugSnapshot, DefenseOutcome, GestureThresholds } from '../combat/types';
import {
  CharacterModelLoader,
  GLBInspectionReport,
} from './CharacterModelLoader';
import { buildPersepolisArena, PersepolisArenaHandle } from './PersepolisArena';
import { ArenaTextures, createArenaTextures } from './textures';
import { WarriorRig } from './WarriorRig';

interface SparkParticle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  maxLife: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  maxScale: number;
}

const MAX_PARTICLES = 96;
const MAX_RINGS = 6;

/** Detect software WebGL rasterizers strictly from GPU renderer string. */
function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class PersiaScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;
  private readonly textures: ArenaTextures;
  private readonly arena: PersepolisArenaHandle;
  private readonly playerRig: WarriorRig;
  private readonly enemyRig: WarriorRig;
  private readonly modelLoader = new CharacterModelLoader();
  public readonly selectedCharacterId: string;
  public playerCharacterDef: CharacterDefinition;
  public playerInventory: CharacterAnimationInventory | null = null;
  public modelInspectionReport: GLBInspectionReport | null = null;
  public modelLoadError: string | null = null;

  public readonly engine = new CombatEngine();
  public readonly audio = new CombatAudio();

  // Optional 3D debug gizmos (target orb, reach cage, intended vs actual sword trajectory lines)
  private readonly gizmoGroup = new THREE.Group();
  private readonly targetOrb: THREE.Mesh;
  private readonly reachCage: THREE.LineSegments;
  private readonly intendedTrailGeo: THREE.BufferGeometry;
  private readonly intendedTrailMat: THREE.LineBasicMaterial;
  private readonly intendedTrailLine: THREE.Line;
  private readonly intendedTrailBuf = new Float32Array(28 * 3);
  private readonly actualTrailGeo: THREE.BufferGeometry;
  private readonly actualTrailMat: THREE.LineBasicMaterial;
  private readonly actualTrailLine: THREE.Line;
  private readonly actualTrailBuf = new Float32Array(28 * 3);
  private debugTrailFilled = 0;
  public showGizmos = false;

  // Pooled spark & dust burst particles + expanding 3D impact shockwave rings
  private readonly particles: SparkParticle[] = [];
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly sparkPositions: Float32Array;
  private readonly sparkColors: Float32Array;
  private readonly sparkPoints: THREE.Points;
  private readonly shockRings: ShockRing[] = [];
  private readonly shockRingGeo: THREE.RingGeometry;

  // Camera & juice state
  private frameId = 0;
  private lastFrameMs = performance.now();
  private hitstopTimer = 0;
  private shakeAmount = 0;
  private fovPunch = 0;
  private readonly baseFov = 48;
  private readonly camTargetPos = new THREE.Vector3(0, 3.2, 8.2);
  private readonly camLookAt = new THREE.Vector3(0, 1.35, 0);
  private readonly _curLookAt = new THREE.Vector3(0, 1.35, 0);
  private readonly _tmpV = new THREE.Vector3();
  private readonly _handWorldV = new THREE.Vector3();
  private readonly _tipWorldV = new THREE.Vector3();
  private readonly _targetWorldV = new THREE.Vector3();
  private readonly prevEnemyPos = new THREE.Vector3();
  private enemyPosInit = false;

  private lastHudPushMs = 0;
  private onSnapshot: (snap: DebugSnapshot) => void;
  private disposed = false;

  // Event handler refs for cleanup
  private readonly handleResize: () => void;
  private readonly handleKeyDown: (e: KeyboardEvent) => void;
  private readonly handleKeyUp: (e: KeyboardEvent) => void;
  private readonly handleBlur: () => void;
  private readonly handleContextLost: (e: Event) => void;

  constructor(
    container: HTMLElement,
    onSnapshot: (snap: DebugSnapshot) => void,
    selectedCharacterId = DEFAULT_PLAYABLE_CHARACTER_ID,
  ) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    const def = getCharacterById(selectedCharacterId);
    this.playerCharacterDef =
      def && def.availability === 'available' ? def : getDefaultPlayableCharacter();
    this.selectedCharacterId = this.playerCharacterDef.id;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    // Warm golden Persepolis daylight sky + matching horizon haze
    const skyColor = 0xcfb996;
    this.scene.background = new THREE.Color(skyColor);
    this.scene.fog = new THREE.FogExp2(0xd6bf9a, 0.0102);

    // Procedural studio environment map for crisp metallic shamshir & gold reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      48,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.15,
      260,
    );
    this.camera.position.set(5.5, 4.2, 11.2);
    this.camera.lookAt(0, 1.4, -0.5);

    // ─── BALANCED WARM/COOL PERSEPOLIS LIGHTING RIG ──────────────────────
    const hemi = new THREE.HemisphereLight(0xaad1ee, 0xa87c49, 0.72);
    hemi.position.set(0, 40, 0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe6b5, 2.25);
    sun.position.set(16, 24, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    const d = 18;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 70;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x9bc4e8, 0.85);
    rim.position.set(-14, 10, -18);
    this.scene.add(rim);

    // ─── BUILD ARENA & WARRIORS ──────────────────────────────────────────
    this.textures = createArenaTextures(this.renderer);
    this.arena = buildPersepolisArena(this.textures);
    this.scene.add(this.arena.group);

    this.playerRig = new WarriorRig(
      {
        tunic: 0x204d75, // royal lapis blue
        cape: 0xa82e24,  // crimson sash
        armor: 0x7b5c34, // oiled bronze
        gold: 0xd9a84c,
        skin: 0xb9855a,
        blade: 0xe3e6ec,
        hasShield: false,
      },
      this.textures.contactShadow,
    );
    this.scene.add(this.playerRig.root, this.playerRig.trailMesh);

    this.enemyRig = new WarriorRig(
      {
        tunic: 0x5d1f18, // dark terracotta crimson
        cape: 0x23201b,
        armor: 0x5c4732, // dark bronze
        gold: 0xc99640,
        skin: 0xab774f,
        blade: 0xd6d2c8,
        hasShield: true,
      },
      this.textures.contactShadow,
    );
    this.scene.add(this.enemyRig.root, this.enemyRig.trailMesh);

    // Asynchronously load primary rigged /untitled-rig-gltf.glb (fallback: /arenasoldier.glb -> procedural rigs)
    this.loadCustomCharacters();

    // ─── 3D DEBUG GIZMOS (Target Orb + Constrained Reach Box) ────────────
    this.targetOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x5ab2df, wireframe: false, transparent: true, opacity: 0.9 }),
    );
    const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.9, 1.44, 0.99));
    this.reachCage = new THREE.LineSegments(
      boxGeo,
      new THREE.LineBasicMaterial({ color: 0xd8a64a, transparent: true, opacity: 0.45 }),
    );
    this.reachCage.position.set(-0.1, 1.2, 0.66);
    this.gizmoGroup.add(this.targetOrb, this.reachCage);
    this.gizmoGroup.visible = false;
    this.scene.add(this.gizmoGroup);

    // World-space intended target trajectory (cyan) vs actual blade-tip trajectory (emerald)
    this.intendedTrailGeo = new THREE.BufferGeometry();
    this.intendedTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.intendedTrailBuf, 3));
    this.intendedTrailMat = new THREE.LineBasicMaterial({ color: 0x5ab2df, transparent: true, opacity: 0.85 });
    this.intendedTrailLine = new THREE.Line(this.intendedTrailGeo, this.intendedTrailMat);
    this.intendedTrailLine.frustumCulled = false;
    this.intendedTrailLine.visible = false;

    this.actualTrailGeo = new THREE.BufferGeometry();
    this.actualTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.actualTrailBuf, 3));
    this.actualTrailMat = new THREE.LineBasicMaterial({ color: 0x45d48a, transparent: true, opacity: 0.9 });
    this.actualTrailLine = new THREE.Line(this.actualTrailGeo, this.actualTrailMat);
    this.actualTrailLine.frustumCulled = false;
    this.actualTrailLine.visible = false;
    this.scene.add(this.intendedTrailLine, this.actualTrailLine);

    // ─── POOLED SPARK & DUST PARTICLE BURSTS ─────────────────────────────
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1 });
    }
    this.sparkPositions = new Float32Array(MAX_PARTICLES * 3);
    this.sparkColors = new Float32Array(MAX_PARTICLES * 3);
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(this.sparkColors, 3));
    this.sparkPoints = new THREE.Points(
      this.sparkGeo,
      new THREE.PointsMaterial({
        size: 0.14,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.sparkPoints.frustumCulled = false;
    this.scene.add(this.sparkPoints);

    // Pre-allocated expanding additive 3D shockwave ring pool
    this.shockRingGeo = new THREE.RingGeometry(0.18, 0.27, 32);
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd078,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.shockRingGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockRings.push({ mesh, mat, life: 0, maxLife: 0.28, maxScale: 3.5 });
    }

    // Wire combat audio & juice callbacks
    this.engine.callbacks = {
      onHitImpact: (pt, isHeavy, isPlayerAttack) => {
        this.audio.playHit(isHeavy);
        // Layered V2 impact VFX: hot core sparks + bright metallic flecks + shockwave ring
        const core = isPlayerAttack ? 0xffbd62 : 0xd94a38;
        this.spawnBurst(pt, isHeavy ? 28 : 13, core);
        this.spawnBurst(pt, isHeavy ? 14 : 6, isHeavy ? 0xfff0bd : 0xf6d8a0);
        if (isHeavy) {
          this.spawnShockRing(pt, isPlayerAttack ? 0xffcc70 : 0xe85a40, 4.2, 0.3);
          this.fovPunch = Math.max(this.fovPunch, 2.2);
        } else {
          this.spawnShockRing(pt, core, 2.0, 0.18);
        }
      },
      onClash: (pt, isPerfect) => {
        this.audio.playClash(isPerfect);
        // Perfect parries burst cool electric-cyan flash; steel clashes emit warm bronze sparks
        this.spawnBurst(pt, isPerfect ? 34 : 18, isPerfect ? 0x78d8ff : 0xffd078);
        if (isPerfect) {
          this.spawnBurst(pt, 14, 0xe9f8ff);
          this.spawnShockRing(pt, 0x72d8ff, 5.2, 0.34);
          this.fovPunch = Math.max(this.fovPunch, 3.0);
        } else {
          this.spawnShockRing(pt, 0xffd98a, 2.6, 0.2);
        }
      },
      onWallImpact: (pt) => {
        this.audio.playWallClang();
        this.spawnBurst(pt, 12, 0xd8c296);
        this.spawnShockRing(pt, 0xd8c296, 1.9, 0.2);
      },
      onSwing: (vel, isHeavy) => {
        this.audio.playSwing(vel, isHeavy);
      },
      onGuardBreak: (isEnemy) => {
        this.audio.playGuardBreak();
        const pt = (isEnemy ? this.engine.enemyVis.position : this.engine.playerVis.position).clone().setY(1.3);
        this.spawnBurst(pt, 26, isEnemy ? 0x5ab2df : 0xe0553e);
        this.spawnShockRing(pt, isEnemy ? 0x62cbff : 0xe85540, 5.6, 0.38);
        this.fovPunch = Math.max(this.fovPunch, 3.4);
      },
      onFootstep: () => {
        this.audio.playFootstep();
      },
      onOutcome: (victory) => {
        this.audio.playOutcomeHorn(victory);
      },
      onShake: (amt) => {
        this.shakeAmount = Math.max(this.shakeAmount, amt);
      },
      onHitstop: (dur) => {
        this.hitstopTimer = Math.max(this.hitstopTimer, dur);
      },
    };

    // Pre-warm shaders once on real GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind input & resize listeners
    this.handleResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    this.handleKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.audio.unlock();
      this.engine.sampler.onKeyDown(e.code);
    };

    this.handleKeyUp = (e: KeyboardEvent) => {
      this.engine.sampler.onKeyUp(e.code);
    };

    this.handleBlur = () => {
      this.engine.sampler.clearHeld();
    };

    this.handleContextLost = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    this.scheduleNext();
  }

  private spawnBurst(pt: THREE.Vector3, count: number, colorHex: number): void {
    const col = new THREE.Color(colorHex);
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      const p = this.particles[i];
      if (p.life > 0) continue;
      p.x = pt.x;
      p.y = pt.y;
      p.z = pt.z;
      const theta = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 5.2;
      p.vx = Math.cos(theta) * spd;
      p.vy = 1.0 + Math.random() * 4.2;
      p.vz = Math.sin(theta) * spd;
      p.maxLife = 0.25 + Math.random() * 0.35;
      p.life = p.maxLife;
      this.sparkColors[i * 3] = col.r;
      this.sparkColors[i * 3 + 1] = col.g;
      this.sparkColors[i * 3 + 2] = col.b;
      spawned++;
    }
    (this.sparkGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= 11.5 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        this.sparkPositions[i * 3] = p.x;
        this.sparkPositions[i * 3 + 1] = p.y;
        this.sparkPositions[i * 3 + 2] = p.z;
      } else {
        this.sparkPositions[i * 3 + 1] = -20;
      }
    }
    (this.sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Update expanding camera-facing impact shockwave rings
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = this.shockRings[i];
      if (r.life > 0) {
        r.life -= dt;
        const t = Math.max(0, 1 - r.life / r.maxLife);
        const eased = 1 - Math.pow(1 - t, 3);
        const sc = 0.5 + eased * r.maxScale;
        r.mesh.scale.set(sc, sc, 1);
        r.mat.opacity = Math.max(0, (1 - t) * 0.78);
        r.mesh.quaternion.copy(this.camera.quaternion);
        if (r.life <= 0) r.mesh.visible = false;
      }
    }
  }

  private spawnShockRing(pt: THREE.Vector3, colorHex: number, maxScale: number, duration: number): void {
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = this.shockRings[i];
      if (r.life > 0) continue;
      r.mesh.position.copy(pt);
      r.mesh.scale.set(0.5, 0.5, 1);
      r.mesh.quaternion.copy(this.camera.quaternion);
      r.mat.color.setHex(colorHex);
      r.mat.opacity = 0.8;
      r.maxScale = maxScale;
      r.maxLife = duration;
      r.life = duration;
      r.mesh.visible = true;
      return;
    }
  }

  private updateCamera(dt: number): void {
    const pv = this.engine.playerVis;
    const ev = this.engine.enemyVis;

    if (this.engine.mode === 'title') {
      const t = this.engine.elapsedSec * 0.16;
      const radius = 10.6;
      this.camTargetPos.set(Math.sin(t + 0.5) * radius, 4.1 + Math.sin(t * 1.4) * 0.4, Math.cos(t + 0.5) * radius * 0.85);
      this.camLookAt.set(0, 1.85, -3.5);
    } else {
      // Dynamic lock-on duel framing keeping both warriors & Apadana clearly in shot,
      // adjusting smoothly during close-quarters combat without fighting character facing.
      const midX = (pv.position.x + ev.position.x) * 0.5;
      const midZ = (pv.position.z + ev.position.z) * 0.5;
      const pairDist = Math.hypot(ev.position.x - pv.position.x, ev.position.z - pv.position.z);
      const backX = -Math.sin(pv.yaw);
      const backZ = -Math.cos(pv.yaw);
      const sideX = Math.cos(pv.yaw);
      const sideZ = -Math.sin(pv.yaw);
      const camBack = THREE.MathUtils.clamp(3.9 + pairDist * 0.24, 4.15, 5.6);
      const camHeight = THREE.MathUtils.clamp(2.35 + pairDist * 0.08, 2.45, 2.95);

      this.camTargetPos.set(
        pv.position.x + backX * camBack + sideX * 0.95,
        camHeight,
        pv.position.z + backZ * camBack + sideZ * 0.95,
      );
      this.camLookAt.set(midX, 1.28, midZ);
    }

    const alpha = 1 - Math.exp(-6.5 * dt);
    this.camera.position.lerp(this.camTargetPos, alpha);
    this._curLookAt.lerp(this.camLookAt, alpha);

    // Decaying camera shake on heavy strikes/parries
    if (this.shakeAmount > 0.002) {
      const sx = (Math.random() - 0.5) * this.shakeAmount;
      const sy = (Math.random() - 0.5) * this.shakeAmount;
      this.camera.position.x += sx;
      this.camera.position.y += sy;
      this.shakeAmount *= Math.exp(-14 * dt);
    } else {
      this.shakeAmount = 0;
    }
    // Micro-FOV punch on heavy strikes, guard breaks, and perfect parries
    if (this.fovPunch > 0.02) {
      this.fovPunch *= Math.exp(-10 * dt);
      const desiredFov = this.baseFov - this.fovPunch;
      if (Math.abs(this.camera.fov - desiredFov) > 0.02) {
        this.camera.fov = desiredFov;
        this.camera.updateProjectionMatrix();
      }
    } else if (Math.abs(this.camera.fov - this.baseFov) > 0.02) {
      this.fovPunch = 0;
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(this._curLookAt);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const nowMs = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    let simDt = rawDt;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      simDt = rawDt * 0.08;
    }

    this.engine.step(simDt, nowMs);
    this.arena.update(this.engine.elapsedSec);

    const pv = this.engine.playerVis;
    const ev = this.engine.enemyVis;

    // Derive enemy local directional movement (+X right, +Y forward) relative to opponent-facing frame
    let enemyMoveX = 0;
    let enemyMoveY = 0;
    if (this.enemyPosInit && simDt > 0.0005) {
      const dx = (ev.position.x - this.prevEnemyPos.x) / simDt;
      const dz = (ev.position.z - this.prevEnemyPos.z) / simDt;
      const fwdX = Math.sin(ev.yaw);
      const fwdZ = Math.cos(ev.yaw);
      const rightX = -Math.cos(ev.yaw);
      const rightZ = Math.sin(ev.yaw);
      enemyMoveY = THREE.MathUtils.clamp((dx * fwdX + dz * fwdZ) / 2.4, -1, 1);
      enemyMoveX = THREE.MathUtils.clamp((dx * rightX + dz * rightZ) / 2.4, -1, 1);
    }
    this.prevEnemyPos.copy(ev.position);
    this.enemyPosInit = true;

    this.playerRig.sync(
      pv.position,
      pv.yaw,
      pv.swordController.ikPose,
      pv.moveSpeed,
      this.engine.elapsedSec,
      pv.hitFlash,
      pv.guardFlash,
      pv.weaponTrailColor,
      pv.trailIntensity,
      pv.bladeSegment,
      pv.guardMode,
      null,
      ev.phase,
      simDt,
      {
        attackId: this.engine.attackExecutor.activeAttack?.id,
        attackGesture: this.engine.attackExecutor.activeAttack?.gesture,
        attackPhase: this.engine.attackExecutor.phase,
        attackProgress: this.engine.attackExecutor.progress,
        staggerTimer: pv.staggerTimer,
        hitReactDirection: pv.hitReactDirection,
        hitImpactLevel: pv.hitImpactLevel,
        hitRegion: pv.hitRegion,
        blockRecoilTimer: pv.blockRecoilTimer,
        clashRecoilTimer: pv.clashRecoilTimer,
        moveX: this.engine.sampler.state.moveX,
        moveY: this.engine.sampler.state.moveY,
        ikPose: pv.swordController.ikPose,
        isParry: pv.guardFlash > 0.72,
        isGuardBreak:
          this.engine.lastDefenseOutcome === DefenseOutcome.GUARD_BREAK && pv.staggerTimer > 0,
      },
    );

    this.enemyRig.sync(
      ev.position,
      ev.yaw,
      ev.swordController.ikPose,
      ev.moveSpeed,
      this.engine.elapsedSec,
      ev.hitFlash,
      ev.guardFlash,
      ev.weaponTrailColor,
      ev.isSwinging ? 0.92 : 0.08,
      ev.bladeSegment,
      ev.guardMode,
      ev.attackDir,
      ev.phase,
      simDt,
      {
        attackDir: ev.attackDir,
        attackPhase: ev.phase,
        attackProgress: ev.phaseProgress,
        staggerTimer: ev.staggerTimer,
        hitReactDirection: ev.hitReactDirection,
        hitImpactLevel: ev.hitImpactLevel,
        hitRegion: ev.hitRegion,
        clashRecoilTimer: ev.clashRecoilTimer,
        moveX: enemyMoveX,
        moveY: enemyMoveY,
        ikPose: ev.swordController.ikPose,
        isGuardBreak: this.engine.enemyPosture === 0 && ev.staggerTimer > 0.9,
      },
    );

    // Sync optional 3D IK target gizmos & intended-vs-actual blade trajectory lines
    const showDbg = this.showGizmos && this.engine.mode !== 'title';
    this.gizmoGroup.visible = showDbg;
    this.intendedTrailLine.visible = showDbg;
    this.actualTrailLine.visible = showDbg;
    if (showDbg) {
      this.gizmoGroup.position.copy(pv.position);
      this.gizmoGroup.rotation.y = pv.yaw;
      // Convert combat target space (+X right) -> Three.js character space (-X right)
      this.targetOrb.position.set(
        -pv.swordController.targetX,
        pv.swordController.targetY,
        pv.swordController.targetZ,
      );
      this.gizmoGroup.updateMatrixWorld(true);
      this.targetOrb.getWorldPosition(this._targetWorldV);
      this.playerRig.getBladeTipWorldPosition(this._tipWorldV);

      const trailCount = 28;
      this.intendedTrailBuf.copyWithin(3, 0, (trailCount - 1) * 3);
      this.actualTrailBuf.copyWithin(3, 0, (trailCount - 1) * 3);
      this.intendedTrailBuf[0] = this._targetWorldV.x;
      this.intendedTrailBuf[1] = this._targetWorldV.y;
      this.intendedTrailBuf[2] = this._targetWorldV.z;
      this.actualTrailBuf[0] = this._tipWorldV.x;
      this.actualTrailBuf[1] = this._tipWorldV.y;
      this.actualTrailBuf[2] = this._tipWorldV.z;
      if (this.debugTrailFilled < trailCount) {
        for (let i = this.debugTrailFilled; i < trailCount; i++) {
          this.intendedTrailBuf[i * 3] = this._targetWorldV.x;
          this.intendedTrailBuf[i * 3 + 1] = this._targetWorldV.y;
          this.intendedTrailBuf[i * 3 + 2] = this._targetWorldV.z;
          this.actualTrailBuf[i * 3] = this._tipWorldV.x;
          this.actualTrailBuf[i * 3 + 1] = this._tipWorldV.y;
          this.actualTrailBuf[i * 3 + 2] = this._tipWorldV.z;
        }
        this.debugTrailFilled++;
      }
      (this.intendedTrailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.actualTrailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      void this._tmpV;
    } else {
      this.debugTrailFilled = 0;
    }

    this.updateParticles(rawDt);
    this.updateCamera(rawDt);
    this.renderer.render(this.scene, this.camera);

    // Throttle React snapshot updates (~20Hz) so 60fps WebGL loop never stalls React
    if (nowMs - this.lastHudPushMs >= 48) {
      this.lastHudPushMs = nowMs;
      this.onSnapshot(this.buildLiveSnapshot());
    }

    this.scheduleNext();
  };

  private scheduleNext(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private buildLiveSnapshot(): DebugSnapshot {
    const anim = this.playerRig.getAnimationTelemetry();
    this.playerRig.getHandWorldPosition(this._handWorldV);
    this.playerRig.getBladeTipWorldPosition(this._tipWorldV);
    const runtime: RuntimeDebugTelemetry = {
      animationState: anim.animationState,
      activeClip: anim.activeClip,
      attackClipWeight: anim.attackClipWeight,
      walkClipWeight: anim.walkClipWeight,
      ikInfluence: anim.ikInfluence,
      handWorldPos: { x: this._handWorldV.x, y: this._handWorldV.y, z: this._handWorldV.z },
      bladeTipWorldPos: { x: this._tipWorldV.x, y: this._tipWorldV.y, z: this._tipWorldV.z },
    };
    return this.engine.buildDebugSnapshot(runtime);
  }

  public startMode(mode: 'title' | 'duel' | 'training', round = 1): void {
    this.audio.unlock();
    this.engine.startMode(mode, round);
    this.onSnapshot(this.buildLiveSnapshot());
  }

  public setPaused(p: boolean): void {
    this.engine.paused = p;
    this.onSnapshot(this.buildLiveSnapshot());
  }

  public setMuted(m: boolean): void {
    this.audio.setMuted(m);
  }

  public updateThresholds(partial: Partial<GestureThresholds>): void {
    this.engine.updateThresholds(partial);
  }

  private loadCustomCharacters(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const loadPair = async () => {
      try {
        const playerBundle = await loadCharacterBundle(
          this.modelLoader,
          this.selectedCharacterId,
          maxAniso,
          {
            isOpponent: false,
            castShadow: !this.isSoftwareGl,
            receiveShadow: true,
          },
        );
        if (this.disposed) {
          playerBundle.instance.dispose();
          return;
        }
        this.playerCharacterDef = playerBundle.definition;
        this.playerInventory = playerBundle.inventory;
        this.modelInspectionReport = playerBundle.report;
        this.modelLoadError = null;
        this.playerRig.attachCustomCharacter(playerBundle.instance, {
          animationMap: playerBundle.definition.animationMap,
          animParams: playerBundle.definition.animParams,
        });

        // Opponent uses the verified baseline fighter with material desaturation
        // for clear silhouette readability against the selected player fighter.
        const opponentId = DEFAULT_PLAYABLE_CHARACTER_ID;
        const enemyBundle = await loadCharacterBundle(
          this.modelLoader,
          opponentId,
          maxAniso,
          {
            isOpponent: true,
            castShadow: !this.isSoftwareGl,
            receiveShadow: true,
          },
        );
        if (this.disposed) {
          enemyBundle.instance.dispose();
          return;
        }
        this.enemyRig.attachCustomCharacter(enemyBundle.instance, {
          animationMap: enemyBundle.definition.animationMap,
          animParams: enemyBundle.definition.animParams,
        });
      } catch (err: unknown) {
        if (!this.disposed) {
          const msg = err instanceof Error ? err.message : String(err);
          this.modelLoadError = msg;
          console.warn('[Project Persia] CharacterAdapter load failed, using procedural fallback rigs:', msg);
        }
      }
    };
    void loadPair();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.playerRig.dispose();
    this.enemyRig.dispose();
    this.modelLoader.disposeAll();
    this.arena.dispose();
    this.textures.dispose();
    this.sparkGeo.dispose();
    this.shockRingGeo.dispose();
    this.intendedTrailGeo.dispose();
    this.intendedTrailMat.dispose();
    this.actualTrailGeo.dispose();
    this.actualTrailMat.dispose();
    for (const r of this.shockRings) r.mat.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
