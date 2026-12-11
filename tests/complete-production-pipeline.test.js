
import test from "node:test";
import assert from "node:assert/strict";

import {
  COMPLETE_PRODUCTION_PIPELINE_VERSION,
  CompleteProductionPipelineError,
  buildCompleteProductionPlan,
  createCompleteProduction
} from "../core/complete-production-pipeline.js";

function makeNarrativeProduction() {
  return {
    productionPipelineVersion: "1.0",

    project: {
      id: "project_test_001"
    },

    screenplay: {
      title: "Второй пирожок",

      scenes: [
        {
          title: "Пирожки на лавочке",

          description:
            "Петрович ест пирожок, а Кузьма подкрадывается.",

          characterIds: [
            "petrovich",
            "kuzma"
          ],

          durationSeconds: 20,

          environment: {
            location: "двор",
            timeOfDay: "день"
          },

          beats: [
            {
              id: "beat_001",
              description: "Петрович ест пирожок.",
              action: "Петрович откусывает пирожок.",
              characterIds: ["petrovich"],
              durationSeconds: 8,
              emotion: "спокойствие",
              dialogue: []
            },
            {
              id: "beat_002",
              description: "Кузьма подкрадывается.",
              action: "Кузьма тянется ко второму пирожку.",
              characterIds: ["kuzma", "petrovich"],
              durationSeconds: 12,
              emotion: "хитрость",
              dialogue: []
            }
          ]
        }
      ]
    }
  };
}

function makeOptions() {
  return {
    projectId: "project_test_001",

    selectedCharacterIds: [
      "petrovich",
      "kuzma"
    ]
  };
}

test("exports the complete production pipeline API", () => {
  assert.equal(
    COMPLETE_PRODUCTION_PIPELINE_VERSION,
    "1.0"
  );

  assert.equal(
    typeof CompleteProductionPipelineError,
    "function"
  );

  assert.equal(
    typeof buildCompleteProductionPlan,
    "function"
  );

  assert.equal(
    typeof createCompleteProduction,
    "function"
  );
});

test("connects narrative screenplay to production planner", () => {
  const result = buildCompleteProductionPlan(
    makeNarrativeProduction(),
    makeOptions()
  );

  assert.equal(result.pipelineVersion, "1.0");
  assert.equal(result.projectId, "project_test_001");

  assert.equal(result.productionPlan.scenes.length, 1);
  assert.equal(
    result.productionPlan.scenes[0].shots.length,
    2
  );

  assert.equal(result.summary.sceneCount, 1);
  assert.equal(result.summary.shotCount, 2);
  assert.equal(result.summary.totalDurationSeconds, 20);
});

test("preserves selected character identities", () => {
  const options = makeOptions();

  const result = buildCompleteProductionPlan(
    makeNarrativeProduction(),
    options
  );

  assert.deepEqual(
    result.productionPlan.selectedCharacterIds,
    options.selectedCharacterIds
  );

  assert.deepEqual(
    result.productionPlan.scenes[0].characterIds,
    options.selectedCharacterIds
  );
});

test("uses selected character IDs when screenplay IDs are absent", () => {
  const narrative = makeNarrativeProduction();

  delete narrative.screenplay.characterIds;

  const result = buildCompleteProductionPlan(
    narrative,
    makeOptions()
  );

  assert.deepEqual(
    result.productionPlan.scenes[0].characterIds,
    ["petrovich", "kuzma"]
  );
});

test("rejects a missing project ID", () => {
  const options = makeOptions();
  delete options.projectId;

  const narrative = makeNarrativeProduction();
  delete narrative.project;

  assert.throws(
    () => buildCompleteProductionPlan(narrative, options),
    CompleteProductionPipelineError
  );
});

test("rejects a missing screenplay", () => {
  const narrative = makeNarrativeProduction();
  delete narrative.screenplay;

  assert.throws(
    () => buildCompleteProductionPlan(
      narrative,
      makeOptions()
    ),
    CompleteProductionPipelineError
  );
});

test("rejects missing selected character IDs", () => {
  assert.throws(
    () => buildCompleteProductionPlan(
      makeNarrativeProduction(),
      { projectId: "project_test_001" }
    ),
    CompleteProductionPipelineError
  );
});

test("wraps production planner validation errors", () => {
  const narrative = makeNarrativeProduction();

  narrative.screenplay.scenes[0].beats = [];

  assert.throws(
    () => buildCompleteProductionPlan(
      narrative,
      makeOptions()
    ),
    error =>
      error instanceof CompleteProductionPipelineError
      && error.details.stage === "production-planning"
  );
});

test("wraps missing interpreter errors from narrative stage", async () => {
  await assert.rejects(
    () => createCompleteProduction(
      {
        story: "Петрович ест пирожок.",
        characters: [],
        selectedCharacterIds: ["petrovich"],
        projectId: "project_test_001"
      },
      {}
    ),
    error =>
      error instanceof CompleteProductionPipelineError
      && error.details.stage === "narrative-production"
  );
});

test("does not claim to generate media", () => {
  const result = buildCompleteProductionPlan(
    makeNarrativeProduction(),
    makeOptions()
  );

  assert.ok(
    result.productionNotes.some(note =>
      note.includes("не запускалась")
    )
  );
});
