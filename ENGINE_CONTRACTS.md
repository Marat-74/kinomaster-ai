KinoMaster AI 2.0 — ENGINE CONTRACTS

Version: 1.0
Status: Initial technical contracts
Branch: ai-engine-foundation

1. Purpose

This document defines the data structures and interfaces used by KinoMaster AI 2.0.

All engine components must communicate through predictable, versioned contracts.

The new AI production pipeline must work independently of legacy 2D rigging and skeletal animation modules.

2. General rules

1. All internal data is exchanged as JSON-compatible objects.
2. Every project has a unique ID.
3. Every character has a stable ID.
4. Every scene has a stable ID.
5. Every production task has a unique ID.
6. All timestamps use ISO 8601 UTC format.
7. Every major data structure has a schema version.
8. External provider responses must be validated before entering the production pipeline.
9. API keys and secrets must never appear in client-side data.
10. Components must not depend directly on a specific AI provider.

3. Project contract

A project represents one animated film or episode.

Required fields:

* id: string
* schemaVersion: string
* title: string
* language: string
* story: string
* characterIds: array of character IDs
* status: string
* createdAt: ISO 8601 timestamp
* updatedAt: ISO 8601 timestamp

Optional fields:

* description
* targetDurationSeconds
* aspectRatio
* screenplay
* scenes
* audio
* export
* production

Supported project statuses:

* draft
* planning
* ready
* generating
* editing
* completed
* failed
* cancelled

4. Character contract

A character is a persistent identity used across multiple projects and episodes.

Required fields:

* id
* schemaVersion
* name
* visualIdentity
* personality
* referenceAssets
* createdAt
* updatedAt

The visualIdentity object contains:

* appearanceDescription
* bodyType
* faceDescription
* clothing
* colors
* distinctiveFeatures
* visualStyle

The personality object contains:

* characterDescription
* behavior
* speakingStyle
* emotionalTraits

Optional fields:

* preferredVoice
* preferredLanguage
* ageDescription
* negativeVisualConstraints
* additionalReferences

Character identity must remain stable across scenes.

Emotions are temporary character states, not separate character identities.

A character must never be duplicated merely to represent a different emotion.

5. Story and screenplay contract

The original user prompt must be preserved.

Story object:

* originalPrompt
* language
* selectedCharacterIds
* productionPreferences

Screenplay object:

* id
* projectId
* title
* summary
* scenes
* createdAt

Each screenplay scene contains:

* id
* sequence
* description
* location
* participatingCharacterIds
* actions
* dialogue
* emotionalContext
* estimatedDurationSeconds

The screenplay must preserve the meaning and main events of the original user story.

The AI Director may improve dramatic structure but must not silently replace the user’s intended story.

6. Scene contract

Each scene represents one continuous production unit.

Required fields:

* id
* projectId
* sequence
* description
* characterIds
* environment
* shots
* estimatedDurationSeconds
* status

Optional fields:

* continuityReferences
* soundEvents
* transition
* generationAttempts

Scene statuses:

* planned
* queued
* generating
* generated
* reviewing
* approved
* failed
* cancelled

A failed scene must be retryable independently.

Completed scenes must not be regenerated unnecessarily.

7. Shot contract

A shot describes the visual composition and camera behavior inside a scene.

Required fields:

* id
* sceneId
* sequence
* shotDescription
* camera
* durationSeconds
* visualPrompt

Camera object:

* framing
* angle
* movement
* focus
* composition

Supported camera movement values may include:

* static
* pan
* tilt
* zoom
* tracking
* dolly
* orbit

The AI Director and Scene Planner determine camera settings automatically.

The user must not be required to configure technical camera parameters manually.

8. Character action and emotion contracts

Action object:

* id
* characterId
* description
* startTime
* durationSeconds
* intensity
* interactionTargets

Emotion object:

* characterId
* emotion
* intensity
* context

Example emotion values:

* neutral
* happy
* sad
* angry
* surprised
* scared
* confused
* excited
* embarrassed
* suspicious

Actions and emotions describe intended behavior.

They are not manual skeletal animation instructions.

The visual generation system is responsible for translating these descriptions into natural character movement and facial expressions.

9. Asset contract

