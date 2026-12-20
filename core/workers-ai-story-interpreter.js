import {
  SEMANTIC_EVENT_MODALITIES,
  SEMANTIC_EVENT_ROLE_FIELDS
} from "./semantic-event-contracts.js";

export const WORKERS_AI_STORY_INTERPRETER_VERSION = "1.4";

export class WorkersAIStoryInterpreterError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "WorkersAIStoryInterpreterError";
    this.code = "WORKERS_AI_STORY_INTERPRETER_ERROR";
    this.component = "workers-ai-story-interpreter";
    this.retryable = details.retryable ?? false;
    this.details = details;
  }
}

function requireText(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new WorkersAIStoryInterpreterError(
      `${name} must be non-empty text`
    );
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// The model context is 24k total; reserve 3,072 output tokens and a safety margin.
const MAX_INPUT_ESTIMATED_TOKENS = 20000;
const MAX_COMPLETION_TOKENS = 3072;

function estimateInputTokens(system, user) {
  // Only message content occupies the model's conversational context.
  // response_format.json_schema is sent as structured-output configuration,
  // not as a system/user message; counting its JSON text here caused false
  // context-window rejections for otherwise short stories.
  // Russian text can tokenize more densely than English, so keep the
  // conservative two-characters-per-token estimate and the existing reserve.
  return Math.ceil((system.length + user.length) / 2);
}

/**
 * Converts the director's example object into a real JSON Schema.
 * The example is the single source of truth for the expected screenplay shape.
 * Known contract enums are added explicitly so the model cannot invent beat
 * types, emotion labels, or continuity record types.
 */
function buildResponseSchema(example, path = []) {
  if (Array.isArray(example)) {
    const field = path[path.length - 1];
    const sample = example.find(item => item !== undefined && item !== null);
    const isSemanticEvents = field === "semanticEvents";
    const isUnresolvedReferences = field === "unresolvedReferences" && path.includes("semanticEvents");
    return {
      type: "array",
      ...(isSemanticEvents ? { minItems: 1, maxItems: 200 } : {}),
      items: isUnresolvedReferences
        ? { type: "string", minLength: 1 }
        : sample === undefined ? {} : buildResponseSchema(sample, [...path, "[]"])
    };
  }

  if (isObject(example)) {
    const keys = Object.keys(example);
    if (!keys.length) return { type: "object" };

    const properties = {};
    for (const [key, value] of Object.entries(example)) {
      properties[key] = buildResponseSchema(value, [...path, key]);
    }

    return {
      type: "object",
      properties,
      required: keys
    };
  }

  if (typeof example === "string") {
    const field = path[path.length - 1];
    if (path.includes("semanticEvents")) {
      if (SEMANTIC_EVENT_ROLE_FIELDS.includes(field)) {
        return { type: ["string", "null"] };
      }
      if (field === "actionConcept") {
        return {
          type: "string",
          pattern: "^[a-z][a-z0-9_]*(?:[.][a-z][a-z0-9_]*)*$"
        };
      }
      if (field === "modality") {
        return {
          type: "string",
          enum: [...SEMANTIC_EVENT_MODALITIES]
        };
      }
      if (field === "id" || field === "sourceText") {
        return { type: "string", minLength: 1 };
      }
    }
    if (field === "emotion") {
      return {
        type: "string",
        enum: [
          "neutral", "happy", "sad", "angry", "afraid",
          "surprised", "disgusted", "curious", "embarrassed",
          "confident", "confused"
        ]
      };
    }

    if (field === "type" && path.includes("beats")) {
      return {
        type: "string",
        enum: ["action", "dialogue", "reaction", "transition", "description"]
      };
    }

    if (field === "type" && path.includes("continuity")) {
      return {
        type: "string",
        enum: [
          "character_position", "character_appearance",
          "character_emotion", "character_action", "environment",
          "object_state", "time", "lighting"
        ]
      };
    }

    return { type: "string" };
  }

  if (typeof example === "number") {
    const field = path[path.length - 1];
    if (path.includes("semanticEvents") && field === "temporalOrder") {
      return { type: "integer", minimum: 1 };
    }
    return { type: "number" };
  }
  if (typeof example === "boolean") return { type: "boolean" };
  if (example === null) {
    const field = path[path.length - 1];
    if (path.includes("semanticEvents") && SEMANTIC_EVENT_ROLE_FIELDS.includes(field)) {
      return { type: ["string", "null"] };
    }
    return { type: ["string", "number", "boolean", "object", "array", "null"] };
  }

  return {};
}

function extractContent(result) {
  const content =
    result?.choices?.[0]?.message?.content ??
    result?.response ??
    result?.output_text;

  if (typeof content === "string" && content.trim()) {
    return content.trim();
  }

  if (content && typeof content === "object" && !Array.isArray(content)) {
    return JSON.stringify(content);
  }

  if (Array.isArray(content)) {
    const text = content
      .filter(item => item?.type === "text")
      .map(item => item.text)
      .filter(value => typeof value === "string")
      .join("\\n")
      .trim();

    if (text) return text;
  }

  throw new WorkersAIStoryInterpreterError(
    "Workers AI returned an empty or unsupported response"
  );
}

function getErrorMessage(error) {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function createWorkersAIStoryInterpreter(options = {}) {
  const {
    binding,
    model = "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
  } = options;

  if (!binding || typeof binding.run !== "function") {
    throw new WorkersAIStoryInterpreterError(
      "A valid Cloudflare Workers AI binding is required"
    );
  }

  requireText(model, "model");

  return async function interpretStory(prompt = {}) {
    requireText(prompt.system, "prompt.system");
    requireText(prompt.user, "prompt.user");

    if (!isObject(prompt.responseFormat)) {
      throw new WorkersAIStoryInterpreterError(
        "A screenplay response format is required for schema generation"
      );
    }

    const jsonSchema = buildResponseSchema(prompt.responseFormat);
    const estimatedInputTokens = estimateInputTokens(
      prompt.system,
      prompt.user
    );

    if (estimatedInputTokens > MAX_INPUT_ESTIMATED_TOKENS) {
      throw new WorkersAIStoryInterpreterError(
        "The screenplay prompt is too large for the configured model context window",
        {
          retryable: false,
          estimatedInputTokens,
          systemCharacterCount: prompt.system.length,
          userCharacterCount: prompt.user.length,
          responseSchemaCharacterCount: JSON.stringify(jsonSchema).length,
          maxInputEstimatedTokens: MAX_INPUT_ESTIMATED_TOKENS,
          maxCompletionTokens: MAX_COMPLETION_TOKENS
        }
      );
    }

    let result;

    try {
      result = await binding.run(model, {
        messages: [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user }
        ],
        // Use Cloudflare's JSON Schema mode, not JSON-only mode.
        // This constrains required fields and data types to the director contract.
        response_format: {
          type: "json_schema",
          json_schema: jsonSchema
        },
        max_completion_tokens: MAX_COMPLETION_TOKENS,
        temperature: 0.2
      });
    } catch (error) {
      const cause = getErrorMessage(error);
      throw new WorkersAIStoryInterpreterError(
        `Cloudflare Workers AI structured-output request failed: ${cause}`,
        { retryable: true, cause }
      );
    }

    if (result?.success === false) {
      const cause = getErrorMessage(result.error || result);
      throw new WorkersAIStoryInterpreterError(
        `Cloudflare Workers AI reported an unsuccessful structured-output inference: ${cause}`,
        { retryable: true, cause }
      );
    }

    return extractContent(result);
  };
}
