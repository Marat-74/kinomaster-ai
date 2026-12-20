import test from "node:test";
import assert from "node:assert/strict";
import { CONTINUITY_LEDGER_VERSION, buildContinuityLedger } from "../core/continuity-state-ledger.js";

test("exports a versioned state ledger", () => {
  assert.equal(CONTINUITY_LEDGER_VERSION, "1.0");
});

test("carries explicit character and prop state across beats and scenes", () => {
  const result = buildContinuityLedger([
    { beats: [
      {
        id: "beat-1",
        characterIds: ["petrovich"],
        stateAfter: {
          characters: { petrovich: { location: "двор", position: "у стола" } },
          props: { pie: { location: "на столе", holderId: null } }
        }
      },
      {
        id: "beat-2",
        characterIds: ["petrovich"],
        stateAfter: { characters: { petrovich: { location: "за углом" } } }
      }
    ] },
    { beats: [
      {
        id: "beat-3",
        characterIds: ["kuzma"],
        stateAfter: { characters: { kuzma: { location: "у стола" } } }
      }
    ] }
  ]);

  const first = result.scenes[0][0];
  const second = result.scenes[0][1];
  const third = result.scenes[1][0];

  assert.equal(first.stateBefore, null);
  assert.equal(first.stateAfter.props.pie.location, "на столе");
  assert.equal(first.stateAfter.props.pie.holderId, null);
  assert.equal(second.stateBefore.characters.petrovich.location, "двор");
  assert.equal(second.stateAfter.characters.petrovich.location, "за углом");
  assert.equal(second.stateAfter.props.pie.location, "на столе");
  assert.equal(third.stateBefore.characters.petrovich.location, "за углом");
  assert.equal(third.stateAfter.characters.kuzma.location, "у стола");
  assert.equal(third.stateAfter.props.pie.holderId, null);
  assert.deepEqual(third.characterIds, ["kuzma"]);
  assert.equal(result.summary.beatsWithExplicitState, 3);
});

test("does not invent any state when the screenplay provides none", () => {
  const result = buildContinuityLedger([{ beats: [
    { id: "a", action: "Петрович отходит от стола.", characterIds: ["petrovich"] },
    { id: "b", action: "Кузьма подходит к столу.", characterIds: ["kuzma"] }
  ] }]);
  assert.equal(result.scenes[0][0].stateBefore, null);
  assert.equal(result.scenes[0][0].stateAfter, null);
  assert.equal(result.scenes[0][1].stateBefore, null);
  assert.equal(result.summary.hasKnownState, false);
});

test("supports more than two characters without adding inactive characters to a beat", () => {
  const ids = ["petrovich", "kuzma", "dog", "cat", "neighbor"];
  const result = buildContinuityLedger([{ beats: [
    { id: "a", characterIds: ["dog"] },
    { id: "b", characterIds: ["cat", "neighbor"] },
    { id: "c", characterIds: ["petrovich", "kuzma"] }
  ] }]);
  assert.deepEqual(result.scenes[0].map(item => item.characterIds), [
    ["dog"], ["cat", "neighbor"], ["petrovich", "kuzma"]
  ]);
  assert.equal(ids.length, 5);
});

test("null clears a previously known state field", () => {
  const result = buildContinuityLedger([{ beats: [
    { stateAfter: { props: { pie: { holderId: "kuzma" } } } },
    { stateAfter: { props: { pie: { holderId: null } } } }
  ] }]);
  assert.equal(result.scenes[0][1].stateAfter.props.pie.holderId, null);
});

import { planScreenplayProduction } from "../core/screenplay-production-planner.js";

test("production planner carries the ledger into shots without limiting cast size", () => {
  const characterIds = ["petrovich", "kuzma", "dog", "cat"];
  const screenplay = {
    characterIds,
    scenes: [{
      description: "Герои находятся во дворе.",
      characterIds,
      durationSeconds: 6,
      environment: { location: "двор" },
      beats: [
        {
          id: "beat-table",
          description: "Петрович оставляет пирог на столе.",
          action: "Петрович ставит пирог на стол.",
          characterIds: ["petrovich"],
          durationSeconds: 2,
          stateAfter: {
            characters: { petrovich: { location: "у стола" } },
            props: { pie: { location: "на столе", holderId: null } }
          }
        },
        {
          id: "beat-leaves",
          description: "Петрович отходит от стола.",
          action: "Петрович отходит от стола.",
          characterIds: ["petrovich"],
          durationSeconds: 2,
          stateAfter: { characters: { petrovich: { location: "за углом" } } }
        },
        {
          id: "beat-goose",
          description: "Кузьма подходит к пирогу.",
          action: "Кузьма подходит к столу.",
          characterIds: ["kuzma"],
          durationSeconds: 2,
          stateAfter: { characters: { kuzma: { location: "у стола" } } }
        }
      ]
    }]
  };
  const result = planScreenplayProduction({
    projectId: "multi-cast-project",
    selectedCharacterIds: characterIds,
    screenplay
  });
  const shots = result.scenes[0].shots;
  assert.deepEqual(shots.map(shot => shot.characterIds), [
    ["petrovich"], ["petrovich"], ["kuzma"]
  ]);
  assert.equal(shots[1].stateBefore.props.pie.location, "на столе");
  assert.equal(shots[2].stateBefore.characters.petrovich.location, "за углом");
  assert.equal(shots[2].stateAfter.props.pie.holderId, null);
  assert.match(shots[2].visualPrompt, /ПОДТВЕРЖДЁННОЕ СОСТОЯНИЕ СЦЕНЫ/u);
  assert.equal(result.continuityLedger.summary.beatsWithExplicitState, 3);
});
