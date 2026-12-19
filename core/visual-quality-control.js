/**
 * Visual quality-control contracts for generated keyframes.
 * Provider-neutral normalization; uncertain output is never approved.
 */

export const VISUAL_QC_VERSION = "1.0";

const ALLOWED_STATUSES = new Set(["approved", "rejected", "uncertain"]);

function clean(value, max = 500) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function parseJsonText(value) {
  if (typeof value !== "string") return value;
  const text = value.trim();
  try { return JSON.parse(text); } catch {}
  const match = text.match(/\{[\s\S]*\}/u);
  if (!match) return null;
  try { return JSON.parse(match[0]); } catch { return null; }
}

/**
 * Normalizes model output into a strict review result.
 * The model cannot approve a frame unless it explicitly returns approved.
 */
export function normalizeVisualQcResult(raw, options = {}) {
  const parsed = parseJsonText(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      version: VISUAL_QC_VERSION,
      status: "uncertain",
      confidence: null,
      summary: "Контролёр не вернул корректный структурированный результат.",
      issues: [{ code: "INVALID_QC_RESPONSE", severity: "warning", message: "Требуется ручная проверка." }],
      model: clean(options.model, 120) || null
    };
  }

  const requestedStatus = clean(parsed.status, 20).toLowerCase();
  const status = ALLOWED_STATUSES.has(requestedStatus) ? requestedStatus : "uncertain";
  const confidence = Number.isFinite(parsed.confidence)
    ? Math.max(0, Math.min(1, parsed.confidence))
    : null;
  const issues = Array.isArray(parsed.issues)
    ? parsed.issues.slice(0, 12).map((item, index) => ({
        code: clean(item?.code, 60) || `VISUAL_MISMATCH_${index + 1}`,
        severity: item?.severity === "error" ? "error" : "warning",
        message: clean(item?.message, 300) || "Обнаружено возможное несоответствие."
      }))
    : [];

  // Never auto-approve a weak or incomplete judgment.
  const finalStatus = status === "approved" && confidence !== null && confidence >= 0.8 && issues.length === 0
    ? "approved"
    : status === "rejected" && issues.length > 0
      ? "rejected"
      : "uncertain";

  return {
    version: VISUAL_QC_VERSION,
    status: finalStatus,
    confidence,
    summary: clean(parsed.summary, 500) || "Нет краткого заключения.",
    issues,
    model: clean(options.model, 120) || null
  };
}

export function buildVisualQcPrompt({ scene = {}, shot = {} } = {}) {
  const location = clean(scene.environment?.location || scene.environment?.place, 160);
  const action = clean(shot.action || shot.shotDescription || shot.visualPrompt, 700);
  const characterRequirements = clean(shot.characterIdentityRequirements, 700);
  const continuity = Array.isArray(shot.continuity)
    ? shot.continuity.map(item => clean(typeof item === "string" ? item : item?.description, 180)).filter(Boolean).slice(0, 6)
    : [];
  const before = shot.continuityContext?.prompt
    ? clean(shot.continuityContext.prompt, 700)
    : "";

  return [
    "Ты — строгий контролёр качества одного кадра мультфильма.",
    "Сравни приложенное изображение только с заданием ниже. Не додумывай невидимые детали.",
    "Проверь: правильная ли локация; показано ли именно указанное действие; верно ли число и положение персонажей; соблюдены ли одежда и постоянные визуальные признаки по текстовым требованиям к персонажам; правильно ли показаны предметы; выполнены ли ограничения видимости и позы.",
    location ? `Ожидаемая локация: ${location}.` : "",
    action ? `Требуемое действие кадра: ${action}.` : "",
    characterRequirements ? `Требования к внешности и одежде персонажей: ${characterRequirements}.` : "",
    before ? `Контекст непрерывности: ${before}` : "",
    continuity.length ? `Обязательные ограничения: ${continuity.join("; ")}.` : "",
    "Особенно строго проверяй слова «только», «лишь», «не видно», «за», «под», «между»: например, если должны быть видны только лапы из-под занавески, туловище и голова означают ошибку.",
    `Верни только JSON без Markdown: {"status":"approved|rejected|uncertain","confidence":0.0,"summary":"краткий вывод","issues":[{"code":"...","severity":"error|warning","message":"..."}]}.`,
    "Ставь approved только если изображение явно соответствует всем проверяемым требованиям. Если что-либо нельзя уверенно определить — uncertain. Если есть явное несоответствие — rejected."
  ].filter(Boolean).join("\n");
}
