import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { CharacterWeaponConfig } from '../characters/characterRegistry';

export type CharacterRigMode = 'skinned' | 'static-glb';
export type WeaponAttachmentMode = 'separate-mesh' | 'bone-child' | 'fused-in-mesh' | 'none';

export interface GLBTextureInfo {
  role: 'baseColor' | 'metallicRoughness' | 'normal' | 'emissive' | 'ao' | 'other';
  width: number;
  height: number;
  colorSpace: string;
}

export interface AnimationClipInfo {
  name: string;
  durationSec: number;
  channelCount: number;
  animatedBones: string[];
  hasHipsTranslation: boolean;
}

export interface HumanoidBoneMap {
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  spine1: THREE.Bone | null;
  spine2: THREE.Bone | null;
  neck: THREE.Bone | null;
  head: THREE.Bone | null;
  leftShoulder: THREE.Bone | null;
  leftArm: THREE.Bone | null;
  leftForeArm: THREE.Bone | null;
  leftHand: THREE.Bone | null;
  rightShoulder: THREE.Bone | null;
  rightArm: THREE.Bone | null;
  rightForeArm: THREE.Bone | null;
  rightHand: THREE.Bone | null;
  leftUpLeg: THREE.Bone | null;
  leftLeg: THREE.Bone | null;
  leftFoot: THREE.Bone | null;
  leftToeBase: THREE.Bone | null;
  rightUpLeg: THREE.Bone | null;
  rightLeg: THREE.Bone | null;
  rightFoot: THREE.Bone | null;
  rightToeBase: THREE.Bone | null;
}

export interface GLBInspectionReport {
  url: string;
  meshNames: string[];
  meshCount: number;
  skinnedMeshCount: number;
  vertexCount: number;
  triangleCount: number;
  materialCount: number;
  textures: GLBTextureInfo[];
  hasSkeleton: boolean;
  skinCount: number;
  boneCount: number;
  boneNames: string[];
  mappedBones: Record<string, string | null>;
  missingCoreBones: string[];
  hasSkinWeights: boolean;
  zeroWeightVertices: number;
  weaponAttachment: WeaponAttachmentMode;
  weaponWeightSummary: string;
  animationClips: string[];
  animationDetails: AnimationClipInfo[];
  rawBoxMin: [number, number, number];
  rawBoxMax: [number, number, number];
  rawSize: [number, number, number];
  normalizedScale: number;
  originOffset: [number, number, number];
  rigMode: CharacterRigMode;
  hasBakedWeaponProtrusion: boolean;
  bakedBladeRootLocal: [number, number, number] | null;
  bakedBladeTipLocal: [number, number, number] | null;
  suitabilityNote: string;
}

export interface ArmBindMetrics {
  upperArmLen: number;
  foreArmLen: number;
  /** Unit vector along blade (hilt -> tip) in rightHand bone local space */
  bladeDirHandLocal: THREE.Vector3;
  /** Unit vector from rightArm -> rightForeArm in character pivot space */
  restUpperDirChar: THREE.Vector3;
  /** Unit vector from rightForeArm -> rightHand in character pivot space */
  restForeDirChar: THREE.Vector3;
  /** Root node rotation offset in case exporter used Z-up armature (e.g. -90° X) */
  hasNonIdentityRest: boolean;
}

export interface CharacterInstance {
  root: THREE.Group;
  modelPivot: THREE.Group;
  modelRoot: THREE.Object3D;
  rigMode: CharacterRigMode;
  weaponAttachment: WeaponAttachmentMode;
  materials: THREE.MeshStandardMaterial[];
  baseColors: THREE.Color[];
  baseEmissives: THREE.Color[];
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
  bones: Map<string, THREE.Bone>;
  boneMap: HumanoidBoneMap;
  skeletons: THREE.Skeleton[];
  swordRootMarker: THREE.Object3D;
  swordTipMarker: THREE.Object3D;
  armBind: ArmBindMetrics | null;
  desaturation: number;
  setDesaturation: (amount: number) => void;
  dispose: () => void;
}

export interface LoadedCharacterAsset {
  gltf: GLTF;
  report: GLBInspectionReport;
  disposed: boolean;
}

export interface CreateInstanceOptions {
  targetHeight?: number;
  desaturation?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  positionOffset?: [number, number, number];
  rotationOffsetDeg?: [number, number, number];
  forwardAxis?: '+Z' | '-Z' | '+X' | '-X';
  envMapIntensity?: number;
  doubleSideBlend?: boolean;
  weaponConfig?: CharacterWeaponConfig;
}

const DEFAULT_TARGET_HEIGHT = 1.85;
export const DEFAULT_OPPONENT_DESATURATION = 0.22;

THREE.Cache.enabled = true;

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Resolve humanoid bone map from actual GLB hierarchy (handles ArcadeRig,
 * Mixamo, Rigify, Unreal, and generic glTF naming without assuming prefixes).
 */
