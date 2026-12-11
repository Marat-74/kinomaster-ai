export const NARRATIVE_REASONING_VERSION = "1.0";

const MAX_STORY_LENGTH = 20000;
const MAX_EVENTS = 200;

export class NarrativeReasoningError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "NarrativeReasoningError";
    this.code = "NARRATIVE_REASONING_ERROR";
    this.component = "narrative-reasoning";
    this.retryable = false;
    this.details = details;
  }
}

function isObject(value) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value);
}

function isText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFC")
    .replace(/\s+/gu, " ")
    .trim()
    .toLocaleLowerCase();
}

function requireText(value, field) {
  if (!isText(value)) {
    throw new NarrativeReasoningError(
      `${field} must be non-empty text`
    );
  }
}

function requireObject(value, field) {
  if (!isObject(value)) {
    throw new NarrativeReasoningError(
      `${field} must be an object`
    );
  }
}

function requireArray(value, field) {
  if (!Array.isArray(value)) {
    throw new NarrativeReasoningError(
      `${field} must be an array`
    );
  }
}

function validateEvidence(evidence, story, field, optional = false) {
  if (optional && (evidence === null || evidence === undefined)) {
    return;
  }

  requireText(evidence, field);

  if (!normalizeText(story).includes(normalizeText(evidence))) {
    throw new NarrativeReasoningError(
      `${field} must quote or reproduce text from the original story`
    );
  }
}

function parseResult(value) {
  if (typeof value !== "string") {
    return value;
  }

  try {
    return JSON.parse(value);
  } catch {
    throw new NarrativeReasoningError(
      "The interpreter did not return valid JSON"
    );
  }
}

function characterMap(characters) {
  if (!Array.isArray(characters)) {
    throw new NarrativeReasoningError(
      "characters must be an array"
    );
  }

  const map = new Map();

  for (const character of characters) {
    if (
      !isObject(character)
      || !isText(character.id)
      || !isText(character.name)
    ) {
      throw new NarrativeReasoningError(
        "Every character must have an ID and a name"
      );
    }

    if (map.has(character.id)) {
      throw new NarrativeReasoningError(
        `Duplicate character ID: ${character.id}`
      );
    }

    map.set(character.id, character);
  }

  return map;
}

function validateCharacterId(id, characters, field, nullable = false) {
  if (nullable && id === null) return;

  requireText(id, field);

  if (!characters.has(id)) {
    throw new NarrativeReasoningError(
      `${field} references an unknown character: ${id}`
    );
  }
}

function validateCharacterIds(ids, characters, field) {
  requireArray(ids, field);

  if (new Set(ids).size !== ids.length) {
    throw new NarrativeReasoningError(
      `${field} must not contain duplicate IDs`
    );
  }

  ids.forEach((id, index) => {
    validateCharacterId(
      id,
      characters,
      `${field}[${index}]`
    );
  });
}

function validateConfidence(value, field) {
  if (!["explicit", "inferred", "unknown"].includes(value)) {
    throw new NarrativeReasoningError(
      `${field} must be explicit, inferred or unknown`
    );
  }
}

/**
 * Builds a deep narrative reasoning request.
 * This function does not call an AI provider.
 */
