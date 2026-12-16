import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface AstNode {
  readonly type: string;
  readonly [key: string]: unknown;
}

interface BabelParserLike {
  parse(
    code: string,
    options: { readonly sourceType: "module"; readonly plugins: readonly string[] },
  ): AstNode;
}

const repoRequire = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const IGNORED_AST_KEYS = new Set(["type", "loc", "start", "end"]);
const LOOP_NODE_TYPES = new Set([
  "ForStatement",
  "ForOfStatement",
  "ForInStatement",
  "WhileStatement",
  "DoWhileStatement",
]);
const FUNCTION_NODE_TYPES = new Set([
  "ArrowFunctionExpression",
  "FunctionExpression",
  "FunctionDeclaration",
]);
const ITERATOR_METHODS = new Set(["map", "flatMap", "forEach", "reduce", "reduceRight", "from"]);

function parseModuleAst(source: string): AstNode {
  const parserName = "@babel/parser";
  const parser = repoRequire(parserName) as BabelParserLike;
  return parser.parse(source, { sourceType: "module", plugins: ["typescript", "jsx"] });
}

function isAstNode(value: unknown): value is AstNode {
  return typeof value === "object" && value !== null && typeof (value as AstNode).type === "string";
}

function readIdent(node: unknown): string | null {
  return isAstNode(node) && node.type === "Identifier" && typeof node.name === "string"
    ? node.name
    : null;
}

function readStringLiteral(node: unknown): string | null {
  return isAstNode(node) && node.type === "StringLiteral" && typeof node.value === "string"
    ? node.value
    : null;
}

function readPropertyName(node: AstNode): string | null {
  return node.computed === true ? readStringLiteral(node.property) : readIdent(node.property);
}

function walkAst(node: unknown, onNode: (node: AstNode) => boolean | undefined): void {
  if (Array.isArray(node)) {
    for (const item of node) walkAst(item, onNode);
    return;
  }
  if (!isAstNode(node)) return;
  if (onNode(node) === false) return;
  for (const [key, value] of Object.entries(node)) {
    if (!IGNORED_AST_KEYS.has(key)) walkAst(value, onNode);
  }
}

function readJsxTag(
  node: AstNode,
): { readonly base: string; readonly member: string | null } | null {
  if (node.type !== "JSXOpeningElement" || !isAstNode(node.name)) return null;
  if (node.name.type === "JSXIdentifier" && typeof node.name.name === "string") {
    return { base: node.name.name, member: null };
  }
  if (node.name.type === "JSXMemberExpression") {
    const obj =
      isAstNode(node.name.object) && node.name.object.type === "JSXIdentifier"
        ? (node.name.object.name as string)
        : null;
    const prop =
      isAstNode(node.name.property) && node.name.property.type === "JSXIdentifier"
        ? (node.name.property.name as string)
        : null;
    if (obj && prop) return { base: obj, member: prop };
  }
  return null;
}

function recordImportSpecifier(
  spec: unknown,
  targetExports: ReadonlySet<string>,
  localNames: Set<string>,
  namespaces: Set<string>,
): void {
  if (!isAstNode(spec)) return;
  const local = readIdent(spec.local);
  if (!local) return;
  if (spec.type === "ImportNamespaceSpecifier") namespaces.add(local);
  if (spec.type === "ImportSpecifier" && targetExports.has(readIdent(spec.imported) ?? "")) {
    localNames.add(local);
  }
}

function collectModuleImports(
  ast: AstNode,
  moduleName: string | null,
  targetExports: ReadonlySet<string>,
): { readonly localNames: Set<string>; readonly namespaces: Set<string> } {
  const localNames = new Set<string>();
  const namespaces = new Set<string>();
  walkAst(ast, (node) => {
    if (node.type !== "ImportDeclaration") return;
    if (moduleName !== null && readStringLiteral(node.source) !== moduleName) return;
    if (!Array.isArray(node.specifiers)) return;
    for (const spec of node.specifiers) {
      recordImportSpecifier(spec, targetExports, localNames, namespaces);
    }
    return undefined;
  });
  return { localNames, namespaces };
}

