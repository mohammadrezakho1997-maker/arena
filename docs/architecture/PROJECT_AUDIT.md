# Project Persia — Repository Audit

**Audited source:** GitHub repository `mohammadrezakho1997-maker/arena`, branch `main`  
**Audited commit:** `88aba451df614d8271056dc7ca7d49cbe14986b7` (2026-12-30)  
**Purpose:** Record the currently visible repository structure and define a safe reorganisation plan. This is a remote-repository audit; it does not inspect the developer's local `D:\\ai\\arena` working tree.

## Executive summary

The repository is a Vite + React + TypeScript + Three.js application. It already has useful domain folders under `src/`: `audio`, `characters`, `combat`, `components`, and `scene`. The current layout is not a blank or chaotic project and should not be replaced wholesale.

The safest next step is **incremental modularisation**, not a mass file move. First preserve the working combat prototype and character-selection flow, add clear boundaries for runtime, gameplay, world, data and tests, then migrate one subsystem at a time with import and build checks.

## Current repository layout

```text
arena/
├── .env.example
├── .gitattributes
├── .gitignore
├── bun.lock
├── index.html
├── metadata.json
├── package.json
├── tsconfig.json
├── vite.config.ts
├── public/
│   ├── arenasoldier-animated.glb
│   ├── arenasoldier.glb
│   ├── untitled-rig-gltf.glb
│   └── assets/
│       ├── aistudio/
│       └── characters/
│           ├── lost-warrior/
│           └── og warrior/
└── src/
    ├── App.tsx
    ├── main.tsx
    ├── index.css
    ├── audio/
    │   └── CombatAudio.ts
    ├── characters/
    │   ├── CharacterAdapter.ts
    │   └── characterRegistry.ts
    ├── combat/
    │   ├── AttackExecutor.ts
    │   ├── BladeMomentum.ts
    │   ├── CollisionSystem.ts
    │   ├── CombatEngine.ts
    │   ├── CombatFacingController.ts
    │   ├── CombatIntentResolver.ts
    │   ├── CombatReactionController.ts
    │   ├── DefensiveSystem.ts
    │   ├── InputSampler.ts
    │   ├── SwordGestureRecognizer.ts
    │   ├── SwordMovementController.ts
    │   ├── selfTest.ts
    │   └── types.ts
    ├── components/
    │   ├── CharacterSelectScreen.tsx
    │   ├── CombatHud.tsx
    │   ├── DebugTrainingDrawer.tsx
    │   ├── EndModal.tsx
    │   ├── TitleOverlay.tsx
    │   └── VirtualRightStick.tsx
    └── scene/
        ├── CharacterAnimationController.ts
        ├── CharacterModelLoader.ts
        ├── CharacterSelectScene.ts
        ├── PersepolisArena.ts
        ├── PersiaScene.ts
        ├── WarriorRig.ts
        └── textures.ts
```

## Findings

### What is already well separated

- Combat logic is mostly grouped under `src/combat/`.
- Character definitions and adapters are grouped under `src/characters/`.
- React UI components are grouped under `src/components/`.
- Three.js scene, arena and character rendering code is grouped under `src/scene/`.
- Audio has its own `src/audio/` module.
- `App.tsx` creates and disposes `PersiaScene` as the player enters and exits the arena, rather than starting the arena while the character-selection screen is shown.

### What needs attention

1. **Scene folder has too many responsibilities.** It currently contains scene orchestration, character model loading, animation control, rig presentation, arena construction and texture generation.
2. **Runtime/core boundaries are missing.** There is no explicit home for game lifecycle, scene transitions, asset lifetime, save data or global configuration.
3. **Gameplay domains beyond combat are not present yet.** There are no dedicated interaction, traversal, quest, puzzle, dialogue, enemy-AI or progression modules in the audited source tree.
4. **Large classes should be decomposed carefully.** Approximate source sizes on the audited branch:
   - `CombatEngine.ts`: 47 KB
   - `CharacterAnimationController.ts`: 52 KB
   - `CharacterModelLoader.ts`: 39 KB
   - `PersiaScene.ts`: 32 KB
   - `WarriorRig.ts`: 28 KB
   These files are not automatically bad because of their size, but they deserve responsibility and dependency reviews before new features are added.
5. **Asset staging is mixed with runtime assets.** The `public/assets/characters/lost-warrior/` directory contains a GLB pointer and seven RAR split parts. Archive parts and authoring/source files should not be served as game runtime assets. Keep source packages in a dedicated non-public asset archive or external asset storage; put only verified runtime-ready exports under `public/assets/`.
6. **Asset naming is inconsistent.** `og warrior` contains spaces and generic filenames. Prefer stable kebab-case character IDs and descriptive filenames when those assets are intentionally migrated.
7. **The main-branch character registry does not currently match the stated five-character local roster.** The registry contains two entries: `immortal-vanguard` and `lost-warrior`. The five-character claim may describe the local working copy or assets not yet committed to this branch. Confirm before changing the registry.
8. **The current branch does not prove that the playable registry has a 100-animation set.** The registry's visible Lost Warrior clip metadata describes short pose exports. The GLB binaries need local inspection in Blender or a GLB inspection script before animation claims or mappings are changed.
9. **The `v2` branch is not a clean continuation of the current application source.** It contains an uploaded `arena-main-technical-combat.zip` and an earlier source snapshot. Treat it as historical/reference material; do not merge or replace `main` from it without comparing and extracting the archive deliberately.

## Keep / improve / defer

| Area | Decision | Reason |
|---|---|---|
| CombatEngine and combat helpers | Keep, then refactor internally | Existing combat prototype is the foundation |
| Character registry and adapter | Keep; verify roster and assets | Preserve the current loading contract |
| PersiaScene and PersepolisArena | Keep; split orchestration from presentation over time | Existing arena is a useful testbed |
| WarriorRig and animation controller | Keep; isolate animation responsibilities | Avoid breaking character presentation |
| React UI components | Keep; group by feature when UI grows | Existing component separation is useful |
| Runtime lifecycle and scene transitions | Add | Needed for exploration, menus and multiple regions |
| Interaction and traversal | Add when the first exploration slice starts | Not present in audited source |
| Quest and puzzle systems | Add after interaction primitives | Avoid building quests on unstable interactions |
| Save/progression/data layer | Add before campaign persistence | Needed for reliable player progress |
| Mass file moves | Defer | High risk while import graph and local state are unverified |

## Immediate recommendations

1. Keep `main` unchanged while auditing and planning.
2. Create a dedicated development branch before implementation.
3. Confirm whether the local `D:\\ai\\arena` contains unpushed files or a different branch.
4. Record the exact five character IDs, model paths, skeleton/rig types and animation inventories.
5. Add automated checks for TypeScript, build and existing combat self-tests.
6. Refactor one module at a time, keeping compatibility exports where needed.
7. Move archive/source assets out of `public/` only after verifying how the local project references them.
8. Do not add quest or world systems until the existing game boot, character selection and combat loop have regression tests.

## Important scope limitation

This audit is based on the GitHub `main` snapshot listed above. It cannot verify uncommitted files, ignored files, local asset packages, local branches, node_modules, or the actual contents of the user's Windows directory. Before physical reorganisation of `D:\\ai\\arena`, compare the local working tree with this audited commit and preserve all uncommitted work.
