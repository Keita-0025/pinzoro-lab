import fs from "node:fs";
import path from "node:path";

const WARN_LIMIT = 500;
const HARD_LIMIT = 700;
const SRC_DIR = path.resolve(process.cwd(), "src");
const DATA_FILE_PATTERN = /\.data\.tsx?$/;
const TARGET_FILE_PATTERN = /\.tsx?$/;

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, files);
    } else if (TARGET_FILE_PATTERN.test(entry.name) && !DATA_FILE_PATTERN.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

const warnings = [];
const exceeded = [];

for (const filePath of walk(SRC_DIR)) {
  const content = fs.readFileSync(filePath, "utf8");
  const lines = content.split(/\r?\n/).length;
  const relativePath = path.relative(process.cwd(), filePath);

  if (lines > HARD_LIMIT) {
    exceeded.push({ file: relativePath, lines });
  } else if (lines > WARN_LIMIT) {
    warnings.push({ file: relativePath, lines });
  }
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ warnLimit: WARN_LIMIT, hardLimit: HARD_LIMIT, warnings, exceeded }));
  process.exit(0);
}

if (exceeded.length === 0 && warnings.length === 0) {
  console.log(`OK: all checked files are <= ${WARN_LIMIT} lines.`);
  process.exit(0);
}

for (const item of exceeded) {
  console.log(`[LIMIT >${HARD_LIMIT}] ${item.file}: ${item.lines} lines`);
}
for (const item of warnings) {
  console.log(`[WARN  >${WARN_LIMIT}] ${item.file}: ${item.lines} lines`);
}
process.exit(exceeded.length > 0 ? 1 : 0);