function isRequireOfModule(node: unknown, moduleName: string): boolean {
  if (!isAstNode(node) || node.type !== "CallExpression") return false;
  if (readIdent(node.callee) !== "require" || !Array.isArray(node.arguments)) return false;
  return readStringLiteral(node.arguments[0]) === moduleName;
}

function collectPatternTargetBinding(
  pattern: AstNode,
  targetProp: string,
  outLocalNames: Set<string>,
): boolean {
  if (pattern.type !== "ObjectPattern" || !Array.isArray(pattern.properties)) return false;
  let matched = false;
  for (const prop of pattern.properties) {
    if (!isAstNode(prop)) continue;
    const keyName = prop.computed === true ? readStringLiteral(prop.key) : readIdent(prop.key);
    if (keyName !== targetProp) continue;
    matched = true;
    const bound = readIdent(prop.value);
    if (bound) outLocalNames.add(bound);
  }
  return matched;
}

function isMemberAccessOfTarget(
  node: unknown,
  namespaces: ReadonlySet<string>,
  moduleName: string,
  targetProp: string,
): boolean {
  if (!isAstNode(node) || node.type !== "MemberExpression") return false;
  if (readPropertyName(node) !== targetProp) return false;
  const objName = readIdent(node.object);
  return (
    (objName !== null && namespaces.has(objName)) || isRequireOfModule(node.object, moduleName)
  );
}

interface AliasScanConfig {
  readonly moduleName: string;
  readonly targetProp: string;
  readonly localNames: Set<string>;
  readonly namespaces: Set<string>;
  readonly violations?: string[];
}

function inspectDeclaratorForAlias(node: AstNode, cfg: AliasScanConfig): void {
  if (node.type !== "VariableDeclarator" || !isAstNode(node.init)) return;
  const direct = readIdent(node.id);
  if (isRequireOfModule(node.init, cfg.moduleName)) {
    if (direct) cfg.namespaces.add(direct);
    else if (
      isAstNode(node.id) &&
      collectPatternTargetBinding(node.id, cfg.targetProp, cfg.localNames)
    ) {
      cfg.violations?.push(`require(${cfg.moduleName}).${cfg.targetProp}`);
    }
    return;
  }
  if (direct && isMemberAccessOfTarget(node.init, cfg.namespaces, cfg.moduleName, cfg.targetProp)) {
    cfg.localNames.add(direct);
    cfg.violations?.push(`${cfg.moduleName}.${cfg.targetProp}`);
    return;
  }
  const initIdent = readIdent(node.init);
  if (
    initIdent &&
    cfg.namespaces.has(initIdent) &&
    isAstNode(node.id) &&
    collectPatternTargetBinding(node.id, cfg.targetProp, cfg.localNames)
  ) {
    cfg.violations?.push(`destructured ${initIdent}.${cfg.targetProp}`);
  }
}

function collectAliasedNamespaceRefs(ast: AstNode, cfg: AliasScanConfig): void {
  walkAst(ast, (node) => {
    inspectDeclaratorForAlias(node, cfg);
    return undefined;
  });
}

function findNativeModalUsages(source: string): string[] {
  const ast = parseModuleAst(source);
  const { localNames, namespaces } = collectModuleImports(ast, "react-native", new Set(["Modal"]));
  const violations: string[] = [];
  if (localNames.size > 0) violations.push("import Modal from react-native");
  collectAliasedNamespaceRefs(ast, {
    moduleName: "react-native",
    targetProp: "Modal",
    localNames,
    namespaces,
    violations,
  });

  walkAst(ast, (node) => {
    if (isMemberAccessOfTarget(node, namespaces, "react-native", "Modal")) {
      violations.push("RN.Modal");
    }
    const tag = readJsxTag(node);
    if (!tag) return;
    if (tag.member === null && (tag.base === "Modal" || localNames.has(tag.base))) {
      violations.push(`<${tag.base}>`);
    }
    if (tag.member === "Modal" && namespaces.has(tag.base)) {
      violations.push(`<${tag.base}.Modal>`);
    }
    return undefined;
  });
  return violations;
}

