# KinoMaster AI 2.0 — Independent 3D Engine Foundation

Status: first implementation slice + local Blender render worker prototype + local model/license registry
Target branch: `preview-secret-check`
Schema: `1.0.0`

## Non-negotiable direction

KinoMaster is an independent 3D animation system. Its core must not require a hosted video-generation service, provider credits, or a remote generation API. It does not treat 2D puppets, cut-out characters, static talking portraits, or image-to-video clips as the target production format.

The user supplies a story and character identities. KinoMaster is responsible for volumetric characters, body-specific motion, facial performance, 3D staging, camera work, rendering, character dialogue and final editing. Internal rigging is allowed as an implementation detail; users must not be asked to place bones, split meshes, or keyframe limbs.

## Implemented in this branch

### 1. Provider-independent 3D contracts

- `core/three-d-engine-contracts.js` defines versioned contracts for 3D character assets, motion requests, motion clips, 3D scenes and local render jobs.
- Character body families are explicit: humanoid, bird, quadruped, aquatic, serpentine, insectoid, fantasy creature, object and custom.
- A character is volumetric by contract (`dimension: 3`). A 2D puppet asset is rejected.
- A character marked as rigged must carry a skeleton profile and named joints with valid parent references.
- Motion requests describe an action, body family, duration, frame rate and semantic constraints. They are not bound to a named model.
- Scene actions and character dialogue are separate records. Dialogue requires a character speaker. Narration/voiceover is not silently introduced.
- Render jobs are explicitly local. Blender is the initial renderer target; hosted video generation is not accepted by this contract.

### 2. Local Blender render worker prototype

- `local-worker/blender/render_job.py` imports local GLB/glTF character files, creates a real Blender 3D scene with a ground plane, camera and lighting, and renders MP4, WebM or PNG frames.
- The worker refuses HTTP/HTTPS asset paths and refuses to overwrite an existing output.
- It runs inside a local Blender installation. It has no network calls, provider keys, model downloads or cloud-generation dependency.
- It can render animation already embedded in an imported GLB. It does **not yet** generate motion from text, auto-rig an unrigged mesh, create facial performance, or synthesize dialogue.
- CI checks Python syntax. A real Blender integration render still needs to be run on a machine with Blender and a sample animated GLB.

### 3. Local model registry and license gates

- `core/local-motion-model-registry.js` records motion-model body-family capabilities, execution mode, external services and separate code/weight license decisions.
- The production selector returns only models explicitly approved for local offline commercial use with reviewed licenses and no required external services.
- Current built-in candidates are evaluation/research only. The production selector intentionally returns no model until one passes all gates.
- This prevents a non-commercial checkpoint or an API-dependent pipeline from silently becoming a commercial KinoMaster dependency.

### 4. Tests

- `tests/three-d-engine-contracts.test.js` checks body families, 3D-only assets, rig/skeleton validation, motion requests, motion clips, dialogue/action separation and local render jobs.
- `tests/local-motion-model-registry.test.js` checks body-family matching and rejects unreviewed, non-commercial or externally dependent models from production selection.
- `.github/workflows/three-d-engine-contracts.yml`, `.github/workflows/local-motion-model-registry.yml` and `.github/workflows/local-blender-worker-checks.yml` run the checks.
- Contract tests and worker syntax checks have passed on this branch. This does not claim that a real Blender render has already been executed.

## Open model and tool audit

### Best humanoid motion candidate: NVIDIA Kimodo

Official project: https://github.com/nv-tlabs/kimodo

- Generates text- and constraint-controlled 3D human and robot motion.
- Current official releases include SOMA-RP-v1.2 and SOMA-RP-ArdyRep-v1.2 under the NVIDIA Open Model License.
- The official model family is not an animal/bird motion solution. Do not retarget human movement onto a goose and call it complete.
- The official README reports about 17 GB VRAM for fully GPU inference; moving the text encoder to CPU reduces GPU use to below 3 GB but is slower.
- Candidate for a later isolated humanoid adapter test only. Do not download weights until the user's available hardware and the complete text-encoder/model terms have been checked.

