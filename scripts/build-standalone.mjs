// 把 public/ 打成单文件 HTML，便于离线演示（无构建依赖）
// 用法：node scripts/build-standalone.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const STANDALONE_MAX_BYTES = 1_500_000;
export const STANDALONE_EXPECTED = Object.freeze({ stationCount: 59, linkOk: 59, connected: 0, candidateEdges: 147 });
const newline = String.fromCharCode(10);
const backslash = String.fromCharCode(92);

const stripModule = (source) => source.split(newline).flatMap((line) => {
  const trimmed = line.trimStart();
  if (trimmed.startsWith("import ") || trimmed.startsWith("import{")) return [];
  if (trimmed.startsWith("export {")) return [];
  if (trimmed.startsWith("export ")) return [line.slice(0, line.length - trimmed.length) + trimmed.slice(7)];
  return [line];
}).join(newline);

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

export function validateStandaloneHtml(html, { snapshot, relations, maxBytes = STANDALONE_MAX_BYTES } = {}) {
  const errors = [];
  if (typeof html !== "string") return { ok: false, errors: ["产物必须是 UTF-8 HTML 字符串"], bytes: 0, maxBytes, externalResources: [] };
  const stats = snapshot?.stats || {};
  const total = Number(stats.total);
  const stationRows = Array.isArray(snapshot?.stations) ? snapshot.stations.length : -1;
  const linkOk = Number(stats.linkOk);
  const connected = Number(stats.connected);
  const entries = Array.isArray(relations?.entries) ? relations.entries : [];
  const edgeCount = Number(relations?.stats?.uniqueEdges ?? entries.length);
  const expected = STANDALONE_EXPECTED;
  if (total !== expected.stationCount || stationRows !== expected.stationCount) errors.push(`快照站点数必须为 ${expected.stationCount}（stats=${total}，stations=${stationRows}）`);
  if (linkOk !== expected.linkOk) errors.push(`可达数必须为 ${expected.linkOk}，实际 ${linkOk}`);
  if (connected !== expected.connected) errors.push(`connected 必须为 ${expected.connected}，实际 ${connected}`);
  if (entries.length !== expected.candidateEdges || edgeCount !== expected.candidateEdges) errors.push(`候选边数必须为 ${expected.candidateEdges}（stats=${edgeCount}，entries=${entries.length}）`);
  for (const marker of ["59站", "59/59", "connected 0", "147 条候选边", "离线快照"]) {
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
  const libFiles = ["lib/gate.js", "lib/route.js", "lib/map-layout.js"];
  const libCode = libFiles.map((name) => `/* ==== ${name} ==== */${newline}${stripModule(read(name))}`).join(newline);
  let appCode = stripModule(read("app.js"));
  const relationInit = "let relations = [];" + newline + "  let relationsMeta = null;";
  if (!appCode.includes(relationInit)) throw new Error("app.js 关系初始化结构已变化，不能安全注入离线 relations 回退");
  appCode = appCode.replace(relationInit, "let relations = window.SEE_INLINE_RELATIONS?.entries || [];" + newline + "  let relationsMeta = window.SEE_INLINE_RELATIONS || null;");
  // stations / diff / relations 在独立版里是以 JS 全局内联的，不再走网络请求；
  // 否则用 http 打开独立版时这三个文件必然 404（离线 file:// 下也只会白报网络错误）。
  const inlineBypass = [
    [
      'const response = await fetch("./data/stations.json", { cache: "no-store" });',
      'const inlineStations = window.SEE_INLINE_SNAPSHOT || window.__SEE_BOOTSTRAP__ || null;' + newline +
        '    const response = inlineStations' + newline +
        '      ? { ok: true, status: 200, json: async () => inlineStations }' + newline +
        '      : await fetch("./data/stations.json", { cache: "no-store" });'
    ],
    [
      'fetch("./data/diff.json", { cache: "no-store" })',
      'window.SEE_INLINE_DIFF ? Promise.resolve({ ok: true, status: 200, json: async () => window.SEE_INLINE_DIFF }) : fetch("./data/diff.json", { cache: "no-store" })'
    ],
    [
      'fetch("./data/relations.json", { cache: "no-store" })',
      'window.SEE_INLINE_RELATIONS ? Promise.resolve({ ok: true, status: 200, json: async () => window.SEE_INLINE_RELATIONS }) : fetch("./data/relations.json", { cache: "no-store" })'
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
  const dataFiles = ["data/stations-inline.js", "data/stations-bootstrap.js", "data/diff-inline.js"];
  const dataScripts = dataFiles.map((name) => (existsSync(resolve(pub, name)) ? `/* ==== ${name} ==== */${newline}${read(name)}` : ""))
    .concat(`window.SEE_INLINE_RELATIONS = ${escapeInlineJson(relations)};`)
    .concat(`window.SEE_INLINE_FILES = ${escapeInlineJson(inlineFiles.files)};`)
    .concat(offlineFetchShim)
    .join(newline);
  let html = read("index.html");
  const cssMarker = `<link rel="stylesheet" href="styles.css`;
  const cssStart = html.indexOf(cssMarker);
  const cssEnd = cssStart < 0 ? -1 : html.indexOf(">", cssStart);
  if (cssStart < 0 || cssEnd < 0) throw new Error("无法找到 styles.css 链接，未生成独立版");
  const cssClose = "<" + backslash + "/style>";
  html = html.slice(0, cssStart) + `<style>${newline}${replaceAllInsensitive(css, "</style>", cssClose)}${newline}</style>` + html.slice(cssEnd + 1);

  // 第二张样式表（可读性补丁）也必须内联，否则独立版会多一个 404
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
  const appMarker = `<script type="module" src="app.js`;
  const appStart = html.indexOf(appMarker);
  const appEnd = appStart < 0 ? -1 : html.indexOf("</script>", appStart);
  if (appStart < 0 || appEnd < 0) throw new Error("无法找到 app.js 模块标签，未生成独立版");
  const scriptClose = "<" + backslash + "/script>";
  const inlineData = replaceAllInsensitive(dataScripts, "</script>", scriptClose);
  const inlineLib = replaceAllInsensitive(libCode, "</script>", scriptClose);
  const inlineApp = replaceAllInsensitive(appCode, "</script>", scriptClose);
  const embeddedScripts = `<script>${newline}${inlineData}${newline}</script>${newline}<script type="module">${newline}${inlineLib}${newline}${inlineApp}${newline}</script>`;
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
  const check = validateStandaloneHtml(html, { snapshot, relations });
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
