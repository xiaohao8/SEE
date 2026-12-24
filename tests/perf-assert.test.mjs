import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHECKED_ASSETS, verifyVersionRefs } from "../scripts/check-versions.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const DIST = path.join(ROOT, "dist", "see-standalone.html");
const INDEX = path.join(ROOT, "public", "index.html");
const MAX_STANDALONE_BYTES = 1.5 * 1024 * 1024;
const MAX_INDEX_RESOURCES = 20;

const RESOURCE_ATTRS = {
  script: ["src"],
  link: ["href"],
  img: ["src", "srcset"],
  iframe: ["src"],
  source: ["src", "srcset"],
  video: ["src", "poster"],
  audio: ["src"],
  embed: ["src"],
  object: ["data"],
  track: ["src"]
};

function parseAttributes(text) {
  const attributes = new Map();
  const pattern = /([a-zA-Z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  for (const match of text.matchAll(pattern)) {
    attributes.set(match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

function withoutScriptBodies(html) {
  // 保留 <script src> 开标签，只移除脚本正文，避免把内联 JS 里的资源模板当成 HTML。
  return html.replace(/<script\b([^>]*)>[\s\S]*?<\/script>/gi, (_, attrs) => `<script${attrs}></script>`);
}

function cssUrls(text) {
  const urls = [];
  const pattern = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
  for (const match of text.matchAll(pattern)) {
    const value = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (value) urls.push(value);
  }
  return urls;
}

function collectResourceRefs(html) {
  const refs = [];
  const markup = withoutScriptBodies(html);
  const tagPattern = /<(script|link|img|iframe|source|video|audio|embed|object|track)\b([^>]*)>/gi;
  for (const match of markup.matchAll(tagPattern)) {
    const tag = match[1].toLowerCase();
    const attrs = parseAttributes(match[2]);
    // canonical 只声明规范地址，不会发起资源加载；siteUrl 非空时它应保留在产物中。
    if (tag === "link" && (attrs.get("rel") || "").toLowerCase() === "canonical") continue;
    for (const attrName of RESOURCE_ATTRS[tag] ?? []) {
      const raw = attrs.get(attrName);
      if (raw === undefined) continue;
      if (attrName === "srcset") {
        for (const candidate of raw.split(",")) {
          const [url] = candidate.trim().split(/\s+/);
          if (url) refs.push({ tag, attr: attrName, value: url });
        }
      } else if (raw.trim()) {
        refs.push({ tag, attr: attrName, value: raw.trim() });
      }
    }
  }
  for (const match of markup.matchAll(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    for (const value of cssUrls(match[1] ?? match[2] ?? "")) {
      refs.push({ tag: "style-attr", attr: "url", value });
    }
  }
  for (const match of markup.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    for (const value of cssUrls(match[1])) refs.push({ tag: "style", attr: "url", value });
  }
  return refs;
}

function isExternalResource(value) {
  return /^(?:https?:)?\/\//i.test(value.trim());
}

test("dist/see-standalone.html 体积小于 1.5MB", () => {
  const stats = statSync(DIST);
  assert.ok(stats.isFile(), "dist/see-standalone.html 不存在或不是文件");
  const megabytes = stats.size / 1024 / 1024;
  assert.ok(
    stats.size < MAX_STANDALONE_BYTES,
    `dist/see-standalone.html 当前 ${stats.size} 字节（${megabytes.toFixed(3)} MB），应小于 1.5MB`
  );
});

test("dist/see-standalone.html 不引用 http(s) 外链资源", () => {
  const external = collectResourceRefs(readFileSync(DIST, "utf8")).filter((ref) => isExternalResource(ref.value));
  assert.deepEqual(
    external,
    [],
    `发现外链资源：${external.map((ref) => `<${ref.tag} ${ref.attr}="${ref.value}">`).join("；")}`
  );
});

test("public/index.html 引用资源数不超过 20", () => {
  const refs = collectResourceRefs(readFileSync(INDEX, "utf8"));
  assert.ok(refs.length > 0, "public/index.html 未解析到任何资源引用");
  assert.ok(
    refs.length <= MAX_INDEX_RESOURCES,
    `public/index.html 当前引用 ${refs.length} 个资源（上限 ${MAX_INDEX_RESOURCES}）：` +
      refs.map((ref) => `${ref.tag}[${ref.attr}]=${ref.value}`).join("；")
  );
});

test("index.html 受 check-versions 管理的 ?v= 均为内容哈希", () => {
  // 直接复用 check-versions 的 CHECKED_ASSETS 清单与 SHA-1 前 8 位算法。
  const report = verifyVersionRefs({ rootDir: ROOT });
  assert.equal(report.ok, true, report.problems.join("\n"));
  assert.deepEqual(Object.keys(report.hashes).sort(), CHECKED_ASSETS.map((asset) => asset.file).sort());
});