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
  assert.ok(html.includes("for(let attempt=0;attempt<=2;attempt++)"));
  assert.ok(html.includes("ТОЧЕЧНОЕ ИСПРАВЛЕНИЕ ТЕКУЩЕГО КАДРА"));
  assert.ok(html.includes("Не переделывай соседние кадры и всю сцену"));
  assert.ok(html.includes("после '+repairAttempts+' автоматических исправлений"));
  const publicHtml = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.equal(html, publicHtml);
  assert.ok(html.includes("indexedDB.open('kinomaster-scene-checkpoints',2)"));
  assert.ok(html.includes("db.createObjectStore('projects',{keyPath:'jobId'})"));
  assert.ok(html.includes("saveSceneCheckpoint({"));
  assert.ok(html.includes("loadSceneCheckpoint(jobId,scene.id)"));
  assert.ok(html.includes("Все кадры сцены прошли визуальную проверку"));
  assert.ok(html.includes("Найдена сохранённая сцена"));
  assert.ok(html.includes("frameButton.dataset.keyframeApproved==='true'"));
  assert.ok(html.includes("generateButton.dataset.keyframeApproved='true'"));
  assert.ok(html.includes("filmClip.videoId=data.video_id"));
  assert.ok(html.includes("saved.videoId"));
  assert.ok(html.includes("restoringSavedVideos>0"));
  assert.ok(html.includes("const orderedScenes=(productionPlan.scenes||[]).slice().sort"));
  assert.ok(html.includes("const orderedShots=(scene.shots||[]).slice().sort"));
  assert.ok(html.includes("ready.length===1"));
  assert.ok(html.includes("Сборка использует порядок сценария"));

});

test("portable project archive is exposed in the Preview UI and never overwrites existing scenes", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const publicHtml = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.equal(html, publicHtml);
  assert.match(html, /kinomaster-project-archive/);
  assert.match(html, /schemaVersion:1/);
  assert.match(html, /listAllSceneCheckpoints/);
  assert.match(html, /getAll\(\)/);
  assert.match(html, /store\.add\(record\)/);
  assert.match(html, /existing\.has\(String\(record\.checkpointId\)\)/);
  assert.match(html, /100\*1024\*1024/);
  assert.match(html, /16\*1024\*1024/);
  assert.match(html, /shot\.videoId/);
  assert.match(html, /MP4-файлы в архив не включены/);
  assert.match(html, /characters:chars/);
  assert.match(html, /archive\.characters/);
  assert.match(html, /character\.image/);
  assert.match(html, /charactersImported/);
  assert.match(html, /importProjectArchiveFile/);
});
