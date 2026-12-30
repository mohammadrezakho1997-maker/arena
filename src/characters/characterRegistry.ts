import { AnimationClipInfo } from '../scene/CharacterModelLoader';

export type ForwardAxis = '+Z' | '-Z' | '+X' | '-X';
export type CharacterAvailability = 'available' | 'missing-asset';

export type GameplayAnimationCategory =
  | 'idle'
  | 'walk'
  | 'run'
  | 'forward'
  | 'backward'
  | 'strafe'
  | 'lightAttack'
  | 'heavyAttack'
  | 'block'
  | 'dodge'
  | 'parry'
  | 'recovery'
  | 'hitReact'
  | 'stagger'
  | 'knockback'
  | 'death';

export const ALL_ANIMATION_CATEGORIES: GameplayAnimationCategory[] = [
  'idle',
  'walk',
  'run',
  'forward',
  'backward',
  'strafe',
  'lightAttack',
  'heavyAttack',
  'block',
  'dodge',
  'parry',
  'recovery',
  'hitReact',
  'stagger',
  'knockback',
  'death',
];

export type CharacterAnimationMap = Partial<Record<GameplayAnimationCategory, RegExp[]>>;

export interface CharacterWeaponConfig {
  mode: 'auto-detect' | 'bone-child' | 'separate-mesh' | 'fused-in-mesh' | 'reparent-to-right-hand' | 'none';
  attachBonePattern?: RegExp;
  /** Exact node name inside the GLB to reparent onto rightHand (keeps scabbard/sheath in place). */
  weaponNodeName?: string;
  /** Blade root & tip coordinates in the weapon node's local space. */
  bladeLocalRoot?: [number, number, number];
  bladeLocalTip?: [number, number, number];
  /** Offset in rightHand local space after reparenting. */
  localOffset?: [number, number, number];
  /** Euler rotation (degrees) in rightHand local space to align blade forward. */
  localRotationDeg?: [number, number, number];
  /** Desired world blade length in meters when reparenting scaled weapon nodes. */
  bladeLengthMeters?: number;
}

export interface CharacterMaterialConfig {
  envMapIntensity: number;
  desaturation: number;
  opponentDesaturation: number;
  doubleSideBlend?: boolean;
}

export interface CharacterAnimationParams {
  locomotionSpeedRef: number;
  attackCrossfadeSec: number;
  idleBreathingScale: number;
  proceduralFootworkScale: number;
  ikAuthorityFreeBlade: number;
  ikAuthoritySlash: number;
  ikAuthorityThrust: number;
  ikAuthoritySpin: number;
}

export interface CharacterAccentTheme {
  primaryHex: string;
  rimLightHex: number;
  pedestalGlowHex: number;
  label: string;
}

export interface CharacterDefinition {
  id: string;
  indexLabel: string;
  name: string;
  subtitle: string;
  description: string;
  availability: CharacterAvailability;
  /** Real verified GLB URL inside public/. */
  assetUrl: string | null;
  /** Verified byte-identical mirrors for the SAME asset (e.g. Git LFS media CDN). */
  mirrorUrls?: string[];
  /** Optional safe fallback GLBs ONLY for available entries. */
  fallbackUrls?: string[];
  /** Target normalized world height in meters. */
  targetHeight: number;
  /** Local visual position offset after ground normalization. */
  positionOffset: [number, number, number];
  /** Local Euler rotation offset (degrees) to align model forward with +Z combat space. */
  rotationOffsetDeg: [number, number, number];
  /** Native forward axis of the authored GLB before correction. */
  forwardAxis: ForwardAxis;
  skeletonNote: string;
  animationMap: CharacterAnimationMap;
  knownClips: string[];
  weaponConfig: CharacterWeaponConfig;
  materialConfig: CharacterMaterialConfig;
  animParams: CharacterAnimationParams;
  accent: CharacterAccentTheme;
  /** Clear user-facing blocker details when availability === 'missing-asset'. */
  missingAssetSummary?: string;
}

export interface CharacterAnimationInventory {
  discoveredClips: string[];
  mappedCategories: Partial<Record<GameplayAnimationCategory, string>>;
  missingCategories: GameplayAnimationCategory[];
}

