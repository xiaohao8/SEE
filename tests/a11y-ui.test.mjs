import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const APP_PATH = path.join(ROOT, "public", "app.js");
const INDEX_PATH = path.join(ROOT, "public", "index.html");
const CSS_PATH = path.join(ROOT, "public", "styles.css");
const appSource = readFileSync(APP_PATH, "utf8");
const indexHtml = readFileSync(INDEX_PATH, "utf8");
const css = readFileSync(CSS_PATH, "utf8");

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
    if (char === '"' || char === "'" || char === "`") {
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

function functionBody(source, marker) {
  const start = source.indexOf(marker);
  if (start < 0) return null;
  // marker 可以包含完整签名和函数体起始大括号，避免把参数解构里的 { 误当函数体开始。
  const open = marker.endsWith("{") ? start + marker.length - 1 : source.indexOf("{", start);
  const close = findMatchingBrace(source, open);
  return close < 0 ? null : source.slice(open + 1, close);
}

function parseCssRules(source) {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
  const rules = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of text.matchAll(pattern)) {
    const selector = match[1].trim().replace(/\s+/g, " ");
    if (!selector || selector.startsWith("@")) continue;
    rules.push({ selector, body: match[2], order: rules.length });
  }
  return rules;
}

function declarationsOf(body) {
  const declarations = [];
  for (const chunk of body.split(";")) {
    const text = chunk.trim();
    const colon = text.indexOf(":");
    if (!text || colon < 0) continue;
    declarations.push({
      name: text.slice(0, colon).trim().toLowerCase(),
      value: text.slice(colon + 1).trim()
    });
  }
  return declarations;
}

function matchesTermPopSelector(selector) {
  return selector.split(",").some((part) => {
    const text = part.trim();
    const classMatch = text.includes(".term-pop");
    const hiddenMatch = text.includes("[hidden]");
    if (text === "*") return true;
    if (classMatch && hiddenMatch) return true;
    return classMatch || hiddenMatch;
  });
}

