import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { SILVER_PALETTE } from "@/components/casino/palette.data";
import { createBetShow } from "@/domain/chips/betMotion";
import { STAGE_TILT_RATIO } from "@/domain/chips/betMotion.data";
import { evaluateShutterOffset } from "@/domain/games/chinchiro/cutinMotion";
import {
  DEFAULT_SLOT_FRAME_DELTA_MS,
  MAX_SLOT_FRAME_DELTA_MS,
  normalizeDieFace,
  SLOT_AMBIENT_WRAP_SEC,
} from "@/domain/games/chinchiro/reelClock";
import {
  DRUM_DIE_DROP_SHADOW_OFFSET_Y_PX,
  DRUM_DIE_SIZE_WIDTH_RATIO,
  DRUM_FACE_STEP_RAD,
  DRUM_RADIUS_HEIGHT_RATIO,
  DRUM_SLOT_OFFSETS,
  DRUM_VISIBLE_MAX_THETA,
  LEVER_PULL_DURATION_MS,
  SLOT_LAYOUT,
  STOP_BOUNCE_AMPLITUDE_PX,
  STOP_BOUNCE_DURATION_MS,
} from "@/domain/games/chinchiro/slotMotion.data";
import { createInitialStartScreenState } from "@/domain/startScreen/startScreenMotion";

interface AstNode {
  readonly type: string;
  readonly [key: string]: unknown;
}

interface BabelTransformResult {
  readonly ast?: AstNode | null;
}

