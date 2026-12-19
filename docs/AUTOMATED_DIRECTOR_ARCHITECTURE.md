# KinoMaster AI — Universal Automated Director Architecture

Status: design baseline for the Preview branch. This document does not change Production.

## Goal

Turn KinoMaster from a prompt-to-storyboard generator into a reusable production pipeline. User-specific stories must use the same engine rules; no per-story code patches or hand-written corrective prompts.

## Separation of responsibilities

1. **Project and story input** — story text, language, target duration, aspect ratio, style.
2. **Character library** — stable character IDs, visual identity, clothing, personality, voice, reference assets, and optional age/appearance variants.
3. **Story director** — creates a complete story structure: scenes, ordered beats, dialogue, acting, camera intent, and explicit transitions.
4. **Production planner** — converts the screenplay into ordered scenes and shots without losing continuity metadata.
5. **Continuity engine** — tracks scene/shot location, character presence and appearance constraints, props, object states, and event order. A location or prop-state change must be supported by an explicit story action or transition.
6. **Image generator** — generates one shot from the shot brief, character references, scene state, and previous-shot context.
7. **Visual quality control** — compares the generated image with the shot brief and required state. It returns structured findings with severity and evidence; it must not silently approve uncertain results.
8. **Repair coordinator** — retries only failed shots, with bounded attempts and a compact correction prompt. It must not regenerate approved shots.
9. **Project persistence and review** — stores screenplay, production plan, shot prompts, generated image assets, QC reports, approval status, and version history independently of the current browser page.
10. **Assembly and motion** — assembles approved shots in sequence; only then submits approved keyframes to the motion engine, voice, sound, and editing stages.

## Universal data model

Each project has:
- stable project ID and schema version;
- source story and production settings;
- selected character IDs and immutable snapshots of the character profiles used by this project;
- ordered scenes and shots;
- assets and asset checksums/locations;
- review and approval records;
- generation/QC attempts and bounded retry history.

Each scene has:
- stable scene ID and sequence;
- declared location, time, environment, and participants;
- initial continuity state;
- ordered shots;
- explicit entry/exit transition.

Each shot has:
- stable shot ID and sequence;
- action and visible result;
- participating character IDs;
- dialogue assigned to a speaker ID;
- camera direction and duration;
- environment override only when justified;
- state before and after the shot;
- continuity constraints and source-event references;
- image asset, QC result, approval state, and revision number.

## Required invariants

- Character IDs and approved identity references remain stable throughout a project.
- Clothing or age variants are explicit variants, not accidental redesigns.
- A scene location remains stable until an explicit transition changes it.
- Props do not appear, disappear, move, or change condition without a recorded action.
- A character cannot be in two places in the same moment.
- A shot cannot silently skip a required action or reverse event order.
- Dialogue is spoken only by the assigned character; no narrator is introduced unless requested.
- The image prompt describes one shot, not a new interpretation of the whole story.
- A generated image is not considered approved merely because generation succeeded.
- An approved shot is immutable to automatic retries; edits create a new revision.
- Retries are bounded and consume a visible budget; after the limit, the shot is flagged for user review.

## Quality gates

**Gate A — screenplay validation:** source-event coverage, dialogue attribution, scene order, duration budget, character IDs, explicit location changes, and causal sequence.

**Gate B — production-plan validation:** stable scene/shot IDs, required fields, state-before/state-after consistency, valid transitions, and preserved metadata.

**Gate C — image QC:** character identity and count, clothing, location, composition, action, pose/occlusion requirements (for example, “only the feet are visible”), and prop state.

**Gate D — sequence QC:** adjacent-shot continuity, location transitions, screen direction, character/prop positions, and temporal logic.

**Gate E — assembly readiness:** every required shot has an approved image, duration, audio/dialogue plan, and a valid sequence position.

## User workflow

The normal workflow is:
1. Enter a story and select characters.
2. Review/approve the complete screenplay and its scene outline.
3. Let KinoMaster generate and validate the production plan.
4. Generate shots in controlled batches; automatic QC and bounded repair happen before the user sees the review set.
5. User approves the complete scene or requests a targeted revision.
6. Approved scenes are saved as immutable checkpoints.
7. Assemble all approved scenes.
8. Generate motion/audio and final edit from the approved assembly.

The user should not have to inspect every raw generation attempt. The user approves finished scenes and receives only unresolved exceptions.

## Current implementation findings from Preview audit

- A screenplay production planner and engine scene/shot contracts already exist.
- The planner currently builds visual prompts from scene description, beat description, character IDs, and environment, but does not carry a complete before/after state contract through each shot.
- Scene-level and beat-level continuity metadata are not consistently preserved into the production shot.
- The image-generation UI currently has a bulk “create all keyframes” path, which can generate a whole plan without an intervening quality gate.
- The browser currently holds generated keyframe results in page elements; a durable project asset/revision workflow is not yet demonstrated by the inspected UI path.
- The image endpoint confirms that an image was returned, but does not itself run visual quality control.
- The motion stage is separate and currently consumes a generated keyframe; it should remain downstream of approval.

These findings are the starting point for implementation, not a claim that the full automated pipeline already exists.

## Implementation order

1. Define and test versioned continuity/state contracts.
2. Preserve continuity and transition metadata in the planner and shot prompts.
3. Add deterministic screenplay/production validation and useful diagnostics.
4. Add visual QC as a separate provider-neutral interface; initially support “pass / fail / uncertain” and structured reasons.
5. Add bounded shot-only repair and protect approved revisions.
6. Add durable project/asset persistence and scene checkpoints.
7. Replace unrestricted bulk generation with gated batch production.
8. Add assembly readiness checks and connect the motion/audio pipeline.

