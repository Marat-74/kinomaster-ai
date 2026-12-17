import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("preview AI director never sends the access key to Production", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(
    html,
    /const STORY_WORKER_URL='https:\/\/preview-secret-check-kinomaster-ai\.mar1ik-b07\.workers\.dev';/
  );
  assert.doesNotMatch(
    html,
    /const STORY_WORKER_URL='https:\/\/kinomaster-ai\.mar1ik-b07\.workers\.dev';/
  );
  assert.match(html, /'X-KinoMaster-Key':accessKey/);
  assert.match(html, /function buildKeyframePrompt\\(/);
  assert.match(html, /const prompt=buildKeyframePrompt\\(/);
  assert.match(html, /\\.slice\\(0,1850\\)/);
  assert.match(html, /Непрерывность сцены/);

});
