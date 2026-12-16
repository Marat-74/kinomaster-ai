import {
  getRussianActionConcepts,
  RUSSIAN_SEMANTIC_RELATIONS_VERSION
} from "./russian-semantic-relations.js";

export const SEMANTIC_BENCHMARK_PROMPT_VERSION = "1.0.0";

export function buildSemanticBenchmarkPrompt(input = {}) {
  const story = typeof input.story === "string" ? input.story.trim() : "";
  const language = typeof input.language === "string" && input.language.trim()
    ? input.language.trim()
    : "ru";
  const context = typeof input.context === "string" ? input.context.trim() : "";

  if (!story) {
    throw new TypeError("story must be non-empty text.");
  }
  if (story.length > 20000) {
    throw new RangeError("story must not exceed 20000 characters.");
  }
  if (context.length > 5000) {
    throw new RangeError("context must not exceed 5000 characters.");
  }

  const system = `
Ты — эксперт по пониманию русского языка и семантическому разбору историй.
Твоя задача — вернуть только структурированные semanticEvents, без сценария,
диалогов, сцен, художественных дополнений и пересказа.

ПРАВИЛА:
1. Выдели каждое самостоятельное событие, прямо выраженное в исходном тексте.
2. Сохраняй исходный порядок событий.
3. Для каждого события скопируй полное исходное предложение в sourceText
   без перефразирования. Несколько событий из одного предложения могут
   ссылаться на одно и то же sourceText.
4. Не добавляй события, которых нет в исходном тексте.
5. Определи actor, actionConcept, patient, recipient, source, destination,
   instrument и manner отдельно. Не смешивай исполнителя с получателем.
6. Если роль не выражена или референт действительно неоднозначен, укажи null.
   Не угадывай и объясни неопределённость в unresolvedReferences.
7. Для первого лица в прямой речи используй actor="speaker", если говорящий
   совершает размечаемое действие.
8. Для второго лица и императива используй actor="addressee:ИМЯ", если адресат
   известен из обращения или контекста; иначе actor="addressee:unknown".
9. Если грамматическим субъектом является предмет или животное, укажи его
   краткое наименование, а не человека, который упоминается рядом.
10. Значения ролей должны быть короткими каноническими обозначениями.
    Не добавляй пояснения в скобках. Для вложенного содержания используй
    формат "содержание: <краткое содержание>"; комментарии о неоднозначности
    помещай только в unresolvedReferences.
11. Используй точный actionConcept ID из semanticRelationRegistry, если смысл
    совпадает с зарегистрированным понятием. Не путай близкие, но разные смыслы.
12. Если подходящего ID нет, создай краткий lowercase snake_case или dotted ID.
13. negation — отрицание самого события; embeddedNegation — отрицание внутри
    просьбы, обещания, мысли или другого вложенного содержания. Не смешивай их.
14. modality выбирай из списка в схеме. Не превращай просьбу, приказ, намерение,
    попытку, возможность или почти наступившее событие в завершённый факт.
15. temporalOrder — положительный целый номер события внутри данного текста.
16. Если доступен контекст, разрешай местоимения только тогда, когда контекст
    действительно указывает на единственный референт.
17. Не выводи никаких полей, кроме semanticEvents, и верни корректный JSON.

Версия реестра смыслов: ${RUSSIAN_SEMANTIC_RELATIONS_VERSION}.
Реестр:
${JSON.stringify(getRussianActionConcepts())}
`;

  return {
    system,
    user: JSON.stringify({
      language,
      story,
      ...(context ? { context } : {})
    }, null, 2),
    responseFormat: {
      semanticEvents: [
        {
          id: "EVT-001",
          sourceText: "Полное исходное предложение из story",
          actor: null,
          actionConcept: "normalized.action_concept",
          patient: null,
          recipient: null,
          source: null,
          destination: null,
          instrument: null,
          manner: null,
          negation: false,
          embeddedNegation: false,
          modality: "asserted",
          temporalOrder: 1,
          unresolvedReferences: []
        }
      ]
    }
  };
}
