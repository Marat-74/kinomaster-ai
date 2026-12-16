# Russian semantic benchmark — phases 1–5 and model event contract
Date: 2026-12-16
Branch: `preview-secret-check`

## Completed annotation scope

Five additive structured gold fixtures now cover **all 100 cases** in the existing Russian benchmark:

- `tests/fixtures/russian-semantic-gold-phase-1.json`: RU-001–RU-020, colloquial speech.
- `tests/fixtures/russian-semantic-gold-phase-2.json`: RU-021–RU-040, morphology and grammatical-role cases.
- `tests/fixtures/russian-semantic-gold-phase-3.json`: RU-061–RU-080, idioms and figurative meanings.
- `tests/fixtures/russian-semantic-gold-phase-4.json`: RU-081–RU-100, slang and internet speech.
- `tests/fixtures/russian-semantic-gold-phase-5.json`: RU-041–RU-060, ambiguity, pronoun resolution, nested events, and context.

Phase 5 deliberately preserves unresolved references. For example, “Он догнал его у ворот” leaves both actor and patient null when the surrounding story supplies no antecedents. Where the main-event actor is clear but a pronoun inside an embedded clause is ambiguous, the main actor remains annotated and the ambiguity is recorded in the annotation note.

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
- embeddedNegation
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

## Gold annotation alignment and live-run harness

The mapped action concepts in phases 1 and 2 have been aligned to the exact canonical IDs in the semantic relation registry. Previously, several gold entries used shorthand labels such as `eat`, `hide`, and `request` while the model prompt required canonical IDs such as `consumption.eat`, `concealment.hide`, and `speech.request`. That mismatch would have falsely penalized correct model output. A regression test now enforces canonical alignment for every mapped case in these two phases.

Added `scripts/run-model-semantic-benchmark.js` and the npm command `npm run benchmark:model-semantic`. It sends one case per request to `/api/story/semantic`, validates each returned `semanticEvents` array, prefixes event IDs with the gold case ID, and writes model events plus per-request provider/model and error metadata. It is sequential by default and starts with only five cases. Use `--all` only when intentionally running the complete 100-case benchmark. The `--dry-run` and `--help` modes make no network calls and require no credentials. `--offset` supports staged batches, for example `--offset 5 --limit 5` to continue with RU-006–RU-010.

A live run requires `KINOMASTER_API_URL` and `KINOMASTER_ACCESS_KEY` as environment variables. The access key is never embedded in source or printed. Each live request consumes the configured model provider's quota; no live benchmark requests have been launched automatically.

## Model-produced semantic event contract

Added `core/semantic-event-contracts.js`, contract version `1.0.0`. The AI director response now includes `storyAnalysis.semanticEvents`; the Worker API also exposes the validated array at top-level as `semanticEvents`.

Each event carries:

- a unique event ID and grounded source sentence/text;
- actor and action concept;
- patient, recipient, source, destination, instrument, and manner;
- main-event negation and embedded negation as separate booleans;
- a controlled modality value;
- temporal order and unresolved-reference notes.

The contract rejects missing role keys (use explicit null instead), duplicate IDs, malformed normalized action IDs, unsupported modality values, invalid polarity types, and invalid temporal order. The Workers AI JSON schema constrains roles to string-or-null, action concepts to normalized IDs, and modality to the controlled vocabulary.

Before a screenplay is accepted, each event's source text must be present in the original user story after conservative punctuation/whitespace normalization. The prompt asks the model to cite the complete original sentence containing an event; multiple events from one sentence may share the same source sentence.

The preliminary local semantic analysis now passes `embeddedNegation` to the director as a hint. It remains a heuristic and is not treated as the model's answer.

## Semantic-only benchmark API

Added protected `POST /api/story/semantic`. Unlike `/api/story/direct`, it does not require character profiles, generate a screenplay, or run production planning. It sends only the source text, optional context, and canonical semantic relation registry to the configured interpreter, then validates the returned event contract and requires each `sourceText` to match a complete original sentence in the submitted story (not merely a substring).

