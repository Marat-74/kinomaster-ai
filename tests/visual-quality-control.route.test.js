import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const IMAGE = "data:image/png;base64,aGVsbG8=";

test("visual inspection route sends image and shot requirements to Workers AI", async () => {
  let modelId = "";
  let modelInput = null;
  const response = await worker.fetch(new Request("https://preview.example/api/image/inspect", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-KinoMaster-Key": "preview-secret"
    },
    body: JSON.stringify({
      image_data_url: IMAGE,
      scene: { environment: { location: "Кухня" } },
      shot: { action: "Из-под занавески видны только лапы." }
    })
  }), {
    KINOMASTER_ACCESS_KEY: "preview-secret",
    AI: {
      run: async (id, input) => {
        modelId = id;
        modelInput = input;
        return {
          response: JSON.stringify({
            status: "approved",
            confidence: 0.93,
            summary: "Кадр соответствует заданию.",
            issues: []
          })
        };
      }
    }
  });

  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.qc.status, "approved");
  assert.equal(modelId, "@cf/meta/llama-3.2-11b-vision-instruct");
  assert.equal(modelInput.image, IMAGE);
  assert.match(modelInput.messages[0].content, /только лапы/u);
});

test("visual inspection route requires the KinoMaster access key", async () => {
  const response = await worker.fetch(new Request("https://preview.example/api/image/inspect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image_data_url: IMAGE })
  }), {
    KINOMASTER_ACCESS_KEY: "preview-secret",
    AI: { run: async () => { throw new Error("must not run"); } }
  });
  assert.equal(response.status, 401);
});

test("visual inspection route rejects invalid image payloads before model invocation", async () => {
  let calls = 0;
  const response = await worker.fetch(new Request("https://preview.example/api/image/inspect", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-KinoMaster-Key": "preview-secret"
    },
    body: JSON.stringify({ image_data_url: "not-an-image" })
  }), {
    KINOMASTER_ACCESS_KEY: "preview-secret",
    AI: { run: async () => { calls += 1; return {}; } }
  });
  assert.equal(response.status, 400);
  assert.equal(calls, 0);
});
