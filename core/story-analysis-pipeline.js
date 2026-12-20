import {
  reasonAboutStory,
  STORY_REASONING_VERSION
} from "./story-reasoning-v2.js";

import {
  buildLibraryDrivenDirectorPrompt,
  directLibraryStory,
  LibraryDrivenDirectorError
} from "./library-driven-director.js";

export const STORY_ANALYSIS_PIPELINE_VERSION = "1.0";

export class StoryAnalysisPipelineError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "StoryAnalysisPipelineError";
    this.code = "STORY_ANALYSIS_PIPELINE_ERROR";
    this.component = "story-analysis-pipeline";
    this.retryable = false;
    this.details = details;
  }
}

function isObject(value) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value);
}

function buildSemanticAnalysis(bundle) {
  const characters = bundle.characterContext.characters.map(character => ({
    id: character.id,
    name: character.name,
    aliases: Array.isArray(character.aliases)
      ? character.aliases
      : []
  }));

  try {
    return reasonAboutStory({
      text: bundle.story,
      language: bundle.language,
      characters
    });
  } catch (error) {
    throw new StoryAnalysisPipelineError(
      "Could not analyze the story semantically",
      {
        cause: error instanceof Error
          ? error.message
          : String(error)
      }
    );
  }
}

function compactSemanticAnalysisForPrompt(analysis, legacyAnalysis = {}) {
  const legacyEvents = new Map(
    (Array.isArray(legacyAnalysis.events) ? legacyAnalysis.events : [])
      .map(event => [event.sequence, event])
  );
  const sourceEvents = Array.isArray(analysis.events) ? analysis.events : [];
  // The original story remains complete in the user payload. Semantic analysis
  // is a supporting hint, so bound its size instead of duplicating every
  // low-level parser detail in the model context.
  const MAX_PROMPT_EVENTS = 60;
  const compactText = (value, limit = 100) => {
    if (typeof value === "string") return value.slice(0, limit);
    if (value === null || value === undefined) return null;
    if (typeof value === "object") {
      try { return JSON.stringify(value).slice(0, limit); }
      catch { return "[объект]"; }
    }
    return value;
  };
  const compactList = (value, limit = 4) =>
    (Array.isArray(value) ? value : []).slice(0, limit).map(item =>
      compactText(item, 100)
    );
  // Keep the opening and ending events when a very long story exceeds the
  // hint budget. The full story is still passed unchanged in directorUser.story.
  const selectedEvents = sourceEvents.length <= MAX_PROMPT_EVENTS
    ? sourceEvents
    : [...sourceEvents.slice(0, 45), ...sourceEvents.slice(-(MAX_PROMPT_EVENTS - 45))];
  const events = selectedEvents.map(event => {
    const legacy = legacyEvents.get(event.index + 1) || {};
    return {
      id: event.id,
      sequence: event.index + 1,
      actorCharacterId: event.actorCharacterId ?? null,
      actorName: compactText(event.actorName, 60),
      actorAmbiguous: Boolean(event.actorAmbiguous),
      characterIds: compactList(event.characterIds, 8),
      action: compactText(event.action, 80) ?? "unspecified",
      actionSequence: (event.actionSequence || []).slice(0, 5).map(item => ({
        action: compactText(item.action, 60),
        object: compactText(item.object ?? item.target, 60)
      })),
      targetCharacterId: event.targetCharacterId ?? null,
      resolvedReferences: (event.resolvedReferences || []).slice(0, 5).map(reference => ({
        pronoun: compactText(reference.pronoun, 30),
        referent: compactText(reference.referent, 60),
        characterId: reference.characterId ?? null,
        kind: compactText(reference.kind, 30)
      })),
      embeddedPropositions: (event.embeddedPropositions || []).slice(0, 2).map(item => ({
        actions: compactList(item.actions, 4),
        actorCharacterId: item.actorCharacterId ?? null,
        actorName: compactText(item.actorName, 60),
        modality: item.modality ?? "asserted",
        causal: Boolean(item.causal)
      })),
      spatialReferences: compactList(event.spatialReferences, 4),
      emotion: compactText(event.emotion, 40),
      intents: compactList(event.intents, 4),
      negated: Boolean(legacy.negated),
      embeddedNegation: Boolean(legacy.embeddedNegation),
      modality: legacy.modality ?? "asserted",
      temporalMarkers: compactList(event.temporalMarkers, 4),
      causalMarkers: compactList(event.causalMarkers, 4)
    };
  });

  return {
    version: analysis.version,
    source: {
      language: analysis.source?.language ?? "auto",
      unitCount: analysis.source?.unitCount ?? sourceEvents.length
    },
    events,
    omittedEventCount: Math.max(0, sourceEvents.length - events.length),
    relationships: (analysis.relationships || []).slice(0, 60).map(item => ({
      fromEventId: item.fromEventId,
      toEventId: item.toEventId,
      type: item.type
    })),
    analysis: {
      eventCount: analysis.analysis?.eventCount ?? sourceEvents.length,
      identifiedCharacters: compactList(analysis.analysis?.identifiedCharacters, 12),
      unresolvedEvents: compactList(analysis.analysis?.unresolvedEvents, 12),
      detectedIntents: compactList(analysis.analysis?.detectedIntents, 12),
      detectedEmotions: compactList(analysis.analysis?.detectedEmotions, 12),
      needsDeeperInterpretation: Boolean(analysis.analysis?.needsDeeperInterpretation)
    }
  };
}

