import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("isolated Preview serves the test UI as static assets", async () => {
  const rootHtml = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const publicHtml = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const configText = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  const config = JSON.parse(configText);

  assert.equal(publicHtml, rootHtml, "published Preview page must match the tested branch UI");
  assert.ok(publicHtml.includes("const STORY_WORKER_URL='https://preview-secret-check-kinomaster-ai.mar1ik-b07.workers.dev';"));
  assert.ok(!publicHtml.includes("const STORY_WORKER_URL='https://kinomaster-ai.mar1ik-b07.workers.dev';"));
  assert.ok(publicHtml.includes("'X-KinoMaster-Key':accessKey"));
  assert.ok(publicHtml.includes("'/shot-references'"), "each keyframe must resolve its own saved character references");
  assert.ok(publicHtml.includes("reference_images:refsData.referenceImages.map"), "keyframe generation must send every selected character reference");
  assert.equal(config.assets.directory, "./public");
  assert.deepEqual(config.assets.run_worker_first, ["/api/*"]);
});