export function buildHumanoidBoneMap(bones: Map<string, THREE.Bone>): HumanoidBoneMap {
  const find = (patterns: RegExp[]): THREE.Bone | null => {
    for (const pat of patterns) {
      for (const [name, bone] of bones) {
        if (pat.test(name)) return bone;
      }
    }
    return null;
  };

  return {
    hips: find([/^hips$/i, /pelvis/i, /^bones\.?001$/i, /^waist$/i, /hips/i]),
    spine: find([/^spine$/i, /^spine_?01$/i, /spine$/i]),
    spine1: find([/^spine1$/i, /^spine_?02$/i, /^spine\.?001$/i, /abdomen/i]),
    spine2: find([/^spine2$/i, /^spine_?03$/i, /^spine\.?002$/i, /upperchest/i, /chest/i]),
    neck: find([/^neck$/i, /^neck_?01$/i, /^bones\.?075$/i, /neck/i]),
    head: find([/^head$/i, /head(?!.*(top|end|leaf|\.\d))/i]),
    leftShoulder: find([/^leftshoulder$/i, /^clavicle_l$/i, /^l\.shoulder$/i, /clavicle.*l$/i, /shoulder\.l/i, /left.*shoulder/i]),
    leftArm: find([/^leftarm$/i, /^upperarm_l$/i, /^l\.arm$/i, /left.*upperarm/i, /upperarm\.l/i, /arm\.l$/i]),
    leftForeArm: find([/^leftforearm$/i, /^lowerarm_l$/i, /^l\.arm\.?001$/i, /left.*lowerarm/i, /forearm\.l/i]),
    leftHand: find([/^lefthand$/i, /^hand_l$/i, /^l\.hand$/i, /left.*hand(?!.*(end|leaf))/i, /hand\.l$/i]),
    rightShoulder: find([/^rightshoulder$/i, /^clavicle_r$/i, /^r\.shoulder$/i, /clavicle.*r$/i, /shoulder\.r/i, /right.*shoulder/i]),
    rightArm: find([/^rightarm$/i, /^upperarm_r$/i, /^r\.arm$/i, /right.*upperarm/i, /upperarm\.r/i, /arm\.r$/i]),
    rightForeArm: find([/^rightforearm$/i, /^lowerarm_r$/i, /^r\.arm\.?001$/i, /right.*lowerarm/i, /forearm\.r/i]),
    rightHand: find([/^righthand$/i, /^hand_r$/i, /^r\.hand$/i, /right.*hand(?!.*(end|leaf))/i, /hand\.r$/i]),
    leftUpLeg: find([/^leftupleg$/i, /^thigh_l$/i, /^l\.leg$/i, /left.*thigh/i, /thigh\.l/i]),
    leftLeg: find([/^leftleg$/i, /^calf_l$/i, /^l\.leg\.?001$/i, /left.*calf/i, /left.*shin/i, /shin\.l/i]),
    leftFoot: find([/^leftfoot$/i, /^foot_l$/i, /^l\.foot$/i, /left.*ankle/i, /foot\.l/i]),
    leftToeBase: find([/^lefttoebase$/i, /^ball_l$/i, /^l\.foot\.?001$/i, /left.*toe(?!.*(end|leaf))/i, /toe\.l/i]),
    rightUpLeg: find([/^rightupleg$/i, /^thigh_r$/i, /^r\.leg$/i, /right.*thigh/i, /thigh\.r/i]),
    rightLeg: find([/^rightleg$/i, /^calf_r$/i, /^r\.leg\.?001$/i, /right.*calf/i, /right.*shin/i, /shin\.r/i]),
    rightFoot: find([/^rightfoot$/i, /^foot_r$/i, /^r\.foot$/i, /right.*ankle/i, /foot\.r/i]),
    rightToeBase: find([/^righttoebase$/i, /^ball_r$/i, /^r\.foot\.?001$/i, /right.*toe(?!.*(end|leaf))/i, /toe\.r/i]),
  };
}

/**
 * Detect baked weapon protrusion (such as the right-hand sword fused into mesh_0)
 * in raw bind-pose mesh coordinates and summarize skin-weight ownership if skinned.
 */
