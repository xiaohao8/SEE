import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const INDEX_PATH = path.join(ROOT, "public", "index.html");
const APP_PATH = path.join(ROOT, "public", "app.js");
const html = readFileSync(INDEX_PATH, "utf8");
const appSource = readFileSync(APP_PATH, "utf8");

const REQUIRED_KEY_IDS = [
  "hero-total",
  "hero-pages",
  "hero-connected",
  "line-map",
  "map-title",
  "ticket",
  "ticket-title",
  "ticket-summary",
  "compare-panel",
  "compare-title",
  "compare-count",
  "compare-picker",
  "compare-tools",
  "compare-output"
];

const SELECTOR_ID_PATTERNS = [
  /\$\(\s*["']#([A-Za-z0-9_-]+)["']\s*\)/g,
  /querySelector(?:All)?\(\s*["']#([A-Za-z0-9_-]+)["']\s*\)/g
];

const GENERATED_ID_PATTERNS = [
  /(?<![\w-])id=["']([A-Za-z0-9_-]+)["']/g,
  /\.id\s*=\s*["']([A-Za-z0-9_-]+)["']/g,
  /setAttribute\(\s*["']id["']\s*,\s*["']([A-Za-z0-9_-]+)["']\s*\)/g
];

const OPTIONAL_FALLBACK_PATTERN =
  /\$\(\s*["']#([A-Za-z0-9_-]+)["']\s*\)\s*\|\|\s*document\.querySelector\(\s*["']\.([A-Za-z0-9_-]+)["']\s*\)/g;

function indexIds() {
  return new Set([...html.matchAll(/(?<![\w-])id=["']([^"']+)["']/g)].map((match) => match[1]));
}

function indexClassNames() {
  return new Set(
    [...html.matchAll(/\bclass=["']([^"']+)["']/g)]
      .flatMap((match) => match[1].split(/\s+/))
      .filter(Boolean)
  );
}

function extractSelectorIds(source) {
  const ids = new Set();
  for (const pattern of SELECTOR_ID_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) ids.add(match[1]);
  }
  return ids;
}

function extractGeneratedIds(source) {
  const ids = new Set();
  for (const pattern of GENERATED_ID_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) ids.add(match[1]);
  }
  return ids;
}

function extractOptionalFallbacks(source) {
  const pairs = [];
  OPTIONAL_FALLBACK_PATTERN.lastIndex = 0;
  for (const match of source.matchAll(OPTIONAL_FALLBACK_PATTERN)) {
    pairs.push({ id: match[1], className: match[2] });
  }
  return pairs;
}

function findInlineOnclick(filePath, source) {
  const hits = [];
  source.split(/\r?\n/).forEach((line, index) => {
    if (/\bonclick\s*=/i.test(line)) hits.push(`${filePath}:${index + 1}`);
  });
  return hits;
}

test("index.html 保留 hero 三数字、line-map、车票卡、compare 容器等关键节点", () => {
  const ids = indexIds();
  const missing = REQUIRED_KEY_IDS.filter((id) => !ids.has(id));
  assert.deepEqual(missing, [], `index.html 缺少关键节点 id：${missing.join("、")}`);
});

test("index.html 的 id 不重复", () => {
  const counts = new Map();
  for (const match of html.matchAll(/(?<![\w-])id=["']([^"']+)["']/g)) {
    counts.set(match[1], (counts.get(match[1]) || 0) + 1);
  }
  const duplicates = [...counts.entries()].filter(([, count]) => count > 1).map(([id]) => id);
  assert.deepEqual(duplicates, [], `index.html 存在重复 id：${duplicates.join("、")}`);
});

test("app.js 的 querySelector id 均能在 index.html 或运行时生成节点中找到", () => {
  const ids = indexIds();
  const generated = extractGeneratedIds(appSource);
  const optional = extractOptionalFallbacks(appSource);
  const optionalIds = new Set(optional.map((pair) => pair.id));
  const missing = [...extractSelectorIds(appSource)]
    .filter((id) => !ids.has(id) && !generated.has(id) && !optionalIds.has(id))
    .sort();
  assert.deepEqual(
    missing,
    [],
    `app.js 引用的 id 在 index.html 缺失且非运行时生成：${missing.join("、")}`
  );

  const classes = indexClassNames();
  const missingFallbacks = optional.filter((pair) => !classes.has(pair.className));
  assert.deepEqual(
    missingFallbacks,
    [],
    `app.js 的 id fallback class 在 index.html 缺失：${missingFallbacks
      .map((pair) => `${pair.id} -> .${pair.className}`)
      .join("、")}`
  );
});

test("index.html 与 app.js 不存在 onclick= 内联事件", () => {
  const hits = [...findInlineOnclick("public/index.html", html), ...findInlineOnclick("public/app.js", appSource)];
  assert.deepEqual(hits, [], `发现内联 onclick：${hits.join("、")}`);
});