function specificityOf(selector) {
  return selector.split(",").reduce((max, part) => {
    const ids = (part.match(/#[\w-]+/g) || []).length;
    const classes = (part.match(/\.[\w-]+/g) || []).length;
    const attrs = (part.match(/\[[^\]]+\]/g) || []).length;
    const elements = (part.match(/(^|[\s>+~])[a-zA-Z][\w-]*/g) || []).length;
    return Math.max(max, ids * 100 + (classes + attrs) * 10 + elements);
  }, 0);
}

function computedDisplay(rules) {
  let winner = null;
  for (const rule of rules) {
    if (!matchesTermPopSelector(rule.selector)) continue;
    for (const declaration of declarationsOf(rule.body)) {
      if (declaration.name !== "display") continue;
      const important = /!important/i.test(declaration.value) ? 1 : 0;
      const candidate = {
        important,
        specificity: specificityOf(rule.selector),
        order: rule.order,
        value: declaration.value.replace(/!important/i, "").trim()
      };
      if (
        !winner ||
        candidate.important > winner.important ||
        (candidate.important === winner.important && candidate.specificity > winner.specificity) ||
        (candidate.important === winner.important &&
          candidate.specificity === winner.specificity &&
          candidate.order > winner.order)
      ) {
        winner = candidate;
      }
    }
  }
  return winner?.value || "";
}

test("(a) 空字段不渲染：setField 空值整行 hidden，可见文本不出现「未说明」", () => {
  const setFieldBody = functionBody(appSource, "const setField = (id, value) => {");
  assert.ok(setFieldBody, "app.js 缺少 setField()");
  assert.match(setFieldBody, /value\s*&&\s*value\s*!==\s*NOT_STATED\s*\?\s*value\s*:\s*""/);
  assert.match(setFieldBody, /row\.hidden\s*=\s*!text/);
  assert.match(setFieldBody, /node\.hidden\s*=\s*!text/);

  const ticketBody = functionBody(appSource, "function renderTicket()");
  assert.ok(ticketBody, "app.js 缺少 renderTicket()");
  for (const id of [
    "ticket-summary",
    "ticket-track-official",
    "ticket-problem",
    "ticket-audience",
    "ticket-interaction",
    "ticket-barrier",
    "ticket-technology",
    "ticket-boundary",
    "ticket-tags"
  ]) {
    assert.match(ticketBody, new RegExp(`setField\\(\\s*["']${id}["']`), `renderTicket 未通过 setField 处理 ${id}`);
  }

  assert.equal((indexHtml.match(/未说明/g) || []).length, 0, "index.html 可见文本仍有「未说明」");
  assert.equal((appSource.match(/未说明/g) || []).length, 0, "app.js 仍含「未说明」可见文案");
  assert.match(appSource, /const NOT_STATED = "—";/, "NOT_STATED 应只作内部哨兵");
});

test("(b) 观察舱切换：档案按需加载，且不重建整张地图", () => {
  const selectBody = functionBody(appSource, "function selectStation(topicId)");
  assert.ok(selectBody, "app.js 缺少 selectStation()");
  assert.match(selectBody, /renderTicket\(\)/);
  assert.match(selectBody, /loadProfile\(selectedStation\)/);
  assert.doesNotMatch(selectBody, /renderMap\(\)/);

  const loadProfileBody = functionBody(appSource, "async function loadProfile(station)");
  assert.ok(loadProfileBody, "app.js 缺少 loadProfile()");
  assert.match(loadProfileBody, /station\.profile\s*=\s*await response\.json\(\)/);
  assert.match(loadProfileBody, /station\.profileLoaded\s*=\s*loaded/);

  const saveVisitedBody = functionBody(appSource, "function saveVisited()");
  assert.ok(saveVisitedBody, "app.js 缺少 saveVisited()");
  assert.doesNotMatch(saveVisitedBody, /renderMap\(\)/);
});

test("(c) [hidden] 元素计算后的 display 必须是 none", () => {
  const rules = parseCssRules(css);
  const hiddenRule = rules.find((rule) => rule.selector.trim() === "[hidden]");
  assert.ok(hiddenRule, "styles.css 缺少 [hidden] 规则");
  assert.match(hiddenRule.body, /display\s*:\s*none\s*!important/i, "[hidden] 必须用 !important 保证 display:none");

  const computed = computedDisplay(rules);
  assert.equal(computed, "none", `.term-pop 的元素计算 display 为 ${computed || "(空)"}，不是 none`);

  const simulatedLaterFlex = {
    selector: ".term-pop",
    body: "display: flex;",
    order: rules.length + 1
  };
  assert.equal(
    computedDisplay([...rules, simulatedLaterFlex]),
    "none",
    "后续 .term-pop { display:flex } 也不能压过 [hidden] 的 computed display:none"
  );
});
test("(d) 车票抽屉：aria-modal、焦点陷阱与焦点回归", () => {
  const tag = indexHtml.match(/<article[^>]*\bid=["']ticket-drawer["'][^>]*>/i)?.[0];
  assert.ok(tag, "index.html 缺少 #ticket-drawer");
  assert.match(tag, /\brole=["']dialog["']/i);
  assert.match(tag, /\baria-modal=["']true["']/i);
  assert.match(tag, /\baria-labelledby=["']ticket-title["']/i);
  assert.match(tag, /\binert\b/i);

  assert.match(appSource, /function ticketFocusableElements\(/);
  assert.match(appSource, /function trapTicketDrawerFocus\(event\)/);
  assert.match(appSource, /event\.target instanceof Element/);
  assert.match(appSource, /addEventListener\(\s*["']keydown["']\s*,\s*trapTicketDrawerFocus\s*\)/);
  assert.match(appSource, /let ticketDrawerTrigger = null/);
  assert.match(appSource, /trigger\?\.isConnected/);
  assert.match(appSource, /\.focus\(\{\s*preventScroll:\s*true\s*\}\)/);

  const backgroundBody = functionBody(appSource, "function setTicketDrawerBackground(hidden)");
  assert.ok(backgroundBody, "缺少 setTicketDrawerBackground()");
  assert.match(backgroundBody, /setAttribute\(\s*["']aria-hidden["']\s*,\s*["']true["']\s*\)/);
  assert.match(backgroundBody, /setAttribute\(\s*["']inert["']\s*,\s*["']["']\s*\)/);
});
test("(e) 投稿面板：for/id 配对、aria-live 与移除按钮标签", () => {
  const fields = [
    "intake-title-input",
    "intake-url",
    "intake-summary",
    "intake-tags",
    "intake-author",
    "intake-demo"
  ];
  for (const id of fields) {
    assert.match(indexHtml, new RegExp(`<label[^>]*\\bfor=["']${id}["']`), `缺少 label[for=${id}]`);
    assert.match(indexHtml, new RegExp(`\\bid=["']${id}["']`), `缺少输入控件 #${id}`);
  }

  const statusTag = indexHtml.match(/<[^>]*\bid=["']intake-status["'][^>]*>/i)?.[0];
  assert.ok(statusTag, "缺少 #intake-status");
  assert.match(statusTag, /\baria-live=["']polite["']/i, "#intake-status 缺少 aria-live=polite");

  assert.match(appSource, /function announceIntake\(message\)/);
  assert.match(appSource, /单条投稿未通过：/);
  assert.match(appSource, /function focusLatestIntake\(\)/);
  assert.match(appSource, /data-intake-remove="\$\{station\.topicId\}" aria-label="移除 \$\{escapeHtml\(station\.title\)\}"/);
});
test("(f) 窄屏关系列表最多 8 条且可点击进作品", () => {
  assert.match(appSource, /compact \? 8 : 3/);
  assert.match(appSource, /ticket-rel-extra/);

  assert.match(css, /@media \(max-width: 520px\)[\s\S]{0,160}ticket-rel-extra/);
});