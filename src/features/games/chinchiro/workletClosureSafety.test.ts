import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { SILVER_PALETTE } from "@/components/casino/palette.data";
import { STAGE_TILT_RATIO } from "@/domain/chips/betMotion.data";
import type { ChipBodySpec } from "@/domain/chips/betShowBuilder";
import { normalizeDieFace } from "@/domain/games/chinchiro/reelClock";
import {
  DRUM_FACE_STEP_RAD,
  DRUM_SLOT_OFFSETS,
  DRUM_VISIBLE_MAX_THETA,
  LEVER_PULL_DURATION_MS,
  PINZORO_FREEZE_DURATION_MS,
  STOP_BOUNCE_AMPLITUDE_PX,
  STOP_BOUNCE_DURATION_MS,
} from "@/domain/games/chinchiro/slotMotion.data";
import { createInitialStartScreenState } from "@/domain/startScreen/startScreenMotion";

interface BabelTransformResult {
  readonly code?: string | null;
}

interface BabelCoreLike {
  transformSync(
    code: string,
    options: {
      readonly filename: string;
      readonly presets: readonly unknown[];
      readonly babelrc: boolean;
      readonly configFile: boolean;
      readonly compact: boolean;
    },
  ): BabelTransformResult | null;
}

interface AstNode {
  readonly type: string;
  readonly [key: string]: unknown;
}

interface BabelParserLike {
  parse(code: string, options: { readonly sourceType: "script" | "module" }): AstNode;
}

interface WorkletViolation {
  readonly file: string;
  readonly workletName: string;
  readonly paramName: string;
  readonly closureVars: readonly string[];
}

const repoRequire = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const SRC_ROOT = path.join(REPO_ROOT, "src");
const IGNORED_AST_KEYS = new Set(["type", "loc", "start", "end"]);

function loadBabelTools(): {
  readonly babel: BabelCoreLike;
  readonly parser: BabelParserLike;
} {
  const babelModuleName = "@babel/core";
  const parserModuleName = "@babel/parser";
  return {
    babel: repoRequire(babelModuleName) as BabelCoreLike,
    parser: repoRequire(parserModuleName) as BabelParserLike,
  };
}

function collectSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) {
      files.push(fullPath);
    }
  }
  return files;
}

function isAstNode(value: unknown): value is AstNode {
  return typeof value === "object" && value !== null && typeof (value as AstNode).type === "string";
}

function getIdentifierName(node: unknown): string | null {
  if (!isAstNode(node) || node.type !== "Identifier") return null;
  return typeof node.name === "string" ? node.name : null;
}

function getClosureDeclarator(functionNode: AstNode): AstNode | null {
  const body = functionNode.body;
  if (!isAstNode(body) || !Array.isArray(body.body)) return null;
  const firstStmt = body.body[0];
  if (!isAstNode(firstStmt) || firstStmt.type !== "VariableDeclaration") return null;
  if (!Array.isArray(firstStmt.declarations)) return null;
  const decl = firstStmt.declarations[0];
  if (!isAstNode(decl) || !isAstNode(decl.init)) return null;
  const init = decl.init;
  if (init.type !== "MemberExpression") return null;
  if (getIdentifierName(init.property) !== "__closure") return null;
  return isAstNode(decl.id) ? decl.id : null;
}

function extractClosureVarNames(functionNode: AstNode): Set<string> {
  const vars = new Set<string>();
  const pattern = getClosureDeclarator(functionNode);
  if (pattern?.type !== "ArrayPattern" || !Array.isArray(pattern.elements)) {
    return vars;
  }
  for (const element of pattern.elements) {
    const name = getIdentifierName(element);
    if (name !== null) vars.add(name);
  }
  return vars;
}

function shouldSkipAstChild(node: AstNode, key: string): boolean {
  if (IGNORED_AST_KEYS.has(key)) return true;
  if (key === "property" && node.type === "MemberExpression" && node.computed === false) {
    return true;
  }
  return key === "key" && node.type === "ObjectProperty" && node.computed === false;
}

function collectReferencedIdentifiers(node: unknown, out: Set<string>): void {
  if (Array.isArray(node)) {
    for (const item of node) collectReferencedIdentifiers(item, out);
    return;
  }
  if (!isAstNode(node)) return;
  const identifierName = getIdentifierName(node);
  if (identifierName !== null) {
    out.add(identifierName);
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (shouldSkipAstChild(node, key)) continue;
    collectReferencedIdentifiers(value, out);
  }
}

function getNestedPatternChildren(paramNode: AstNode): readonly unknown[] {
  if (paramNode.type === "ObjectPattern" && Array.isArray(paramNode.properties)) {
    return paramNode.properties.map((prop) => (isAstNode(prop) ? prop.value : null));
  }
  if (paramNode.type === "ArrayPattern" && Array.isArray(paramNode.elements)) {
    return paramNode.elements;
  }
  return [];
}

