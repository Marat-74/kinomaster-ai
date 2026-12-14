# KinoMaster AI 2.0 — 3D Engine Foundation

Status: first implementation slice
Target branch: `preview-secret-check`
Schema: `1.0.0`

## Non-negotiable direction

KinoMaster is being built as an independent 3D animation system. This layer does not call Agnes or any hosted video-generation provider. It does not treat 2D puppets, cut-out characters, static talking portraits, or image-to-video clips as the target production format.

The user supplies a story and character identities. The engine is responsible for producing volumetric characters, body-specific motion, facial performance, 3D staging, camera work, rendering, dialogue and final editing. Internal rigging is allowed as an implementation detail; users must not be asked to place bones, split meshes, or keyframe limbs.

## First vertical slice committed here

- `core/three-d-engine-contracts.js` defines versioned contracts for 3D character assets, motion requests, motion clips, 3D scenes and local render jobs.
- Character body families are explicit: humanoid, bird, quadruped, aquatic, serpentine, insectoid, fantasy creature, object and custom.
- A character is volumetric by contract (`dimension: 3`). A 2D puppet asset is rejected.
- Rigged characters must carry a skeleton profile and named joints. Bird and humanoid rigs are not assumed interchangeable.
- Motion requests describe an action, body family, duration, frame rate and semantic constraints. The contract does not bind the request to a named model.
- Scene actions and character dialogue are separate records. Dialogue requires a character speaker. Narration/voiceover is not silently introduced.
- Render jobs are explicitly local. Blender is the initial renderer adapter target; no cloud video provider is accepted by this contract.
- Automated tests cover the contracts and guard against regressions to 2D puppets or hosted generation.

## Open model/tool evaluation

### Motion generation

- NVIDIA Kimodo: candidate for humanoid motion only. Its official repository describes text/constraint-controlled human and robot motion; it is not a bird animation model. Evaluate model weights, text encoder terms, skeleton mapping and runtime requirements before integration.
- Do not map human motion directly onto birds or other non-humanoid characters. Each body family needs a compatible motion representation and retargeting tests.

### 3D asset creation and preparation

- AssetFurnace (Bingeljell/image-to-3dlab): promising local research reference for image/prompt-to-3D, model finishing, rigging and animation. It is not adopted as a dependency. Its README lists multiple model backends with distinct licenses and substantial hardware/weight requirements; each backend must be approved independently.
- Blender: local scene assembly, physics, lighting, camera and rendering. Blender is a production tool, not a hosted generator.
- Rigger (GPL-3.0-or-later): possible research reference for bird/humanoid/quadruped templates. GPL compatibility and its manual landmark workflow must be reviewed before reuse; it is not integrated.

### Excluded from the core

- Hosted video generation APIs as required runtime dependencies.
- Proprietary paid generation credits.
- 2D puppet / cut-out animation as the production target.
- Any model whose weight/data license, redistribution rights, geography or commercial use is unclear.

## Hardware gate

Cloudflare/Render may coordinate jobs and store metadata, but they are not the target compute layer for heavy 3D generation. A local or separately provisioned GPU worker will be needed for image-to-3D and many motion models. Do not download large weights, launch paid GPU instances, or change hosting/secrets without explicit approval.

## Next implementation stages

1. Build a local Blender worker adapter that imports GLB assets, validates skeletons, stages a scene and renders a test frame.
2. Add model capability manifests and a local motion adapter interface.
3. Integrate a humanoid motion model only after a reproducible local inference test.
4. Add a separate bird rig/motion path and validate wing, beak, head and leg movement.
5. Add face performance, Russian speech, lip sync, sound and editing.
6. Run an end-to-end 3D test with two distinct body families in one scene.

This foundation is a contract and validation layer, not yet a working renderer or motion generator. No external model weights are downloaded by this commit.
