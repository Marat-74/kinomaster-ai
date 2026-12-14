/**
 * Russian morphology adapter and transparent heuristic fallback.
 *
 * This module deliberately returns candidate analyses rather than pretending
 * that suffix rules can fully disambiguate Russian. A production-grade
 * dictionary/tagger (for example Natasha or another compatible service) can
 * be injected through the provider contract without changing callers.
 */
export const RUSSIAN_MORPHOLOGY_VERSION = "0.1.0";

const PRONOUNS = {
  "я": ["person=1", "number=singular", "case=nominative"],
  "меня": ["person=1", "number=singular", "case=genitive_or_accusative"],
  "мне": ["person=1", "number=singular", "case=dative_or_prepositional"],
  "мной": ["person=1", "number=singular", "case=instrumental"],
  "ты": ["person=2", "number=singular", "case=nominative"],
  "тебя": ["person=2", "number=singular", "case=genitive_or_accusative"],
  "тебе": ["person=2", "number=singular", "case=dative_or_prepositional"],
  "тобой": ["person=2", "number=singular", "case=instrumental"],
  "он": ["person=3", "number=singular", "gender=masculine", "case=nominative"],
  "она": ["person=3", "number=singular", "gender=feminine", "case=nominative"],
  "оно": ["person=3", "number=singular", "gender=neuter", "case=nominative"],
  "они": ["person=3", "number=plural", "case=nominative"],
  "его": ["person=3", "number=singular", "case=genitive_or_accusative"],
  "ее": ["person=3", "number=singular", "case=genitive_or_accusative"],
  "ему": ["person=3", "number=singular", "gender=masculine_or_neuter", "case=dative"],
  "ей": ["person=3", "number=singular", "gender=feminine", "case=dative_or_instrumental"],
  "им": ["person=3", "number=plural", "case=dative_or_instrumental"],
  "нему": ["person=3", "number=singular", "case=dative", "preposition_required=true"],
  "ней": ["person=3", "number=singular", "case=dative_or_prepositional", "preposition_required=true"],
  "ними": ["person=3", "number=plural", "case=instrumental", "preposition_required=true"],
  "нее": ["person=3", "number=singular", "case=genitive_or_accusative", "preposition_required=true"],
  "ими": ["person=3", "number=plural", "case=instrumental"],
  "их": ["person=3", "number=plural", "case=genitive_or_accusative"],
  "себя": ["reflexive=true", "case=genitive_or_accusative"],
  "себе": ["reflexive=true", "case=dative_or_prepositional"],
  "собой": ["reflexive=true", "case=instrumental"]
};

const PREPOSITIONS = new Map([
  ["без", "genitive"], ["для", "genitive"], ["до", "genitive"],
  ["из", "genitive"], ["около", "genitive"], ["от", "genitive"],
  ["у", "genitive"], ["к", "dative"], ["по", "dative"],
  ["благодаря", "dative"], ["с", "instrumental_or_genitive"],
  ["над", "instrumental"], ["под", "instrumental_or_accusative"],
  ["перед", "instrumental"], ["между", "instrumental"],
  ["о", "prepositional"], ["об", "prepositional"],
  ["в", "prepositional_or_accusative"], ["на", "prepositional_or_accusative"]
]);

const VERB_ENDINGS = [
  ["ешь", "present", "singular", "2"], ["ишь", "present", "singular", "2"],
  ["ете", "present", "plural", "2"], ["ите", "present", "plural", "2"],
  ["ем", "present", "plural_or_singular", "1"], ["им", "present", "plural_or_singular", "1"],
  ["ют", "present", "plural", "3"], ["ут", "present", "plural", "3"],
  ["ят", "present", "plural", "3"], ["ат", "present", "plural", "3"],
  ["ет", "present", "singular", "3"], ["ит", "present", "singular", "3"],
  ["ла", "past", "singular", "feminine"], ["ло", "past", "singular", "neuter"],
  ["ли", "past", "plural", null], ["л", "past", "singular", "masculine"],
  ["ть", "infinitive", null, null], ["ти", "infinitive", null, null],
  ["чь", "infinitive", null, null]
];

function cleanToken(token) {
  return String(token).toLocaleLowerCase("ru-RU").replace(/ё/gu, "е");
}

function guessWordClass(word) {
  if (Object.hasOwn(PRONOUNS, word)) return "pronoun";
  if (/^(не|ни|же|ли|бы|ка|то|нибудь|либо)$/u.test(word)) return "particle";
  if (/^(и|а|но|или|либо|что|чтобы|потому|если|когда)$/u.test(word)) return "conjunction_or_linker";
  if (/^(в|во|на|к|ко|с|со|у|из|от|до|для|без|по|под|над|перед|между|о|об|при)$/u.test(word)) return "preposition";
  if (/^(я|ты|он|она|оно|мы|вы|они)$/u.test(word)) return "pronoun";
  if (VERB_ENDINGS.some(([ending]) => word.endsWith(ending)) || /(?:ешь|ишь|ет|ит|ют|ут|ят|ат|лся|лась|лись|лся|ться|тись)$/u.test(word)) return "possible_verb";
  if (/(?:ый|ий|ой|ая|яя|ое|ее|ые|ие|ого|его|ому|ему|ыми|ими)$/u.test(word)) return "possible_adjective";
  if (/(?:а|я|о|е|ы|и|у|ю|ом|ем|ой|ей|ов|ев|ам|ям|ами|ями)$/u.test(word)) return "possible_noun";
  return "unknown";
}

