# Russian Language Core

## Purpose

Russian Language Core is a provider-neutral language layer for KinoMaster. It supports story understanding, dialogue interpretation, screenplay coverage, character voice, and later speech production. It is not tied to Cloudflare, Gemini, Agnes, or any single model.

## Current implementation (0.1.0)

- Unicode normalization, including consistent handling of ё/е for lookup without changing source dialogue.
- Russian tokenization and sentence segmentation helpers.
- Lightweight detection of discourse signals: questions, emphasis, quotation/direct speech, negation, particles, pronoun references, and possible imperatives.
- A reviewed starter conversational lexicon with idioms, colloquialisms, regional forms, discourse markers, speech acts, emotional expressions, and figurative language.
- Contextual lexicon matches are attached to the director prompt as advisory evidence.
- Prompt rules explicitly require contextual interpretation, preservation of original dialogue, non-literal idiom handling, and separation of speech acts from physical events.
- The vocabulary is open: an unlisted expression is not treated as an error or as meaningless.

## Important limits

This first milestone is not a complete Russian parser and does not claim to recognize every word or every meaning. It does not yet provide full morphological disambiguation, syntactic dependency parsing, coreference resolution, speech recognition, or model fine-tuning. The current lexicon is a reviewed starter set, not a substitute for a general language model.

The director must not treat a lexicon match as proof that an event occurred. For example, a warning phrase is a speech act; it is not evidence that the threatened physical action happened.

## Architecture principles

1. Preserve the user's original text and dialogue.
2. Keep language resources separate from the story director and from model providers.
3. Use lexical matches as context, never as a closed vocabulary or a hard-coded screenplay template.
4. Represent meaning compositionally: actor, action, object/recipient, manner, intention, emotion, result, time, and causal relation.
5. Separate literal, figurative, ironic, and pragmatic interpretations.
6. Keep uncertainty explicit when context does not resolve an ambiguity.
7. Grow resources through reviewed, provenance-tracked additions with license metadata.
8. Test unseen paraphrases, not just memorized phrases.

## Resource acquisition and licensing

Every external corpus or film/dialogue dataset must be checked independently for:
- license and permitted commercial use;
- redistribution and derivative-work restrictions;
- attribution requirements;
- privacy and consent for recorded speech;
- whether the material is text, audio, subtitles, or aligned multimodal data.

The Russian National Corpus is valuable for linguistic research and includes spoken, social-network, regional, literary, and multimedia subcorpora. However, the corpus site states that published materials are for non-commercial research and educational purposes; it must not be copied wholesale into a commercial KinoMaster training corpus without a separate compatible license or permission.

The Natasha/Corus ecosystem provides links and loaders for Russian corpora, but each underlying dataset retains its own license. A collection index is not a blanket license.

## Planned stages

### Stage 1 — foundation
- Expand and review the conversational lexicon.
- Add source provenance, license identifiers, and versioning to every external resource.
- Add regression tests for polysemy, colloquial morphology, omitted subjects, pronouns, sarcasm, irony, idioms, negation, and speech acts.

### Stage 2 — morphology and syntax
- Define a provider-neutral morphology adapter contract.
- Evaluate open Russian analyzers such as Natasha and pymorphy3 in a separate runtime before selecting one.
- Preserve multiple possible analyses when a word form is ambiguous; resolve them using sentence and story context.
- Add syntactic roles and dependency relations so case endings and word order do not confuse actor and recipient.

### Stage 3 — narrative semantics
- Build an event graph with participants, actions, objects, temporal ordering, causal relations, and state changes.
- Resolve pronouns and omitted subjects across neighboring sentences and dialogue turns.
- Connect dialogue meaning to character intent and observable acting, without rewriting the dialogue.

### Stage 4 — spoken language and film/dialogue resources
- Add legally reusable conversational text and dialogue corpora.
- Evaluate expressive speech datasets separately for voice, emotion, timing, and pronunciation; audio rights and text rights must be checked independently.
- Use public-domain or explicitly commercially licensed scripts/transcripts for film-style examples.
- Do not use copyrighted films or subtitles as a training corpus merely because they are accessible online.

### Stage 5 — evaluation and improvement
- Maintain a diverse held-out test suite across genres, characters, dialects, and writing styles.
- Measure event coverage, participant-role accuracy, dialogue-speaker accuracy, idiom interpretation, and uncertainty calibration.
- Require tests to demonstrate generalization to phrases not present in the lexicon.

## Candidate references

- Russian National Corpus: https://ruscorpora.ru/
- Corus corpus index: https://github.com/natasha/corus
- Natasha NLP toolkit: https://github.com/natasha/natasha
- pymorphy3: https://github.com/no-plagiarism/pymorphy3
- OpenCorpora: https://opencorpora.org/

These are candidate references, not a declaration that all referenced corpora are licensed for commercial training. Verify each resource's current terms before downloading or incorporating its data.
