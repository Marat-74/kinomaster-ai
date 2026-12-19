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
  assert.ok(html.includes(".slice(0,1850)"));
  assert.ok(html.includes("Контекст непрерывности: '+continuity"));
  assert.ok(html.includes("keyframeQcApproved=false"));
  assert.ok(html.includes("'/api/image/inspect'"));
  assert.ok(html.includes("qc.status==='approved'"));
  assert.ok(html.includes("animateButton.disabled=true"));
  assert.ok(html.includes("Автоматический контролёр проверяет изображение"));

});