const DEFAULT_ANIM_PARAMS: CharacterAnimationParams = {
  locomotionSpeedRef: 2.9,
  attackCrossfadeSec: 0.08,
  idleBreathingScale: 1.0,
  proceduralFootworkScale: 1.0,
  ikAuthorityFreeBlade: 0.9,
  ikAuthoritySlash: 0.24,
  ikAuthorityThrust: 0.62,
  ikAuthoritySpin: 0.16,
};

/**
 * Shared animation-mapping patterns supporting UE5 mannequin, Mixamo, Rigify,
 * and custom Persian warrior clip naming conventions.
 */
export const DEFAULT_ANIMATION_MAP: CharacterAnimationMap = {
  idle: [/^idle$/i, /idle|stand|breath|stance/i],
  walk: [/^walk$/i, /walk|loco/i],
  run: [/^run$/i, /run|sprint|jog/i],
  forward: [/walk.*f|run.*f|forward/i],
  backward: [/walk.*b|back.*walk|retreat/i],
  strafe: [/strafe|side/i],
  lightAttack: [/sword_regular_a/i, /sword_regular_b/i, /slash|attack_?1|light/i],
  heavyAttack: [/sword_regular_c/i, /heavy|spin|cleave|finisher|attack_?2/i],
  block: [/block|guard|defend/i],
  dodge: [/dodge|roll|evade|dash/i],
  parry: [/parry|deflect/i],
  recovery: [/recover/i],
  hitReact: [/hit|impact|hurt|damage/i],
  stagger: [/stagger|stun/i],
  knockback: [/knockback|knockdown/i],
  death: [/death|die|dead/i],
};

/**
 * Project Persia active fighter roster — EXACTLY TWO selectable warriors:
 *  01. Immortal Vanguard (existing main fighter & default selection)
 *  02. Lost Warrior (newly integrated extracted GLB from Git LFS)
 *
 * Test Warrior and Persepolis Duelist have been removed from the active roster.
 * Split RAR archive parts are never referenced as runtime assets.
 */
