import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadCharacterBundle } from '../characters/CharacterAdapter';
import {
  CHARACTER_REGISTRY,
  CharacterAnimationInventory,
  CharacterDefinition,
} from '../characters/characterRegistry';
import { CharacterAnimationController } from './CharacterAnimationController';
import {
  CharacterInstance,
  CharacterModelLoader,
  GLBInspectionReport,
} from './CharacterModelLoader';

export interface FighterLoadStatus {
  id: string;
  loading: boolean;
  progress: number;
  ready: boolean;
  error: string | null;
  report: GLBInspectionReport | null;
  inventory: CharacterAnimationInventory | null;
}

export interface CharacterSelectState {
  selectedId: string;
  fighters: Record<string, FighterLoadStatus>;
}

interface FighterSlot {
  def: CharacterDefinition;
  pedestalGroup: THREE.Group;
  charPivot: THREE.Group;
  glowRingMat: THREE.MeshBasicMaterial;
  contactShadow: THREE.Mesh;
  instance: CharacterInstance | null;
  anim: CharacterAnimationController | null;
  sideSign: number; // -1 left (Immortal Vanguard), +1 right (Lost Warrior)
  userYaw: number;
  targetUserYaw: number;
  currentScale: number;
  currentPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  currentRingOpacity: number;
  loading: boolean;
  progress: number;
  ready: boolean;
  error: string | null;
  report: GLBInspectionReport | null;
  inventory: CharacterAnimationInventory | null;
}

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

function createDaisTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, size * 0.5);
  grad.addColorStop(0, '#443729');
  grad.addColorStop(0.55, '#2b2219');
  grad.addColorStop(0.86, '#1a140f');
  grad.addColorStop(1, '#110c09');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const rings = [0.22, 0.44, 0.68, 0.84, 0.94];
  for (const r of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.5 * r, 0, Math.PI * 2);
    ctx.strokeStyle =
      r === 0.84 ? 'rgba(227, 184, 100, 0.42)' : 'rgba(224, 198, 152, 0.14)';
    ctx.lineWidth = r === 0.84 ? 3 : 1.5;
    ctx.stroke();
  }

  // 16-point Persian rosette engraving
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(227, 184, 100, 0.13)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 42, Math.sin(a) * 42);
    ctx.lineTo(Math.cos(a) * 210, Math.sin(a) * 210);
    ctx.stroke();
  }
  ctx.restore();

  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle =
      Math.random() > 0.5 ? 'rgba(255,235,200,0.032)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    10,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, 'rgba(4, 2, 1, 0.82)');
  grad.addColorStop(0.45, 'rgba(6, 4, 2, 0.45)');
  grad.addColorStop(1, 'rgba(6, 4, 2, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Dual-warrior cinematic AAA fighting-game selection stage.
 * Displays BOTH Immortal Vanguard (default hero) and Lost Warrior simultaneously
 * inside a dark obsidian Persepolis sanctuary hall. Selecting a fighter sweeps
 * the camera, spotlight, and pedestal positions so the chosen warrior steps
 * forward into full-body hero focus while the other waits in cool rim shadow.
 *
 * Strictly decoupled from PersiaScene so the duel arena is NOT initialized
 * until the player presses Start Fight or Training Lab.
 */
export class CharacterSelectScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;
  private readonly modelLoader = new CharacterModelLoader();
  private readonly onStateChange: (state: CharacterSelectState) => void;

  private readonly slots = new Map<string, FighterSlot>();
  private selectedId: string;

  // Dynamic hero spotlight + colored accent rim that sweep on fighter switch
  private readonly heroSpot: THREE.SpotLight;
  private readonly heroSpotTarget = new THREE.Object3D();
  private readonly heroRim: THREE.DirectionalLight;
  private readonly targetRimColor = new THREE.Color(0x6fb8e8);

  // Subtle floating gold/ember dust motes
  private readonly dustCount = 160;
  private readonly dustPositions: Float32Array;
  private readonly dustGeo: THREE.BufferGeometry;
  private readonly dustMat: THREE.PointsMaterial;

  // Interactive mouse rotation & zoom for the currently selected fighter
  private targetZoom = 3.95;
  private currentZoom = 3.95;
  private isDragging = false;
  private lastPointerX = 0;

  private readonly camTargetPos = new THREE.Vector3(0, 1.32, 4.15);
  private readonly camTargetLook = new THREE.Vector3(0, 0.98, 0.35);
  private readonly currentLook = new THREE.Vector3(0, 0.98, 0.35);

  private frameId = 0;
  private lastFrameMs = performance.now();
  private elapsedSec = 0;
  private disposed = false;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly handleResize: () => void;
  private readonly handlePointerDown: (e: PointerEvent) => void;
  private readonly handlePointerMove: (e: PointerEvent) => void;
  private readonly handlePointerUp: () => void;
  private readonly handleWheel: (e: WheelEvent) => void;
  private readonly handleDblClick: () => void;
  private readonly handleContextLost: (e: Event) => void;

  constructor(
    container: HTMLElement,
    initialSelectedId: string,
    onStateChange: (state: CharacterSelectState) => void,
  ) {
    this.container = container;
    this.selectedId = initialSelectedId;
    this.onStateChange = onStateChange;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      Math.max(1, container.clientHeight || window.innerHeight),
    );
    container.appendChild(this.renderer.domElement);

    // Obsidian sanctuary atmosphere + depth fog matching horizon darkness
    this.scene.background = new THREE.Color(0x0b0806);
    this.scene.fog = new THREE.FogExp2(0x120d09, 0.062);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(35, w / h, 0.1, 60);
    this.camera.position.set(0, 1.32, 4.15);
    this.camera.lookAt(this.currentLook);

    // Dramatic Persian hall 3-point + sweeping hero spotlight
    const hemi = new THREE.HemisphereLight(0x88a9cc, 0x4e351c, 0.48);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffe0a6, 1.65);
    key.position.set(4.5, 6.2, 5.2);
    key.castShadow = !this.isSoftwareGl;
    key.shadow.mapSize.width = 1024;
    key.shadow.mapSize.height = 1024;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 22;
    const d = 4.2;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);

    this.scene.add(this.heroSpotTarget);
    this.heroSpot = new THREE.SpotLight(0xffdca0, 14, 16, Math.PI * 0.28, 0.58, 1.2);
    this.heroSpot.position.set(0, 4.6, 3.6);
    this.heroSpot.target = this.heroSpotTarget;
    this.scene.add(this.heroSpot);

    this.heroRim = new THREE.DirectionalLight(0x6fb8e8, 1.55);
    this.heroRim.position.set(-4.8, 3.4, -3.8);
    this.scene.add(this.heroRim);

    const warmFill = new THREE.DirectionalLight(0xb8753e, 0.62);
    warmFill.position.set(3.6, 1.6, -2.6);
    this.scene.add(warmFill);

    // Build shared sanctuary hall floor + curved Apadana-inspired colonnade
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const daisTex = createDaisTexture(maxAniso);
    const shadowTex = createContactShadowTexture();
    this.disposables.push(daisTex, shadowTex);

    const stoneDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1d1712,
      roughness: 0.88,
      metalness: 0.06,
    });
    const daisTopMat = new THREE.MeshStandardMaterial({
      map: daisTex,
      roughness: 0.66,
      metalness: 0.14,
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0xc29342,
      roughness: 0.3,
      metalness: 0.88,
    });
    const colMat = new THREE.MeshStandardMaterial({
      color: 0x261e16,
      roughness: 0.9,
      metalness: 0.05,
    });
    const brazierFlameMat = new THREE.MeshBasicMaterial({
      color: 0xffa642,
    });
    this.disposables.push(stoneDarkMat, daisTopMat, bronzeMat, colMat, brazierFlameMat);

    const floorGeo = new THREE.CircleGeometry(22, 64);
    floorGeo.rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(floorGeo, stoneDarkMat);
    floor.position.y = -0.22;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.disposables.push(floorGeo);

    // Subtle brass sanctuary arc inset on the floor behind both fighters
    const floorArcGeo = new THREE.RingGeometry(4.2, 4.26, 64, 1, 0, Math.PI * 2);
    floorArcGeo.rotateX(-Math.PI / 2);
    const floorArcMat = new THREE.MeshBasicMaterial({
      color: 0xd8a64a,
      transparent: true,
      opacity: 0.16,
    });
    const floorArc = new THREE.Mesh(floorArcGeo, floorArcMat);
    floorArc.position.y = -0.215;
    this.scene.add(floorArc);
    this.disposables.push(floorArcGeo, floorArcMat);

    // Background curved fluted columns + subtle fire braziers
    const colGeo = new THREE.CylinderGeometry(0.3, 0.35, 8.2, 14);
    const colBaseGeo = new THREE.BoxGeometry(0.92, 0.34, 0.92);
    const colCapGeo = new THREE.BoxGeometry(0.96, 0.28, 0.96);
    const brazierGeo = new THREE.CylinderGeometry(0.28, 0.16, 0.24, 10);
    const flameGeo = new THREE.ConeGeometry(0.14, 0.34, 7);
    this.disposables.push(colGeo, colBaseGeo, colCapGeo, brazierGeo, flameGeo);

    const colAngles = [-1.22, -0.82, -0.42, 0.0, 0.42, 0.82, 1.22];
    for (let i = 0; i < colAngles.length; i++) {
      const a = colAngles[i];
      const rx = Math.sin(a) * 7.6;
      const rz = -Math.cos(a) * 6.4 - 1.4;
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.set(rx, 3.88, rz);
      this.scene.add(col);
      const base = new THREE.Mesh(colBaseGeo, stoneDarkMat);
      base.position.set(rx, -0.05, rz);
      this.scene.add(base);
      const cap = new THREE.Mesh(colCapGeo, bronzeMat);
      cap.position.set(rx, 7.95, rz);
      this.scene.add(cap);

      // Pair of glowing bronze fire braziers framing the dual stage
      if (i === 1 || i === 5) {
        const bx = Math.sin(a) * 4.4;
        const bz = -Math.cos(a) * 3.1 - 0.6;
        const bowl = new THREE.Mesh(brazierGeo, bronzeMat);
        bowl.position.set(bx, 0.82, bz);
        this.scene.add(bowl);
        const stand = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.12, 1.0, 8),
          stoneDarkMat,
        );
        stand.position.set(bx, 0.28, bz);
        this.scene.add(stand);
        this.disposables.push(stand.geometry);
        const flame = new THREE.Mesh(flameGeo, brazierFlameMat);
        flame.position.set(bx, 1.08, bz);
        this.scene.add(flame);
      }
    }

    // Create the TWO dedicated fighter pedestals (shared geometry/materials)
    const step1Geo = new THREE.CylinderGeometry(1.16, 1.26, 0.12, 48);
    const step2Geo = new THREE.CylinderGeometry(0.96, 1.02, 0.1, 48);
    const trimGeo = new THREE.TorusGeometry(0.96, 0.018, 10, 64);
    trimGeo.rotateX(Math.PI / 2);
    const glowRingGeo = new THREE.RingGeometry(1.01, 1.15, 64);
    glowRingGeo.rotateX(-Math.PI / 2);
    const shadowGeo = new THREE.PlaneGeometry(1.72, 1.72);
    shadowGeo.rotateX(-Math.PI / 2);
    this.disposables.push(step1Geo, step2Geo, trimGeo, glowRingGeo, shadowGeo);

    CHARACTER_REGISTRY.forEach((def, idx) => {
      const sideSign = idx === 0 ? -1 : 1;
      const isSelected = def.id === this.selectedId;
      const pedGroup = new THREE.Group();

      const step1 = new THREE.Mesh(step1Geo, stoneDarkMat);
      step1.position.y = -0.16;
      step1.receiveShadow = true;
      pedGroup.add(step1);

      const step2 = new THREE.Mesh(step2Geo, [stoneDarkMat, daisTopMat, stoneDarkMat]);
      step2.position.y = -0.05;
      step2.receiveShadow = true;
      pedGroup.add(step2);

      const trim = new THREE.Mesh(trimGeo, bronzeMat);
      trim.position.y = 0.002;
      pedGroup.add(trim);

      const glowRingMat = new THREE.MeshBasicMaterial({
        color: def.accent.pedestalGlowHex,
        transparent: true,
        opacity: isSelected ? 0.58 : 0.08,
        side: THREE.DoubleSide,
      });
      this.disposables.push(glowRingMat);
      const glowRing = new THREE.Mesh(glowRingGeo, glowRingMat);
      glowRing.position.y = 0.006;
      pedGroup.add(glowRing);

      const shadowMat = new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.78,
      });
      this.disposables.push(shadowMat);
      const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
      contactShadow.position.y = 0.008;
      contactShadow.visible = false;
      pedGroup.add(contactShadow);

      const charPivot = new THREE.Group();
      pedGroup.add(charPivot);

      const startPos = isSelected
        ? new THREE.Vector3(0, 0, 0.85)
        : new THREE.Vector3(sideSign * 1.48, 0, -0.95);
      pedGroup.position.copy(startPos);
      this.scene.add(pedGroup);

      const defaultYaw = isSelected ? 0.22 : -sideSign * 0.42;

      this.slots.set(def.id, {
        def,
        pedestalGroup: pedGroup,
        charPivot,
        glowRingMat,
        contactShadow,
        instance: null,
        anim: null,
        sideSign,
        userYaw: defaultYaw,
        targetUserYaw: defaultYaw,
        currentScale: isSelected ? 1.0 : 0.9,
        currentPos: startPos.clone(),
        targetPos: startPos.clone(),
        currentRingOpacity: isSelected ? 0.58 : 0.08,
        loading: true,
        progress: 0,
        ready: false,
        error: null,
        report: null,
        inventory: null,
      });
    });

    // Subtle floating gold/amber dust motes across the hall
    this.dustPositions = new Float32Array(this.dustCount * 3);
    for (let i = 0; i < this.dustCount; i++) {
      this.dustPositions[i * 3] = (Math.random() - 0.5) * 9.5;
      this.dustPositions[i * 3 + 1] = 0.1 + Math.random() * 4.4;
      this.dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 6.5;
    }
    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    this.dustMat = new THREE.PointsMaterial({
      color: 0xeac476,
      size: 0.032,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dustPoints = new THREE.Points(this.dustGeo, this.dustMat);
    this.scene.add(dustPoints);
    this.disposables.push(this.dustGeo, this.dustMat);

    // Input & resize bindings
    this.handleResize = () => {
      const cw = this.container.clientWidth || window.innerWidth;
      const ch = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = cw / ch;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(cw, ch);
    };
    this.handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      this.isDragging = true;
      this.lastPointerX = e.clientX;
      this.renderer.domElement.setPointerCapture?.(e.pointerId);
    };
    this.handlePointerMove = (e: PointerEvent) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointerX;
      this.lastPointerX = e.clientX;
      const slot = this.slots.get(this.selectedId);
      if (slot) slot.targetUserYaw += dx * 0.011;
    };
    this.handlePointerUp = () => {
      this.isDragging = false;
    };
    this.handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.targetZoom = THREE.MathUtils.clamp(
        this.targetZoom + e.deltaY * 0.0022,
        2.5,
        5.2,
      );
    };
    this.handleDblClick = () => {
      this.resetView();
    };
    this.handleContextLost = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('resize', this.handleResize);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    dom.addEventListener('dblclick', this.handleDblClick);
    dom.addEventListener('webglcontextlost', this.handleContextLost);

    this.applySelectionTargets(true);
    this.emitState();
    void this.loadAllFighters();
    this.scheduleNext();
  }

  private async loadAllFighters(): Promise<void> {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    // Load the default selected fighter FIRST so Immortal Vanguard appears immediately,
    // then stream the secondary fighter (Lost Warrior) seamlessly in the background.
    const ordered = [...CHARACTER_REGISTRY].sort((a, b) =>
      a.id === this.selectedId ? -1 : b.id === this.selectedId ? 1 : 0,
    );

    for (const def of ordered) {
      if (this.disposed) return;
      const slot = this.slots.get(def.id);
      if (!slot) continue;

      try {
        const bundle = await loadCharacterBundle(this.modelLoader, def.id, maxAniso, {
          isOpponent: false,
          castShadow: !this.isSoftwareGl,
          receiveShadow: true,
          onProgress: (loaded, total) => {
            if (this.disposed || total <= 0) return;
            const pct = Math.min(99, Math.round((loaded / total) * 100));
            if (pct !== slot.progress) {
              slot.progress = pct;
              this.emitState();
            }
          },
        });
        if (this.disposed) {
          bundle.instance.dispose();
          return;
        }
        slot.instance = bundle.instance;
        slot.anim = new CharacterAnimationController(bundle.instance, {
          animationMap: bundle.definition.animationMap,
          animParams: bundle.definition.animParams,
        });
        slot.charPivot.add(bundle.instance.root);
        slot.contactShadow.visible = true;
        slot.loading = false;
        slot.progress = 100;
        slot.ready = true;
        slot.error = null;
        slot.report = bundle.report;
        slot.inventory = bundle.inventory;
      } catch (err: unknown) {
        if (this.disposed) return;
        slot.loading = false;
        slot.progress = 0;
        slot.ready = false;
        slot.error = err instanceof Error ? err.message : String(err);
      }
      this.emitState();
    }
  }

  private emitState(): void {
    const fighters: Record<string, FighterLoadStatus> = {};
    for (const [id, slot] of this.slots) {
      fighters[id] = {
        id,
        loading: slot.loading,
        progress: slot.progress,
        ready: slot.ready,
        error: slot.error,
        report: slot.report,
        inventory: slot.inventory,
      };
    }
    this.onStateChange({ selectedId: this.selectedId, fighters });
  }

  private applySelectionTargets(snapImmediate = false): void {
    for (const slot of this.slots.values()) {
      const isActive = slot.def.id === this.selectedId;
      if (isActive) {
        slot.targetPos.set(0, 0, 0.85);
        slot.targetUserYaw = slot.sideSign < 0 ? 0.2 : -0.2;
        this.targetRimColor.setHex(slot.def.accent.rimLightHex);
      } else {
        slot.targetPos.set(slot.sideSign * 1.48, 0, -0.95);
        slot.targetUserYaw = -slot.sideSign * 0.42;
      }
      if (snapImmediate) {
        slot.currentPos.copy(slot.targetPos);
        slot.pedestalGroup.position.copy(slot.targetPos);
        slot.userYaw = slot.targetUserYaw;
        slot.currentScale = isActive ? 1.0 : 0.9;
        slot.pedestalGroup.scale.setScalar(slot.currentScale);
        slot.currentRingOpacity = isActive ? 0.62 : 0.08;
        slot.glowRingMat.opacity = slot.currentRingOpacity;
        this.heroRim.color.copy(this.targetRimColor);
      }
    }
    this.emitState();
  }

  public setSelectedCharacter(characterId: string): void {
    if (this.disposed || !this.slots.has(characterId)) return;
    if (this.selectedId === characterId) return;
    this.selectedId = characterId;
    this.targetZoom = 3.95;
    this.applySelectionTargets(false);
  }

  public resetView(): void {
    this.targetZoom = 3.95;
    const slot = this.slots.get(this.selectedId);
    if (slot) slot.targetUserYaw = slot.sideSign < 0 ? 0.2 : -0.2;
  }

  private tick = (): void => {
    if (this.disposed) return;
    const nowMs = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.elapsedSec += dt;

    const damp = 1 - Math.exp(-5.8 * dt);
    const fastDamp = 1 - Math.exp(-9.0 * dt);

    // Smoothly transition both fighter pedestals, turntable rotations, and idle breathing
    for (const slot of this.slots.values()) {
      const isActive = slot.def.id === this.selectedId;
      slot.currentPos.lerp(slot.targetPos, damp);
      slot.pedestalGroup.position.copy(slot.currentPos);

      const targetScale = isActive ? 1.0 : 0.88;
      slot.currentScale += (targetScale - slot.currentScale) * damp;
      slot.pedestalGroup.scale.setScalar(slot.currentScale);

      const targetRing = isActive
        ? 0.52 + Math.sin(this.elapsedSec * 2.2) * 0.08
        : 0.07;
      slot.currentRingOpacity += (targetRing - slot.currentRingOpacity) * damp;
      slot.glowRingMat.opacity = slot.currentRingOpacity;

      if (isActive && !this.isDragging && slot.ready) {
        slot.targetUserYaw += dt * 0.07;
      }
      slot.userYaw += (slot.targetUserYaw - slot.userYaw) * fastDamp;
      slot.charPivot.rotation.y = slot.userYaw;

      // Always strictly grounded IDLE animation in preview (no auto-attack loops!)
      if (slot.anim) {
        slot.anim.updatePreview(dt, this.elapsedSec, 'idle');
      }
    }

    // Cinematic camera framing keeps hero front-center with rival silhouette behind
    this.currentZoom += (this.targetZoom - this.currentZoom) * fastDamp;
    const activeSlot = this.slots.get(this.selectedId);
    const panX = activeSlot ? -activeSlot.sideSign * 0.16 : 0;
    this.camTargetPos.set(
      panX + Math.sin(this.elapsedSec * 0.25) * 0.08,
      1.26 + (this.currentZoom - 3.95) * 0.16,
      0.85 + this.currentZoom,
    );
    this.camTargetLook.set(panX * 0.4, 0.96, 0.42);
    this.camera.position.lerp(this.camTargetPos, damp);
    this.currentLook.lerp(this.camTargetLook, damp);
    this.camera.lookAt(this.currentLook);

    this.heroSpotTarget.position.set(0, 0.95, 0.85);
    this.heroRim.color.lerp(this.targetRimColor, damp);

    // Drift golden sanctuary dust motes
    const pos = this.dustPositions;
    for (let i = 0; i < this.dustCount; i++) {
      const yi = i * 3 + 1;
      pos[yi] += dt * (0.04 + (i % 5) * 0.012);
      if (pos[yi] > 4.5) pos[yi] = 0.12;
      pos[i * 3] += Math.sin(this.elapsedSec * 0.4 + i) * dt * 0.018;
    }
    (this.dustGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    this.renderer.render(this.scene, this.camera);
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

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('dblclick', this.handleDblClick);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    for (const slot of this.slots.values()) {
      if (slot.instance) {
        slot.charPivot.remove(slot.instance.root);
        slot.instance.dispose();
        slot.instance = null;
        slot.anim = null;
      }
    }
    this.slots.clear();
    this.modelLoader.disposeAll();
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