function isForbiddenCanvasTag(
  tag: { readonly base: string; readonly member: string | null },
  canvasLocals: ReadonlySet<string>,
  skiaNamespaces: ReadonlySet<string>,
  extraTags: ReadonlySet<string>,
): boolean {
  if (tag.member === null) {
    return tag.base === "Canvas" || canvasLocals.has(tag.base) || extraTags.has(tag.base);
  }
  return tag.member === "Canvas" && skiaNamespaces.has(tag.base);
}

function isIteratorCall(node: AstNode): boolean {
  if (node.type !== "CallExpression" || !isAstNode(node.callee)) return false;
  if (node.callee.type !== "MemberExpression" || node.callee.computed !== false) return false;
  return ITERATOR_METHODS.has(readIdent(node.callee.property) ?? "");
}

interface CanvasScanContext {
  readonly localNames: ReadonlySet<string>;
  readonly namespaces: ReadonlySet<string>;
  readonly extraForbiddenInLoop: ReadonlySet<string>;
  readonly emptySet: ReadonlySet<string>;
  totalCanvas: number;
  readonly loopCanvasHits: string[];
}

function recordCanvasTag(node: AstNode, inLoop: boolean, ctx: CanvasScanContext): void {
  const tag = readJsxTag(node);
  if (!tag) return;
  if (isForbiddenCanvasTag(tag, ctx.localNames, ctx.namespaces, ctx.emptySet)) {
    ctx.totalCanvas += 1;
  }
  if (
    inLoop &&
    isForbiddenCanvasTag(tag, ctx.localNames, ctx.namespaces, ctx.extraForbiddenInLoop)
  ) {
    ctx.loopCanvasHits.push(tag.member ? `${tag.base}.${tag.member}` : tag.base);
  }
}

function visitCanvasAst(node: unknown, inLoop: boolean, ctx: CanvasScanContext): void {
  if (Array.isArray(node)) {
    for (const item of node) visitCanvasAst(item, inLoop, ctx);
    return;
  }
  if (!isAstNode(node)) return;
  recordCanvasTag(node, inLoop, ctx);
  if (isIteratorCall(node) && Array.isArray(node.arguments)) {
    visitCanvasAst(node.callee, inLoop, ctx);
    for (const arg of node.arguments) visitCanvasAst(arg, true, ctx);
    return;
  }
  const nextInLoop = inLoop || LOOP_NODE_TYPES.has(node.type);
  for (const [key, value] of Object.entries(node)) {
    if (!IGNORED_AST_KEYS.has(key)) visitCanvasAst(value, nextInLoop, ctx);
  }
}

function inspectCanvasUsage(
  source: string,
  extraForbiddenInLoop: ReadonlySet<string>,
): { readonly totalCanvas: number; readonly loopCanvasHits: string[] } {
  const ast = parseModuleAst(source);
  const { localNames, namespaces } = collectModuleImports(
    ast,
    "@shopify/react-native-skia",
    new Set(["Canvas"]),
  );
  collectAliasedNamespaceRefs(ast, {
    moduleName: "@shopify/react-native-skia",
    targetProp: "Canvas",
    localNames,
    namespaces,
  });
  const wrapperImports = collectModuleImports(ast, null, extraForbiddenInLoop);
  const ctx: CanvasScanContext = {
    localNames,
    namespaces,
    extraForbiddenInLoop: new Set([...extraForbiddenInLoop, ...wrapperImports.localNames]),
    emptySet: new Set(),
    totalCanvas: 0,
    loopCanvasHits: [],
  };
  visitCanvasAst(ast, false, ctx);
  return { totalCanvas: ctx.totalCanvas, loopCanvasHits: ctx.loopCanvasHits };
}

