import { execSync, spawn } from "node:child_process";

const runAll = process.argv.includes("--all");

function hasOriginMain() {
  try {
    execSync("git rev-parse --verify origin/main", { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const useChangedTests = !runAll && hasOriginMain();

const tasks = [
  { name: "lint", args: ["run", "lint"] },
  { name: "typecheck", args: ["run", "typecheck"] },
  { name: "deps:check", args: ["run", "deps:check"] },
  {
    name: useChangedTests ? "test:changed" : "test",
    args: ["run", useChangedTests ? "test:changed" : "test"],
  },
  {
    name: "eas-update:check",
    command: "node",
    args: ["scripts/check-eas-update-delivery.mjs"],
  },
];

function runTask(task) {
  const start = performance.now();
  return new Promise((resolve) => {
    const child = spawn(task.command ?? "pnpm", task.args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.on("close", (code) => {
      const elapsedSec = ((performance.now() - start) / 1000).toFixed(2);
      resolve({ name: task.name, code: code ?? 1, elapsedSec, output });
    });
  });
}

const startedAt = performance.now();
const results = await Promise.all(tasks.map(runTask));
const totalSec = ((performance.now() - startedAt) / 1000).toFixed(2);

let failed = false;
for (const res of results) {
  const icon = res.code === 0 ? "PASS" : "FAIL";
  console.log(`[${icon}] ${res.name} (${res.elapsedSec}s)`);
  if (res.code !== 0) {
    failed = true;
    console.error(res.output);
  }
}

console.log(`Total: ${totalSec}s`);
process.exit(failed ? 1 : 0);