export function buildNarrativeReasoningPrompt(input = {}) {
  requireObject(input, "input");
  requireText(input.story, "story");

  const story = input.story.trim();

  if (story.length > MAX_STORY_LENGTH) {
    throw new NarrativeReasoningError(
      `story must not exceed ${MAX_STORY_LENGTH} characters`
    );
  }

  const characters = characterMap(input.characters ?? []);

  const characterProfiles = [...characters.values()].map(character => ({
    id: character.id,
    name: character.name,
    personality: character.personality ?? null,
    behavior: character.behavior ?? null
  }));

  const responseFormat = {
    premise: "Краткая суть истории",
    centralQuestion: "Главный драматургический вопрос",
    protagonistIds: ["ID главных героев"],

    characterGoals: [
      {
        characterId: "ID персонажа",
        goal: "Чего персонаж хочет",
        motivation: "Почему он этого хочет",
        motivationConfidence: "explicit | inferred | unknown",
        evidence: "Точная цитата из исходной истории или null"
      }
    ],

    conflict: {
      description: "Суть главного конфликта",
      participants: ["ID участников"],
      stakes: "Что поставлено на карту",
      evidence: "Точная цитата из истории или null",
      confidence: "explicit | inferred | unknown"
    },

    events: [
      {
        id: "event-1",
        order: 1,
        evidence: "Фрагмент исходной истории",
        actorCharacterId: "ID персонажа или null",
        action: "Что произошло",
        targetCharacterIds: ["ID участников или объектов взаимодействия"],
        intention: "Намерение персонажа или null",
        intentionConfidence: "explicit | inferred | unknown",
        emotion: "Эмоция или null",
        consequence: "Что произошло вследствие события или null"
      }
    ],

    causalLinks: [
      {
        fromEventId: "event-1",
        toEventId: "event-2",
        explanation: "Почему первое событие привело ко второму",
        evidence: "Фрагмент истории или null",
        confidence: "explicit | inferred | unknown"
      }
    ],

    characterArcs: [
      {
        characterId: "ID персонажа",
        initialState: "Состояние в начале",
        finalState: "Состояние в конце",
        change: "Что изменилось или null"
      }
    ],

    ambiguities: [
      {
        question: "Что осталось неясным",
        evidence: "Фрагмент истории или null",
        impact: "Как неоднозначность влияет на понимание",
        resolution: "unresolved | resolved"
      }
    ],

    ending: {
      description: "Чем заканчивается история",
      consequence: "Итог событий"
    },

    interpretationNotes: [
      "Предположения и ограничения интерпретации"
    ]
  };

  const system = [
    "Ты — аналитик драматургии и специалист по пониманию сюжетов.",
    "Твоя задача — глубоко разобрать исходную историю до создания сценария.",
    "",
    "ОБЯЗАТЕЛЬНЫЕ ПРАВИЛА:",
    "1. Анализируй всю историю целиком, а не отдельные предложения изолированно.",
    "2. Определяй цели и мотивы каждого персонажа отдельно.",
    "3. Различай прямо указанный мотив и логическое предположение.",
    "4. Не выдумывай мотив, если текст его не подтверждает.",
    "5. Для каждого важного события устанавливай исполнителя, действие и участников.",
    "6. Если исполнитель неизвестен, используй null.",
    "7. Не путай действующего персонажа с целью его действия.",
    "8. Выстраивай причинно-следственные связи, а не только хронологию.",
    "9. Не объявляй соседние события причинно связанными без основания.",
    "10. Определяй основной конфликт, интересы его участников и возможные последствия.",
    "11. Отмечай изменения персонажей от начала к концу истории.",
    "12. Не добавляй события, которых нет в исходном тексте.",
    "13. Не добавляй персонажей и не придумывай им ID.",
    "14. Если смысл допускает несколько трактовок, укажи неоднозначность.",
    "15. Цитаты в evidence должны дословно происходить из исходной истории.",
    "16. Если доказательства нет, используй null, а не выдуманную цитату.",
    "17. Не превращай предположение в установленный факт.",
    "18. Сохраняй исходный смысл даже тогда, когда история неполная.",
    "19. Не создавай сцены, планы камеры или визуальную генерацию на этом этапе.",
    "20. Возвращай только JSON, соответствующий responseFormat."
  ].join("\n");

  return {
    version: NARRATIVE_REASONING_VERSION,
    system,
    user: JSON.stringify({
      language: input.language ?? "ru",
      story,
      characters: characterProfiles,
      preliminaryAnalysis: input.preliminaryAnalysis ?? null
    }, null, 2),
    responseFormat
  };
}

/**
 * Validates the interpreter's narrative analysis.
 * Evidence must be grounded in the original story.
 */