function countJsxTagOccurrences(source: string, targetTag: string): number {
  const ast = parseModuleAst(source);
  const { localNames } = collectModuleImports(ast, null, new Set([targetTag]));
  const matching = new Set([targetTag, ...localNames]);
  let count = 0;
  walkAst(ast, (node) => {
    const tag = readJsxTag(node);
    if (tag && tag.member === null && matching.has(tag.base)) count += 1;
    return undefined;
  });
  return count;
}

function isSetActiveFalseCall(node: AstNode, varName: string): boolean {
  if (node.type !== "CallExpression" || !isAstNode(node.callee)) return false;
  if (node.callee.type !== "MemberExpression" || node.callee.computed !== false) return false;
  if (
    readIdent(node.callee.object) !== varName ||
    readIdent(node.callee.property) !== "setActive"
  ) {
    return false;
  }
  const arg0 = Array.isArray(node.arguments) ? node.arguments[0] : null;
  return isAstNode(arg0) && arg0.type === "BooleanLiteral" && arg0.value === false;
}

function functionBodyCallsSetActiveFalse(fnNode: AstNode, varName: string): boolean {
  let found = false;
  walkAst(fnNode.body, (node) => {
    if (isSetActiveFalseCall(node, varName)) found = true;
    return undefined;
  });
  return found;
}

function collectReturnedCleanupFns(node: unknown, out: AstNode[]): void {
  if (Array.isArray(node)) {
    for (const item of node) collectReturnedCleanupFns(item, out);
    return;
  }
  if (!isAstNode(node) || FUNCTION_NODE_TYPES.has(node.type)) return;
  if (node.type === "ReturnStatement") {
    if (isAstNode(node.argument) && FUNCTION_NODE_TYPES.has(node.argument.type)) {
      out.push(node.argument);
    }
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (!IGNORED_AST_KEYS.has(key)) collectReturnedCleanupFns(value, out);
  }
}

function effectFnReturnsCleanupDeactivation(effectFn: unknown, varName: string): boolean {
  if (!isAstNode(effectFn) || !FUNCTION_NODE_TYPES.has(effectFn.type)) return false;
  if (!isAstNode(effectFn.body)) return false;
  if (FUNCTION_NODE_TYPES.has(effectFn.body.type)) {
    return functionBodyCallsSetActiveFalse(effectFn.body, varName);
  }
  const cleanups: AstNode[] = [];
  collectReturnedCleanupFns(effectFn.body, cleanups);
  return cleanups.some((cleanupFn) => functionBodyCallsSetActiveFalse(cleanupFn, varName));
}

function hasEffectCleanupDeactivation(ast: AstNode, varName: string): boolean {
  let found = false;
  walkAst(ast, (node) => {
    if (node.type !== "CallExpression" || readIdent(node.callee) !== "useEffect") return;
    const effectFn = Array.isArray(node.arguments) ? node.arguments[0] : null;
    if (effectFnReturnsCleanupDeactivation(effectFn, varName)) found = true;
    return undefined;
  });
  return found;
}

function isUseFrameCallbackCall(
  node: unknown,
  localNames: ReadonlySet<string>,
  namespaces: ReadonlySet<string>,
): node is AstNode {
  if (!isAstNode(node) || node.type !== "CallExpression") return false;
  const direct = readIdent(node.callee);
  if (direct !== null && (direct === "useFrameCallback" || localNames.has(direct))) return true;
  return isMemberAccessOfTarget(
    node.callee,
    namespaces,
    "react-native-reanimated",
    "useFrameCallback",
  );
}

function isFalseBooleanLiteral(node: unknown): boolean {
  return isAstNode(node) && node.type === "BooleanLiteral" && node.value === false;
}

