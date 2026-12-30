import {
  buildAnimationInventory,
  CharacterAnimationInventory,
  CharacterDefinition,
  getCharacterById,
  getDefaultPlayableCharacter,
} from './characterRegistry';
import {
  CharacterInstance,
  CharacterModelLoader,
  DEFAULT_OPPONENT_DESATURATION,
  GLBInspectionReport,
  LoadedCharacterAsset,
} from '../scene/CharacterModelLoader';

export interface LoadedFighterBundle {
  definition: CharacterDefinition;
  asset: LoadedCharacterAsset;
  instance: CharacterInstance;
  inventory: CharacterAnimationInventory;
  report: GLBInspectionReport;
  usedFallbackUrl: string | null;
}

/**
 * Shared adapter bridging declarative CharacterDefinition configs and the
 * underlying CharacterModelLoader / WarriorRig / CombatEngine systems.
 * Keeps orientation offsets, scaling, weapon reparenting, material config,
 * and animation maps completely outside the combat engine.
 */
export async function loadCharacterBundle(
  loader: CharacterModelLoader,
  characterId: string,
  maxAnisotropy: number,
  options: {
    desaturation?: number;
    castShadow?: boolean;
    receiveShadow?: boolean;
    isOpponent?: boolean;
    onProgress?: (loadedBytes: number, totalBytes: number) => void;
  } = {},
): Promise<LoadedFighterBundle> {
  const def = getCharacterById(characterId) ?? getDefaultPlayableCharacter();
  if (!def.assetUrl) {
    throw new Error(
      `${def.name} has no extracted runtime GLB asset available. ${def.missingAssetSummary ?? ''}`,
    );
  }

  const urlsToTry = [
    def.assetUrl,
    ...(def.mirrorUrls ?? []),
    ...(def.fallbackUrls ?? []),
  ];
  let loadedAsset: LoadedCharacterAsset | null = null;
  let usedUrl: string | null = null;
  const errors: string[] = [];

  for (const url of urlsToTry) {
    try {
      loadedAsset = await loader.load(url, maxAnisotropy, options.onProgress);
      usedUrl = url;
      break;
    } catch (err: unknown) {
      errors.push(`${url}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (!loadedAsset) {
    throw new Error(`Failed to load ${def.name}: ${errors.join(' | ')}`);
  }

  const isOpponent = options.isOpponent ?? false;
  const desaturation =
    options.desaturation ??
    (isOpponent
      ? def.materialConfig.opponentDesaturation ?? DEFAULT_OPPONENT_DESATURATION
      : def.materialConfig.desaturation);

  const instance = loader.createInstance(loadedAsset, {
    targetHeight: def.targetHeight,
    desaturation,
    castShadow: options.castShadow ?? true,
    receiveShadow: options.receiveShadow ?? true,
    positionOffset: def.positionOffset,
    rotationOffsetDeg: def.rotationOffsetDeg,
    forwardAxis: def.forwardAxis,
    envMapIntensity: def.materialConfig.envMapIntensity,
    doubleSideBlend: def.materialConfig.doubleSideBlend,
    weaponConfig: def.weaponConfig,
  });

  const inventory = buildAnimationInventory(loadedAsset.report.animationDetails, def.animationMap);

  return {
    definition: def,
    asset: loadedAsset,
    instance,
    inventory,
    report: loadedAsset.report,
    usedFallbackUrl: usedUrl !== def.assetUrl ? usedUrl : null,
  };
}
