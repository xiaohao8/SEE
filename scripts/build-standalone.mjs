// 把 public/ 打成单文件 HTML，便于离线演示（无构建依赖）
// 用法：node scripts/build-standalone.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const STANDALONE_MAX_BYTES = 1_500_000;
export const STANDALONE_EXPECTED = Object.freeze({ stationCount: 59, linkOk: 59, connected: 0, candidateEdges: 147 });
const newline = String.fromCharCode(10);
const backslash = String.fromCharCode(92);

function applySiteMetaToHtml(html, siteUrl) {
  let output = String(html ?? "");
  let base = null;
  try {
    const parsed = new URL(String(siteUrl ?? "").trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      if (!parsed.pathname.endsWith("/")) parsed.pathname = `${parsed.pathname}/`;
      parsed.hash = "";
      parsed.search = "";
      base = parsed;
    }
  } catch {
    base = null;
  }
  const image = base ? new URL("assets/og-cover.png", base).href : "assets/og-cover.png";
  output = output.replace(
    /<meta\b[^>]*property=["']og:image["'][^>]*>/i,
    `<meta property="og:image" content="${image}">`
  );
  output = output.replace(/<meta\b[^>]*property=["']og:url["'][^>]*>\s*/gi, "");
  output = output.replace(/<link\b[^>]*rel=["']canonical["'][^>]*>\s*/gi, "");
  if (!base) return output;
  const extra = `  <link rel="canonical" href="${base.href}">\n` +
    `  <meta property="og:url" content="${base.href}">\n`;
  return output.replace(/<\/head>/i, `${extra}</head>`);
}

// 注意：import 可能跨多行（例如 import { a,
//   b } from "./x.js";），只删首行会留下残句造成 SyntaxError。
const stripModule = (source) => {
  const out = [];
  let skipImport = false;
  for (const line of source.split(newline)) {
    const trimmed = line.trimStart();
    if (skipImport) {
      if (/from\s+["'][^"']+["']\s*;?\s*$/.test(trimmed) || trimmed.endsWith(";")) skipImport = false;
      continue;
    }
    if (trimmed.startsWith("import ") || trimmed.startsWith("import{")) {
      const done = /from\s+["'][^"']+["']\s*;?\s*$/.test(trimmed) || trimmed.endsWith(";");
      if (!done) skipImport = true;
      continue;
    }
    if (trimmed.startsWith("export {")) continue;
    if (trimmed.startsWith("export ")) { out.push(line.slice(0, line.length - trimmed.length) + trimmed.slice(7)); continue; }
    out.push(line);
  }
  return out.join(newline);
};

function parseJson(filePath) { return JSON.parse(readFileSync(filePath, "utf8")); }
function isRemoteUrl(value) {
  const text = String(value || "").trim().toLowerCase();
  return text.startsWith("https://") || text.startsWith("http://") || text.startsWith("//");
}

function replaceAllInsensitive(source, needle, replacement) {
  const lower = source.toLowerCase();
  const search = needle.toLowerCase();
  let cursor = 0;
  let output = "";
  while (true) {
    const index = lower.indexOf(search, cursor);
    if (index < 0) return output + source.slice(cursor);
    output += source.slice(cursor, index) + replacement;
    cursor = index + needle.length;
  }
}

function removeScriptBodies(html) {
  const lower = html.toLowerCase();
  let cursor = 0;
  let output = "";
  while (cursor < html.length) {
    const start = lower.indexOf("<script", cursor);
    if (start < 0) return output + html.slice(cursor);
    const openEnd = html.indexOf(">", start);
    const closeStart = openEnd < 0 ? -1 : lower.indexOf("</script", openEnd + 1);
    const closeEnd = closeStart < 0 ? -1 : html.indexOf(">", closeStart);
    if (openEnd < 0 || closeStart < 0 || closeEnd < 0) return output + html.slice(cursor);
    output += html.slice(cursor, openEnd + 1) + html.slice(closeStart, closeEnd + 1);
    cursor = closeEnd + 1;
  }
  return output;
}

function externalResourceReferences(html) {
  const markup = removeScriptBodies(html);
  const backslash = String.fromCharCode(92);
  const doubleQuote = String.fromCharCode(34);
  const singleQuote = String.fromCharCode(39);
  const tagPattern = new RegExp("<(?:script|link|img|iframe|frame|audio|video|source|track|embed|object)" + backslash + "b[^>]*>", "gi");
  const attrPattern = new RegExp("(?:src|href|srcset|poster|data)" + backslash + "s*=" + backslash + "s*(?:" + doubleQuote + "([^" + doubleQuote + "]*)" + doubleQuote + "|" + singleQuote + "([^" + singleQuote + "]*)" + singleQuote + "|([^" + backslash + "s>]+))", "gi");
  const found = new Set();
  for (const tag of markup.matchAll(tagPattern)) {
    // canonical 只声明规范地址，不会发起资源加载；siteUrl 非空时独立版也应保留。
    if (/rel\s*=\s*["']canonical["']/i.test(tag[0])) continue;
    for (const attr of tag[0].matchAll(attrPattern)) {
      const value = attr[1] ?? attr[2] ?? attr[3] ?? "";
      for (const candidate of value.split(",")) {
        const url = candidate.trim().split(" ")[0];
        if (isRemoteUrl(url)) found.add(url);
      }
    }
  }
  const lower = markup.toLowerCase();
  let cursor = 0;
  while (true) {
    const start = lower.indexOf("<style", cursor);
    if (start < 0) break;
    const openEnd = markup.indexOf(">", start);
    const closeStart = lower.indexOf("</style", openEnd + 1);
    if (openEnd < 0 || closeStart < 0) break;
    const css = markup.slice(openEnd + 1, closeStart);
    const cssLower = css.toLowerCase();
    let resourceCursor = 0;
    while (true) {
      const urlStart = cssLower.indexOf("url(", resourceCursor);
      if (urlStart < 0) break;
      const urlEnd = css.indexOf(")", urlStart + 4);
      if (urlEnd < 0) break;
      let url = css.slice(urlStart + 4, urlEnd).trim();
      const quoteCode = url.charCodeAt(0);
      if ((quoteCode === 34 || quoteCode === 39) && url.charCodeAt(url.length - 1) === quoteCode) url = url.slice(1, -1).trim();
      if (isRemoteUrl(url)) found.add(url);
      resourceCursor = urlEnd + 1;
    }
    const importAt = cssLower.indexOf("@import");
    if (importAt >= 0) {
      const importEnd = css.indexOf(";", importAt);
      const importText = css.slice(importAt, importEnd < 0 ? css.length : importEnd);
      const protocolRelativeAt = importText.indexOf("//");
      if (protocolRelativeAt >= 0) {
        let end = protocolRelativeAt;
        while (end < importText.length && ![" ", "\t", "\r", "\n", String.fromCharCode(34), String.fromCharCode(39), ")"].includes(importText[end])) end += 1;
        found.add(importText.slice(protocolRelativeAt, end));
      }
    }
    for (const scheme of ["https://", "http://"]) {
      let at = 0;
      while ((at = css.toLowerCase().indexOf(scheme, at)) >= 0) {
        let end = at;
        while (end < css.length && ![" ", "\t", "\r", "\n", String.fromCharCode(34), String.fromCharCode(39), ")", ";"].includes(css[end])) end += 1;
        found.add(css.slice(at, end));
        at = Math.max(end, at + scheme.length);
      }
    }
    const closeEnd = markup.indexOf(">", closeStart);
    cursor = closeEnd < 0 ? markup.length : closeEnd + 1;
  }
  return [...found];
}

export function validateStandaloneHtml(html, {
  snapshot,
  relations,
  maxBytes = STANDALONE_MAX_BYTES,
  expected = STANDALONE_EXPECTED
} = {}) {
  const errors = [];
  if (typeof html !== "string") return { ok: false, errors: ["产物必须是 UTF-8 HTML 字符串"], bytes: 0, maxBytes, externalResources: [] };
  const stats = snapshot?.stats || {};
  const total = Number(stats.total);
  const stationRows = Array.isArray(snapshot?.stations) ? snapshot.stations.length : -1;
  const linkOk = Number(stats.linkOk);
  const connected = Number(stats.connected);
  const entries = Array.isArray(relations?.entries) ? relations.entries : [];
  const edgeCount = Number(relations?.stats?.uniqueEdges ?? entries.length);

  if (total !== expected.stationCount || stationRows !== expected.stationCount) errors.push(`快照站点数必须为 ${expected.stationCount}（stats=${total}，stations=${stationRows}）`);
  if (linkOk !== expected.linkOk) errors.push(`可达数必须为 ${expected.linkOk}，实际 ${linkOk}`);
  if (connected !== expected.connected) errors.push(`connected 必须为 ${expected.connected}，实际 ${connected}`);
  if (entries.length !== expected.candidateEdges || edgeCount !== expected.candidateEdges) errors.push(`候选边数必须为 ${expected.candidateEdges}（stats=${edgeCount}，entries=${entries.length}）`);
  for (const marker of [
    `${expected.stationCount}站`,
    `${expected.linkOk}/${expected.stationCount}`,
    `connected ${expected.connected}`,
    `${expected.candidateEdges} 条候选边`,
    "离线快照"
  ]) {
    if (!html.includes(marker)) errors.push(`产物缺少必需标记：${marker}`);
  }
  const bytes = Buffer.byteLength(html, "utf8");
  if (bytes > maxBytes) errors.push(`产物体积 ${bytes} bytes 超过上限 ${maxBytes} bytes`);
  const externalResources = externalResourceReferences(html);
  if (externalResources.length) errors.push(`产物包含外链资源（独立版禁止 CDN/远程资源）：${externalResources.join(", ")}`);
  return { ok: errors.length === 0, errors, bytes, maxBytes, externalResources };
}

function escapeInlineJson(value) {
  return JSON.stringify(value)
    .split("<").join(backslash + "u003c")
    .split(String.fromCharCode(0x2028)).join(backslash + "u2028")
    .split(String.fromCharCode(0x2029)).join(backslash + "u2029");
}

// 离线包不带 data/ 目录，页面里的 fetch("./data/…") 在 file:// 下一律失败。
// 这里把档案与少量小 JSON 内联进产物，并在 app.js 之前挂一层 fetch 兜底，保证离线时
// 车票背面、经验入口判定用的是真实档案，而不是 "档案 0/59"。
// 只保留页面真正读到的字段：app.js 里 PROFILE_FIELDS 六项 + content.excerpt + media。
// content.text / extraction 等原始大字段不内联，否则单文件会超 1.5MB 预算。
const INLINE_PROFILE_FIELDS = [
  ["problem", ["problem", "purpose", "解决的问题"]],
  ["audience", ["audience", "targetUser", "targetUsers", "面向对象"]],
  ["interaction", ["interaction", "form", "interactionForm", "交互形态"]],
  ["barrier", ["barrier", "access", "usageBarrier", "使用门槛"]],
  ["technology", ["technology", "deployment", "tech", "技术与部署"]],
  ["boundary", ["boundary", "limits", "功能边界"]]
];

function pickField(source, keys) {
  if (!source || typeof source !== "object") return undefined;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (Array.isArray(value) && value.length) return value.filter(Boolean).join("、");
  }
  return undefined;
}

function trimProfileForInline(profile) {
  const source = profile && typeof profile === "object" ? profile : {};
  const out = {};
  for (const key of ["schemaVersion", "topicId", "collectionStatus", "author", "sourceUrl", "collectedAt"]) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  for (const [key, aliases] of INLINE_PROFILE_FIELDS) {
    const value = pickField(source, aliases);
    if (value) out[key] = value;
  }
  const content = source.content && typeof source.content === "object" ? source.content : {};
  out.content = {
    excerpt: typeof content.excerpt === "string" ? content.excerpt : "",
    title: typeof content.title === "string" ? content.title : "",
    postUrl: typeof content.postUrl === "string" ? content.postUrl : ""
  };
  const media = source.media && typeof source.media === "object" ? source.media : {};
  out.media = {
    images: Array.isArray(media.images) ? media.images.slice(0, 6) : [],
    videos: Array.isArray(media.videos) ? media.videos.slice(0, 3) : [],
    experienceLinks: Array.isArray(media.experienceLinks) ? media.experienceLinks.slice(0, 5) : []
  };
  return out;
}

// 键统一成相对 data/ 的路径（"profiles/topic-1.json"、"corrections.json"），
// 与下面的 fetch 兜底里 keyFor() 的归一化结果对齐，避免同一份数据存两份把体积翻倍。
function collectInlineFiles(pub) {
  const files = {};
  let profileCount = 0;
  const profileDir = resolve(pub, "data/profiles");
  if (existsSync(profileDir)) {
    for (const name of readdirSync(profileDir).sort()) {
      if (!name.endsWith(".json")) continue;
      try {
        files["profiles/" + name] = trimProfileForInline(parseJson(resolve(profileDir, name)));
        profileCount += 1;
      } catch { /* 单份档案坏掉不该让打包整体失败，页面会按"未整理"处理 */ }
    }
  }
  for (const name of ["corrections", "preview", "patrol-history"]) {
    const filePath = resolve(pub, "data/" + name + ".json");
    if (!existsSync(filePath)) continue;
    try { files[name + ".json"] = parseJson(filePath); } catch { /* 可选文件解析失败就跳过 */ }
  }
  return { files, profileCount };
}

// 只兜底内联进去的那几个文件，其余请求原样交给浏览器（在线打开时行为不变）。
const offlineFetchShim = [
  "(function () {",
  "  var files = window.SEE_INLINE_FILES;",
  "  if (!files || typeof window.fetch !== \"function\") return;",
  "  var nativeFetch = window.fetch.bind(window);",
  "  function keyFor(input) {",
  "    var raw = typeof input === \"string\" ? input : (input && input.url) || \"\";",
  "    var text = String(raw).split(\"?\")[0].split(\"#\")[0];",
  "    if (text.slice(0, 2) === \"./\") text = text.slice(2);",
  "    var at = text.indexOf(\"data/\");",
  "    if (at >= 0) text = text.slice(at + 5);",
  "    while (text.charAt(0) === \"/\") text = text.slice(1);",
  "    return text;",
  "  }",
  "  window.fetch = function (input, init) {",
  "    var key = keyFor(input);",
  "    if (!Object.prototype.hasOwnProperty.call(files, key)) return nativeFetch(input, init);",
  "    var body = files[key];",
  "    if (typeof window.Response === \"function\") {",
  "      return Promise.resolve(new window.Response(JSON.stringify(body), { status: 200, headers: { \"Content-Type\": \"application/json; charset=utf-8\" } }));",
  "    }",
  "    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(body); } });",
  "  };",
  "})();"
].join(newline);

export function buildStandalone({ projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..") } = {}) {
  const root = resolve(projectRoot);
  const pub = resolve(root, "public");
  const outDir = resolve(root, "dist");
  const outFile = resolve(outDir, "see-standalone.html");
  const read = (filePath) => readFileSync(resolve(pub, filePath), "utf8");
  const snapshot = parseJson(resolve(pub, "data/stations.json"));
  const relations = parseJson(resolve(pub, "data/relations.json"));
  // app.js 用到的 lib 模块必须全部内联，否则独立版里这些函数是未定义，点了就报错。
  // 直接从 app.js 的 import 语句反推清单，避免以后新增模块忘了登记；fixture 里缺的模块自动跳过。
  const appSourceRaw = read("app.js");
  const libFiles = [...new Set(
    [...appSourceRaw.matchAll(/from\s+["']\.\/(lib\/[\w.-]+\.js)["']/g)].map((match) => match[1])
  )].filter((name) => existsSync(resolve(pub, name)));
  const libCode = libFiles.map((name) => `/* ==== ${name} ==== */${newline}${stripModule(read(name))}`).join(newline);
  // 换行统一成 LF：Windows 上编辑器/工具可能写回 CRLF，会让下面的精确锚点替换失效
  let appCode = stripModule(read("app.js")).replace(/\r\n/g, newline);
  const relationInit = "let relations = [];" + newline + "  let relationsMeta = null;";
  if (!appCode.includes(relationInit)) throw new Error("app.js 关系初始化结构已变化，不能安全注入离线 relations 回退");
  appCode = appCode.replace(relationInit, "let relations = window.SEE_INLINE_RELATIONS?.entries || [];" + newline + "  let relationsMeta = window.SEE_INLINE_RELATIONS || null;");
  // stations / diff / relations 在独立版里是以 JS 全局内联的，不再走网络请求；
  // 否则用 http 打开独立版时这三个文件必然 404（离线 file:// 下也只会白报网络错误）。
  const inlineBypass = [
    [
      'const [snapshotResponse, relationsResponse] = await Promise.all([' + newline +
        '      fetch("./data/stations.json", { cache: "no-store" }),' + newline +
        '      fetch("./data/relations.json", { cache: "no-store" })' + newline +
        '    ]);',
      'const inlineStations = window.SEE_INLINE_SNAPSHOT || window.__SEE_BOOTSTRAP__ || null;' + newline +
        '    const inlineRelationsData = window.SEE_INLINE_RELATIONS || null;' + newline +
        '    const snapshotResponse = inlineStations' + newline +
        '      ? { ok: true, status: 200, json: async () => inlineStations }' + newline +
        '      : await fetch("./data/stations.json", { cache: "no-store" });' + newline +
        '    const relationsResponse = inlineRelationsData' + newline +
        '      ? { ok: true, status: 200, json: async () => inlineRelationsData }' + newline +
        '      : await fetch("./data/relations.json", { cache: "no-store" });'
    ],
    [
      'fetch("./data/diff.json", { cache: "no-store" })',
      'window.SEE_INLINE_DIFF ? Promise.resolve({ ok: true, status: 200, json: async () => window.SEE_INLINE_DIFF }) : fetch("./data/diff.json", { cache: "no-store" })'
    ]
  ];
  const skippedBypass = [];
  for (const [from, to] of inlineBypass) {
    if (!appCode.includes(from)) {
      // 精简夹具或未来改写可能不含这些调用，跳过即可，但不能假装打上过
      skippedBypass.push(from.slice(0, 48));
      continue;
    }
    appCode = appCode.replace(from, to);
  }
  if (skippedBypass.length) {
    console.warn("提示：以下离线旁路未命中（app.js 结构不同），已跳过：" + skippedBypass.join(" | "));
  }
  const css = read("styles.css");
  const inlineFiles = collectInlineFiles(pub);
  const dataFiles = ["data/stations-inline.js", "data/diff-inline.js"];
  const dataScripts = dataFiles.map((name) => (existsSync(resolve(pub, name)) ? `/* ==== ${name} ==== */${newline}${read(name)}` : ""))
    .concat("window.__SEE_BOOTSTRAP__ = window.SEE_INLINE_SNAPSHOT || window.__SEE_BOOTSTRAP__ || null;")
    .concat(`window.SEE_INLINE_RELATIONS = ${escapeInlineJson(relations)};`)
    .concat(`window.SEE_INLINE_FILES = ${escapeInlineJson(inlineFiles.files)};`)
    .concat(offlineFetchShim)
    .join(newline);
  let html = read("index.html");
  let siteUrl = "";
  let expansionConfigured = false;
  try {
    const siteConfig = JSON.parse(readFileSync(resolve(root, "config/site.json"), "utf8"));
    siteUrl = String(siteConfig.siteUrl || "").trim();
    expansionConfigured = Number.isInteger(siteConfig.stationLimit) && siteConfig.stationLimit > 0;
  } catch {
    siteUrl = "";
  }
  html = applySiteMetaToHtml(html, siteUrl);
  const cssMarker = `<link rel="stylesheet" href="styles.css`;
  const cssStart = html.indexOf(cssMarker);
  const cssEnd = cssStart < 0 ? -1 : html.indexOf(">", cssStart);
  if (cssStart < 0 || cssEnd < 0) throw new Error("无法找到 styles.css 链接，未生成独立版");
  const cssClose = "<" + backslash + "/style>";
  html = html.slice(0, cssStart) + `<style>${newline}${replaceAllInsensitive(css, "</style>", cssClose)}${newline}</style>` + html.slice(cssEnd + 1);

  // 第三张样式表（沉浸动效层）同样必须内联
  const motionCssMarker = `<link rel="stylesheet" href="styles-immersive.css`;
  const motionCssStart = html.indexOf(motionCssMarker);
  if (motionCssStart >= 0) {
    const motionCssEnd = html.indexOf(">", motionCssStart);
    const motionCssPath = resolve(pub, "styles-immersive.css");
    if (motionCssEnd >= 0 && existsSync(motionCssPath)) {
      const motionCss = readFileSync(motionCssPath, "utf8");
      html = html.slice(0, motionCssStart) + `<style>${newline}${replaceAllInsensitive(motionCss, "</style>", cssClose)}${newline}</style>` + html.slice(motionCssEnd + 1);
    } else if (motionCssEnd >= 0) {
      html = html.slice(0, motionCssStart) + html.slice(motionCssEnd + 1);
    }
  }
  const extraCssMarker = `<link rel="stylesheet" href="styles-legibility.css`;
  const extraStart = html.indexOf(extraCssMarker);
  if (extraStart >= 0) {
    const extraEnd = html.indexOf(">", extraStart);
    const extraPath = resolve(pub, "styles-legibility.css");
    if (extraEnd >= 0 && existsSync(extraPath)) {
      const extraCss = readFileSync(extraPath, "utf8");
      html = html.slice(0, extraStart) + `<style>${newline}${replaceAllInsensitive(extraCss, "</style>", cssClose)}${newline}</style>` + html.slice(extraEnd + 1);
    } else if (extraEnd >= 0) {
      html = html.slice(0, extraStart) + html.slice(extraEnd + 1);
    }
  }
  html = html.split(newline).filter((line) => !line.includes(`<script src="data/`)).join(newline);
  html = html.split(newline).filter((line) => !line.includes(`src="motion.js`)).join(newline);
  const appMarker = `<script type="module" src="app.js`;
  const appStart = html.indexOf(appMarker);
  const appEnd = appStart < 0 ? -1 : html.indexOf("</script>", appStart);
  if (appStart < 0 || appEnd < 0) throw new Error("无法找到 app.js 模块标签，未生成独立版");
  const scriptClose = "<" + backslash + "/script>";
  const inlineData = replaceAllInsensitive(dataScripts, "</script>", scriptClose);
  const inlineLib = replaceAllInsensitive(libCode, "</script>", scriptClose);
  const inlineApp = replaceAllInsensitive(appCode, "</script>", scriptClose);
  // 沉浸动效层是独立模块标签，独立版里必须并进同一个 module script，否则 file:// 下会 404、整层静默失效
  const motionPath = resolve(pub, "motion.js");
  const motionCode = existsSync(motionPath)
    ? `/* ==== motion.js（IIFE 包裹，避免与 app.js 顶层同名声明冲突） ==== */${newline}(function () {${newline}${replaceAllInsensitive(stripModule(readFileSync(motionPath, "utf8")).replace(/\r\n/g, newline), "</script>", scriptClose)}${newline}})();`
    : "";
  const embeddedScripts = `<script>${newline}${inlineData}${newline}</script>${newline}<script type="module">${newline}${inlineLib}${newline}${inlineApp}${newline}${motionCode}${newline}</script>`;
  const closeEnd = html.indexOf("</script>", appEnd) + "</script>".length;
  html = html.slice(0, appStart) + embeddedScripts + html.slice(closeEnd);
  const total = Number(snapshot?.stats?.total);
  const linkOk = Number(snapshot?.stats?.linkOk);
  const connected = Number(snapshot?.stats?.connected);
  const edgeCount = Number(relations?.stats?.uniqueEdges ?? relations?.entries?.length);
  const offlineNote = `<noscript><p class="standalone-offline-note">离线快照 · ${total}站 · ${linkOk}/${total} · connected ${connected} · ${edgeCount} 条候选边（请启用 JavaScript 浏览交互内容）</p></noscript>`;
  const bodyEnd = html.toLowerCase().lastIndexOf("</body>");
  if (bodyEnd < 0) throw new Error("无法插入离线快照统计提示，未生成独立版");
  html = html.slice(0, bodyEnd) + offlineNote + newline + html.slice(bodyEnd);
  const expected = expansionConfigured
    ? { stationCount: total, linkOk, connected, candidateEdges: edgeCount }
    : STANDALONE_EXPECTED;
  const check = validateStandaloneHtml(html, { snapshot, relations, expected });
  if (!check.ok) throw new Error(`独立版自检失败：${newline}- ${check.errors.join(newline + "- ")}`);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outFile, html, "utf8");
  return { output: outFile, bytes: check.bytes, kb: Math.round(check.bytes / 1024), stationCount: total, linkOk, connected, candidateEdges: edgeCount, inlineRelations: true, inlineProfiles: inlineFiles.profileCount, inlineFiles: Object.keys(inlineFiles.files).length, selfCheck: { ok: check.ok, maxBytes: check.maxBytes, externalResources: check.externalResources } };
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isCli) {
  try { console.log(JSON.stringify(buildStandalone(), null, 2)); }
  catch (error) {
    console.error(`独立版打包失败：${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
