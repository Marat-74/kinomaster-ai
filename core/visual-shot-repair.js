/**
 * Bounded, shot-only repair helpers for visual QC.
 * The original shot brief remains authoritative; QC findings are additive corrections.
 */

function clean(value, max = 260) {
  return typeof value === "string" ? value.trim().replace(/\\s+/gu, " ").slice(0, max) : "";
}

export function shouldRetryVisualQc(qc) {
  if (!qc || !["rejected", "uncertain"].includes(qc.status)) return false;
  const codes = Array.isArray(qc.issues) ? qc.issues.map(issue => issue?.code) : [];
  // A retry cannot fix an unavailable inspector or a transport/model failure.
  if (codes.some(code => ["VISUAL_QC_UNAVAILABLE", "VISUAL_QC_FAILED", "INVALID_QC_RESPONSE"].includes(code))) {
    return false;
  }
  return true;
}

export function buildVisualRepairPrompt({ basePrompt, qc, attempt, maxAttempts = 2 } = {}) {
  const base = clean(basePrompt, 1800);
  const findings = (Array.isArray(qc?.issues) ? qc.issues : [])
    .slice(0, 5)
    .map((issue, index) => {
      const message = clean(issue?.message || issue?.code, 220);
      return message ? `${index + 1}. ${message}` : "";
    })
    .filter(Boolean);
  const summary = clean(qc?.summary, 220);
  const correction = findings.length
    ? findings.join(" ")
    : summary || "Исправь только замечания визуального контролёра.";
  const suffix = [
    "ТОЧЕЧНОЕ ИСПРАВЛЕНИЕ ТЕКУЩЕГО КАДРА:",
    `Это попытка ${attempt} из ${maxAttempts}. Сохрани исходную сцену и действие без изменений.`,
    `Исправь только следующие несоответствия: ${correction}`,
    "Не меняй персонажей, их идентичность, одежду, локацию, предметы, композицию и порядок событий, если это прямо не требуется для исправления замечания.",
    "Не добавляй новых действий или персонажей. Не переделывай соседние кадры и всю сцену."
  ].join(" ");
  const limit = 2048 - suffix.length - 1;
  return `${base.slice(0, Math.max(0, limit)).trimEnd()}\n${suffix}`.slice(0, 2048);
}