export const CHARACTER_REGISTRY: CharacterDefinition[] = [
  {
    id: 'immortal-vanguard',
    indexLabel: '01',
    name: 'Immortal Vanguard',
    subtitle: 'Royal Shamshir Master',
    description:
      'Disciplined palace swordsman wielding a curved shamshir with balanced guards and sweeping strikes.',
    availability: 'available',
    assetUrl: '/arenasoldier-animated.glb',
    fallbackUrls: ['/arenasoldier.glb'],
    targetHeight: 1.85,
    positionOffset: [0, 0, 0],
    rotationOffsetDeg: [0, 0, 0],
    forwardAxis: '+Z',
    skeletonNote: 'UE5 humanoid rig (66 joints, 22/22 core slots mapped, fused right-hand shamshir).',
    animationMap: {
      ...DEFAULT_ANIMATION_MAP,
      lightAttack: [/^sword_regular_a$/i, /^sword_regular_b$/i],
      heavyAttack: [/^sword_regular_c$/i],
    },
    knownClips: ['Sword_Regular_A (0.46s)', 'Sword_Regular_B (0.54s)', 'Sword_Regular_C (1.67s)'],
    weaponConfig: { mode: 'fused-in-mesh', attachBonePattern: /^hand_r$/i },
    materialConfig: { envMapIntensity: 0.85, desaturation: 0.0, opponentDesaturation: 0.22 },
    animParams: {
      ...DEFAULT_ANIM_PARAMS,
      proceduralFootworkScale: 1.0,
      ikAuthorityFreeBlade: 0.9,
      ikAuthoritySlash: 0.24,
      ikAuthorityThrust: 0.62,
      ikAuthoritySpin: 0.16,
    },
    accent: {
      primaryHex: '#e3b864',
      rimLightHex: 0x6fb8e8,
      pedestalGlowHex: 0xd8a64a,
      label: 'Lapis & Gold',
    },
  },
  {
    id: 'lost-warrior',
    indexLabel: '02',
    name: 'Lost Warrior',
    subtitle: 'Exiled Iron Veteran',
    description:
      'Battle-scarred wanderer armored in weathered steel and bronze, bearing a heavy broad-bladed sword.',
    availability: 'available',
    assetUrl: '/assets/characters/lost-warrior/LostWarrior.glb',
    mirrorUrls: [
      'https://media.githubusercontent.com/media/mohammadrezakho1997-maker/arena/main/public/assets/characters/lost-warrior/LostWarrior.glb',
    ],
    // Normalized to ~2.08m total bounds because the back-strapped scabbard extends ~0.25m above the crown,
    // aligning actual head/shoulder height cleanly with Immortal Vanguard (~1.84m).
    targetHeight: 2.08,
    positionOffset: [0, 0, 0],
    rotationOffsetDeg: [0, 0, 0],
    forwardAxis: '+Z',
    skeletonNote:
      'Custom Blender/CC rig (101 joints, mapped Bones.001/Waist/Spine/L.Arm/R.Arm/L.Leg/R.Leg; separate Sword drawn from back scabbard).',
    animationMap: {
      ...DEFAULT_ANIMATION_MAP,
    },
    knownClips: [
      'Armature|AvatarCurrentMotion|AvatarCurrentMotion (0.04s pose)',
      'Key|AvatarCurrentMotion|AvatarCurrentMotion (0.04s morph)',
    ],
    weaponConfig: {
      mode: 'reparent-to-right-hand',
      attachBonePattern: /^r\.hand$/i,
      weaponNodeName: 'Sword',
      bladeLocalRoot: [0, -0.5, 0],
      bladeLocalTip: [0, -4.3, 0],
      localOffset: [0, 0.08, 0.03],
      localRotationDeg: [-90, 0, 0],
      bladeLengthMeters: 1.05,
    },
    materialConfig: {
      envMapIntensity: 0.92,
      desaturation: 0.0,
      opponentDesaturation: 0.22,
      doubleSideBlend: true,
    },
    // LostWarrior.glb contains only single-frame pose exports, so full procedural
    // footwork & analytical 2-bone IK own movement, guards, strikes, and reactions.
    animParams: {
      ...DEFAULT_ANIM_PARAMS,
      proceduralFootworkScale: 1.0,
      ikAuthorityFreeBlade: 0.94,
      ikAuthoritySlash: 0.88,
      ikAuthorityThrust: 0.92,
      ikAuthoritySpin: 0.82,
    },
    accent: {
      primaryHex: '#d96b43',
      rimLightHex: 0xd9704a,
      pedestalGlowHex: 0xc25432,
      label: 'Crimson Iron',
    },
  },
];

export const DEFAULT_PLAYABLE_CHARACTER_ID = 'immortal-vanguard';

export function getCharacterById(id: string): CharacterDefinition | undefined {
  return CHARACTER_REGISTRY.find((c) => c.id === id);
}

export function getDefaultPlayableCharacter(): CharacterDefinition {
  return (
    getCharacterById(DEFAULT_PLAYABLE_CHARACTER_ID) ??
    CHARACTER_REGISTRY[0]
  );
}

export function buildAnimationInventory(
  clips: AnimationClipInfo[],
  map: CharacterAnimationMap = DEFAULT_ANIMATION_MAP,
): CharacterAnimationInventory {
  // Single-frame pose exports (<= 0.08s) are reported honestly as discovered clips
  // but excluded from gameplay action category mapping so they cannot freeze motion.
  const playableClips = clips.filter(
    (c) => c.durationSec > 0.08 && !/avatarcurrentmotion/i.test(c.name),
  );
  const discoveredClips = clips.map((c) =>
    c.durationSec <= 0.08
      ? `${c.name} (${c.durationSec.toFixed(2)}s pose)`
      : `${c.name} (${c.durationSec.toFixed(2)}s)`,
  );
  const mappedCategories: Partial<Record<GameplayAnimationCategory, string>> = {};
  const missingCategories: GameplayAnimationCategory[] = [];

  for (const cat of ALL_ANIMATION_CATEGORIES) {
    const patterns = map[cat] ?? [];
    let matched: string | null = null;
    for (const pat of patterns) {
      const hit = playableClips.find((c) => pat.test(c.name));
      if (hit) {
        matched = hit.name;
        break;
      }
    }
    if (matched) mappedCategories[cat] = matched;
    else missingCategories.push(cat);
  }

  return { discoveredClips, mappedCategories, missingCategories };
}
