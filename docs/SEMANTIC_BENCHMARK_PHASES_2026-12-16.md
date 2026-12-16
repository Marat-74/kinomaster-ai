# Russian semantic benchmark — phase 1 and phase 2
Date: 2026-12-16
Branch: `preview-secret-check`

## Completed annotation scope

Two additive structured gold fixtures now cover 40 of the existing 100 Russian benchmark cases:

- `tests/fixtures/russian-semantic-gold-phase-1.json`: RU-001–RU-020, colloquial speech.
- `tests/fixtures/russian-semantic-gold-phase-2.json`: RU-021–RU-040, morphology and grammatical-role cases.

Each case includes the source sentence, a structured gold record, an annotation note, expected semantic relation IDs, and a relation-coverage status.

The common gold fields are:

- actor
- actionConcept
- patient
- recipient
- source
- destination
- instrument
- manner
- negation
- modality
- temporalOrder

Null is an explicit annotation for a role that is not expressed or does not apply to the selected event. It is not a synonym for parser failure.

## Semantic relation registry expansion

The starter action registry was expanded with explicit sense-scoped concepts and common inflected forms for colloquial eating, contact, posture, pretending, laughter, cognition, choking, concealment, muttering, deception, smile suppression, covering, falling, summoning, looking, bringing, requests, placement, exchange, returning, and pecking.

Registry version: `0.2.0`.

The two phase-specific checks report:

- Phase 1: 20/20 expected action concepts found; no missing expected IDs.
- Phase 2: 20/20 expected action concepts found; no missing expected IDs.

**Important:** this is lexical action-concept coverage only. It does not mean the system has 100% semantic understanding. It does not yet score actor/patient/recipient/source/destination extraction, pronoun resolution, or event ordering against model predictions. The current analyzer's actor/target phrase heuristics remain approximate.

## Validation

- Russian Language Core Tests: 94 passed, 0 failed.
- Preview Engine Full Test Suite: 205 passed, 0 failed.

The full-suite run is available at:
https://github.com/Marat-74/kinomaster-ai/actions/runs/49732167741

The Russian-core run is available at:
https://github.com/Marat-74/kinomaster-ai/actions/runs/49732167733

## Additional pre-existing Worker test defects repaired on this branch

The full engine suite exposed undefined helpers in `worker.js`:

- `checkAccess` was called by protected routes but did not exist.
- `json` was used for responses but did not exist.
- `imageToBase64` was used by image generation but did not exist.

Added JSON response serialization, a fail-closed access-key guard (503 when the server key is not configured; 401 when the request key is absent or wrong), and chunked binary-to-base64 encoding. The worker route tests then passed as part of the full 205-test suite.

These changes are committed only to `preview-secret-check`. No Production deployment, Render service, Cloudflare secret, or live environment was changed.

## Next technical stage

1. Finish structured gold annotations for RU-041–RU-100.
2. Build prediction adapters from the actual story interpreter and semantic analyzer into the common schema.
3. Score each field separately, including precision/recall/F1 where multi-event outputs apply.
4. Add contrastive tests for participant swaps, recipient/source/destination swaps, embedded negation, pronouns, idioms, slang, and event sequence.
5. Keep lexical recognition, role extraction, and model reasoning as separate metrics so one cannot hide weaknesses in another.
