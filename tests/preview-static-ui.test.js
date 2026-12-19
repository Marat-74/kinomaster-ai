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

test("project archives preserve and restore complete screenplay production plans", async () => {
  const rootHtml = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const publicHtml = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const archiveHelper = await readFile(new URL("../public/core/portable-project-archive.js", import.meta.url), "utf8");
  const sourceHelper = await readFile(new URL("../core/portable-project-archive.js", import.meta.url), "utf8");
  const storyJobObject = await readFile(new URL("../core/story-job-object.js", import.meta.url), "utf8");
  assert.equal(publicHtml, rootHtml, "published Preview page must include the same archive implementation");
  assert.ok(rootHtml.includes("indexedDB.open('kinomaster-scene-checkpoints',2)"));
  assert.ok(rootHtml.includes("db.createObjectStore('projects',{keyPath:'jobId'})"));
  assert.ok(rootHtml.includes("schemaVersion:2,exportedAt"));
  assert.ok(rootHtml.includes("projects,scenes"));
  assert.ok(rootHtml.includes("await saveProjectSnapshot(projectSnapshot)"), "completed story jobs must persist the assembled project snapshot");
  assert.ok(rootHtml.includes("await renderStoryJobResult({status:'completed'"));
  assert.ok(rootHtml.includes("validateProjectSnapshots(archive)"));
  assert.ok(rootHtml.includes("sourceStory=resolveSourceStory(payload)"), "project snapshots must resolve screenplay text from supported payload fields");
  assert.ok(rootHtml.includes("function resolveSourceStory(payload)"));
  assert.ok(rootHtml.includes("payload?.semanticAnalysis?.source?.text"));
  assert.ok(rootHtml.includes("Сохранить сценарий и план"));
  assert.ok(rootHtml.includes("saveStoryButton.disabled=!sourceStory||!Array.isArray(productionPlan.scenes)"));
  assert.ok(rootHtml.includes("projectSettings:payload.projectSettings||{}"));
  assert.equal(archiveHelper, sourceHelper, "browser archive helper must be published with static assets");
  assert.ok(storyJobObject.includes("sourceStory: String(started.input.story || \"\"),"));
  assert.ok(storyJobObject.includes("projectSettings: {"));
  assert.ok(storyJobObject.includes("productionPreferences: started.input.productionPreferences || {}"));
});