interface BabelCoreLike {
  transformSync(
    code: string,
    options: {
      readonly filename: string;
      readonly presets: readonly unknown[];
      readonly babelrc: boolean;
      readonly configFile: boolean;
      readonly ast: boolean;
      readonly code: boolean;
    },
  ): BabelTransformResult | null;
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

interface FileScanSummary {
  readonly scannedWorklets: number;
  readonly closureWorklets: number;
  readonly violations: readonly WorkletViolation[];
}

const repoRequire = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const SRC_ROOT = path.join(REPO_ROOT, "src");
const IGNORED_AST_KEYS = new Set(["type", "loc", "start", "end"]);
const EXCLUDED_SOURCE_PATTERN = /\.(test|spec)\.(ts|tsx)$|\.d\.ts$/;
const WORKLET_CANDIDATE_PATTERN =
  /["']worklet["']|react-native-reanimated|react-native-worklets|react-native-gesture-handler/;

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
    } else if (/\.(ts|tsx)$/.test(entry.name) && !EXCLUDED_SOURCE_PATTERN.test(entry.name)) {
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

function getStringLiteralValue(node: unknown): string | null {
  if (!isAstNode(node) || node.type !== "StringLiteral") return null;
  return typeof node.value === "string" ? node.value : null;
}

function isClosureInitExpression(node: unknown): boolean {
  if (!isAstNode(node) || node.type !== "MemberExpression") return false;
  return getIdentifierName(node.property) === "__closure";
}

function findClosurePattern(functionNode: AstNode): AstNode | null {
  const body = functionNode.body;
  if (!isAstNode(body) || !Array.isArray(body.body)) return null;
  for (const stmt of body.body) {
    if (!isAstNode(stmt) || stmt.type !== "VariableDeclaration") continue;
    if (!Array.isArray(stmt.declarations)) continue;
    for (const decl of stmt.declarations) {
      if (isAstNode(decl) && isClosureInitExpression(decl.init) && isAstNode(decl.id)) {
        return decl.id;
      }
    }
  }
  return null;
}

function extractClosureVarOrder(functionNode: AstNode): string[] {
  const pattern = findClosurePattern(functionNode);
  if (!pattern) return [];
  if (pattern.type === "ArrayPattern" && Array.isArray(pattern.elements)) {
    return pattern.elements
      .map((element) => getIdentifierName(element))
      .filter((name): name is string => name !== null);
  }
  if (pattern.type === "ObjectPattern" && Array.isArray(pattern.properties)) {
    return pattern.properties
      .map((prop) => (isAstNode(prop) ? getIdentifierName(prop.value) : null))
      .filter((name): name is string => name !== null);
  }
  return [];
}

function shouldSkipAstChild(node: AstNode, key: string): boolean {
  if (IGNORED_AST_KEYS.has(key)) return true;
  if (key === "property" && node.type === "MemberExpression" && node.computed === false) {
    return true;
  }
  return (
    key === "key" &&
    (node.type === "ObjectProperty" ||
      node.type === "ObjectMethod" ||
      node.type === "ClassMethod") &&
    node.computed === false
  );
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

function recordConflictingRefs(
  exprNode: unknown,
  closureVars: ReadonlySet<string>,
  file: string,
  workletName: string,
  paramName: string,
  violations: WorkletViolation[],
): void {
  const refs = new Set<string>();
  collectReferencedIdentifiers(exprNode, refs);
  const conflicting = [...refs].filter((name) => closureVars.has(name));
  if (conflicting.length > 0) {
    violations.push({ file, workletName, paramName, closureVars: conflicting });
  }
}

function inspectObjectPatternParam(
  paramNode: AstNode,
  closureVars: ReadonlySet<string>,
  file: string,
  workletName: string,
  violations: WorkletViolation[],
): void {
  if (!Array.isArray(paramNode.properties)) return;
  for (const prop of paramNode.properties) {
    if (!isAstNode(prop)) continue;
    if (prop.type === "ObjectProperty" && prop.computed === true) {
      recordConflictingRefs(prop.key, closureVars, file, workletName, "<computed-key>", violations);
    }
    const target = prop.type === "RestElement" ? prop.argument : prop.value;
    collectParamScopeViolations(target, closureVars, file, workletName, violations);
  }
}

function collectParamScopeViolations(
  paramNode: unknown,
  closureVars: ReadonlySet<string>,
  file: string,
  workletName: string,
  violations: WorkletViolation[],
): void {
  if (!isAstNode(paramNode)) return;
  if (paramNode.type === "AssignmentPattern") {
    const paramName = getIdentifierName(paramNode.left) ?? "<pattern>";
    recordConflictingRefs(paramNode.right, closureVars, file, workletName, paramName, violations);
    collectParamScopeViolations(paramNode.left, closureVars, file, workletName, violations);
    return;
  }
  if (paramNode.type === "RestElement") {
    collectParamScopeViolations(paramNode.argument, closureVars, file, workletName, violations);
    return;
  }
  if (paramNode.type === "ObjectPattern") {
    inspectObjectPatternParam(paramNode, closureVars, file, workletName, violations);
    return;
  }
  if (paramNode.type === "ArrayPattern" && Array.isArray(paramNode.elements)) {
    for (const element of paramNode.elements) {
      collectParamScopeViolations(element, closureVars, file, workletName, violations);
    }
  }
}

function readWorkletInitCodeFromDeclarator(node: AstNode): string | null {
  const varName = getIdentifierName(node.id);
  if (!varName || !/^_worklet_\d+_init_data$/.test(varName)) return null;
  if (!isAstNode(node.init) || node.init.type !== "ObjectExpression") return null;
  if (!Array.isArray(node.init.properties)) return null;
  for (const prop of node.init.properties) {
    if (!isAstNode(prop) || prop.type !== "ObjectProperty") continue;
    if (getIdentifierName(prop.key) === "code" || getStringLiteralValue(prop.key) === "code") {
      return getStringLiteralValue(prop.value);
    }
  }
  return null;
}

function collectWorkletCodeStringsFromAst(node: unknown, out: string[]): void {
  if (Array.isArray(node)) {
    for (const item of node) collectWorkletCodeStringsFromAst(item, out);
    return;
  }
  if (!isAstNode(node)) return;
  if (node.type === "VariableDeclarator") {
    const code = readWorkletInitCodeFromDeclarator(node);
    if (code !== null) {
      out.push(code);
      return;
    }
  }
  for (const [key, value] of Object.entries(node)) {
    if (IGNORED_AST_KEYS.has(key)) continue;
    collectWorkletCodeStringsFromAst(value, out);
  }
}

function extractWorkletCodeStrings(babel: BabelCoreLike, absolutePath: string): string[] {
  const source = fs.readFileSync(absolutePath, "utf8");
  if (!WORKLET_CANDIDATE_PATTERN.test(source)) return [];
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
    ast: true,
    code: false,
  });
  const codes: string[] = [];
  if (result?.ast) {
    collectWorkletCodeStringsFromAst(result.ast, codes);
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
): FileScanSummary {
  const workletCodes = extractWorkletCodeStrings(babel, file);
  const relativeFile = path.relative(REPO_ROOT, file);
  const violations: WorkletViolation[] = [];
  let scannedWorklets = 0;
  let closureWorklets = 0;

  for (const workletCode of workletCodes) {
    const fnNode = parseRootWorkletFunction(parser, workletCode);
    if (!fnNode || !Array.isArray(fnNode.params)) continue;
    scannedWorklets += 1;
    const closureVarOrder = extractClosureVarOrder(fnNode);
    if (closureVarOrder.length === 0) continue;
    closureWorklets += 1;
    const closureVars = new Set(closureVarOrder);
    const workletName = getIdentifierName(fnNode.id) ?? "<anon>";
    for (const param of fnNode.params) {
      collectParamScopeViolations(param, closureVars, relativeFile, workletName, violations);
    }
  }
  return { scannedWorklets, closureWorklets, violations };
}

function compileIsolatedWorkletByName(
  parser: BabelParserLike,
  workletCodes: readonly string[],
  functionName: string,
  closureByName: Readonly<Record<string, unknown>>,
): (...args: unknown[]) => unknown {
  const exactPattern = new RegExp(`^${functionName}_[^_]+$`);
  for (const code of workletCodes) {
    const fnNode = parseRootWorkletFunction(parser, code);
    const idName = fnNode ? getIdentifierName(fnNode.id) : null;
    if (!fnNode || !idName || !exactPattern.test(idName)) continue;

    const closureVarOrder = extractClosureVarOrder(fnNode);
    const closureValues = closureVarOrder.map((varName) => {
      if (!(varName in closureByName)) {
        throw new Error(`Missing closure binding "${varName}" for ${idName}`);
      }
      return closureByName[varName];
    });
    const context = vm.createContext({});
    const fn = vm.runInContext(code, context) as (...args: unknown[]) => unknown;
    return (...args: unknown[]) => fn.apply({ __closure: closureValues }, args);
  }
  throw new Error(`Worklet "${functionName}" not found in compiled AST`);
}

describe("worklet default parameter closure safety", () => {
  it("src配下の全workletでデフォルト引数がthis.__closure変数を参照しない", () => {
    const { babel, parser } = loadBabelTools();
    let totalScanned = 0;
    let totalWithClosure = 0;
    const violations: WorkletViolation[] = [];

    for (const file of collectSourceFiles(SRC_ROOT)) {
      const summary = scanFileForWorkletViolations(babel, parser, file);
      totalScanned += summary.scannedWorklets;
      totalWithClosure += summary.closureWorklets;
      violations.push(...summary.violations);
    }

    expect(totalScanned).toBeGreaterThan(50);
    expect(totalWithClosure).toBeGreaterThan(50);
    expect(violations).toEqual([]);
  }, 30_000);

  it("slotMotionのworkletをUI隔離VMで引数省略呼び出ししてもReferenceErrorにならない", () => {
    const { babel, parser } = loadBabelTools();
    const codes = extractWorkletCodeStrings(
      babel,
      path.join(SRC_ROOT, "domain/games/chinchiro/slotMotion.ts"),
    );
    const bind = (name: string, closure: Readonly<Record<string, unknown>>) =>
      compileIsolatedWorkletByName(parser, codes, name, closure);

    const evaluateStopBounceOffset = bind("evaluateStopBounceOffset", {
      STOP_BOUNCE_DURATION_MS,
      STOP_BOUNCE_AMPLITUDE_PX,
    });
    const evaluateLeverPullProgress = bind("evaluateLeverPullProgress", { LEVER_PULL_DURATION_MS });
    const resolveDrumReelGeometry = bind("resolveDrumReelGeometry", {
      DRUM_RADIUS_HEIGHT_RATIO,
      DRUM_DIE_SIZE_WIDTH_RATIO,
      DRUM_FACE_STEP_RAD,
      DRUM_DIE_DROP_SHADOW_OFFSET_Y_PX,
    });
    const projectDrumSlot = bind("projectDrumSlot", { DRUM_FACE_STEP_RAD, DRUM_VISIBLE_MAX_THETA });
    const resolveDrumVisibleSlots = bind("resolveDrumVisibleSlots", {
      DRUM_FACE_STEP_RAD,
      DRUM_SLOT_OFFSETS,
      normalizeDieFace,
      projectDrumSlot,
    });

    const geometry = resolveDrumReelGeometry(SLOT_LAYOUT.reels[0]) as {
      readonly radiusPx: number;
      readonly dieSizePx: number;
    };
    expect(geometry.radiusPx).toBeGreaterThan(0);
    expect(geometry.dieSizePx).toBeGreaterThan(0);
    expect(evaluateStopBounceOffset(35)).toBeGreaterThan(0);
    expect(evaluateLeverPullProgress(100)).toBeGreaterThan(0);
    expect(projectDrumSlot(0, 1, geometry.radiusPx)).not.toBeNull();
    expect(
      (resolveDrumVisibleSlots(1, 0, geometry.radiusPx) as unknown[]).length,
    ).toBeGreaterThanOrEqual(3);
  });

  it("startScreenMotion・betMotion・skiaPrimitivesのworkletもUI隔離VMで引数省略呼び出しできる", () => {
    const { babel, parser } = loadBabelTools();
    const bindFrom = (
      relPath: string,
      name: string,
      closure: Readonly<Record<string, unknown>>,
    ) => {
      const codes = extractWorkletCodeStrings(babel, path.join(SRC_ROOT, relPath));
      return compileIsolatedWorkletByName(parser, codes, name, closure);
    };

    const initialStartState = createInitialStartScreenState(0);
    const triggerHipEntry = bindFrom("domain/startScreen/startScreenMotion.ts", "triggerHipEntry", {
      DEFAULT_TAP_POINT: initialStartState.tapPoint,
    });
    const hipResult = triggerHipEntry(initialStartState, 120, false) as { readonly action: string };
    expect(hipResult.action).toBe("trigger_hip");

    const betCodes = extractWorkletCodeStrings(
      babel,
      path.join(SRC_ROOT, "domain/chips/betMotion.ts"),
    );
    const bindBet = (name: string, closure: Readonly<Record<string, unknown>>) =>
      compileIsolatedWorkletByName(parser, betCodes, name, closure);
    const clamp01 = bindBet("clamp01", {});
    const lerp = bindBet("lerp", {});
    const parabolaHop = bindBet("parabolaHop", {});
    const projectChipOrientation = bindBet("projectChipOrientation", { STAGE_TILT_RATIO });
    const evaluateEdgeRollPose = bindBet("evaluateEdgeRollPose", {
      clamp01,
      projectChipOrientation,
    });
    const evaluateChipBodyPose = bindBet("evaluateChipBodyPose", {
      STAGE_TILT_RATIO,
      clamp01,
      evaluateEdgeRollPose,
      lerp,
      parabolaHop,
      projectChipOrientation,
    });

    const orientation = projectChipOrientation(0, 0) as {
      readonly roll: number;
      readonly orient: number;
      readonly pitch: number;
    };
    expect(orientation.roll).toBeCloseTo(0);
    expect(orientation.orient).toBeCloseTo(0);
    expect(orientation.pitch).toBeCloseTo(STAGE_TILT_RATIO);

    const sampleBody = createBetShow(100, "stack", () => 0.5).bodies[0];
    expect(sampleBody).toBeDefined();
    if (sampleBody) {
      const pose = evaluateChipBodyPose(sampleBody, sampleBody.startSec + 0.1, 540, 346) as {
        readonly alpha: number;
      };
      expect(pose.alpha).toBeGreaterThan(0);
    }

    const createMetalShader = bindFrom("components/casino/skiaPrimitives.ts", "createMetalShader", {
      SILVER_PALETTE,
      createConicShader: (_angle: number, stops: readonly string[]) => stops,
    });
    const stops = createMetalShader(0) as readonly string[];
    expect(stops.length).toBeGreaterThan(0);
    expect(stops).toContain(SILVER_PALETTE[0]);
  });

  it("cutinBannerStackModelとreelClockのworkletがUI隔離VMで例外なく有限値を返す", () => {
    const { babel, parser } = loadBabelTools();

    const bannerCodes = extractWorkletCodeStrings(
      babel,
      path.join(SRC_ROOT, "features/games/chinchiro/renderers/slot/cutinBannerStackModel.ts"),
    );
    const evaluateOcclusion = compileIsolatedWorkletByName(
      parser,
      bannerCodes,
      "evaluateBannerTextOcclusionOpacity",
      { evaluateShutterOffset },
    );

    const blackOpacity = evaluateOcclusion(
      620,
      { startAtMs: 540, kind: "black", targetYNorm: 0.5 },
      false,
    ) as number;
    const grayOpacity = evaluateOcclusion(
      760,
      { startAtMs: 540, kind: "gray", targetYNorm: 0.5 },
      false,
    ) as number;
    const supersededOpacity = evaluateOcclusion(
      700,
      { startAtMs: 540, kind: "superseded", targetYNorm: 0.5 },
      false,
    ) as number;
    const reducedBlackOpacity = evaluateOcclusion(
      0,
      { startAtMs: 540, kind: "black", targetYNorm: 0.5 },
      true,
    ) as number;

    expect(Number.isFinite(blackOpacity)).toBe(true);
    expect(blackOpacity).toBeGreaterThanOrEqual(0);
    expect(blackOpacity).toBeLessThanOrEqual(1);
    expect(grayOpacity).toBeCloseTo(0.35);
    expect(supersededOpacity).toBe(0);
    expect(reducedBlackOpacity).toBe(0);
    expect(evaluateOcclusion(0, null, false)).toBe(1);

    const reelCodes = extractWorkletCodeStrings(
      babel,
      path.join(SRC_ROOT, "domain/games/chinchiro/reelClock.ts"),
    );
    const resolveSafeDelta = compileIsolatedWorkletByName(
      parser,
      reelCodes,
      "resolveSafeFrameDeltaMs",
      { DEFAULT_SLOT_FRAME_DELTA_MS, MAX_SLOT_FRAME_DELTA_MS },
    );
    const advanceClock = compileIsolatedWorkletByName(parser, reelCodes, "advanceSlotFrameClock", {
      MAX_SLOT_FRAME_DELTA_MS,
      SLOT_AMBIENT_WRAP_SEC,
      resolveSafeFrameDeltaMs: resolveSafeDelta,
    });

    expect(resolveSafeDelta(Number.NaN, MAX_SLOT_FRAME_DELTA_MS)).toBe(DEFAULT_SLOT_FRAME_DELTA_MS);
    expect(resolveSafeDelta(120, MAX_SLOT_FRAME_DELTA_MS)).toBe(MAX_SLOT_FRAME_DELTA_MS);

    const stepped = advanceClock(1000, SLOT_AMBIENT_WRAP_SEC - 0.01, 50, false) as {
      readonly clockMs: number;
      readonly ambientSec: number;
    };
    expect(stepped.clockMs).toBe(1050);
    expect(stepped.ambientSec).toBeGreaterThanOrEqual(0);
    expect(stepped.ambientSec).toBeLessThan(SLOT_AMBIENT_WRAP_SEC);

    const recovered = advanceClock(Number.NaN, Number.POSITIVE_INFINITY, Number.NaN, false) as {
      readonly clockMs: number;
      readonly ambientSec: number;
    };
    expect(Number.isFinite(recovered.clockMs)).toBe(true);
    expect(Number.isFinite(recovered.ambientSec)).toBe(true);
  });
});
