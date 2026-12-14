import { analyzeRussianMorphologySync } from "./russian-morphology.js";

import { RUSSIAN_YOUTH_SLANG } from "./russian-youth-slang.js";
import { analyzeRussianSemanticRelations } from "./russian-semantic-relations.js";

import {
  RUSSIAN_CONVERSATIONAL_LEXICON,
  RUSSIAN_CONVERSATIONAL_LEXICON_VERSION
} from "./russian-language-lexicon.js";

export const RUSSIAN_LANGUAGE_CORE_VERSION = "0.1.0";

const WORD_PATTERN = /[а-яё]+(?:-[а-яё]+)*|[a-z]+(?:-[a-z]+)*|\d+(?:[.,]\d+)?/giu;
const SENTENCE_PATTERN = /[^.!?…]+(?:[.!?…]+[»”"']*)?|[^.!?…]+$/gu;

export function normalizeRussianText(value) {
  return String(value ?? "")
    .normalize("NFC")
    .toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/[«»„“”]/g, '"')
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeRussianText(value) {
  return (String(value ?? "").match(WORD_PATTERN) || [])
    .map(token => token.toLocaleLowerCase("ru").replace(/ё/g, "е"));
}

export function splitRussianSentences(value) {
  return (String(value ?? "").match(SENTENCE_PATTERN) || [])
    .map(sentence => sentence.trim())
    .filter(Boolean);
}

function phraseOccurs(normalizedText, trigger) {
  const phrase = normalizeRussianText(trigger);
  if (!phrase) return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(^|[^а-яa-z0-9])" + escaped + "($|[^а-яa-z0-9])", "u").test(normalizedText);
}

function detectSignals(text, tokens) {
  const normalized = normalizeRussianText(text);
  const signals = [];
  if (/[?？]/u.test(text)) signals.push("question_or_confirmation");
  if (/[!！]{1,}/u.test(text)) signals.push("emphatic_or_emotional_delivery");
  if (/["«].+?["»]/u.test(text)) signals.push("direct_speech_or_quotation");
  if (/\bне\b|\bни\b/u.test(normalized)) signals.push("negation_or_restriction");
  if (/\b(давай|пошли|иди|уйди|смотри|послушай|держи|возьми|отдай|помоги|прекрати)\b/u.test(normalized)) {
    signals.push("possible_imperative_or_prompt");
  }
  if (/\b(ну|вот|значит|короче|слушай|кстати|вообще)\b/u.test(normalized)) {
    signals.push("spoken_discourse_markers");
  }
  if (/\b(бы|же|ли|ка|то|нибудь|либо)\b/u.test(normalized)) {
    signals.push("particles_and_modal_meaning");
  }
  if (/\b(я|ты|он|она|оно|мы|вы|они|его|ее|ему|ей|их|свой|своя|свои)\b/u.test(normalized)) {
    signals.push("pronoun_reference_requires_context");
  }
  if (tokens.some(token => /^(.)\1+$/u.test(token))) {
    signals.push("possible_repetition_or_expressive_spelling");
  }
  return [...new Set(signals)];
}

export function analyzeRussianText(value) {
  const text = String(value ?? "").trim();
  const normalizedText = normalizeRussianText(text);
  const tokens = tokenizeRussianText(text);
  const matchedEntries = [];

  for (const entry of [...RUSSIAN_CONVERSATIONAL_LEXICON, ...RUSSIAN_YOUTH_SLANG]) {
    const matchedTriggers = entry.triggers.filter(trigger =>
      phraseOccurs(normalizedText, trigger)
    );
    if (matchedTriggers.length) {
      matchedEntries.push({
        id: entry.id,
        category: entry.category,
        matchedTriggers,
        meaning: entry.meaning,
        pragmatic: entry.pragmatic,
        meanings: entry.meanings || undefined,
        register: entry.register || undefined,
        status: entry.status || undefined,
        notes: entry.notes || undefined
      });
    }
  }

  const cyrillicCount = (text.match(/[а-яё]/giu) || []).length;
  const latinCount = (text.match(/[a-z]/giu) || []).length;
  const registerCategories = new Set(matchedEntries.map(entry => entry.category));
  const register = registerCategories.has("register")
    || registerCategories.has("colloquial_vocabulary")
    || registerCategories.has("action_idiom")
    || registerCategories.has("idiom")
    ? "colloquial_or_expressive"
    : "undetermined_or_neutral";

  return {
    version: RUSSIAN_LANGUAGE_CORE_VERSION,
    lexiconVersion: RUSSIAN_CONVERSATIONAL_LEXICON_VERSION,
    languageHint: cyrillicCount > 0 && cyrillicCount >= latinCount ? "ru" : "mixed_or_unknown",
    textLength: text.length,
    sentenceCount: splitRussianSentences(text).length,
    tokens,
    signals: detectSignals(text, tokens),
    register,
    matchedEntries,
    morphology: analyzeRussianMorphologySync(text),
    semanticRelations: analyzeRussianSemanticRelations(text)
  };
}

export function buildRussianLanguageContext(value, options = {}) {
  const text = String(value ?? "").trim();
  const analysis = analyzeRussianText(text);
  const maxEntries = Number.isInteger(options.maxEntries)
    ? Math.max(0, Math.min(options.maxEntries, 60))
    : 36;
  const entries = analysis.matchedEntries.slice(0, maxEntries);

  return {
    version: RUSSIAN_LANGUAGE_CORE_VERSION,
    lexiconVersion: RUSSIAN_CONVERSATIONAL_LEXICON_VERSION,
    language: "ru",
    register: analysis.register,
    detectedSignals: analysis.signals,
    contextualExpressions: entries,
    morphology: analysis.morphology,
    interpretationRules: [
      "Treat the source as natural human language, not as a list of literal keywords.",
      "Resolve polysemy, pronouns, omitted subjects, grammatical cases, tense, aspect, and agreement from the surrounding context.",
      "Recognize colloquial, regional, expressive, ironic, figurative, and idiomatic speech; do not silently normalize away its meaning or character voice.",
      "Distinguish literal meaning from figurative meaning. Do not visualize an idiom literally unless the story explicitly makes it literal.",
      "Distinguish a spoken request, warning, promise, threat, joke, or refusal from an action that has actually happened.",
      "For every event, identify the actor, action, affected entity, direction, manner, intention when supported, emotion, result, and temporal relation.",
      "Preserve the exact dialogue wording supplied by the user. Interpret its meaning without replacing the line with a canned phrase.",
      "When a phrase has several possible meanings, use the whole story and character relationships; if ambiguity remains material, do not invent a fact.",
      "The expression list is a reviewed starter resource, not a closed vocabulary. Unlisted words and new phrases must still be interpreted compositionally and contextually.",
      "Recognize contemporary youth slang and internet language, but treat each slang sense as a contextual hypothesis; preserve multiple meanings when a word is ambiguous.",
      "Slang changes by age group, region, platform, and time. Do not assume every young speaker uses the same vocabulary or force slang into neutral dialogue.",
      "Keep a character’s chosen register and voice consistent. Do not insert youth slang into a character’s speech unless the source dialogue, character profile, or scene context supports it.",
      "Use sense-scoped synonym relations to recognize paraphrases and colloquial equivalents without requiring literal word matches.",
      "Use explicit antonym relations to distinguish opposite actions, directions, states, and speech manners; never count an opposite action as coverage of the source event.",
      "Interpret action verbs compositionally: identify agent, patient or theme, recipient, source, destination, direction, manner, instrument, result, and temporal/aspectual information when expressed.",
      "Treat the semantic relation inventory as a starter resource, not a complete list of Russian words or actions. Interpret unseen verbs and phrases from morphology, syntax, context, and world knowledge."
    ]
  };
}

export function getRussianLanguageResourceStats() {
  const categories = {};
  for (const entry of RUSSIAN_CONVERSATIONAL_LEXICON) {
    categories[entry.category] = (categories[entry.category] || 0) + 1;
  }
  return {
    version: RUSSIAN_LANGUAGE_CORE_VERSION,
    lexiconVersion: RUSSIAN_CONVERSATIONAL_LEXICON_VERSION,
    expressionCount: RUSSIAN_CONVERSATIONAL_LEXICON.length,
    categories
  };
}
