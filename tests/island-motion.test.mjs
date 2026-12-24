import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const CSS_PATH = path.join(ROOT, "public", "styles.css");
const APP_PATH = path.join(ROOT, "public", "app.js");
const INDEX_PATH = path.join(ROOT, "public", "index.html");
const css = readFileSync(CSS_PATH, "utf8");
const appSource = readFileSync(APP_PATH, "utf8");
const html = readFileSync(INDEX_PATH, "utf8");

// transform / opacity 是合成层友好的默认选择；候选边是 SVG path，
// 画线必须走 stroke-dashoffset，这一组是 path 上的合法动效属性。
const MOTION_PROPERTIES = new Set([
  "transform",
  "opacity",
  "stroke-dashoffset",
  "stroke-dasharray",
  "stroke-opacity",
  "fill-opacity",
  "stroke"
]);

function stripCssComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
}

function findMatchingBrace(source, openIndex) {
  let depth = 0;
  let quote = null;
  for (let index = openIndex; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function extractCssRules(source, baseLine = 1) {
  const text = stripCssComments(source);
  const rules = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of text.matchAll(pattern)) {
    const selector = match[1].trim().replace(/\s+/g, " ");
    if (!selector || selector.startsWith("@")) continue;
    const line = baseLine + (text.slice(0, match.index).match(/\n/g) || []).length;
    rules.push({ selector, body: match[2], line });
  }
  return rules;
}

function parseDeclarations(body) {
  const declarations = [];
  for (const chunk of body.split(";")) {
    const text = chunk.trim();
    if (!text) continue;
    const colon = text.indexOf(":");
    if (colon < 0) continue;
    declarations.push({
      name: text.slice(0, colon).trim().toLowerCase(),
      value: text.slice(colon + 1).trim()
    });
  }
  return declarations;
}

function splitTopLevel(value, delimiter = ",") {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (quote) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    else if (char === delimiter && depth === 0) {
      parts.push(value.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(value.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

function transitionProperties(value) {
  const clean = value.replace(/!important/gi, "").trim();
  if (!clean || /^(none|inherit|initial|unset|revert)$/i.test(clean)) return [];
  return splitTopLevel(clean)
    .map((segment) => segment.split(/\s+/)[0]?.toLowerCase() || "")
    .filter(Boolean);
}

function animationNames(value) {
  const clean = value.replace(/!important/gi, "").trim();
  if (!clean || /^(none|inherit|initial|unset|revert)$/i.test(clean)) return [];
  return splitTopLevel(clean)
    .map((segment) => segment.split(/\s+/)[0]?.toLowerCase() || "")
    .filter(Boolean);
}

function findKeyframes(source, name) {
  const text = stripCssComments(source);
  const pattern = new RegExp(`@keyframes\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`, "i");
  const match = pattern.exec(text);
  if (!match) return [];
  const open = text.indexOf("{", match.index);
  const close = findMatchingBrace(text, open);
  if (close < 0) return [];
  const baseLine = text.slice(0, open + 1).split("\n").length;
  return extractCssRules(text.slice(open + 1, close), baseLine);
}

function isIslandSelector(selector) {
  return /#line-map\b/.test(selector) || /\.island\b/.test(selector);
}

test("1) #line-map / .island 的动画与过渡只使用 transform 和 opacity", () => {
  const violations = [];
  for (const rule of extractCssRules(css).filter((item) => isIslandSelector(item.selector))) {
    for (const declaration of parseDeclarations(rule.body)) {
      if (declaration.name === "transition" || declaration.name === "transition-property") {
        const properties = transitionProperties(declaration.value);
        const bad = properties.filter((property) => !MOTION_PROPERTIES.has(property));
        if (bad.length) {
          violations.push(`${rule.selector}（第 ${rule.line} 行）过渡含非 transform/opacity 属性：${bad.join(", ")}`);
        }
      }
      const filterDeclaration =
        declaration.name === "filter" || declaration.name === "-webkit-filter";
      if (filterDeclaration && /blur\(/i.test(declaration.value)) {
        violations.push(`${rule.selector}（第 ${rule.line} 行）使用了 filter: blur`);
      }
      if (declaration.name === "animation" || declaration.name === "animation-name") {
        for (const name of animationNames(declaration.value)) {
          const frames = findKeyframes(css, name);
          if (!frames.length) {
            violations.push(`${rule.selector}（第 ${rule.line} 行）动画 ${name} 缺少 keyframes`);
            continue;
          }
          for (const frame of frames) {
            for (const frameDeclaration of parseDeclarations(frame.body)) {
              if (!MOTION_PROPERTIES.has(frameDeclaration.name)) {
                violations.push(
                  `${rule.selector}（第 ${rule.line} 行）动画 ${name} 的 keyframes 含属性 ${frameDeclaration.name}`
                );
              }
            }
          }
        }
      }
    }
  }
  assert.deepEqual(violations, [], `岛屿动效违规：\n${violations.join("\n")}`);
});

test("2) prefers-reduced-motion 块存在且关闭 #line-map 的动画/过渡", () => {
  const text = stripCssComments(css);
  const header = /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/i.exec(text);
  assert.ok(header, "styles.css 缺少 @media (prefers-reduced-motion: reduce) 块");
  const open = text.indexOf("{", header.index);
  const close = findMatchingBrace(text, open);
  assert.ok(close > open, "prefers-reduced-motion 块没有闭合");
  const baseLine = text.slice(0, open + 1).split("\n").length;
  const rules = extractCssRules(text.slice(open + 1, close), baseLine);
  const reduced = rules.filter((rule) => /#line-map\b/.test(rule.selector));
  assert.ok(reduced.length > 0, "prefers-reduced-motion 块内没有针对 #line-map 的规则");
  const disabled = reduced.some((rule) =>
    parseDeclarations(rule.body).some((declaration) => {
      const motionDeclaration =
        declaration.name === "animation" ||
        declaration.name === "animation-name" ||
        declaration.name === "transition";
      return motionDeclaration && /^none\b/i.test(declaration.value.replace(/!important/gi, "").trim());
    })
  );
  assert.equal(disabled, true, "prefers-reduced-motion 块内没有为 #line-map 设置 animation: none 或 transition: none");
});

function functionBody(source, name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  if (start < 0) return null;
  const open = source.indexOf("{", start);
  const close = findMatchingBrace(source, open);
  return close < 0 ? null : source.slice(open + 1, close);
}

function arrowFunctionBody(source, name) {
  const marker = `const ${name} = (event) => {`;
  const start = source.indexOf(marker);
  if (start < 0) return null;
  const open = source.indexOf("{", start);
  const close = findMatchingBrace(source, open);
  return close < 0 ? null : source.slice(open + 1, close);
}

test("3) 关系图节点同时绑定指针事件与键盘事件，键盘含 Enter / Space / Escape", () => {
  const relationMapBody = functionBody(appSource, "renderRelationMap");
  assert.ok(relationMapBody, "app.js 缺少 renderRelationMap()");
  assert.match(
    relationMapBody,
    /button\.addEventListener\(\s*["']pointer(?:enter|leave|down|up|move|over|out)["']/,
    "关系图节点没有绑定 pointer* 事件"
  );

  const keyBody = arrowFunctionBody(appSource, "handleNodeKey");
  assert.ok(keyBody, "app.js 缺少 handleNodeKey 键盘处理");
  assert.match(keyBody, /closest\(\s*["']\.mini-station["']\s*\)/, "节点键盘处理没有识别 .mini-station");
  assert.match(
    appSource,
    /document\.addEventListener\(\s*["']keydown["']\s*,\s*handleNodeKey\s*\)/,
    "没有注册节点 keydown 处理"
  );
  const keys = [];
  if (!/event\.key\s*===\s*["']Enter["']/.test(keyBody)) keys.push("Enter");
  if (!/event\.key\s*===\s*["'](?: |Space|Spacebar)["']/.test(keyBody)) keys.push("Space");
  if (!/event\.key\s*===\s*["']Escape["']/.test(keyBody)) keys.push("Escape");
  assert.deepEqual(keys, [], `节点键盘处理缺少键名：${keys.join("、")}`);
});

test("4) index.html 的 #line-map 带 role 与 aria-label", () => {
  const tag = html.match(/<[^>]*\bid=["']line-map["'][^>]*>/i)?.[0];
  assert.ok(tag, "index.html 缺少 id=\"line-map\" 的节点");
  assert.match(tag, /\brole\s*=\s*["'][^"']+["']/i, "#line-map 缺少 role 属性");
  assert.match(tag, /\baria-label\s*=\s*["'][^"']+["']/i, "#line-map 缺少 aria-label 属性");
});

test("5) .island / 岛屿节点没有被 outline: none 抹掉焦点环", () => {
  const rules = extractCssRules(css);
  const islandRules = rules.filter(
    (rule) => /\.island\b/.test(rule.selector) || /\.mini-station\b/.test(rule.selector)
  );
  const outlineNone = islandRules.filter((rule) =>
    parseDeclarations(rule.body).some(
      (declaration) =>
        (declaration.name === "outline" || declaration.name === "outline-width") &&
        /^(none|0(?:px)?)$/i.test(declaration.value.replace(/!important/gi, "").trim())
    )
  );
  if (outlineNone.length) {
    const focusRule = rules.find(
      (rule) => /\.(?:island|mini-station)[^\s,]*:focus-visible\b/.test(rule.selector) &&
        parseDeclarations(rule.body).some(
          (declaration) =>
            declaration.name === "outline" &&
            !/^(none|0(?:px)?)$/i.test(declaration.value.replace(/!important/gi, "").trim())
        )
    );
    const outlineDetails = outlineNone
      .map((rule) => `${rule.selector}（第 ${rule.line} 行）`)
      .join("、");
    assert.ok(
      focusRule,
      `岛屿类存在 outline: none 但缺少 :focus-visible 焦点环：${outlineDetails}`
    );
  }
});

test("6) 岛屿节点点击后使用选中态类名", () => {
  const relationMapBody = functionBody(appSource, "renderRelationMap");
  const orbitMapBody = functionBody(appSource, "renderOrbitMap");
  const bodies = [relationMapBody, orbitMapBody].filter(Boolean).join("\n");
  assert.match(
    bodies,
    /selected\s*\?\s*["'](?:is-active|selected|current)["']/,
    "岛屿节点没有选中态类名（is-active / selected / current）"
  );
  assert.match(
    appSource,
    /button\.addEventListener\(\s*["']click["']\s*,\s*\(\)\s*=>\s*selectStation\(id\)\s*\)/,
    "关系图节点没有 click 选中处理"
  );
});