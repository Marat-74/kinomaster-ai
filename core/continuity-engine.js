/**
 * Provider-neutral continuity checks for ordered screenplay scenes and beats.
 * This module is deterministic: it does not call an AI model or generate media.
 */

export const CONTINUITY_ENGINE_VERSION = "1.0";

const LOCATION_TRANSITIONS = new Set([
  "location_change",
  "move",
  "enter",
  "exit",
  "travel",
  "cutaway"
]);

const SCENE_TRANSITIONS = new Set([
  ...LOCATION_TRANSITIONS,
  "cut",
  "dissolve",
  "fade",
  "fade_out",
  "crossfade"
]);

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function getLocation(value) {
  if (!isObject(value)) return "";
  return cleanText(value.location || value.place || value.name);
}

function hasExplicitLocationTransition(beat) {
  if (!isObject(beat)) return false;
  const transition = isObject(beat.transition) ? beat.transition : {};
  if (LOCATION_TRANSITIONS.has(String(transition.type || "").toLowerCase())) {
    return true;
  }
  if (beat.locationTransition === true) return true;

  // A concrete movement between places is an explicit story event.
  const action = cleanText(beat.action || beat.description);
  return /(?<![\p{L}])(?:входит|вош[её]л|вошла|выходит|вышел|вышла|переходит|переш[её]л|перешла|перебегает|перебежал|перебежала|заходит|заш[её]л|зашла|выбегает|выбежал|выбежала|возвращается|вернулся|вернулась)(?![\p{L}])/iu.test(action);
}

function issue(code, message, details) {
  return { code, severity: "error", message, ...details };
}

/**
 * Checks location continuity without guessing a new location from visual nouns.
 * A new location is accepted only when the screenplay explicitly moves the
 * character or declares a transition.
 */
export function validateContinuity(scenes = []) {
  if (!Array.isArray(scenes)) {
    return {
      version: CONTINUITY_ENGINE_VERSION,
      valid: false,
      issues: [issue("INVALID_SCENES", "scenes must be an array", {})],
      summary: { sceneCount: 0, beatCount: 0, issueCount: 1 }
    };
  }

  const issues = [];
  let beatCount = 0;
  let previousLocation = "";

  scenes.forEach((scene, sceneIndex) => {
    if (!isObject(scene)) {
      issues.push(issue("INVALID_SCENE", "Scene must be an object", { sceneIndex }));
      return;
    }

    const sceneLocation = getLocation(scene.environment);
    const beats = Array.isArray(scene.beats) ? scene.beats : [];

    if (sceneLocation && previousLocation && sceneLocation !== previousLocation) {
      const transition = isObject(scene.transition) ? scene.transition : {};
      if (!SCENE_TRANSITIONS.has(String(transition.type || "").toLowerCase())) {
        issues.push(issue(
          "SCENE_LOCATION_CHANGED_WITHOUT_TRANSITION",
          "Scene location changes without an explicit scene transition.",
          { sceneIndex, fromLocation: previousLocation, toLocation: sceneLocation }
        ));
      }
    }

    let activeLocation = sceneLocation || previousLocation;

    beats.forEach((beat, beatIndex) => {
      beatCount += 1;
      if (!isObject(beat)) {
        issues.push(issue("INVALID_BEAT", "Beat must be an object", { sceneIndex, beatIndex }));
        return;
      }

      const beatLocation = getLocation(beat.environment);
      if (beatLocation && activeLocation && beatLocation !== activeLocation) {
        if (hasExplicitLocationTransition(beat)) {
          activeLocation = beatLocation;
        } else {
          issues.push(issue(
            "BEAT_LOCATION_CHANGED_WITHOUT_TRANSITION",
            "Shot location changes without an explicit movement or transition in the story.",
            {
              sceneIndex,
              beatIndex,
              fromLocation: activeLocation,
              toLocation: beatLocation,
              beatId: beat.id || null
            }
          ));
        }
      } else if (beatLocation && !activeLocation) {
        activeLocation = beatLocation;
      }
    });

    if (activeLocation) previousLocation = activeLocation;
  });

  return {
    version: CONTINUITY_ENGINE_VERSION,
    valid: issues.length === 0,
    issues,
    summary: {
      sceneCount: scenes.length,
      beatCount,
      issueCount: issues.length
    }
  };
}

/**
 * Produces compact, deterministic context for a single shot prompt.
 * Explicit beat transitions may change the locked scene location.
 */
export function buildShotContinuityContext({ scene = {}, beat = {}, previousBeat = null } = {}) {
  const sceneLocation = getLocation(scene.environment);
  const previousLocation = getLocation(previousBeat?.environment);
  const beatLocation = getLocation(beat.environment);
  const transitionAllowed = hasExplicitLocationTransition(beat);
  const activeLocation = transitionAllowed && beatLocation
    ? beatLocation
    : sceneLocation || previousLocation || beatLocation;

  const lines = [];
  if (activeLocation) {
    lines.push("ЗАКРЕПЛЁННАЯ ЛОКАЦИЯ КАДРА: " + activeLocation + ".");
    lines.push("Не переносить действие в другое помещение или место без явно описанного перехода.");
  }
  if (previousBeat) {
    const previousAction = cleanText(previousBeat.action || previousBeat.description);
    if (previousAction) {
      lines.push("ПРЕДЫДУЩЕЕ ДЕЙСТВИЕ: " + previousAction.slice(0, 240) + ".");
      lines.push("Сохранять причинно-следственную связь с предыдущим кадром.");
    }
  }
  if (transitionAllowed && beatLocation) {
    lines.push("ЯВНЫЙ ПЕРЕХОД: действие сценария разрешает смену места на " + beatLocation + ".");
  }

  const continuity = [
    ...(Array.isArray(scene.continuity) ? scene.continuity : []),
    ...(Array.isArray(beat.continuity) ? beat.continuity : [])
  ].slice(0, 8);

  for (const item of continuity) {
    if (typeof item === "string" && item.trim()) {
      lines.push("ОГРАНИЧЕНИЕ НЕПРЕРЫВНОСТИ: " + item.trim().slice(0, 180) + ".");
    } else if (isObject(item) && cleanText(item.description)) {
      lines.push("ОГРАНИЧЕНИЕ НЕПРЕРЫВНОСТИ: " + cleanText(item.description).slice(0, 180) + ".");
    }
  }

  return {
    location: activeLocation || null,
    transitionAllowed,
    prompt: lines.join("\n")
  };
}