The generated JSON Schema constrains the semantic event array to 1–200 items, requires positive integer temporal order, constrains unresolved-reference entries to non-empty strings, and applies the controlled modality enum and normalized action-ID pattern. The runtime contract remains the final validator.

The model benchmark runner now uses this semantic-only endpoint. This isolates Russian semantic understanding from screenplay quality and character-library validation. The route is protected by the same `X-KinoMaster-Key` access control as other protected KinoMaster API routes.

The gold fixtures were also cleaned up: unresolved pronouns without supplied context remain null, role values no longer contain editorial parentheses or slash-separated alternatives, and nested proposition values use a consistent `содержание:` prefix. The integrity test rejects future annotation commentary inside role values.

## Canonical Russian participant labels

The director prompt now defines consistent participant labels for dialogue:

- First-person speaker: `speaker`.
- Known second-person addressee: `addressee:<name>`.
- Unknown addressee: `addressee:unknown`.
- Non-human grammatical subjects remain the actor when the sentence says so (for example, a pie or a cap falling).
- Role values are concise canonical labels; ambiguity explanations belong in `unresolvedReferences`, not inside the role value.

A dedicated prompt test protects these conventions. A separate gold-integrity test validates all 100 annotations for unique IDs, required fields, normalized action IDs, valid modality, polarity types, temporal order, and consistency between mapped action concepts and their canonical relation IDs.

## Benchmark adapter

The evaluator now exposes `evaluateSemanticEvents(goldCases, semanticEvents)`. It aligns model events to gold cases by normalized exact source sentence. If multiple events share a sentence, a unique action-concept match can disambiguate them; otherwise the case remains explicitly ambiguous rather than guessed.

The result reports field-level accuracy and event-level precision/recall, including strict `eventPrecision` and annotation-aware `annotatedEventPrecision`, plus unmatched gold cases and extra model events. This prevents a model from appearing accurate merely by omitting difficult events.

A CLI runner is available: `npm run evaluate:semantic-benchmark -- model-events.json`. The input may be either a raw event array or an API response object containing `semanticEvents`. If the object also contains `requestResults`, the evaluator scores only the case IDs included in that run, so five-case batches are not incorrectly scored against all 100 examples. The runner validates the events, loads the applicable gold cases, prints the full report, and exits non-zero if any requested gold case is unmatched or any field mismatch remains.

The evaluator reports two precision values:

- `eventPrecision` is strict: every emitted event is counted, including additional events from the same source sentence.
- `annotatedEventPrecision` excludes additional same-sentence events only when a unique action-concept match identifies the one primary event annotated in the gold case. Those additional events are listed separately in `additionalSameSourceEvents`. Events from source sentences absent from the gold set remain false positives in `extraModelEvents`.

This distinction is necessary because the 100-case gold set annotates one selected primary event per example, while the director is instructed to return every independent event in a sentence. Strict precision remains visible; the adjusted metric avoids treating unannotated but source-grounded secondary events as automatically wrong.

**No end-to-end model accuracy is claimed yet.** The contract, API output, source grounding, and scoring adapter are now connected and tested; the next step is to run actual model-generated events on the 100 gold cases and inspect the resulting metrics.

## Local heuristic baseline

A separate baseline adapter converts the current local heuristic analyzer output into the same event contract and scores it against all 100 gold cases. This is a measurement of the existing heuristic layer only, **not model accuracy**.

Latest baseline results:

| Field | Overall accuracy | Accuracy on non-null gold cases |
|---|---:|---:|
| Actor | 2% | 0% (0/98) |
| Action concept | 37% | 37% (37/100) |
| Patient | 34% | 0% (0/66) |
| Recipient | 88% | 0% (0/12) |
| Source | 88% | 0% (0/12) |
| Destination | 81% | 0% (0/19) |
| Instrument | 96% | 0% (0/4) |
| Manner | 76% | 0% (0/24) |
| Main negation | 97% | 97% |
| Embedded negation | 96% | 96% |
| Modality | 17% | 17% |
| Temporal order | 97% | 97% |

The action-concept baseline increased to 37% after correcting gold labels to canonical registry IDs; the analyzer itself did not change.