function analyzeToken(token, index, tokens) {
  const word = cleanToken(token);
  const candidates = [];
  if (Object.hasOwn(PRONOUNS, word)) {
    candidates.push({ partOfSpeech: "pronoun", features: PRONOUNS[word], confidence: 0.99 });
  }

  const verbEnding = VERB_ENDINGS.find(([ending]) => word.length > ending.length + 1 && word.endsWith(ending));
  if (verbEnding) {
    const [, tense, number, personOrGender] = verbEnding;
    candidates.push({
      partOfSpeech: "verb",
      features: [
        `tense=${tense}`,
        ...(number ? [`number=${number}`] : []),
        ...(personOrGender ? [`person_or_gender=${personOrGender}`] : []),
        ...(word.endsWith("ся") || word.endsWith("сь") ? ["reflexive=true"] : [])
      ],
      lemma: tense === "infinitive" ? word : null,
      confidence: 0.58,
      source: "suffix_heuristic"
    });
  }

  if (/(?:ый|ий|ой|ая|яя|ое|ее|ые|ие)$/u.test(word)) {
    candidates.push({
      partOfSpeech: "adjective",
      features: ["agreement_features=ending_based_candidate"],
      confidence: 0.55,
      source: "suffix_heuristic"
    });
  }

  if (/(?:а|я|о|е|ы|и|у|ю|ом|ем|ой|ей|ов|ев|ам|ям|ами|ями)$/u.test(word)) {
    const previous = index > 0 ? cleanToken(tokens[index - 1]) : "";
    const prepCase = PREPOSITIONS.get(previous);
    candidates.push({
      partOfSpeech: "noun",
      features: [
        ...(prepCase ? [`case=${prepCase}`] : []),
        "number_or_case=ambiguous"
      ],
      confidence: prepCase ? 0.48 : 0.35,
      source: prepCase ? "preposition_plus_ending_heuristic" : "suffix_heuristic"
    });
  }

  return {
    index,
    surface: token,
    normalized: word,
    probableClass: guessWordClass(word),
    candidates
  };
}

function analyzeWithHeuristics(value) {
  const text = String(value ?? "").normalize("NFC");
  const matches = [...text.matchAll(/[\p{L}]+(?:-[\p{L}]+)*/gu)];
  const tokens = matches.map(match => match[0]);
  const analyses = tokens.map((token, index) => analyzeToken(token, index, tokens));

  const finiteVerbIndexes = analyses
    .filter(item => item.candidates.some(candidate =>
      candidate.partOfSpeech === "verb" &&
      candidate.features.some(feature => feature.startsWith("tense=") && feature !== "tense=infinitive")
    ))
    .map(item => item.index);

  const prepositionLinks = analyses.flatMap((item, index) => {
    const caseName = PREPOSITIONS.get(item.normalized);
    if (!caseName || !analyses[index + 1]) return [];
    return [{
      preposition: item.surface,
      followingToken: analyses[index + 1].surface,
      expectedCase: caseName,
      confidence: "heuristic"
    }];
  });

  return {
    provider: "builtin-heuristic",
    providerVersion: RUSSIAN_MORPHOLOGY_VERSION,
    isComplete: false,
    text,
    tokens: analyses,
    sentenceHints: {
      finiteVerbIndexes,
      prepositionLinks,
      note: "Это набор морфологических гипотез, а не окончательная грамматическая разметка."
    }
  };
}

/**
 * Analyze Russian morphology. A stronger analyzer can be injected as
 * { analyze(text) }, returning the same neutral object contract.
 */
export async function analyzeRussianMorphology(value, options = {}) {
  const text = String(value ?? "").trim();
  if (!text) {
    return {
      provider: "builtin-heuristic",
      providerVersion: RUSSIAN_MORPHOLOGY_VERSION,
      isComplete: false,
      text: "",
      tokens: [],
      sentenceHints: { finiteVerbIndexes: [], prepositionLinks: [], note: "Пустой текст." }
    };
  }

  if (options.provider && typeof options.provider.analyze === "function") {
    try {
      const result = await options.provider.analyze(text);
      if (result && Array.isArray(result.tokens)) {
        return {
          ...result,
          provider: result.provider || options.provider.name || "external",
          providerVersion: result.providerVersion || "unspecified",
          isComplete: result.isComplete !== false,
          text
        };
      }
    } catch (error) {
      if (options.fallbackOnProviderError === false) throw error;
    }
  }

  return analyzeWithHeuristics(text);
}

export function analyzeRussianMorphologySync(value) {
  return analyzeWithHeuristics(value);
}