function detectBakedBlade(scene: THREE.Object3D): {
  found: boolean;
  root: [number, number, number] | null;
  tip: [number, number, number] | null;
  weightSummary: string;
} {
  let primaryMesh: THREE.Mesh | null = null;
  scene.traverse((obj) => {
    if (!primaryMesh && obj instanceof THREE.Mesh && obj.geometry?.attributes?.position) {
      primaryMesh = obj;
    }
  });
  if (!primaryMesh) {
    return { found: false, root: null, tip: null, weightSummary: 'No mesh found' };
  }

  const mesh = primaryMesh as THREE.Mesh;
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  if (size.y < 0.01) {
    return { found: false, root: null, tip: null, weightSummary: 'Degenerate bounds' };
  }

  let bestScore = -1e9;
  let tipX = 0;
  let tipY = 0;
  let tipZ = 0;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const normX = v.x / size.y;
    const normZ = v.z / size.y;
    const normY = (v.y - box.min.y) / size.y;
    if (normY > 0.15 && normY < 0.72 && normX < -0.35 && normZ > 0.2) {
      const score = normZ - normX;
      if (score > bestScore) {
        bestScore = score;
        tipX = v.x;
        tipY = v.y;
        tipZ = v.z;
      }
    }
  }

  if (bestScore < 0.75) {
    return { found: false, root: null, tip: null, weightSummary: 'No protruding blade detected' };
  }

  // Approximate hilt centroid along right hand grip region
  let hx = 0;
  let hy = 0;
  let hz = 0;
  let hCount = 0;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const normX = v.x / size.y;
    const normY = (v.y - box.min.y) / size.y;
    const normZ = v.z / size.y;
    if (normX < -0.31 && normX > -0.4 && normY > 0.4 && normY < 0.54 && normZ > 0.04 && normZ < 0.18) {
      hx += v.x;
      hy += v.y;
      hz += v.z;
      hCount++;
    }
  }

  const rootPt: [number, number, number] =
    hCount >= 5
      ? [hx / hCount, hy / hCount, hz / hCount]
      : [tipX * 0.55, tipY + size.y * 0.12, tipZ * 0.22];

  // Inspect blade skin weights if skinned mesh
  let weightSummary = 'Unrigged static blade';
  if (
    mesh instanceof THREE.SkinnedMesh &&
    mesh.skeleton &&
    mesh.geometry.attributes.skinIndex &&
    mesh.geometry.attributes.skinWeight
  ) {
    const si = mesh.geometry.attributes.skinIndex as THREE.BufferAttribute;
    const sw = mesh.geometry.attributes.skinWeight as THREE.BufferAttribute;
    const totals = new Map<string, number>();
    let bladeVerts = 0;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      if (px < -0.42 && pz > 0.18) {
        bladeVerts++;
        for (let k = 0; k < 4; k++) {
          const w = sw.getComponent(i, k);
          if (w > 0.01) {
            const jIdx = si.getComponent(i, k);
            const bName = mesh.skeleton.bones[jIdx]?.name || `joint_${jIdx}`;
            totals.set(bName, (totals.get(bName) || 0) + w);
          }
        }
      }
    }
    if (bladeVerts > 0) {
      weightSummary = Array.from(totals.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k, sum]) => `${k} ${((sum / bladeVerts) * 100).toFixed(1)}%`)
        .join(', ');
    }
  }

  return {
    found: true,
    root: rootPt,
    tip: [tipX, tipY, tipZ],
    weightSummary,
  };
}

/**
 * Luminance-preserving saturation reduction injected via MeshStandardMaterial
 * onBeforeCompile so 4K textures remain shared on GPU and player stays untouched.
 */
function configureMaterialDesaturation(
  mat: THREE.MeshStandardMaterial,
  initialDesaturation: number,
): { setDesaturation: (amount: number) => void } {
  const uniforms = {
    uDesaturation: { value: THREE.MathUtils.clamp(initialDesaturation, 0, 1) },
  };
  mat.userData.desaturationUniform = uniforms.uDesaturation;
  mat.customProgramCacheKey = () => 'persia-char-desat-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDesaturation = uniforms.uDesaturation;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
uniform float uDesaturation;`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
if (uDesaturation > 0.001) {
  float _luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(_luma), uDesaturation);
}`,
    );
  };
  mat.needsUpdate = true;

  return {
    setDesaturation: (amount: number) => {
      uniforms.uDesaturation.value = THREE.MathUtils.clamp(amount, 0, 1);
    },
  };
}

export class CharacterModelLoader {
  private readonly loader = new GLTFLoader();
  private dracoLoader: DRACOLoader | null = null;
  private readonly cache = new Map<string, Promise<LoadedCharacterAsset>>();
  private readonly resolvedAssets = new Map<string, LoadedCharacterAsset>();