function findFrameCallbackLifecycleViolations(source: string): {
  readonly count: number;
  readonly violations: string[];
} {
  const ast = parseModuleAst(source);
  const { localNames, namespaces } = collectModuleImports(
    ast,
    "react-native-reanimated",
    new Set(["useFrameCallback"]),
  );
  collectAliasedNamespaceRefs(ast, {
    moduleName: "react-native-reanimated",
    targetProp: "useFrameCallback",
    localNames,
    namespaces,
  });

  const violations: string[] = [];
  const boundVars: string[] = [];
  let count = 0;

  walkAst(ast, (node) => {
    if (
      node.type === "VariableDeclarator" &&
      isUseFrameCallbackCall(node.init, localNames, namespaces)
    ) {
      count += 1;
      const varName = readIdent(node.id);
      const args = Array.isArray(node.init.arguments) ? node.init.arguments : [];
      if (!varName) violations.push("unbound useFrameCallback");
      else boundVars.push(varName);
      if (!isFalseBooleanLiteral(args[1])) {
        violations.push(`useFrameCallback(${varName ?? "?"}) must pass false`);
      }
      return false;
    }
    if (isUseFrameCallbackCall(node, localNames, namespaces)) {
      count += 1;
      violations.push("useFrameCallback return value is ignored");
    }
    return undefined;
  });

  for (const varName of boundVars) {
    if (!hasEffectCleanupDeactivation(ast, varName)) {
      violations.push(`${varName}.setActive(false) missing in useEffect cleanup`);
    }
  }
  return { count, violations };
}

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relativePath), "utf8");
}

function collectNonTestSourceFiles(relativeDir: string): string[] {
  const root = path.join(REPO_ROOT, relativeDir);
  const entries = fs.readdirSync(root, { withFileTypes: true });
  const result: string[] = [];
  for (const entry of entries) {
    const childRel = path.join(relativeDir, entry.name);
    if (entry.isDirectory()) {
      result.push(...collectNonTestSourceFiles(childRel));
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !/\.(test|spec)\.(ts|tsx)$|\.d\.ts$/.test(entry.name)
    ) {
      result.push(childRel);
    }
  }
  return result;
}

