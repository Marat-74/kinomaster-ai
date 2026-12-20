/**
 * Deterministic continuity state ledger for ordered screenplay beats.
 *
 * The ledger never infers character actions, object ownership or movement.
 * State changes only when a beat supplies explicit stateBefore/stateAfter data.
 * Each state object is a JSON-compatible partial snapshot; nested objects merge,
 * arrays/scalars replace, and null explicitly clears a value.
 */
export const CONTINUITY_LEDGER_VERSION = "1.0";

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function mergeState(current, patch) {
  if (!isObject(patch)) return clone(patch);
  const result = isObject(current) ? clone(current) : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || Array.isArray(value) || !isObject(value)) {
      result[key] = clone(value);
    } else {
      result[key] = mergeState(result[key], value);
    }
  }
  return result;
}

function statePrompt(stateBefore, stateAfter) {
  if (stateBefore === null && stateAfter === null) return "";
  const lines = [
    "ПОДТВЕРЖДЁННОЕ СОСТОЯНИЕ СЦЕНЫ (только явно заданные данные):"
  ];
  if (stateBefore !== null) {
    lines.push("СОСТОЯНИЕ ДО ДЕЙСТВИЯ: " + JSON.stringify(stateBefore));
  }
  if (stateAfter !== null) {
    lines.push("СОСТОЯНИЕ ПОСЛЕ ДЕЙСТВИЯ: " + JSON.stringify(stateAfter));
  }
  lines.push("Не менять положение персонажей и предметов, если это не подтверждено состоянием или исходным действием.");
  return lines.join("\n");
}

/**
 * Builds a chronological state ledger. stateBefore is applied before the beat;
 * stateAfter is applied after it. Missing state is carried forward unchanged.
 */
export function buildContinuityLedger(scenes = []) {
  if (!Array.isArray(scenes)) {
    throw new TypeError("scenes must be an array");
  }

  let state = null;
  let hasKnownState = false;
  const sceneEntries = [];
  let eventCount = 0;

  scenes.forEach((scene, sceneIndex) => {
    const beats = Array.isArray(scene?.beats) ? scene.beats : [];
    const entries = [];

    beats.forEach((beat, beatIndex) => {
      if (!isObject(beat)) {
        throw new TypeError(`scenes[${sceneIndex}].beats[${beatIndex}] must be an object`);
      }

      if (isObject(beat.stateBefore)) {
        state = mergeState(state, beat.stateBefore);
        hasKnownState = true;
      }

      const stateBefore = hasKnownState ? clone(state) : null;
      if (isObject(beat.stateAfter)) {
        state = mergeState(state, beat.stateAfter);
        hasKnownState = true;
      }
      const stateAfter = hasKnownState ? clone(state) : null;

      const entry = {
        sceneIndex,
        beatIndex,
        sourceBeatId: typeof beat.id === "string" ? beat.id : null,
        characterIds: Array.isArray(beat.characterIds) ? [...beat.characterIds] : [],
        stateBefore,
        stateAfter,
        stateExplicit: isObject(beat.stateBefore) || isObject(beat.stateAfter),
        prompt: statePrompt(stateBefore, stateAfter)
      };
      entries.push(entry);
      eventCount += 1;
    });

    sceneEntries.push(entries);
  });

  return {
    version: CONTINUITY_LEDGER_VERSION,
    scenes: sceneEntries,
    summary: {
      sceneCount: scenes.length,
      beatCount: eventCount,
      beatsWithExplicitState: sceneEntries.flat().filter(entry => entry.stateExplicit).length,
      hasKnownState
    }
  };
}
