import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const IMAGE_A = "data:image/jpeg;base64,aGVsbG8=";
const IMAGE_B = "data:image/png;base64,d29ybGQ=";

function request(body) {
  return new Request("https://preview.example/api/image/generate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-KinoMaster-Key": "test-secret"
    },
    body: JSON.stringify(body)
  });
}

test("image route sends all saved character photos as separate FLUX.2 Klein reference inputs", async () => {
  let model;
  let formFields;
  const env = {
    KINOMASTER_ACCESS_KEY: "test-secret",
    AI: {
      run: async (modelId, input) => {
        model = modelId;
        const parsed = await new Response(input.multipart.body, {
          headers: { "Content-Type": input.multipart.contentType }
        }).formData();
        formFields = [...parsed.keys()];
        assert.equal(parsed.get("prompt"), "Два героя стоят рядом.");
        // FLUX.2 Klein returns an already Base64-encoded JPEG string.
        return { image: "aGVsbG8=" };
      }
    }
  };

  const response = await worker.fetch(request({
    prompt: "Два героя стоят рядом.",
    reference_images: [
      { character_id: "hero-a", character_name: "Герой А", data_url: IMAGE_A },
      { character_id: "hero-b", character_name: "Герой Б", data_url: IMAGE_B }
    ]
  }), env);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(model, "@cf/black-forest-labs/flux-2-klein-9b");
  assert.deepEqual(formFields, ["prompt", "input_image_0", "input_image_1", "width", "height"]);
  assert.equal(data.reference_count, 2);
  assert.equal(data.used_reference, true);
  assert.equal(data.ok, true);
  assert.equal(data.image_data_url, "data:image/jpeg;base64,aGVsbG8=");
});

test("image route rejects more than four reference photos without calling the model", async () => {
  let called = false;
  const env = {
    KINOMASTER_ACCESS_KEY: "test-secret",
    AI: { run: async () => { called = true; return { image: new Uint8Array([1]) }; } }
  };
  const response = await worker.fetch(request({
    prompt: "Слишком много героев.",
    reference_images: [IMAGE_A, IMAGE_A, IMAGE_A, IMAGE_A, IMAGE_A]
  }), env);
  const data = await response.json();

  assert.equal(response.status, 400);
  assert.match(data.error, /не более 4/);
  assert.equal(called, false);
});