All generated media must be represented by an asset record.

Required fields:

* id
* projectId
* type
* storageLocation
* createdAt
* status

Supported asset types:

* image
* video
* audio
* music
* sound_effect
* reference

Optional fields:

* sceneId
* characterId
* provider
* model
* durationSeconds
* width
* height
* mimeType
* metadata

The system must distinguish original references from generated assets.

10. AI provider adapter contract

All AI providers must be accessed through server-side adapters.

Each adapter should expose a consistent interface.

Required operations:

* validateInput
* submit
* getStatus
* getResult

Optional operations:

* cancel
* estimateCost
* listCapabilities

The exact implementation may differ between providers, but the internal engine must receive normalized responses.

Normalized submission response:

* provider
* providerTaskId
* status
* submittedAt

Normalized status response:

* providerTaskId
* status
* progress
* updatedAt
* error

Normalized result response:

* providerTaskId
* status
* assets
* metadata

Supported provider categories:

* language_model
* image_generation
* video_generation
* motion_transfer
* voice_generation
* music_generation
* sound_generation

No adapter may expose provider secrets to the frontend.

11. Production task contract

Every long-running operation must be represented by a production task.

Required fields:

* id
* projectId
* type
* status
* createdAt
* updatedAt

Optional fields:

* sceneId
* provider
* providerTaskId
* input
* output
* error
* attempts
* progress

Task statuses:

* pending
* queued
* processing
* completed
* failed
* cancelled

Tasks must support retries where appropriate.

Retries must not create duplicate completed assets.

12. Audio contract

Audio assets must support:

* character dialogue
* narration
* background music
* environmental ambience
* sound effects

Dialogue record:

* id
* characterId
* text
* language
* voiceId
* emotion
* sceneId
* timing

Voice identity must remain consistent for the same character unless the user explicitly changes it.

Audio and video synchronization must be handled by the production pipeline.

13. Continuity contract

Continuity data preserves visual consistency between scenes.

It may contain:

* character reference assets
* clothing state
* character appearance constraints
* environment references
* previous scene references
* relevant objects
* scene-to-scene visual relationships

Continuity checks must not depend on manual character rigging.

The system should detect significant visual differences and request targeted regeneration when possible.

14. Editing and export contract

Editing configuration:

* projectId
* orderedScenes
* transitions
* audioTracks
* subtitles
* outputFormat
* aspectRatio
* resolution
* frameRate

Export result:

* id
* projectId
* status
* fileLocation
* durationSeconds
* format
* createdAt

The Editing Engine must assemble approved scene assets into a final video.

15. Error contract

All components must return normalized errors.

Error object:

* code
* message
* component
* retryable
* details
* timestamp

Error messages must not expose secrets, access tokens, or private provider credentials.

Errors should identify the failed stage so the system can retry only the necessary operation.

16. Versioning and compatibility

All major contracts must include a schema version.

Changes must preserve compatibility with existing saved projects whenever possible.

Breaking changes require:

1. A documented version change.
2. A migration strategy.
3. Tests for old project compatibility.

Legacy modules must not be deleted as part of the new engine foundation.

17. Testing requirements

Every contract must have validation tests.

Tests must cover:

* valid project data
* invalid project data
* character identity persistence
* scene structure
* action and emotion data
* provider adapter responses
* task status transitions
* asset references
* continuity records
* audio records
* export records
* version compatibility

Tests must use mock responses.

No paid AI generation is required to validate these contracts.

18. Architectural boundary

The new production engine must not require:

* manual skeletal rigging
* manual bone creation
* manual character segmentation
* manual joint positioning
* manually authored keyframe animation

The main animation path is AI-based generation of complete characters and scenes.

Existing 2D rigging modules may remain available as legacy experiments, but they are not mandatory dependencies.

19. Implementation order

After this contract is accepted, implementation should proceed in this order:

1. Core data schemas.
2. Contract validators.
3. Project and character repositories.
4. Production task manager.
5. Provider adapter interfaces.
6. AI Director interface.
7. Scene Planner interface.
8. Mock production pipeline.
9. Automated tests.

No paid provider integration or GPU infrastructure should be activated without separate approval.

⸻

END OF ENGINE CONTRACTS