function buildAnalysisInstructions() {
  return [
    "РЕЗУЛЬТАТ ПРЕДВАРИТЕЛЬНОГО СМЫСЛОВОГО АНАЛИЗА ПЕРЕДАН В ПОЛЕ semanticAnalysis:",
    "ОБЯЗАТЕЛЬНО УЧТИ ЭТИ ПРАВИЛА:",
    "1. Предварительный анализ является подсказкой, а не безусловной истиной.",
    "2. Сверяй каждое событие с исходным текстом истории.",
    "3. Не считай словарное распознавание доказательством мотива или причины.",
    "4. Если исполнитель действия неоднозначен, разреши неоднозначность по контексту. Если это невозможно, не выдумывай исполнителя.",
    "5. Не считай неразрешённое местоимение установленным персонажем.",
    "6. Сохраняй последовательность событий и причинно-следственные связи.",
    "7. Объединяй связанные события в цельные сцены, не теряя отдельные действия и реакции.",
    "8. Не добавляй новые события, меняющие смысл исходной истории.",
    "9. Если предварительный анализ противоречит исходному тексту, приоритет имеет исходный текст.",
    "10. Не выдавай предположение о мотивации персонажа за факт."
  ].join("\n");
}

/**
 * Создаёт полный пакет для смыслового анализа и режиссёра.
 * Не вызывает внешнюю модель и не запускает генерацию.
 */
export function buildStoryAnalysisPipelinePrompt(input = {}) {
  if (!isObject(input)) {
    throw new StoryAnalysisPipelineError(
      "input must be an object"
    );
  }

  let directorPrompt;

  try {
    directorPrompt = buildLibraryDrivenDirectorPrompt(input);
  } catch (error) {
    throw new StoryAnalysisPipelineError(
      "Could not build the director prompt",
      {
        cause: error instanceof Error
          ? error.message
          : String(error)
      }
    );
  }

  const semanticAnalysis = buildSemanticAnalysis(
    directorPrompt.bundle
  );
  const originalDirectorUser = JSON.parse(directorPrompt.user);
  const promptSemanticAnalysis = compactSemanticAnalysisForPrompt(
    semanticAnalysis,
    directorPrompt.sourceSemanticAnalysis
  );

  return {
    version: STORY_ANALYSIS_PIPELINE_VERSION,
    reasoningVersion: STORY_REASONING_VERSION,
    system: [
      directorPrompt.system,
      "",
      buildAnalysisInstructions()
    ].join("\n"),
    user: JSON.stringify((() => {
      const {
        sourceSemanticAnalysis: _duplicateLegacyAnalysis,
        sourceEventChecklist: _duplicateRussianEventChecklist,
        ...directorUser
      } = originalDirectorUser;
      // For Russian stories the original story itself is the event checklist.
      // Keep the explicit checklist only for cross-language directing, where
      // source-event IDs are needed for translation coverage validation.
      if (directorPrompt.crossLanguageSourceEvents.length) {
        directorUser.sourceEventChecklist = _duplicateRussianEventChecklist;
      }
      return {
        ...directorUser,
        // The richer story-reasoning result replaces the older duplicate
        // sourceSemanticAnalysis payload. The complete result remains available
        // separately as semanticAnalysis in the API response.
        semanticAnalysis: promptSemanticAnalysis
      };
    })(), null, 2),
    responseFormat: directorPrompt.responseFormat,
    bundle: directorPrompt.bundle,
    semanticAnalysis,
    promptSemanticAnalysis
  };
}

/**
 * Выполняет смысловой анализ, передаёт его режиссёру
 * и возвращает проверенный структурированный сценарий.
 *
 * interpreter — подключаемая функция языковой модели.
 * Внешняя генерация изображений, видео и звука не запускается.
 */
export async function directStoryWithSemanticAnalysis(
  input = {},
  interpreter
) {
  if (!isObject(input)) {
    throw new StoryAnalysisPipelineError(
      "input must be an object"
    );
  }

  if (typeof interpreter !== "function") {
    throw new StoryAnalysisPipelineError(
      "A language model interpreter must be provided"
    );
  }

  const pipelinePrompt = buildStoryAnalysisPipelinePrompt(input);

  try {
    const result = await directLibraryStory(
      input,
      async directorPrompt => {
        // directLibraryStory receives the same compact prompt that was
        // measured and tested above. Do not append a second semantic object.
        return interpreter({
          system: directorPrompt.system,
          user: directorPrompt.user,
          responseFormat: directorPrompt.responseFormat
        });
      },
      {
        system: pipelinePrompt.system,
        user: pipelinePrompt.user
      }
    );

    return {
      ...result,
      analysisPipelineVersion:
        STORY_ANALYSIS_PIPELINE_VERSION,
      semanticAnalysis: pipelinePrompt.semanticAnalysis,
      directorNotes: [
        ...result.directorNotes,
        "Выполнен предварительный смысловой анализ сюжета.",
        "Результаты анализа переданы ИИ-режиссёру.",
        "Неоднозначности предварительного анализа не считаются установленными фактами.",
        "Исходный текст остаётся главным источником смысла истории.",
        "Внешняя генерация изображений, видео и звука не запускалась."
      ]
    };
  } catch (error) {
    if (error instanceof StoryAnalysisPipelineError) {
      throw error;
    }

    throw new StoryAnalysisPipelineError(
      "The semantic analysis and directing pipeline failed",
      {
        // Preserve the director/provider failure instead of replacing it with
        // the generic pipeline wrapper message. The job status UI exposes this
        // cause so real Workers AI failures can be diagnosed without secrets.
        cause: error?.details?.cause
          || (error instanceof Error ? error.message : String(error)),
        directorError:
          error instanceof LibraryDrivenDirectorError
            ? error.code
            : null,
        directorAttempts:
          Number.isInteger(error?.details?.attempts)
            ? error.details.attempts
            : null
      }
    );
  }
}
