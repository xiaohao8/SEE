import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const LIB_DIR = fileURLToPath(new URL("../public/lib", import.meta.url));

// lib 模块导出契约：新增导出或新增模块时，本清单必须先显式更新。
const EXPECTED_EXPORTS = Object.freeze({
  "blindbox.js": [
    "blindboxPool",
    "blindboxProgress",
    "blindboxSummary",
    "pickNextBlindbox"
  ],
  "gate.js": ["FALLBACK_URL", "decideJump", "isSafeHttpUrl", "parseSafeHttpUrl"],
  "graph-stats.js": ["computeGraphStats"],
  "highlight.js": ["highlightNeighborhood"],
  "intake.js": [
    "buildExport",
    "commitSubmissions",
    "loadSubmissions",
    "mergeIntake",
    "normalizeTags",
    "parseBatchText",
    "safeHttpUrl",
    "saveSubmissions",
    "toStation",
    "validateEntry"
  ],
  "map-interact.js": [
    "adjacentEdgeIds",
    "buildAdjacency",
    "clearHighlight",
    "handleKeyDown",
    "neighborsOf",
    "tabTopicIds"
  ],
  "map-layout.js": ["layoutIslands"],
  "map-scene.js": [
    "MAP_VIEWS",
    "buildMapScene",
    "computeMapHighlight",
    "computeSearchHitIds",
    "normalizeMapInput",
    "resolveMapKeyAction"
  ],
  "route.js": ["buildRouteExport", "parseRoute", "routeLabel"],
  "search.js": [
    "MAX_SUGGESTIONS",
    "SEARCH_FIELD_WEIGHTS",
    "SUGGESTION_MAX_DISTANCE",
    "editDistance",
    "parseSearchQuery",
    "searchStations",
    "suggestTitles"
  ],
  "visit-counter.js": [
    "VISIT_COUNTER_KINDS",
    "VISIT_WARMTH_TIERS",
    "emptyVisitCounterStore",
    "normalizeVisitApiUrl",
    "normalizeVisitCounterStore",
    "recordVisitEvent",
    "summarizeVisitBenefits",
    "visitBenefitFor",
    "visitCountFor",
    "visitWarmthLevel",
    "withVisitCountEntry"
  ]
});

const DOM_GLOBALS = Object.freeze([
  "document",
  "window",
  "localStorage",
  "sessionStorage",
  "navigator",
  "HTMLElement",
  "XMLHttpRequest",
  "fetch",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "getComputedStyle",
  "matchMedia",
  "alert",
  "confirm",
  "prompt",
  "location",
  "history"
]);

const STATIC_IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s+(?:[^"']*?\s+from\s+)?["']([^"']+)["']/g;
const DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

function listLibModules() {
  return readdirSync(LIB_DIR)
    .filter((file) => file.endsWith(".js") || file.endsWith(".mjs"))
    .sort();
}

function importSpecifiersOf(source) {
  const specifiers = new Set();
  for (const pattern of [STATIC_IMPORT_RE, DYNAMIC_IMPORT_RE]) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) specifiers.add(match[1]);
  }
  return [...specifiers];
}

function isRelativeSpecifier(specifier) {
  return specifier === "." || specifier === ".." || specifier.startsWith("./") || specifier.startsWith("../");
}

function isFunctionOrConstant(value) {
  if (typeof value === "function") return true;
  if (value === null) return false;
  if (["string", "number", "boolean", "bigint"].includes(typeof value)) return true;
  return typeof value === "object";
}

test("lib 目录模块清单与导出契约清单一致", () => {
  const files = listLibModules();
  assert.deepEqual(files, Object.keys(EXPECTED_EXPORTS).sort());
});

test("lib 下所有模块都能在 Node 中直接 import", async () => {
  for (const file of listLibModules()) {
    const moduleUrl = pathToFileURL(path.join(LIB_DIR, file)).href;
    const imported = await import(moduleUrl);
    assert.equal(typeof imported, "object", `${file} 未返回模块命名空间`);
  }
});

test("每个模块导出符号齐全且都是函数或常量", async () => {
  for (const file of listLibModules()) {
    const imported = await import(pathToFileURL(path.join(LIB_DIR, file)).href);
    const actual = Object.keys(imported).sort();
    const expected = [...EXPECTED_EXPORTS[file]].sort();
    assert.deepEqual(actual, expected, `${file} 导出符号与契约不一致`);
    for (const name of expected) {
      const value = imported[name];
      assert.equal(
        isFunctionOrConstant(value),
        true,
        `${file} 的导出 ${name} 既不是函数也不是常量（实际 ${typeof value}）`
      );
    }
    const objectConstants = expected.filter((name) => {
      const value = imported[name];
      return value !== null && typeof value === "object";
    });
    for (const name of objectConstants) {
      assert.equal(Object.isFrozen(imported[name]), true, `${file} 的对象常量 ${name} 未冻结`);
    }
  }
});

test("lib 源码不出现 document / window / localStorage 等 DOM 引用", () => {
  const violations = [];
  for (const file of listLibModules()) {
    const source = readFileSync(path.join(LIB_DIR, file), "utf8");
    source.split(/\r?\n/).forEach((line, index) => {
      for (const token of DOM_GLOBALS) {
        if (new RegExp(`\\b${token}\\b`).test(line)) {
          violations.push(`${file}:${index + 1} 引用 DOM 全局 ${token}`);
        }
      }
    });
  }
  assert.deepEqual(violations, []);
});

test("lib 源码的相对 import 只允许指向 public/lib 内的模块", () => {
  const violations = [];
  for (const file of listLibModules()) {
    const source = readFileSync(path.join(LIB_DIR, file), "utf8");
    for (const specifier of importSpecifiersOf(source)) {
      if (!isRelativeSpecifier(specifier)) continue;
      const resolved = path.resolve(LIB_DIR, specifier);
      const relative = path.relative(LIB_DIR, resolved);
      if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
        violations.push(`${file} 的 import "${specifier}" 越出 public/lib`);
        continue;
      }
      if (path.dirname(resolved) !== LIB_DIR) {
        violations.push(`${file} 的 import "${specifier}" 不在 public/lib 根目录`);
        continue;
      }
      if (!existsSync(resolved) || !statSync(resolved).isFile()) {
        violations.push(`${file} 的 import "${specifier}" 目标文件不存在`);
        continue;
      }
      if (!/\.(?:js|mjs)$/.test(resolved)) {
        violations.push(`${file} 的 import "${specifier}" 不是 JS 模块`);
      }
    }
  }
  assert.deepEqual(violations, []);
});