describe("slot static AST regression guards", () => {
  it("src/features/games/** 配下でネイティブModalのimport・require・namespace参照・JSX描画をすべて禁止する", () => {
    const gameFiles = collectNonTestSourceFiles("src/features/games");
    expect(gameFiles.length).toBeGreaterThan(10);
    for (const file of gameFiles) {
      expect(findNativeModalUsages(readSource(file)), `${file} must not use Modal`).toEqual([]);
    }

    expect(
      findNativeModalUsages('const M = require("react-native").Modal; const X = () => <M />;')
        .length,
    ).toBeGreaterThan(0);
    expect(
      findNativeModalUsages(
        'import * as RN from "react-native"; const { Modal: M } = RN; const X = () => <M />;',
      ).length,
    ).toBeGreaterThan(0);
    expect(
      findNativeModalUsages(
        'import * as RN from "react-native"; const M = RN["Modal"]; const X = () => <M />;',
      ).length,
    ).toBeGreaterThan(0);
  });

  it("カットイン・フリーズ等の重ね演出でCanvasのループ多重生成・エイリアス迂回を禁止する", () => {
    const forbiddenInLoop = new Set([
      "Canvas",
      "StackedBannerCutinCanvas",
      "CutinSkiaBackdrop",
      "FreezeSkiaCanvas",
    ]);

    const cutinLayerSource = readSource(
      "src/features/games/chinchiro/renderers/slot/CutinPresentationLayer.tsx",
    );
    const cutinLayerCheck = inspectCanvasUsage(cutinLayerSource, forbiddenInLoop);
    expect(cutinLayerCheck.totalCanvas).toBe(0);
    expect(cutinLayerCheck.loopCanvasHits).toEqual([]);
    expect(countJsxTagOccurrences(cutinLayerSource, "StackedBannerCutinCanvas")).toBe(1);
    expect(countJsxTagOccurrences(cutinLayerSource, "CutinSkiaBackdrop")).toBe(1);

    for (const file of [
      "src/features/games/chinchiro/renderers/slot/CutinBannerTypography.tsx",
      "src/features/games/chinchiro/renderers/slot/CutinSkiaLayers.tsx",
      "src/features/games/chinchiro/renderers/slot/FreezePresentationLayer.tsx",
    ]) {
      const check = inspectCanvasUsage(readSource(file), forbiddenInLoop);
      expect(check.totalCanvas, `${file} must not create Canvas`).toBe(0);
      expect(check.loopCanvasHits, `${file} must not loop Canvas`).toEqual([]);
    }

    expect(
      countJsxTagOccurrences(
        readSource("src/features/games/chinchiro/renderers/slot/FreezePresentationLayer.tsx"),
        "FreezeSkiaCanvas",
      ),
    ).toBe(1);

    const backdropSource = readSource(
      "src/features/games/chinchiro/renderers/slot/CutinSkiaBackdrop.tsx",
    );
    const backdropCheck = inspectCanvasUsage(backdropSource, forbiddenInLoop);
    expect(backdropSource).toContain("export function StackedBannerCutinCanvas");
    expect(backdropCheck.totalCanvas).toBe(3);
    expect(backdropCheck.loopCanvasHits).toEqual([]);

    const freezeCanvasCheck = inspectCanvasUsage(
      readSource("src/features/games/chinchiro/renderers/slot/FreezeSkiaCanvas.tsx"),
      forbiddenInLoop,
    );
    expect(freezeCanvasCheck.totalCanvas).toBe(1);
    expect(freezeCanvasCheck.loopCanvasHits).toEqual([]);

    expect(
      inspectCanvasUsage("const X = () => Array.from(a, () => <Canvas />);", forbiddenInLoop)
        .loopCanvasHits.length,
    ).toBeGreaterThan(0);
    expect(
      inspectCanvasUsage(
        'import { FreezeSkiaCanvas as F } from "./FreezeSkiaCanvas"; const X = () => a.reduce((acc) => [...acc, <F />], []);',
        forbiddenInLoop,
      ).loopCanvasHits.length,
    ).toBeGreaterThan(0);
    expect(
      inspectCanvasUsage(
        'import * as S from "@shopify/react-native-skia"; const C = S.Canvas; const X = () => <C />;',
        forbiddenInLoop,
      ).totalCanvas,
    ).toBe(1);
  });

  it("スロット演出のSkImage解放と全useFrameCallbackのuseEffect停止クリーンアップをASTで保証する", () => {
    const freezeOrchSource = readSource(
      "src/features/games/chinchiro/renderers/slot/useFreezeOrchestrator.ts",
    );
    expect(freezeOrchSource).toContain("createSnapshotImageLifecycle");
    expect(freezeOrchSource).toContain("disposeSnapshotImageOnce");
    expect(freezeOrchSource).toContain("snapshotLifecycleRef.current.clear()");

    const slotFiles = collectNonTestSourceFiles("src/features/games/chinchiro/renderers/slot");
    let totalFrameCallbacks = 0;
    for (const file of slotFiles) {
      const res = findFrameCallbackLifecycleViolations(readSource(file));
      totalFrameCallbacks += res.count;
      expect(res.violations, `${file} useFrameCallback lifecycle`).toEqual([]);
    }
    expect(totalFrameCallbacks).toBeGreaterThanOrEqual(5);

    expect(
      findFrameCallbackLifecycleViolations(
        "const fc = useFrameCallback(h, false); useEffect(() => { if (!a) return fc.setActive(false); fc.setActive(true); }, [fc]);",
      ).violations.length,
    ).toBeGreaterThan(0);
    expect(
      findFrameCallbackLifecycleViolations(
        "const fc = useFrameCallback(h, false); useEffect(() => { const unused = () => () => fc.setActive(false); fc.setActive(true); }, [fc]);",
      ).violations.length,
    ).toBeGreaterThan(0);
    expect(
      findFrameCallbackLifecycleViolations(
        "const fc = useFrameCallback(h, false); useEffect(() => () => fc.setActive(false), [fc]);",
      ).violations,
    ).toEqual([]);
    expect(
      findFrameCallbackLifecycleViolations(
        'import { useFrameCallback as useFC } from "react-native-reanimated"; useFC(h);',
      ).violations.length,
    ).toBeGreaterThan(0);
  });
});