export function validateNarrativeReasoning(result, input = {}) {
  requireObject(input, "input");
  requireText(input.story, "story");
  requireObject(result, "result");

  const story = input.story.trim();
  const characters = characterMap(input.characters ?? []);

  requireText(result.premise, "premise");
  requireText(result.centralQuestion, "centralQuestion");

  validateCharacterIds(
    result.protagonistIds,
    characters,
    "protagonistIds"
  );

  requireArray(result.characterGoals, "characterGoals");

  result.characterGoals.forEach((goal, index) => {
    const field = `characterGoals[${index}]`;

    requireObject(goal, field);

    validateCharacterId(
      goal.characterId,
      characters,
      `${field}.characterId`
    );

    requireText(goal.goal, `${field}.goal`);
    requireText(goal.motivation, `${field}.motivation`);

    validateConfidence(
      goal.motivationConfidence,
      `${field}.motivationConfidence`
    );

    validateEvidence(
      goal.evidence,
      story,
      `${field}.evidence`,
      true
    );

    if (
      goal.motivationConfidence === "unknown"
      && goal.evidence !== null
    ) {
      throw new NarrativeReasoningError(
        `${field}.evidence must be null when motivation is unknown`
      );
    }
  });

  requireObject(result.conflict, "conflict");
  requireText(result.conflict.description, "conflict.description");
  requireText(result.conflict.stakes, "conflict.stakes");

  validateCharacterIds(
    result.conflict.participants,
    characters,
    "conflict.participants"
  );

  validateConfidence(
    result.conflict.confidence,
    "conflict.confidence"
  );

  validateEvidence(
    result.conflict.evidence,
    story,
    "conflict.evidence",
    true
  );

  requireArray(result.events, "events");

  if (result.events.length === 0 || result.events.length > MAX_EVENTS) {
    throw new NarrativeReasoningError(
      `events must contain between 1 and ${MAX_EVENTS} items`
    );
  }

  const eventIds = new Set();

  result.events.forEach((event, index) => {
    const field = `events[${index}]`;

    requireObject(event, field);
    requireText(event.id, `${field}.id`);

    if (eventIds.has(event.id)) {
      throw new NarrativeReasoningError(
        `Duplicate event ID: ${event.id}`
      );
    }

    eventIds.add(event.id);

    if (
      !Number.isInteger(event.order)
      || event.order < 1
    ) {
      throw new NarrativeReasoningError(
        `${field}.order must be a positive integer`
      );
    }

    validateEvidence(
      event.evidence,
      story,
      `${field}.evidence`
    );

    validateCharacterId(
      event.actorCharacterId,
      characters,
      `${field}.actorCharacterId`,
      true
    );

    requireText(event.action, `${field}.action`);

    validateCharacterIds(
      event.targetCharacterIds,
      characters,
      `${field}.targetCharacterIds`
    );

    if (
      event.intention !== null
      && !isText(event.intention)
    ) {
      throw new NarrativeReasoningError(
        `${field}.intention must be text or null`
      );
    }

    validateConfidence(
      event.intentionConfidence,
      `${field}.intentionConfidence`
    );

    if (
      event.intentionConfidence === "unknown"
      && event.intention !== null
    ) {
      throw new NarrativeReasoningError(
        `${field}.intention must be null when confidence is unknown`
      );
    }

    if (event.emotion !== null && !isText(event.emotion)) {
      throw new NarrativeReasoningError(
        `${field}.emotion must be text or null`
      );
    }

    if (
      event.consequence !== null
      && !isText(event.consequence)
    ) {
      throw new NarrativeReasoningError(
        `${field}.consequence must be text or null`
      );
    }
  });

  const orders = result.events.map(event => event.order);

  if (new Set(orders).size !== orders.length) {
    throw new NarrativeReasoningError(
      "Event order values must be unique"
    );
  }

  requireArray(result.causalLinks, "causalLinks");

  result.causalLinks.forEach((link, index) => {
    const field = `causalLinks[${index}]`;

    requireObject(link, field);

    requireText(link.fromEventId, `${field}.fromEventId`);
    requireText(link.toEventId, `${field}.toEventId`);
    requireText(link.explanation, `${field}.explanation`);

    if (
      !eventIds.has(link.fromEventId)
      || !eventIds.has(link.toEventId)
    ) {
      throw new NarrativeReasoningError(
        `${field} references an unknown event`
      );
    }

    if (link.fromEventId === link.toEventId) {
      throw new NarrativeReasoningError(
        `${field} cannot link an event to itself`
      );
    }

    validateConfidence(
      link.confidence,
      `${field}.confidence`
    );

    validateEvidence(
      link.evidence,
      story,
      `${field}.evidence`,
      true
    );
  });

  requireArray(result.characterArcs, "characterArcs");

  result.characterArcs.forEach((arc, index) => {
    const field = `characterArcs[${index}]`;

    requireObject(arc, field);

    validateCharacterId(
      arc.characterId,
      characters,
      `${field}.characterId`
    );

    requireText(arc.initialState, `${field}.initialState`);
    requireText(arc.finalState, `${field}.finalState`);

    if (arc.change !== null && !isText(arc.change)) {
      throw new NarrativeReasoningError(
        `${field}.change must be text or null`
      );
    }
  });

  requireArray(result.ambiguities, "ambiguities");

  result.ambiguities.forEach((item, index) => {
    const field = `ambiguities[${index}]`;

    requireObject(item, field);
    requireText(item.question, `${field}.question`);
    requireText(item.impact, `${field}.impact`);

    if (!["unresolved", "resolved"].includes(item.resolution)) {
      throw new NarrativeReasoningError(
        `${field}.resolution must be unresolved or resolved`
      );
    }

    validateEvidence(
      item.evidence,
      story,
      `${field}.evidence`,
      true
    );
  });

  requireObject(result.ending, "ending");
  requireText(result.ending.description, "ending.description");
  requireText(result.ending.consequence, "ending.consequence");

  requireArray(result.interpretationNotes, "interpretationNotes");

  if (!result.interpretationNotes.every(isText)) {
    throw new NarrativeReasoningError(
      "interpretationNotes must contain non-empty strings"
    );
  }

  return {
    valid: true,
    version: NARRATIVE_REASONING_VERSION,
    eventCount: result.events.length,
    causalLinkCount: result.causalLinks.length,
    unresolvedAmbiguityCount: result.ambiguities.filter(
      item => item.resolution === "unresolved"
    ).length
  };
}

/**
 * Runs deep narrative reasoning through an injected language model.
 * No provider is selected and no external media generation is started.
 */
export async function reasonAboutNarrative(input = {}, interpreter) {
  if (typeof interpreter !== "function") {
    throw new NarrativeReasoningError(
      "A language model interpreter must be provided"
    );
  }

  const prompt = buildNarrativeReasoningPrompt(input);

  let rawResult;

  try {
    rawResult = await interpreter({
      system: prompt.system,
      user: prompt.user,
      responseFormat: prompt.responseFormat
    });
  } catch (error) {
    throw new NarrativeReasoningError(
      "The narrative reasoning interpreter failed",
      {
        cause: error instanceof Error
          ? error.message
          : String(error)
      }
    );
  }

  const result = parseResult(rawResult);
  const validation = validateNarrativeReasoning(result, input);

  return {
    version: NARRATIVE_REASONING_VERSION,
    analysis: result,
    validation
  };
}
