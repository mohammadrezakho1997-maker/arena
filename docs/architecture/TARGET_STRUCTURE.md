# Project Persia — Target Source and Asset Structure

This is the **target architecture**, not an instruction to move every current file immediately. Migrate incrementally and preserve existing import paths until each subsystem has passing regression checks.

## Proposed repository layout

```text
arena/
├── docs/
│   ├── architecture/
│   ├── gameplay/
│   ├── narrative/
│   └── production/
├── public/
│   └── assets/
│       ├── characters/
│       │   └── <character-id>/
│       │       ├── model.glb
│       │       ├── textures/
│       │       └── preview/
│       ├── enemies/
│       ├── bosses/
│       ├── environments/
│       ├── props/
│       ├── weapons/
│       ├── audio/
│       ├── cinematics/
│       └── ui/
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   ├── screens/
│   │   └── routes/
│   ├── core/
│   │   ├── GameRuntime.ts
│   │   ├── GameLoop.ts
│   │   ├── SceneManager.ts
│   │   ├── AssetManager.ts
│   │   ├── InputRouter.ts
│   │   └── SaveManager.ts
│   ├── gameplay/
│   │   ├── player/
│   │   ├── combat/
│   │   ├── enemies/
│   │   ├── interaction/
│   │   ├── traversal/
│   │   ├── quests/
│   │   ├── puzzles/
│   │   └── progression/
│   ├── characters/
│   │   ├── registry/
│   │   ├── loading/
│   │   ├── animation/
│   │   ├── rigs/
│   │   └── profiles/
│   ├── world/
│   │   ├── scenes/
│   │   ├── regions/
│   │   ├── environments/
│   │   ├── props/
│   │   └── navigation/
│   ├── presentation/
│   │   ├── camera/
│   │   ├── effects/
│   │   ├── lighting/
│   │   └── cinematics/
│   ├── ui/
│   │   ├── hud/
│   │   ├── menus/
│   │   ├── character-select/
│   │   ├── dialogue/
│   │   └── debug/
│   ├── audio/
│   ├── data/
│   │   ├── characters/
│   │   ├── quests/
│   │   ├── puzzles/
│   │   └── world/
│   ├── shared/
│   │   ├── types/
│   │   ├── math/
│   │   ├── utilities/
│   │   └── constants/
│   └── styles/
├── tests/
│   ├── unit/
│   ├── integration/
│   └── gameplay/
├── scripts/
└── package.json
```

## Existing-to-target mapping

| Current path | Target path | Migration notes |
|---|---|---|
| `src/App.tsx` | `src/app/App.tsx` | Move only after entry-point and import updates are tested |
| `src/audio/` | `src/audio/` | Keep; add music, ambience and sound-effect submodules as needed |
| `src/characters/CharacterAdapter.ts` | `src/characters/loading/` | Character asset-loading adapter |
| `src/characters/characterRegistry.ts` | `src/characters/registry/` | Definitions and runtime registry |
| `src/combat/` | `src/gameplay/combat/` | Preserve module APIs while splitting responsibilities |
| `src/components/CharacterSelectScreen.tsx` | `src/ui/character-select/` | UI only; keep scene construction out of React presentation |
| `src/components/CombatHud.tsx` | `src/ui/hud/` | HUD presentation |
| `src/components/DebugTrainingDrawer.tsx` | `src/ui/debug/` | Development-only UI |
| `src/scene/PersiaScene.ts` | `src/world/scenes/` plus `src/core/` | Split scene composition from runtime lifecycle |
| `src/scene/PersepolisArena.ts` | `src/world/regions/persepolis/` | Arena environment construction |
| `src/scene/CharacterModelLoader.ts` | `src/characters/loading/` | Model inspection and loading |
| `src/scene/CharacterAnimationController.ts` | `src/characters/animation/` | Animation mapping and playback |
| `src/scene/WarriorRig.ts` | `src/characters/rigs/` | Character rig/presentation; separate procedural combat pose logic when practical |
| `src/scene/textures.ts` | `src/presentation/lighting/` or world material utilities | Decide after checking actual consumers |
| `src/combat/selfTest.ts` | `tests/unit/combat/` | Keep a temporary compatibility wrapper if runtime imports it |

## Architecture rules

1. **Core owns lifecycle, not gameplay rules.** It starts/stops the game, owns scene transitions and shared services.
2. **Gameplay owns rules.** Combat, interaction, quests, puzzles and progression must not depend on React components.
3. **World owns locations.** Region and scene construction should compose reusable world assets.
4. **Characters own character-specific data and presentation.** Character profiles describe rigs, animation maps, weapons and abilities; shared gameplay systems consume those profiles.
5. **UI displays state and sends player intent.** UI components should not implement combat, quest or puzzle rules.
6. **Data is separate from execution.** Quest and puzzle content should be data-driven where practical.
7. **Assets have stable IDs.** Use lowercase kebab-case directories, e.g. `public/assets/characters/immortal-vanguard/`.
8. **Do not place authoring archives in public.** Keep Blender files, split RAR/ZIP packages and source captures outside the runtime-served asset directory.
9. **Keep dependency direction simple.** UI -> application/gameplay interfaces; gameplay -> shared/core interfaces; world and character presentation implement the interfaces needed by gameplay. Avoid circular imports.
10. **Every migration must preserve behaviour.** Typecheck, build, run combat self-tests and manually verify character selection and arena startup after each move.

## Recommended migration sequence

### Stage A — Stabilise (no structural moves)
- Confirm local branch and uncommitted changes.
- Run the existing typecheck and production build.
- Document the five-character roster and actual asset locations.
- Capture baseline gameplay and combat behaviour.
- Identify all imports and runtime consumers of the large scene/combat classes.

### Stage B — Introduce boundaries
- Add `src/core/` with only the smallest necessary runtime interfaces.
- Separate UI screen composition from Three.js scene lifecycle.
- Establish shared typed contracts for character profiles and scene transitions.
- Keep old exports as compatibility re-exports.

### Stage C — Split responsibilities
- Break down `CombatEngine` by responsibility only when tests protect its current behaviour.
- Separate model loading, clip inventory, animation playback and procedural rig pose.
- Separate `PersiaScene` orchestration from camera, arena, combat presentation and resource cleanup.

### Stage D — Add new game domains
- Interaction and traversal first.
- Puzzle primitives next (switches, levers, mirrors, light, shadow, water, sequence logic).
- Quest objectives and dialogue on top of interaction/puzzle events.
- Save/progression integration before campaign-scale content.

### Stage E — Migrate folders
- Move one domain at a time.
- Update imports and aliases.
- Run checks after every move.
- Commit each migration separately.
- Never combine a large folder move with a gameplay rewrite.

## Required checks per migration

- `bun run lint`
- `bun run build`
- Existing combat self-test or equivalent automated test command
- Launch character selection
- Launch arena in duel and training modes
- Confirm character model, weapon attachment and animation inventory
- Confirm disposal and re-entry do not leak WebGL resources or duplicate event listeners

## Do not do yet

- Do not delete the old `src/scene` folder.
- Do not rename or remove character IDs.
- Do not merge the `v2` branch wholesale.
- Do not move GLB or archive files until local and remote asset references are reconciled.
- Do not split `CombatEngine` blindly before mapping its public API and call sites.
