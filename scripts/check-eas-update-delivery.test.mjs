import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const workflow = fs.readFileSync(".github/workflows/eas-update-preview.yml", "utf8");
const command = "eas update --channel preview --environment preview --auto --non-interactive";

for (const [job, run, error] of [
  ["publish-preview-expo-go", `echo ok;# ignored; ${command}`, /Missing active Expo Go/],
  [
    "publish-preview-expo-go",
    `EXPO_UPDATE_RUNTIME_POLICY=fingerprint ${command}`,
    /Missing active Expo Go/,
  ],
  ["publish-preview-expo-go", `${command} --platform android`, /Missing active Expo Go/],
  ["publish-preview", `false && ${command}`, /Missing active dedicated-app/],
]) {
  test(`rejects ${run}`, (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eas-update-"));
    t.after(() => fs.rmSync(dir, { recursive: true }));
    const file = path.join(dir, "workflow.yml");
    const start = workflow.indexOf(`  ${job}:`);
    assert.notEqual(start, -1);
    const fixture =
      workflow.slice(0, start) + workflow.slice(start).replace(command, JSON.stringify(run));
    fs.writeFileSync(file, fixture);
    const result = spawnSync(
      process.execPath,
      ["scripts/check-eas-update-delivery.mjs", "--workflow", file],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, error);
  });
}