function collectDefaultParamViolations(
  paramNode: unknown,
  closureVars: ReadonlySet<string>,
  file: string,
  workletName: string,
  violations: WorkletViolation[],
): void {
  if (!isAstNode(paramNode)) return;
  if (paramNode.type === "AssignmentPattern") {
    const refs = new Set<string>();
    collectReferencedIdentifiers(paramNode.right, refs);
    const conflicting = [...refs].filter((name) => closureVars.has(name));
    if (conflicting.length > 0) {
      const paramName = getIdentifierName(paramNode.left) ?? "<pattern>";
      violations.push({ file, workletName, paramName, closureVars: conflicting });
    }
    collectDefaultParamViolations(paramNode.left, closureVars, file, workletName, violations);
    return;
  }
  for (const child of getNestedPatternChildren(paramNode)) {
    collectDefaultParamViolations(child, closureVars, file, workletName, violations);
  }
}

function transformFileWithExpoPreset(babel: BabelCoreLike, absolutePath: string): string {
  const source = fs.readFileSync(absolutePath, "utf8");
  const result = babel.transformSync(source, {
    filename: absolutePath,
    presets: [
      [
        "babel-preset-expo",
        { jsxRuntime: "automatic", unstable_transformProfile: "hermes-stable" },
      ],
    ],
    babelrc: false,
    configFile: false,
    compact: false,
  });
  return result?.code ?? "";
}

function extractWorkletCodeStrings(transformedCode: string): string[] {
  const matches = transformedCode.matchAll(/code:\s*("(?:\\.|[^"\\])*")/g);
  const codes: string[] = [];
  for (const match of matches) {
    const literal = match[1];
    if (!literal) continue;
    const decoded = JSON.parse(literal) as unknown;
    if (typeof decoded === "string" && decoded.startsWith("(function ")) {
      codes.push(decoded);
    }
  }
  return codes;
}

function parseRootWorkletFunction(parser: BabelParserLike, workletCode: string): AstNode | null {
  const ast = parser.parse(workletCode, { sourceType: "script" });
  const program = isAstNode(ast.program) ? ast.program : null;
  const stmt = program && Array.isArray(program.body) ? program.body[0] : null;
  const expr = isAstNode(stmt) && isAstNode(stmt.expression) ? stmt.expression : null;
  if (expr?.type !== "FunctionExpression" || !Array.isArray(expr.params)) return null;
  return expr;
}

function scanFileForWorkletViolations(
  babel: BabelCoreLike,
  parser: BabelParserLike,
  file: string,
): WorkletViolation[] {
  const transformed = transformFileWithExpoPreset(babel, file);
  const relativeFile = path.relative(REPO_ROOT, file);
  const violations: WorkletViolation[] = [];

  for (const workletCode of extractWorkletCodeStrings(transformed)) {
    const fnNode = parseRootWorkletFunction(parser, workletCode);
    if (!fnNode || !Array.isArray(fnNode.params)) continue;
    const closureVars = extractClosureVarNames(fnNode);
    if (closureVars.size === 0) continue;
    const workletName = getIdentifierName(fnNode.id) ?? "<anon>";
    for (const param of fnNode.params) {
      collectDefaultParamViolations(param, closureVars, relativeFile, workletName, violations);
    }
  }
  return violations;
}

function compileIsolatedWorklet(
  transformedCode: string,
  fnPrefix: string,
  closure: readonly unknown[],
): (...args: unknown[]) => unknown {
  const code = extractWorkletCodeStrings(transformedCode).find((entry) =>
    entry.startsWith(`(function ${fnPrefix}`),
  );
  if (!code) {
    throw new Error(`Worklet ${fnPrefix} not found in compiled output`);
  }
  const context = vm.createContext({});
  const fn = vm.runInContext(code, context) as (...args: unknown[]) => unknown;
  return (...args: unknown[]) => fn.apply({ __closure: closure }, args);
}

