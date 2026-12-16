# Russian semantic benchmark — phases 1–5
Date: 2026-12-16
Branch: `preview-secret-check`

## Completed annotation scope

Five additive structured gold fixtures now cover **all 100 cases** in the existing Russian benchmark:

- `tests/fixtures/russian-semantic-gold-phase-1.json`: RU-001–RU-020, colloquial speech.
- `tests/fixtures/russian-semantic-gold-phase-2.json`: RU-021–RU-040, morphology and grammatical-role cases.
- `tests/fixtures/russian-semantic-gold-phase-3.json`: RU-061–RU-080, idioms and figurative meanings.
- `tests/fixtures/russian-semantic-gold-phase-4.json`: RU-081–RU-100, slang and internet speech.
- `tests/fixtures/russian-semantic-gold-phase-5.json`: RU-041–RU-060, ambiguity, pronoun resolution, nested events, and context.

Phase 5 deliberately preserves unresolved references. For example, “Он догнал его у ворот” leaves both actor and patient null when the surrounding story supplies no antecedents. In contrast, where the main event actor is clear but a pronoun inside an embedded clause is ambiguous, the main actor remains annotated and the ambiguity is recorded in the annotation note.

Each structured case includes the source sentence, a gold record, an annotation note, expected semantic relation IDs, and a relation-coverage status.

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

Null is an explicit annotation for a role that is not expressed or does not apply to the selected event. It is not a synonym for parser failure. Annotation notes call out where the current schema has no dedicated role (for example, motivation or the actor of a nested action).

## Semantic relation registry and language lexicons

The sense-scoped action relation registry is version `0.2.0`. It includes reviewed concepts and inflections for eating, contact, posture, pretending, laughter, cognition, choking, concealment, muttering, deception, smile suppression, covering, falling, summoning, looking, bringing, requests, placement, exchange, returning, and pecking.

The conversational/idiom lexicon was expanded with additional figurative senses: regaining self-control, astonishment, anger, taking extreme risks, remembering, embarrassment, rapport, careless work, evasive speech, dismissing a concern, and verbal deception.

The youth/internet lexicon was expanded with contextual forms for chill, scam, движ, fail, ливнуть, approve, test, ruin, top, probing interest, ban, feature, душнить, апнуть, форсить, and sending a photo.

Coverage checks show:

- Phase 1: 20/20 expected action relation IDs found.
- Phase 2: 20/20 expected action relation IDs found.
- Phase 3: all 20 idiom cases match at least one reviewed conversational/idiom lexicon entry.
- Phase 4: all 20 slang cases match at least one reviewed slang or conversational lexicon entry.
- Phase 5: all declared mapped action relation IDs are found; genuinely unmapped actions remain explicit lexicon gaps.

**Important:** these are lexical coverage checks, not semantic-understanding accuracy. A phrase match does not prove correct actor, patient, direction, intent, or story interpretation. The phase 3–5 cases remain marked as relation-registry gaps where no corresponding action-frame relation is mapped.

## Semantic analyzer correction

The story semantic analyzer is now version `0.1.2`.

It distinguishes negation in the main event from negation inside an embedded request. For example, in “Петрович попросил Кузьму не шуметь”:

- the request itself is not negated;
- the requested action (“шуметь”) is negated;
- the event modality is `request`.

The event output now carries `embeddedNegation`, and comparison checks can detect a change in the polarity of the requested action. Modality recognition also covers requests, promises, warnings, commands, near-misses, and beliefs. Russian word boundaries use Unicode-aware boundaries rather than JavaScript's ASCII-only word-boundary behavior.

This remains a conservative heuristic layer, not a full Russian syntactic parser. Actor/target extraction and pronoun resolution are still approximate and must be measured separately.

## Validation

Latest confirmed GitHub Actions results on this branch:

- Russian Language Core Tests: **101 passed, 0 failed**.
  https://github.com/Marat-74/kinomaster-ai/actions/runs/49736358328
- Preview Engine Full Test Suite: **212 passed, 0 failed**.
  https://github.com/Marat-74/kinomaster-ai/actions/runs/49736358211

The tests validate all five fixture structures, canonical source text matching, mapped action relation IDs, idiom/slang phrase recognition, unresolved-reference annotation policy, and embedded-negation/modality behavior.

## Worker test defects repaired earlier on this branch

The full engine suite had exposed undefined helpers in `worker.js`:

- `checkAccess` was called by protected routes but did not exist.
- `json` was used for responses but did not exist.
- `imageToBase64` was used by image generation but did not exist.

Added JSON response serialization, a fail-closed access-key guard (503 when the server key is not configured; 401 when the request key is absent or wrong), and chunked binary-to-base64 encoding. These fixes are included in the passing 212-test full suite.

## Next technical stage

1. Connect the structured gold schema to the actual model-produced semantic events; the current local analyzer is only preliminary context, not a measured model prediction.
2. Add a validated semantic-event contract to the story interpreter response so the model returns actor, action concept, affected entity, recipient, source, destination, instrument, manner, negation, modality, and temporal order explicitly.
3. Build a prediction adapter and score each field independently against the 100 gold cases.
4. Add contrastive tests for participant swaps, recipient/source/destination swaps, embedded negation, pronouns, idioms, slang, and event sequence.
5. Keep lexical recognition, role extraction, and model reasoning as separate metrics so one cannot hide weaknesses in another.

## Environment safety

All work described here is committed only to `preview-secret-check`. No Production deployment, Render service, Cloudflare secret, or live environment was changed.