The high overall scores for patient/recipient/source/destination/instrument/manner are caused by the heuristic predicting null for every one of those roles. Their non-null accuracy is therefore 0%. Actor is also null in all 100 predictions, matching only the two gold cases where the actor is genuinely unresolved. Event precision and recall are both 100% only because the adapter emits one source-aligned record per test sentence; this is not evidence of correct event understanding.

This baseline makes the next priority clear: improve model-produced actor and participant-role extraction, action concept selection, and modality. Do not spend the next iteration merely expanding synonyms.

Two commands are available:

- `npm run evaluate:local-semantic-baseline` — reproduce the heuristic baseline.
- `npm run evaluate:semantic-benchmark -- model-events.json` — score a JSON array of model events or an API response containing `semanticEvents`.

## Semantic analyzer correction

The story semantic analyzer is now version `0.1.2`.

It distinguishes negation in the main event from negation inside an embedded request. For example, in “Петрович попросил Кузьму не шуметь”:

- the request itself is not negated;
- the requested action (“шуметь”) is negated;
- the event modality is `request`.

The event output carries `embeddedNegation`, and comparison checks detect a change in the polarity of the requested action. Modality recognition also covers requests, promises, warnings, commands, near-misses, and beliefs. Russian word boundaries use Unicode-aware boundaries rather than JavaScript's ASCII-only word-boundary behavior.

This remains a conservative heuristic layer, not a full Russian syntactic parser. Actor/target extraction and pronoun resolution are still approximate and must be measured separately.

## Validation

Latest confirmed GitHub Actions results on this branch:

- Preview Engine Full Test Suite: **244 passed, 0 failed**.
  https://github.com/Marat-74/kinomaster-ai/actions/runs/49753585736
- Russian Language Core Tests: **113 passed, 0 failed**.
  https://github.com/Marat-74/kinomaster-ai/actions/runs/49738826110

The tests cover all five gold fixtures, canonical source text matching, mapped action relation IDs, idiom/slang phrase recognition, unresolved-reference policy, semantic event contract validation, source grounding, JSON schema generation, exact event alignment, event precision/recall, and embedded-negation scope.

## Worker test defects repaired earlier on this branch

The full engine suite had exposed undefined helpers in `worker.js`:

- `checkAccess` was called by protected routes but did not exist.
- `json` was used for responses but did not exist.
- `imageToBase64` was used by image generation but did not exist.

Added JSON response serialization, a fail-closed access-key guard (503 when the server key is not configured; 401 when the request key is absent or wrong), and chunked binary-to-base64 encoding. These fixes remain included in the passing full suite.

## Manual preview execution

A manual GitHub Actions workflow definition is staged at `.github/workflows/model-semantic-benchmark.yml` on `preview-secret-check`; it is not triggered by pushes or schedules. GitHub may require a `workflow_dispatch` file to also exist on the repository's default branch before it appears in the Actions UI. We have deliberately not copied it to the default branch, because that would leave the approved preview-only scope.

Before using it, configure repository secrets:

- `KINOMASTER_API_URL`: the PREVIEW Worker origin or its `/api/story/semantic` endpoint.
- `KINOMASTER_ACCESS_KEY`: the access key configured on that PREVIEW Worker.

Do not use the Production Worker URL or Production access key for this benchmark. The default manual run evaluates only the first five cases. Additional batches use `offset` and `limit`; `run_all` deliberately requests every remaining case and consumes more model quota. Results are uploaded as a GitHub Actions artifact for 14 days.

No live model requests have been launched automatically. A manual run requires the preview endpoint and access key to be configured and an explicit workflow dispatch.

## Next technical stage

1. Run the actual Workers AI story interpreter on the 100 gold cases using the new semantic-event output contract.
2. Produce field-level and event-level reports: actor, action concept, patient, recipient, source, destination, instrument, manner, main negation, embedded negation, modality, and temporal order.
3. Review the model's errors and add contrastive cases for participant swaps, recipient/source/destination swaps, embedded negation, pronouns, idioms, slang, and event sequence.
4. Only then tune prompts or local parsing rules against measured error categories.

## Environment safety

All work described here is committed only to `preview-secret-check`. No Production deployment, Render service, Cloudflare secret, or live environment was changed.