describe("worklet default parameter closure safety", () => {
  it("src配下の全workletでデフォルト引数がthis.__closure変数を参照しない", () => {
    const { babel, parser } = loadBabelTools();
    const violations = collectSourceFiles(SRC_ROOT).flatMap((file) =>
      scanFileForWorkletViolations(babel, parser, file),
    );
    expect(violations).toEqual([]);
  }, 30_000);

  it("slotMotionのworkletをUI隔離VMで引数省略呼び出ししてもReferenceErrorにならない", () => {
    const { babel } = loadBabelTools();
    const compiled = transformFileWithExpoPreset(
      babel,
      path.join(SRC_ROOT, "domain/games/chinchiro/slotMotion.ts"),
    );

    const evaluateStopBounceOffset = compileIsolatedWorklet(compiled, "evaluateStopBounceOffset_", [
      STOP_BOUNCE_DURATION_MS,
      STOP_BOUNCE_AMPLITUDE_PX,
    ]);
    const evaluateLeverPullProgress = compileIsolatedWorklet(
      compiled,
      "evaluateLeverPullProgress_",
      [LEVER_PULL_DURATION_MS],
    );
    const projectDrumSlot = compileIsolatedWorklet(compiled, "projectDrumSlot_", [
      DRUM_FACE_STEP_RAD,
      DRUM_VISIBLE_MAX_THETA,
    ]);
    const resolveDrumVisibleSlots = compileIsolatedWorklet(compiled, "resolveDrumVisibleSlots_", [
      DRUM_FACE_STEP_RAD,
      DRUM_SLOT_OFFSETS,
      normalizeDieFace,
      projectDrumSlot,
    ]);
    const startPinzoroFreezeClock = compileIsolatedWorklet(compiled, "startPinzoroFreezeClock_", [
      PINZORO_FREEZE_DURATION_MS,
    ]);

    expect(evaluateStopBounceOffset(35)).toBeGreaterThan(0);
    expect(evaluateLeverPullProgress(100)).toBeGreaterThan(0);
    expect(projectDrumSlot(0, 1, 116)).not.toBeNull();
    const visibleSlots = resolveDrumVisibleSlots(1, 0, 116) as unknown[];
    expect(visibleSlots.length).toBeGreaterThanOrEqual(3);
    expect(startPinzoroFreezeClock(1)).toEqual({
      phase: "running",
      remainingMs: PINZORO_FREEZE_DURATION_MS,
      generation: 1,
    });
  });

  it("startScreenMotion・betMotion・skiaPrimitivesのworkletもUI隔離VMで引数省略呼び出しできる", () => {
    const { babel } = loadBabelTools();

    const initialStartState = createInitialStartScreenState(0);
    const startScreenCompiled = transformFileWithExpoPreset(
      babel,
      path.join(SRC_ROOT, "domain/startScreen/startScreenMotion.ts"),
    );
    const triggerHipEntry = compileIsolatedWorklet(startScreenCompiled, "triggerHipEntry_", [
      initialStartState.tapPoint,
    ]);
    const hipResult = triggerHipEntry(initialStartState, 120, false) as { readonly action: string };
    expect(hipResult.action).toBe("trigger_hip");

    const betCompiled = transformFileWithExpoPreset(
      babel,
      path.join(SRC_ROOT, "domain/chips/betMotion.ts"),
    );
    const clamp01 = compileIsolatedWorklet(betCompiled, "clamp01_", []);
    const lerp = compileIsolatedWorklet(betCompiled, "lerp_", []);
    const parabolaHop = compileIsolatedWorklet(betCompiled, "parabolaHop_", []);
    const projectChipOrientation = compileIsolatedWorklet(betCompiled, "projectChipOrientation_", [
      STAGE_TILT_RATIO,
    ]);
    const evaluateEdgeRollPose = compileIsolatedWorklet(betCompiled, "evaluateEdgeRollPose_", [
      clamp01,
      projectChipOrientation,
    ]);
    const evaluateChipBodyPose = compileIsolatedWorklet(betCompiled, "evaluateChipBodyPose_", [
      STAGE_TILT_RATIO,
      clamp01,
      evaluateEdgeRollPose,
      lerp,
      parabolaHop,
      projectChipOrientation,
    ]);

    expect(projectChipOrientation(0, 0)).toEqual({ roll: -0, orient: 0, pitch: STAGE_TILT_RATIO });
    const sampleBody: ChipBodySpec = {
      order: 0,
      ids: [0],
      faces: [{ angle: 0, light: 0.2 }],
      x: 0,
      y: 0,
      startX: 0,
      startY: 0,
      radius: 40,
      stackStep: 8,
      startSec: 0,
      durationSec: 0.25,
      hitSec: 0.25,
      height: 40,
      speed: 1,
      hop: 12,
      lean: 0.1,
      turn: 1,
      kick: 0.2,
      phase: 0,
      rigid: false,
      special: "",
      spinSpanSec: 0,
      rim: null,
    };
    const pose = evaluateChipBodyPose(sampleBody, 0.2, 540, 346) as { readonly alpha: number };
    expect(pose.alpha).toBeGreaterThan(0);

    const skiaCompiled = transformFileWithExpoPreset(
      babel,
      path.join(SRC_ROOT, "components/casino/skiaPrimitives.ts"),
    );
    const createMetalShader = compileIsolatedWorklet(skiaCompiled, "createMetalShader_", [
      SILVER_PALETTE,
      (_angle: number, stops: readonly string[]) => stops.length,
    ]);
    expect(createMetalShader(0)).toBe(28);
  });
});