  constructor() {
    // Zero-network local Meshopt decoder ready for future compressed character GLBs
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  /** Optional Draco configuration for future Draco-compressed GLBs (no fetches on uncompressed files). */
  public configureDraco(decoderPath: string): void {
    if (!this.dracoLoader) {
      this.dracoLoader = new DRACOLoader();
      this.loader.setDRACOLoader(this.dracoLoader);
    }
    this.dracoLoader.setDecoderPath(decoderPath);
  }

  /**
   * Load and parse a GLB asset.
   *
   * Large binaries (> 20 MiB, such as LostWarrior.glb at 199,219,552 bytes) are
   * fetched in sequential 12 MiB HTTP Range chunks (206 Partial Content) so every
   * response stays safely below Cloud Run's 32 MiB HTTP/1.1 non-chunked response
   * limit — preventing HTTP 500 Internal Server Error on the preview proxy.
   */
  public async load(
    url = '/arenasoldier-animated.glb',
    maxAnisotropy = 4,
    onProgress?: (loadedBytes: number, totalBytes: number) => void,
  ): Promise<LoadedCharacterAsset> {
    const existing = this.cache.get(url);
    if (existing) return existing;

    const promise = this.loadInternal(url, maxAnisotropy, onProgress).catch((err) => {
      this.cache.delete(url);
      throw err;
    });

    this.cache.set(url, promise);
    return promise;
  }

  private async fetchRangeChunk(
    url: string,
    start: number,
    end: number,
    maxRetries = 2,
  ): Promise<Uint8Array> {
    const expectedLen = end - start + 1;
    let lastErr: unknown = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const res = await fetch(url, {
          headers: { Range: `bytes=${start}-${end}` },
          cache: 'no-store',
        });
        if (res.status !== 206 && res.status !== 200) {
          throw new Error(`HTTP ${res.status} ${res.statusText || ''} for bytes ${start}-${end}`);
        }
        const buf = new Uint8Array(await res.arrayBuffer());
        if (res.status === 206 && buf.byteLength !== expectedLen) {
          throw new Error(`Incomplete chunk: got ${buf.byteLength} of ${expectedLen} bytes`);
        }
        return buf;
      } catch (err) {
        lastErr = err;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        }
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  private async loadInternal(
    url: string,
    maxAnisotropy: number,
    onProgress?: (loadedBytes: number, totalBytes: number) => void,
  ): Promise<LoadedCharacterAsset> {
    const CHUNK_THRESHOLD_BYTES = 20 * 1024 * 1024; // 20 MiB
    const CHUNK_SIZE_BYTES = 12 * 1024 * 1024;      // 12 MiB (safely below 32 MiB proxy limit)
    const PROBE_END = 1023;                         // 1 KiB probe avoids sirv/Vite 0-0 quirks

    // Probe with a tiny 1 KiB Range GET (never triggers a 190 MiB response).
    let probeRes: Response;
    try {
      probeRes = await fetch(url, {
        headers: { Range: `bytes=0-${PROBE_END}` },
        cache: 'no-store',
      });
    } catch (err) {
      throw new Error(`Network error probing ${url}: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (!probeRes.ok && probeRes.status !== 206) {
      throw new Error(`HTTP ${probeRes.status} ${probeRes.statusText || ''} loading ${url}`);
    }

    let totalBytes = 0;
    const contentRange = probeRes.headers.get('content-range');
    const crMatch = contentRange ? /\/(\d+)$/.exec(contentRange) : null;
    if (crMatch) {
      totalBytes = Number(crMatch[1]);
    } else if (probeRes.status !== 206) {
      const cl = Number(probeRes.headers.get('content-length') || '0');
      if (cl > 0) totalBytes = cl;
    }

    const firstChunk = new Uint8Array(await probeRes.arrayBuffer());

    // Guard immediately against Git LFS text pointers or HTML error pages
    if (firstChunk.byteLength >= 16) {
      const headAscii = String.fromCharCode(
        firstChunk[0], firstChunk[1], firstChunk[2], firstChunk[3],
        firstChunk[4], firstChunk[5], firstChunk[6], firstChunk[7],
      );
      if (headAscii.startsWith('version ')) {
        throw new Error(`Received Git LFS pointer instead of binary GLB from ${url}`);
      }
      if (firstChunk[0] !== 0x67 || firstChunk[1] !== 0x6c || firstChunk[2] !== 0x54 || firstChunk[3] !== 0x46) {
        throw new Error(`Invalid GLB header (not glTF binary) from ${url}`);
      }
    }

    // Small GLBs (e.g. arenasoldier-animated.glb at 8.1 MiB) or cross-origin 206
    // responses where CORS hides Content-Range load directly via GLTFLoader.
    if (
      (probeRes.status === 200 && firstChunk.byteLength === totalBytes) ||
      (totalBytes > 0 && totalBytes <= CHUNK_THRESHOLD_BYTES) ||
      (probeRes.status === 206 && !crMatch)
    ) {
      if (probeRes.status === 200 && firstChunk.byteLength > 0) {
        const basePath = url.includes('/') ? url.slice(0, url.lastIndexOf('/') + 1) : '';
        const gltf = await new Promise<GLTF>((resolve, reject) => {
          this.loader.parse(firstChunk.buffer, basePath, resolve, reject);
        });
        onProgress?.(firstChunk.byteLength, firstChunk.byteLength);
        const report = this.inspectAsset(url, gltf, maxAnisotropy);
        const asset: LoadedCharacterAsset = { gltf, report, disposed: false };
        this.resolvedAssets.set(url, asset);
        return asset;
      }

      const gltf = await new Promise<GLTF>((resolve, reject) => {
        this.loader.load(
          url,
          resolve,
          (evt) => {
            if (evt.lengthComputable && evt.total > 0) {
              onProgress?.(evt.loaded, evt.total);
            }
          },
          reject,
        );
      });
      onProgress?.(totalBytes || 1, totalBytes || 1);
      const report = this.inspectAsset(url, gltf, maxAnisotropy);
      const asset: LoadedCharacterAsset = { gltf, report, disposed: false };
      this.resolvedAssets.set(url, asset);
      return asset;
    }

    // Large GLB (> 20 MiB): assemble sequentially via 12 MiB HTTP 206 Range requests
    if (totalBytes <= 0) {
      throw new Error(`Missing Content-Range total byte length for large GLB at ${url}`);
    }

    const assembled = new Uint8Array(totalBytes);
    assembled.set(firstChunk, 0);
    let offset = firstChunk.byteLength;
    onProgress?.(offset, totalBytes);

    while (offset < totalBytes) {
      const end = Math.min(totalBytes - 1, offset + CHUNK_SIZE_BYTES - 1);
      const chunk = await this.fetchRangeChunk(url, offset, end);
      if (chunk.byteLength === 0) {
        throw new Error(`Unexpected empty chunk at byte ${offset} for ${url}`);
      }
      const copyLen = Math.min(chunk.byteLength, totalBytes - offset);
      assembled.set(chunk.subarray(0, copyLen), offset);
      offset += copyLen;
      onProgress?.(offset, totalBytes);
    }

    if (offset !== totalBytes) {
      throw new Error(`Incomplete GLB assembly: ${offset} / ${totalBytes} bytes from ${url}`);
    }

    const basePath = url.includes('/') ? url.slice(0, url.lastIndexOf('/') + 1) : '';
    const gltf = await new Promise<GLTF>((resolve, reject) => {
      this.loader.parse(assembled.buffer, basePath, resolve, reject);
    });

    const report = this.inspectAsset(url, gltf, maxAnisotropy);
    const asset: LoadedCharacterAsset = { gltf, report, disposed: false };
    this.resolvedAssets.set(url, asset);
    return asset;
  }

  private inspectAsset(url: string, gltf: GLTF, maxAnisotropy: number): GLBInspectionReport {
    const root = gltf.scene;
    const meshNames: string[] = [];
    const materialsSet = new Set<THREE.Material>();
    const texturesInfo: GLBTextureInfo[] = [];
    const seenTextures = new Set<THREE.Texture>();
    const bonesByName = new Map<string, THREE.Bone>();
    const skinSet = new Set<THREE.Skeleton>();
    let skinnedMeshCount = 0;
    let vertexCount = 0;
    let triangleCount = 0;
    let hasSkinWeights = false;
    let zeroWeightVertices = 0;
    let hasSeparateWeaponMesh = false;
    let hasBoneChildWeapon = false;

    const registerTex = (
      tex: THREE.Texture | null | undefined,
      role: GLBTextureInfo['role'],
    ) => {
      if (!tex || seenTextures.has(tex)) return;
      seenTextures.add(tex);
      tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
      const img = tex.image as { width?: number; height?: number } | undefined;
      texturesInfo.push({
        role,
        width: img?.width ?? 0,
        height: img?.height ?? 0,
        colorSpace: String(tex.colorSpace ?? ''),
      });
    };

    root.traverse((obj) => {
      if (obj instanceof THREE.Bone && obj.name) {
        bonesByName.set(obj.name, obj);
      }
      if (obj instanceof THREE.Mesh) {
        meshNames.push(obj.name || '(unnamed_mesh)');
        if (/sword|blade|weapon|shamshir|saber/i.test(obj.name)) {
          hasSeparateWeaponMesh = true;
          if (obj.parent instanceof THREE.Bone) hasBoneChildWeapon = true;
        }
        const geo = obj.geometry;
        if (geo) {
          const pos = geo.attributes.position;
          if (pos) vertexCount += pos.count;
          if (geo.index) triangleCount += Math.round(geo.index.count / 3);
          else if (pos) triangleCount += Math.round(pos.count / 3);
          if (geo.attributes.skinIndex && geo.attributes.skinWeight) {
            hasSkinWeights = true;
            const sw = geo.attributes.skinWeight as THREE.BufferAttribute;
            for (let i = 0; i < sw.count; i++) {
              const s = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
              if (s < 0.001) zeroWeightVertices++;
            }
          }
        }
        if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
          skinnedMeshCount++;
          skinSet.add(obj.skeleton);
          for (const b of obj.skeleton.bones) {
            if (b.name) bonesByName.set(b.name, b);
          }
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          materialsSet.add(m);
          if (m instanceof THREE.MeshStandardMaterial) {
            registerTex(m.map, 'baseColor');
            registerTex(m.roughnessMap || m.metalnessMap, 'metallicRoughness');
            registerTex(m.normalMap, 'normal');
            registerTex(m.emissiveMap, 'emissive');
            registerTex(m.aoMap, 'ao');
          }
        }
      }
    });

    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const normalizedScale = size.y > 0.001 ? DEFAULT_TARGET_HEIGHT / size.y : 1;
    const originOffset: [number, number, number] = [0, round3(-box.min.y), 0];

    const hasSkeleton = skinSet.size > 0 && bonesByName.size > 0 && hasSkinWeights;
    const rigMode: CharacterRigMode = hasSkeleton ? 'skinned' : 'static-glb';

    const boneMap = buildHumanoidBoneMap(bonesByName);
    const mappedBones: Record<string, string | null> = {};
    const requiredKeys: Array<keyof HumanoidBoneMap> = [
      'hips', 'spine', 'neck', 'head',
      'leftArm', 'leftForeArm', 'leftHand',
      'rightArm', 'rightForeArm', 'rightHand',
      'leftUpLeg', 'leftLeg', 'leftFoot',
      'rightUpLeg', 'rightLeg', 'rightFoot',
    ];
    const missingCoreBones: string[] = [];
    for (const [k, v] of Object.entries(boneMap)) {
      mappedBones[k] = v?.name ?? null;
    }
    for (const k of requiredKeys) {
      if (!boneMap[k]) missingCoreBones.push(k);
    }

    // Inspect embedded animation clips & affected bones
    const animationDetails: AnimationClipInfo[] = (gltf.animations || []).map((clip) => {
      const boneSet = new Set<string>();
      let hasHipsTranslation = false;
      for (const track of clip.tracks) {
        const dotIdx = track.name.indexOf('.');
        const nodeName = dotIdx >= 0 ? track.name.slice(0, dotIdx) : track.name;
        const prop = dotIdx >= 0 ? track.name.slice(dotIdx + 1) : '';
        boneSet.add(nodeName);
        if (/hips/i.test(nodeName) && prop.startsWith('position')) {
          hasHipsTranslation = true;
        }
      }
      return {
        name: clip.name || '(unnamed_clip)',
        durationSec: round3(clip.duration),
        channelCount: clip.tracks.length,
        animatedBones: Array.from(boneSet),
        hasHipsTranslation,
      };
    });

    const baked = detectBakedBlade(root);
    let weaponAttachment: WeaponAttachmentMode = 'none';
    if (hasBoneChildWeapon) weaponAttachment = 'bone-child';
    else if (hasSeparateWeaponMesh) weaponAttachment = 'separate-mesh';
    else if (baked.found) weaponAttachment = 'fused-in-mesh';

    const suitabilityNote = hasSkeleton
      ? `Rigged humanoid verified: ${bonesByName.size} bones, ${skinnedMeshCount} skinned mesh, ${zeroWeightVertices} zero-weight verts, ${animationDetails.length} clip(s) [${animationDetails.map((a) => `${a.name} ${a.durationSec}s`).join(', ')}]. Weapon is ${weaponAttachment} (${baked.weightSummary}).`
      : `Static unrigged mesh (${vertexCount} verts, ${triangleCount} tris). Whole-body kinematic fallback active.`;

    return {
      url,
      meshNames,
      meshCount: meshNames.length,
      skinnedMeshCount,
      vertexCount,
      triangleCount,
      materialCount: materialsSet.size,
      textures: texturesInfo,
      hasSkeleton,
      skinCount: skinSet.size,
      boneCount: bonesByName.size,
      boneNames: Array.from(bonesByName.keys()),
      mappedBones,
      missingCoreBones,
      hasSkinWeights,
      zeroWeightVertices,
      weaponAttachment,
      weaponWeightSummary: baked.weightSummary,
      animationClips: animationDetails.map((c) => c.name),
      animationDetails,
      rawBoxMin: [round3(box.min.x), round3(box.min.y), round3(box.min.z)],
      rawBoxMax: [round3(box.max.x), round3(box.max.y), round3(box.max.z)],
      rawSize: [round3(size.x), round3(size.y), round3(size.z)],
      normalizedScale: round3(normalizedScale),
      originOffset,
      rigMode,
      hasBakedWeaponProtrusion: baked.found,
      bakedBladeRootLocal: baked.root ? [round3(baked.root[0]), round3(baked.root[1]), round3(baked.root[2])] : null,
      bakedBladeTipLocal: baked.tip ? [round3(baked.tip[0]), round3(baked.tip[1]), round3(baked.tip[2])] : null,
      suitabilityNote,
    };
  }

  /**
   * Build an independent character instance via SkeletonUtils.clone (when skinned).
   * Shares BufferGeometry & 4K GPU textures across player & opponent while cloning
   * independent skeletons, AnimationMixers, and MeshStandardMaterial instances.
   */
  public createInstance(
    asset: LoadedCharacterAsset,
    options: CreateInstanceOptions = {},
  ): CharacterInstance {
    const {
      targetHeight = DEFAULT_TARGET_HEIGHT,
      desaturation = 0,
      castShadow = true,
      receiveShadow = true,
      positionOffset = [0, 0, 0],
      rotationOffsetDeg = [0, 0, 0],
      forwardAxis = '+Z',
      envMapIntensity = 0.85,
      doubleSideBlend = false,
      weaponConfig,
    } = options;

    const { gltf, report } = asset;
    const isSkinned = report.rigMode === 'skinned';
    const cloned = isSkinned ? SkeletonUtils.clone(gltf.scene) : gltf.scene.clone(true);

    const root = new THREE.Group();
    const modelPivot = new THREE.Group();
    root.add(modelPivot);
    modelPivot.add(cloned);

    // Normalize scale & align authored forward axis / offsets while keeping soles flush at y = 0
    const rawHeight = Math.max(0.001, report.rawSize[1]);
    const scale = targetHeight / rawHeight;
    cloned.scale.setScalar(scale);

    const forwardYaw =
      forwardAxis === '-Z'
        ? Math.PI
        : forwardAxis === '+X'
          ? -Math.PI / 2
          : forwardAxis === '-X'
            ? Math.PI / 2
            : 0;
    const deg2rad = Math.PI / 180;
    cloned.rotation.order = 'YXZ';
    cloned.rotation.set(
      rotationOffsetDeg[0] * deg2rad,
      forwardYaw + rotationOffsetDeg[1] * deg2rad,
      rotationOffsetDeg[2] * deg2rad,
    );
    cloned.position.set(
      positionOffset[0],
      -report.rawBoxMin[1] * scale + positionOffset[1],
      positionOffset[2],
    );

    const materials: THREE.MeshStandardMaterial[] = [];
    const baseColors: THREE.Color[] = [];
    const baseEmissives: THREE.Color[] = [];
    const desatSetters: Array<(amt: number) => void> = [];
    const bones = new Map<string, THREE.Bone>();
    const skeletons: THREE.Skeleton[] = [];

    cloned.traverse((obj) => {
      if (obj instanceof THREE.Bone && obj.name) {
        bones.set(obj.name, obj);
      }
      if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
        skeletons.push(obj.skeleton);
        // Prevent frustum clipping when skeletal animations extend arms/sword outside bind box
        obj.frustumCulled = false;
      }
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = castShadow;
        obj.receiveShadow = receiveShadow;
        const cloneMat = (src: THREE.Material): THREE.Material => {
          if (src instanceof THREE.MeshStandardMaterial) {
            const mat = src.clone();
            mat.envMapIntensity = envMapIntensity;
            if (doubleSideBlend && mat.transparent) {
              mat.side = THREE.DoubleSide;
              mat.depthWrite = false;
            }
            const setter = configureMaterialDesaturation(mat, desaturation);
            desatSetters.push(setter.setDesaturation);
            materials.push(mat);
            baseColors.push(mat.color.clone());
            baseEmissives.push(mat.emissive.clone());
            return mat;
          }
          return src.clone();
        };

        obj.material = Array.isArray(obj.material)
          ? obj.material.map(cloneMat)
          : cloneMat(obj.material);
      }
    });

    const boneMap = buildHumanoidBoneMap(bones);
    const mixer = isSkinned && gltf.animations.length > 0
      ? new THREE.AnimationMixer(cloned)
      : null;

    // Exact weapon marker attachment:
    // For skinned rigs with a RightHand bone, convert bind-pose blade root/tip
    // into RightHand's local space and parent markers directly to RightHand so
    // trails & collisions track the swinging sword frame-accurately!
    const swordRootMarker = new THREE.Object3D();
    const swordTipMarker = new THREE.Object3D();
    let attachedWeaponMode = report.weaponAttachment;

    // Optional reparenting of a separate authored weapon node (e.g. LostWarrior's
    // drawn Sword node inside back scabbard Sword.003) cleanly onto rightHand.
    let reparentedWeapon = false;
    if (
      weaponConfig?.mode === 'reparent-to-right-hand' &&
      weaponConfig.weaponNodeName &&
      isSkinned &&
      boneMap.rightHand
    ) {
      const targetName = weaponConfig.weaponNodeName;
      let swordNode: THREE.Object3D | null = null;
      cloned.traverse((obj) => {
        if (!swordNode && obj.name === targetName) swordNode = obj;
      });
      if (swordNode) {
        const wNode = swordNode as THREE.Object3D;
        root.updateMatrixWorld(true);
        const handWorldScale = new THREE.Vector3();
        boneMap.rightHand.getWorldScale(handWorldScale);
        const safeHandScale = Math.max(0.0001, handWorldScale.y);
        const bRootArr = weaponConfig.bladeLocalRoot ?? [0, -0.5, 0];
        const bTipArr = weaponConfig.bladeLocalTip ?? [0, -4.3, 0];
        const localBladeLen = Math.max(
          0.001,
          Math.hypot(
            bTipArr[0] - bRootArr[0],
            bTipArr[1] - bRootArr[1],
            bTipArr[2] - bRootArr[2],
          ),
        );
        const desiredWorldBladeLen = weaponConfig.bladeLengthMeters ?? 1.05;
        const desiredLocalScale = desiredWorldBladeLen / localBladeLen / safeHandScale;

        wNode.parent?.remove(wNode);
        wNode.scale.setScalar(desiredLocalScale);
        const offset = weaponConfig.localOffset ?? [0, 0.08, 0.03];
        const rotDeg = weaponConfig.localRotationDeg ?? [90, 0, 0];
        const d2r = Math.PI / 180;
        wNode.position.set(offset[0] / safeHandScale, offset[1] / safeHandScale, offset[2] / safeHandScale);
        wNode.rotation.order = 'YXZ';
        wNode.rotation.set(rotDeg[0] * d2r, rotDeg[1] * d2r, rotDeg[2] * d2r);
        boneMap.rightHand.add(wNode);

        swordRootMarker.position.set(bRootArr[0], bRootArr[1], bRootArr[2]);
        swordTipMarker.position.set(bTipArr[0], bTipArr[1], bTipArr[2]);
        wNode.add(swordRootMarker, swordTipMarker);

        reparentedWeapon = true;
        attachedWeaponMode = 'bone-child';
      }
    }

    if (!reparentedWeapon) {
      if (report.bakedBladeRootLocal && report.bakedBladeTipLocal) {
        const rootWorld = new THREE.Vector3(
          report.bakedBladeRootLocal[0] * scale,
          (report.bakedBladeRootLocal[1] - report.rawBoxMin[1]) * scale,
          report.bakedBladeRootLocal[2] * scale,
        );
        const tipWorld = new THREE.Vector3(
          report.bakedBladeTipLocal[0] * scale,
          (report.bakedBladeTipLocal[1] - report.rawBoxMin[1]) * scale,
          report.bakedBladeTipLocal[2] * scale,
        );

        if (isSkinned && boneMap.rightHand) {
          root.updateMatrixWorld(true);
          boneMap.rightHand.worldToLocal(rootWorld);
          boneMap.rightHand.worldToLocal(tipWorld);
          swordRootMarker.position.copy(rootWorld);
          swordTipMarker.position.copy(tipWorld);
          boneMap.rightHand.add(swordRootMarker, swordTipMarker);
        } else {
          swordRootMarker.position.copy(rootWorld);
          swordTipMarker.position.copy(tipWorld);
          modelPivot.add(swordRootMarker, swordTipMarker);
        }
      } else if (isSkinned && boneMap.rightHand) {
        swordRootMarker.position.set(0, 0.08, 0.05);
        swordTipMarker.position.set(0, 0.95, 0.2);
        boneMap.rightHand.add(swordRootMarker, swordTipMarker);
      } else {
        swordRootMarker.position.set(-0.55, 1.05, 0.25);
        swordTipMarker.position.set(-0.85, 1.15, 1.18);
        modelPivot.add(swordRootMarker, swordTipMarker);
      }
    }

    // Compute exact bind-pose right-arm & blade metrics in character space for
    // skeleton-agnostic analytical 2-bone IK (handles UE5 Z-up rigs & ArcadeRig!)
    let armBind: ArmBindMetrics | null = null;
    if (isSkinned && boneMap.rightArm && boneMap.rightForeArm && boneMap.rightHand) {
      root.updateMatrixWorld(true);
      const invPivotQ = new THREE.Quaternion();
      modelPivot.getWorldQuaternion(invPivotQ).invert();
      const invPivotMat = new THREE.Matrix4().copy(modelPivot.matrixWorld).invert();

      const pSh = new THREE.Vector3();
      const pEl = new THREE.Vector3();
      const pHa = new THREE.Vector3();
      boneMap.rightArm.getWorldPosition(pSh).applyMatrix4(invPivotMat);
      boneMap.rightForeArm.getWorldPosition(pEl).applyMatrix4(invPivotMat);
      boneMap.rightHand.getWorldPosition(pHa).applyMatrix4(invPivotMat);

      const uVec = new THREE.Vector3().subVectors(pEl, pSh);
      const fVec = new THREE.Vector3().subVectors(pHa, pEl);
      const upperArmLen = Math.max(0.12, uVec.length());
      const foreArmLen = Math.max(0.12, fVec.length());

      const bladeDirHandLocal = new THREE.Vector3();
      if (reparentedWeapon) {
        root.updateMatrixWorld(true);
        const rW = new THREE.Vector3();
        const tW = new THREE.Vector3();
        swordRootMarker.getWorldPosition(rW);
        swordTipMarker.getWorldPosition(tW);
        boneMap.rightHand.worldToLocal(rW);
        boneMap.rightHand.worldToLocal(tW);
        bladeDirHandLocal.subVectors(tW, rW).normalize();
      } else {
        bladeDirHandLocal
          .subVectors(swordTipMarker.position, swordRootMarker.position)
          .normalize();
      }
      if (bladeDirHandLocal.lengthSq() < 0.0001) {
        bladeDirHandLocal.set(0, 0, 1);
      }

      const idQ = new THREE.Quaternion();
      let hasNonIdentityRest = false;
      for (const b of [boneMap.hips, boneMap.rightArm, boneMap.rightForeArm, boneMap.rightHand]) {
        if (b && Math.abs(b.quaternion.angleTo(idQ)) > 0.05) {
          hasNonIdentityRest = true;
          break;
        }
      }

      armBind = {
        upperArmLen,
        foreArmLen,
        bladeDirHandLocal,
        restUpperDirChar: uVec.normalize(),
        restForeDirChar: fVec.normalize(),
        hasNonIdentityRest,
      };
    }

    const instance: CharacterInstance = {
      root,
      modelPivot,
      modelRoot: cloned,
      rigMode: report.rigMode,
      weaponAttachment: attachedWeaponMode,
      materials,
      baseColors,
      baseEmissives,
      mixer,
      clips: gltf.animations,
      bones,
      boneMap,
      skeletons,
      swordRootMarker,
      swordTipMarker,
      armBind,
      desaturation,
      setDesaturation: (amt: number) => {
        const c = THREE.MathUtils.clamp(amt, 0, 1);
        instance.desaturation = c;
        for (const fn of desatSetters) fn(c);
      },
      dispose: () => {
        if (mixer) {
          mixer.stopAllAction();
          mixer.uncacheRoot(cloned);
        }
        for (const mat of materials) {
          mat.dispose();
        }
      },
    };

    return instance;
  }

  public disposeAll(): void {
    for (const asset of this.resolvedAssets.values()) {
      if (asset.disposed) continue;
      asset.disposed = true;
      const seenGeos = new Set<THREE.BufferGeometry>();
      const seenTexs = new Set<THREE.Texture>();
      const seenMats = new Set<THREE.Material>();

      asset.gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.geometry && !seenGeos.has(obj.geometry)) {
            seenGeos.add(obj.geometry);
            obj.geometry.dispose();
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m || seenMats.has(m)) continue;
            seenMats.add(m);
            if (m instanceof THREE.MeshStandardMaterial) {
              const maps = [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.emissiveMap, m.aoMap];
              for (const t of maps) {
                if (t && !seenTexs.has(t)) {
                  seenTexs.add(t);
                  t.dispose();
                }
              }
            }
            m.dispose();
          }
        }
      });
    }
    this.resolvedAssets.clear();
    this.cache.clear();
    if (this.dracoLoader) {
      this.dracoLoader.dispose();
      this.dracoLoader = null;
    }
  }
}