## Safety and deployment policy

All work starts on `preview-secret-check`. Do not modify `main`, Production Worker, production secrets, or production routing without explicit user permission. Avoid large prompt expansions; keep model context compact and test with fixtures before spending image-generation quota.


## Visual QC implementation update

The Preview branch now has a provider-neutral visual-QC contract and an authenticated Worker endpoint backed by Cloudflare Workers AI vision. The current default model is Meta Llama 3.2 11B Vision Instruct; the model can be overridden with `KEYFRAME_QC_MODEL`.

A generated keyframe is inspected against its shot action, scene location, continuity notes, and explicit visibility constraints. Only an explicit approval with confidence at least 0.80 and no reported issues may proceed to the motion stage. Rejected, uncertain, unavailable, malformed, or failed inspections block motion submission and preserve a review result. Re-generating a keyframe clears its previous approval.

The direct Preview storyboard UI also runs this gate before enabling its animation button. The task-pipeline handler independently enforces the same gate, so the control is not limited to presentation logic.

Limitations: the first visual-QC version uses one generated image plus text requirements; it does not yet compare the output against all original character reference images side-by-side, and its confidence value is a model estimate rather than a calibrated accuracy guarantee. The model requires Workers AI availability and may require account-level model license acceptance. No live model call is made by CI tests.


## Bounded shot-repair implementation update

The shot media handler now retries only the current keyframe after a visual rejection or uncertain visual judgment. It preserves the original shot brief and adds a compact correction block from the QC findings; it explicitly forbids changing the story action, character identities, location, props, or neighboring shots unless the finding requires a local correction.

The default is two repair attempts after the initial generation (three candidates maximum). Every candidate receives a separate QC history entry. An approved candidate proceeds to motion immediately and is not regenerated. If the limit is exhausted, or the inspector itself is unavailable/failed, the latest candidate remains blocked for review. Video submission remains fail-closed.

This is implemented in the provider-neutral shot media pipeline and covered with mocked tests. It does not yet claim durable image-asset storage or prove that the direct browser storyboard bulk-generation flow is fully routed through this coordinator; those are separate integration/persistence steps.


## Approved scene checkpoints — Preview

The browser storyboard now offers **Save approved scene** only when every shot in that scene has passed visual QC. The checkpoint stores the scene/shot order, approved keyframe data URLs, character IDs, image model metadata, and QC summary in the browser's IndexedDB database. When the same story job is opened again in the same browser profile, saved keyframes are restored and their animation controls remain available.

Changing a shot invalidates that shot's in-memory approval and disables saving until all current shots pass QC again. The previously saved checkpoint is retained as the last approved version until the replacement scene is explicitly saved.

Scope/limitations: this first persistence layer is local to the browser profile/device; it is not cloud-synced and does not yet create a portable project archive or assemble saved keyframes into a final video. IndexedDB quota/private-browsing restrictions can prevent saving, and the UI reports that failure. Cloud asset storage and cross-device project recovery remain future work.


The direct storyboard UI also applies the same bounded two-repair policy before enabling motion. Its bulk-generation button skips shots already restored from a saved approved scene, so opening a saved scene does not silently regenerate its accepted frames.


## Ordered final-film assembly and video recovery

The Preview storyboard renders scenes and shots in ascending screenplay sequence, so the generated clip registry and final MP4 assembly follow the intended story order even if the source arrays arrive out of order. Completed video job IDs are persisted alongside the corresponding approved keyframes in the browser's scene checkpoint. When the same job is reopened, the UI queries the existing self-hosted motion job and restores its MP4 URL before allowing assembly. The merge action waits while saved video jobs are being restored.

If exactly one clip exists, the UI exposes it directly as the final MP4 instead of requiring a pointless concat pass. With multiple clips, the existing local FFmpeg/WebAssembly path concatenates them and re-encodes only if stream-copy compatibility fails. No external video-generation API is introduced; the existing self-hosted motion Worker remains the source of video files.

Limitations: job IDs and scene assets remain local to the same browser profile. If the motion service expires or deletes a completed job's video, the checkpoint cannot recreate that video. This step assembles available completed shots; it does not invent missing shots or silently start new generation.


## Portable project archive — Preview

The Director panel now exports all locally saved scene checkpoints to a versioned JSON archive. The archive includes the local character library (profiles and available reference images), scene metadata, ordered approved shots, embedded keyframe image data URLs, QC records and completed video job IDs. Import validates the archive format, limits scene/shot counts and image payload size, accepts only PNG/JPEG/WEBP image data URLs, and rejects duplicate scene IDs inside the archive.

Character profiles are merged by stable character ID; existing local profiles are kept. Import is deliberately non-destructive: if a checkpoint ID already exists on the device, the imported copy is skipped rather than overwriting the local scene. This protects newer work from an older backup. After import, the user reopens the matching story job to restore its scenes and query saved video job IDs.

Limitations: the JSON archive currently embeds approved images but not MP4 file bytes. Completed video IDs are retained so the same motion service can be queried for the MP4, while an expired/deleted remote video cannot be reconstructed from the ID alone. The export is capped at 100 MB on import; very large projects may need to be split in a later archive format. The feature performs no AI calls and does not change Production.
