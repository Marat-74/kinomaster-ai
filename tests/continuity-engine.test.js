import test from "node:test";
import assert from "node:assert/strict";

import {
  CONTINUITY_ENGINE_VERSION,
  validateContinuity,
  buildShotContinuityContext
} from "../core/continuity-engine.js";

test("exports a versioned continuity engine", () => {
  assert.equal(CONTINUITY_ENGINE_VERSION, "1.0");
});

test("accepts stable location across ordered beats", () => {
  const result = validateContinuity([{
    environment: { location: "Кухня" },
    beats: [
      { description: "Петрович ставит пирог на стол.", environment: { location: "Кухня" } },
      { description: "Кузьма смотрит на пирог.", environment: { location: "Кухня" } }
    ]
  }]);
  assert.equal(result.valid, true);
  assert.equal(result.summary.beatCount, 2);
});

test("flags an unannounced location change inside a scene", () => {
  const result = validateContinuity([{
    environment: { location: "Двор" },
    beats: [
      { id: "shot-1", description: "Петрович стоит во дворе.", environment: { location: "Двор" } },
      { id: "shot-2", description: "Кузьма прячется за занавеской.", environment: { location: "Кухня" } }
    ]
  }]);
  assert.equal(result.valid, false);
  assert.equal(result.issues[0].code, "BEAT_LOCATION_CHANGED_WITHOUT_TRANSITION");
  assert.equal(result.issues[0].fromLocation, "Двор");
  assert.equal(result.issues[0].toLocation, "Кухня");
});

test("accepts a location change when the beat explicitly moves the character", () => {
  const result = validateContinuity([{
    environment: { location: "Двор" },
    beats: [
      { description: "Петрович стоит во дворе.", environment: { location: "Двор" } },
      { description: "Петрович входит в дом и идёт на кухню.", environment: { location: "Кухня" } }
    ]
  }]);
  assert.equal(result.valid, true);
});

test("accepts an explicitly declared scene transition", () => {
  const result = validateContinuity([
    { environment: { location: "Двор" }, beats: [{ description: "Петрович выходит во двор." }] },
    { environment: { location: "Кухня" }, transition: { type: "location_change" }, beats: [{ description: "Петрович входит на кухню." }] }
  ]);
  assert.equal(result.valid, true);
});

test("builds compact shot context with a locked location and previous action", () => {
  const result = buildShotContinuityContext({
    scene: { environment: { location: "Двор" }, continuity: ["Кепка Петровича остаётся на голове."] },
    beat: { description: "Петрович смотрит на крошки.", environment: { location: "Двор" } },
    previousBeat: { description: "Пирог упал на землю.", environment: { location: "Двор" } }
  });
  assert.equal(result.location, "Двор");
  assert.match(result.prompt, /ЗАКРЕПЛЁННАЯ ЛОКАЦИЯ КАДРА: Двор/);
  assert.match(result.prompt, /ПРЕДЫДУЩЕЕ ДЕЙСТВИЕ: Пирог упал на землю/);
  assert.match(result.prompt, /Кепка Петровича остаётся на голове/);
});

test("does not allow a descriptive noun alone to authorize a location jump", () => {
  const result = buildShotContinuityContext({
    scene: { environment: { location: "Двор" } },
    beat: { description: "Кузьма прячется за занавеской.", environment: { location: "Кухня" } }
  });
  assert.equal(result.location, "Двор");
  assert.equal(result.transitionAllowed, false);
});


test("accepts a declared cut to a new location at a scene boundary", () => {
  const result = validateContinuity([
    { environment: { location: "Двор" }, beats: [{ description: "Петрович стоит во дворе." }] },
    { environment: { location: "Кухня" }, transition: { type: "cut" }, beats: [{ description: "Петрович входит на кухню." }] }
  ]);
  assert.equal(result.valid, true);
});
