import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import * as cutinMotionData from "@/domain/games/chinchiro/cutinMotion.data";
import {
  CHANCE_CUTIN_KINDS,
  DANGER_BANNER_CUTIN_KINDS,
} from "@/domain/games/chinchiro/cutinMotion.data";

interface AstNode {
  readonly type: string;
  readonly [key: string]: unknown;
}

interface BabelTransformResult {
  readonly ast?: AstNode | null;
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
      readonly ast: boolean;
      readonly code: boolean;
      readonly compact?: boolean;
    },
  ): BabelTransformResult | null;
}

interface WorkletFactoryCall {
  readonly factoryName: string;
  readonly capturedArgs: readonly string[];
}

interface ForwardCaptureViolation {
  readonly file: string;
  readonly factoryName: string;
  readonly capturedName: string;
}

const repoRequire = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const SRC_ROOT = path.join(REPO_ROOT, "src");
const IGNORED_AST_KEYS = new Set(["type", "loc", "start", "end"]);
const EXCLUDED_SOURCE_PATTERN = /\.(test|spec)\.(ts|tsx)$|\.d\.ts$/;
const WORKLET_CANDIDATE_PATTERN =
  /["']worklet["']|react-native-reanimated|react-native-worklets|react-native-gesture-handler/;

function loadBabel(): BabelCoreLike {
  const modName = "@babel/core";
  return repoRequire(modName) as BabelCoreLike;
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

function getIdName(node: unknown): string | null {
  if (!isAstNode(node) || node.type !== "Identifier") return null;
  return typeof node.name === "string" ? node.name : null;
}

function collectObjectPatternNames(properties: readonly unknown[], out: Set<string>): void {
  for (const prop of properties) {
    if (!isAstNode(prop)) continue;
    collectDeclaredNamesFromPattern(prop.type === "RestElement" ? prop.argument : prop.value, out);
  }
}

function collectDeclaredNamesFromPattern(pattern: unknown, out: Set<string>): void {
  if (!isAstNode(pattern)) return;
  const direct = getIdName(pattern);
  if (direct !== null) {
    out.add(direct);
    return;
  }
  if (pattern.type === "ArrayPattern" && Array.isArray(pattern.elements)) {
    for (const el of pattern.elements) collectDeclaredNamesFromPattern(el, out);
    return;
  }
  if (pattern.type === "ObjectPattern" && Array.isArray(pattern.properties)) {
    collectObjectPatternNames(pattern.properties, out);
    return;
  }
  if (pattern.type === "AssignmentPattern") {
    collectDeclaredNamesFromPattern(pattern.left, out);
    return;
  }
  if (pattern.type === "RestElement") {
    collectDeclaredNamesFromPattern(pattern.argument, out);
  }
}

function collectStatementVarNames(stmt: AstNode): Set<string> {
  const names = new Set<string>();
  if (stmt.type === "ClassDeclaration") {
    const className = getIdName(stmt.id);
    if (className !== null) names.add(className);
    return names;
  }
  if (stmt.type !== "VariableDeclaration" || !Array.isArray(stmt.declarations)) {
    return names;
  }
  for (const decl of stmt.declarations) {
    if (isAstNode(decl)) collectDeclaredNamesFromPattern(decl.id, names);
  }
  return names;
}

function extractFactoryCall(node: AstNode): WorkletFactoryCall | null {
  if (node.type !== "CallExpression" || !isAstNode(node.callee)) return null;
  if (node.callee.type !== "FunctionExpression" || !Array.isArray(node.arguments)) return null;
  const factoryName = getIdName(node.callee.id);
  const firstArg = node.arguments[0];
  if (!factoryName?.endsWith("Factory") || !isAstNode(firstArg)) return null;
  if (firstArg.type !== "ArrayExpression" || !Array.isArray(firstArg.elements)) return null;
  const capturedArgs = firstArg.elements
    .map((el) => getIdName(el))
    .filter((name): name is string => name !== null && !/^_worklet_\d+_init_data$/.test(name));
  return { factoryName, capturedArgs };
}

function isNestedFunctionNode(node: AstNode): boolean {
  return (
    node.type === "FunctionDeclaration" ||
    node.type === "FunctionExpression" ||
    node.type === "ArrowFunctionExpression" ||
    node.type === "ObjectMethod" ||
    node.type === "ClassMethod" ||
    node.type === "ClassPrivateMethod"
  );
}

function findWorkletFactoryCalls(node: unknown, out: WorkletFactoryCall[]): void {
  if (Array.isArray(node)) {
    for (const item of node) findWorkletFactoryCalls(item, out);
    return;
  }
  if (!isAstNode(node)) return;
  const matched = extractFactoryCall(node);
  if (matched !== null) {
    out.push(matched);
    return;
  }
  if (isNestedFunctionNode(node)) return;
  for (const [key, value] of Object.entries(node)) {
    if (!IGNORED_AST_KEYS.has(key)) findWorkletFactoryCalls(value, out);
  }
}

function flattenStatementUnits(stmtNodes: readonly AstNode[]): AstNode[] {
  const units: AstNode[] = [];
  for (const stmt of stmtNodes) {
    if (stmt.type === "VariableDeclaration" && Array.isArray(stmt.declarations)) {
      for (const decl of stmt.declarations) {
        if (isAstNode(decl)) units.push(decl);
      }
      continue;
    }
    units.push(stmt);
  }
  return units;
}

function collectUnitDeclaredNames(unit: AstNode): Set<string> {
  if (unit.type === "VariableDeclarator") {
    const names = new Set<string>();
    collectDeclaredNamesFromPattern(unit.id, names);
    return names;
  }
  return collectStatementVarNames(unit);
}

function buildDeclarationOrderMap(units: readonly AstNode[]): Map<string, number> {
  const orderByName = new Map<string, number>();
  for (let order = 0; order < units.length; order += 1) {
    const unit = units[order];
    if (!unit) continue;
    for (const name of collectUnitDeclaredNames(unit)) {
      if (!orderByName.has(name)) orderByName.set(name, order);
    }
  }
  return orderByName;
}

function recordForwardCapturesForNode(
  node: AstNode,
  currentOrder: number,
  orderByName: ReadonlyMap<string, number>,
  relativeFile: string,
  violations: ForwardCaptureViolation[],
): void {
  const calls: WorkletFactoryCall[] = [];
  findWorkletFactoryCalls(node, calls);
  for (const call of calls) {
    for (const capturedName of call.capturedArgs) {
      const declOrder = orderByName.get(capturedName);
      if (declOrder !== undefined && declOrder >= currentOrder) {
        violations.push({
          file: relativeFile,
          factoryName: call.factoryName,
          capturedName,
        });
      }
    }
  }
}

function scanStatementsForForwardCaptures(
  statements: readonly unknown[],
  relativeFile: string,
  violations: ForwardCaptureViolation[],
): void {
  const units = flattenStatementUnits(statements.filter(isAstNode));
  const orderByName = buildDeclarationOrderMap(units);
  for (let order = 0; order < units.length; order += 1) {
    const unit = units[order];
    if (unit) {
      recordForwardCapturesForNode(unit, order, orderByName, relativeFile, violations);
    }
  }
}

function walkBlocksForForwardCaptures(
  node: unknown,
  relativeFile: string,
  violations: ForwardCaptureViolation[],
): void {
  if (Array.isArray(node)) {
    for (const item of node) walkBlocksForForwardCaptures(item, relativeFile, violations);
    return;
  }
  if (!isAstNode(node)) return;
  if ((node.type === "Program" || node.type === "BlockStatement") && Array.isArray(node.body)) {
    scanStatementsForForwardCaptures(node.body, relativeFile, violations);
  } else if (node.type === "SwitchCase" && Array.isArray(node.consequent)) {
    scanStatementsForForwardCaptures(node.consequent, relativeFile, violations);
  }
  for (const [key, value] of Object.entries(node)) {
    if (!IGNORED_AST_KEYS.has(key)) walkBlocksForForwardCaptures(value, relativeFile, violations);
  }
}

function evaluateTransformedModule(
  babel: BabelCoreLike,
  relativePath: string,
  mocks: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const fullPath = path.join(REPO_ROOT, relativePath);
  const source = fs.readFileSync(fullPath, "utf8");
  const result = babel.transformSync(source, {
    filename: fullPath,
    presets: [
      [
        "babel-preset-expo",
        { jsxRuntime: "automatic", unstable_transformProfile: "hermes-stable" },
      ],
    ],
    babelrc: false,
    configFile: false,
    ast: false,
    code: true,
    compact: false,
  });
  if (!result?.code) {
    throw new Error(`Failed to transform ${relativePath}`);
  }
  const exportsObj: Record<string, unknown> = {};
  const moduleObj = { exports: exportsObj };
  const sandbox = {
    exports: exportsObj,
    module: moduleObj,
    global: globalThis,
    require: (specifier: string) => {
      for (const [pattern, mockExport] of Object.entries(mocks)) {
        if (specifier.includes(pattern)) return mockExport;
      }
      return repoRequire(specifier);
    },
  };
  vm.runInNewContext(result.code, sandbox);
  return moduleObj.exports;
}

function assertChanceFramesValid(
  evaluateChanceSlashFrame: (
    kind: string,
    elapsedMs: number,
    durationMs: number,
    reducedMotion: boolean,
    placement?: { angleDeg: number; offsetYNorm: number; enterFrom: "left" | "right" } | null,
  ) => { readonly bandAlpha: number; readonly textAlpha: number },
): void {
  const sampleTimes = [0, 40, 75, 120, 480, 1120];
  const sampleDurations = [1120, Number.MAX_SAFE_INTEGER];
  const placement = { angleDeg: -10, offsetYNorm: 0.12, enterFrom: "right" as const };
  for (const kind of CHANCE_CUTIN_KINDS) {
    for (const reducedMotion of [false, true]) {
      for (const durationMs of sampleDurations) {
        for (const elapsedMs of sampleTimes) {
          const frame = evaluateChanceSlashFrame(
            kind,
            elapsedMs,
            durationMs,
            reducedMotion,
            placement,
          );
          expect(Number.isFinite(frame.bandAlpha)).toBe(true);
          expect(Number.isFinite(frame.textAlpha)).toBe(true);
        }
      }
    }
  }
}

function assertDangerFramesValid(
  evaluateDangerNoiseFrame: (
    kind: string,
    elapsedMs: number,
    durationMs: number,
    reducedMotion: boolean,
  ) => { readonly bandAlpha: number; readonly blackoutAlpha: number; readonly textAlpha: number },
): void {
  const sampleTimes = [0, 40, 75, 120, 480, 1120];
  const sampleDurations = [1120, Number.MAX_SAFE_INTEGER];
  for (const kind of DANGER_BANNER_CUTIN_KINDS) {
    for (const reducedMotion of [false, true]) {
      for (const durationMs of sampleDurations) {
        for (const elapsedMs of sampleTimes) {
          const frame = evaluateDangerNoiseFrame(kind, elapsedMs, durationMs, reducedMotion);
          expect(Number.isFinite(frame.bandAlpha)).toBe(true);
          expect(Number.isFinite(frame.blackoutAlpha)).toBe(true);
          expect(Number.isFinite(frame.textAlpha)).toBe(true);
        }
      }
    }
  }
}

describe("worklet hoisting and production transform safety", () => {
  it("src配下の全workletファクトリIIFEが同一スコープの後方宣言変数をキャプチャしない", () => {
    const babel = loadBabel();
    const violations: ForwardCaptureViolation[] = [];
    let scannedFiles = 0;

    for (const file of collectSourceFiles(SRC_ROOT)) {
      const source = fs.readFileSync(file, "utf8");
      if (!WORKLET_CANDIDATE_PATTERN.test(source)) continue;
      scannedFiles += 1;
      const result = babel.transformSync(source, {
        filename: file,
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
      if (result?.ast) {
        walkBlocksForForwardCaptures(result.ast, path.relative(REPO_ROOT, file), violations);
      }
    }

    expect(scannedFiles).toBeGreaterThan(15);
    expect(violations).toEqual([]);

    const synthetic = babel.transformSync(
      'function first(){ "worklet"; return second(); }\nfunction second(){ "worklet"; return 1; }',
      {
        filename: import.meta.filename,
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
      },
    );
    const detected: ForwardCaptureViolation[] = [];
    if (synthetic?.ast) {
      walkBlocksForForwardCaptures(synthetic.ast, "__synthetic__.ts", detected);
    }
    expect(detected).toEqual([
      expect.objectContaining({ file: "__synthetic__.ts", capturedName: "second" }),
    ]);
  }, 30_000);

  it("本番Babel変換後のcutinMotionとdangerCutinMotionが全バナー種別・通常/視差低減の両方で例外なく評価できる", () => {
    const babel = loadBabel();
    const chanceMod = evaluateTransformedModule(
      babel,
      "src/domain/games/chinchiro/cutinMotion.ts",
      {
        "cutinMotion.data": cutinMotionData,
      },
    );
    const dangerMod = evaluateTransformedModule(
      babel,
      "src/domain/games/chinchiro/dangerCutinMotion.ts",
      {
        "cutinMotion.data": cutinMotionData,
      },
    );

    assertChanceFramesValid(
      chanceMod.evaluateChanceSlashFrame as Parameters<typeof assertChanceFramesValid>[0],
    );
    const evaluateDangerNoiseFrame = dangerMod.evaluateDangerNoiseFrame as Parameters<
      typeof assertDangerFramesValid
    >[0];
    assertDangerFramesValid(evaluateDangerNoiseFrame);

    const blackAfterBlackout = evaluateDangerNoiseFrame("black", 240, 1180, false);
    expect(blackAfterBlackout.blackoutAlpha).toBe(0);
    expect(blackAfterBlackout.bandAlpha).toBeGreaterThan(0);
    expect(blackAfterBlackout.textAlpha).toBeGreaterThan(0);
  }, 30_000);
});
