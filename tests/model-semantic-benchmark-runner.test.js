import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(new URL("../scripts/run-model-semantic-benchmark.js", import.meta.url));

test("model benchmark dry-run selects fixture cases without credentials or network calls", () => {
  const result = spawnSync(process.execPath, [scriptPath, "--dry-run", "--limit", "3"], {
    encoding: "utf8",
    env: {
      ...process.env,
      KINOMASTER_API_URL: "",
      KINOMASTER_ACCESS_KEY: ""
    }
  });

  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.dryRun, true);
  assert.equal(report.requestCount, 3);
  assert.deepEqual(report.selectedCases.map(item => item.id), ["RU-001", "RU-002", "RU-003"]);
  assert.match(report.note, /No network requests/);
});

test("model benchmark help explains that live runs consume model quota", () => {
  const result = spawnSync(process.execPath, [scriptPath, "--help"], {
    encoding: "utf8"
  });

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /consumes model quota/);
  assert.match(result.stdout, /--all/);
});

test("model benchmark dry-run supports offset batches", () => {
  const result = spawnSync(process.execPath, [scriptPath, "--dry-run", "--offset", "2", "--limit", "3"], {
    encoding: "utf8"
  });

  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.selectedCases.map(item => item.id), ["RU-003", "RU-004", "RU-005"]);
  assert.equal(report.requestCount, 3);
});