### Research-only broad-body motion candidate: UniMate

Official research/code: https://github.com/Friedrich-M/UniMate

- Its research describes motion generation across many skeleton topologies, including birds, quadrupeds, marine, insectoid and serpentine bodies.
- The code repository is MIT, but the released pretrained checkpoints are marked CC BY-NC 4.0 in the model information. That is not suitable for a commercial KinoMaster core.
- Do not use its checkpoints in a monetized product unless the model authors provide a suitable commercial license. It may be used for non-commercial evaluation only if all model/data terms are confirmed.
- This is a promising research direction, not an approved production dependency.

### Animal-motion research: Kirin

Official code: https://github.com/briannlongzhao/kirin

- Generates text/image-conditioned quadruped motion and includes an animal-motion dataset spanning 23 species.
- The official setup requires CUDA 12.4 and substantial research dependencies; the full AiM3D dataset is 876 GB, though species archives can be selected.
- The README's documented mesh-animation route explicitly asks for a third-party API key. That route is not acceptable as KinoMaster's autonomous core. The local motion-generation portion would need to be isolated and tested separately on existing meshes before any decision.
- The Hugging Face model card lists MIT, but every bundled dependency, checkpoint, gated encoder and dataset license still needs its own review.
- Research candidate for quadruped motion only; not a goose/avian solution and not integrated.

### 3D asset creation reference: AssetFurnace

Project: https://github.com/Bingeljell/image-to-3dlab

- Useful research reference for local image/prompt-to-3D, model finishing, rigging and animation helpers.
- It offers multiple backends with different licenses and large model weights. Hardware requirements vary; some documented NVIDIA routes expect 16–24 GB VRAM.
- Its quadruped Blender pipeline explicitly asks a person to fit a metarig in Edit Mode and inspect deformation. That workflow cannot be exposed to KinoMaster users and is not accepted as our finished automatic rigging solution.
- No dependency or model weights are adopted from this repository.

### Rigging research reference: Rigger

Project: https://github.com/asu37/Rigger

- Includes human, quadruped, horse and bird reference skeleton templates.
- GPL-3.0-or-later code and a manual reference/landmark workflow. Review license compatibility and automate fitting before considering any code reuse.
- Not integrated.

### Blender

Blender is the local 3D scene, physics, lighting, camera and rendering tool. It is not a hosted generator and does not replace the AI motion, character or story systems.

## Excluded from the core

- Hosted video-generation APIs as required runtime dependencies.
- Paid generation credits or cloud GPU instances without explicit approval.
- 2D puppet/cut-out animation as the production target.
- Human-only motion models presented as universal animal motion.
- Non-commercial checkpoints in a commercial product.
- Any model whose weight/data license, redistribution rights, geography or commercial use is unclear.

## Hardware gate

Cloudflare/Render may coordinate jobs and store metadata, but they are not the target compute layer for heavy 3D generation. A local or separately provisioned GPU worker will be needed for image-to-3D and many motion models. Do not download large weights, launch paid GPU instances, or change hosting/secrets without explicit approval.

## Next implementation stages

1. Run the local Blender worker against a known rigged GLB and verify a real 3D render.
2. Add model capability manifests and a local motion adapter interface.
3. Isolate a commercial-use humanoid motion model and test a repeatable local inference/export path.
4. Build a separate avian body path: automatic rig preparation, wing/leg/head/beak motion and continuity checks. Do not force a human rig onto a bird.
5. Add face performance, Russian speech, lip sync, sound and editing.
6. Run an end-to-end 3D test with a humanoid and an avian character in the same scene.

This is an incremental foundation, not yet a complete AI cartoon studio. The current worker can render imported 3D assets, but text-to-motion, automatic rigging, face performance and complete autonomous production remain to be implemented. No external model weights are downloaded by this work.
