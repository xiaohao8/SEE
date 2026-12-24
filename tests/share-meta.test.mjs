import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applySiteMeta } from "../scripts/lib/site-meta.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const INDEX_PATH = path.join(ROOT, "public", "index.html");
const DIST_PATH = path.join(ROOT, "dist", "see-standalone.html");
const CONFIG_PATH = path.join(ROOT, "config", "site.json");
const html = readFileSync(INDEX_PATH, "utf8");
const config = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));

function metaContent(source, property) {
  const tags = [...source.matchAll(/<meta\b[^>]*>/gi)].map((match) => match[0]);
  const tag = tags.find((text) => new RegExp(`(?:property|name)=["']${property}["']`, "i").test(text));
  return tag?.match(/content=["']([^"']*)["']/i)?.[1] ?? "";
}

function pngSize(filePath) {
  const buffer = readFileSync(filePath);
  assert.equal(buffer.toString("ascii", 12, 16), "IHDR");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test("分享卡 meta 完整且 og:image 指向 public/assets 下 1200×630 PNG", () => {
  for (const property of [
    "description",
    "og:title",
    "og:description",
    "og:image",
    "og:image:width",
    "og:image:height",
    "og:image:alt",
    "og:type",
    "twitter:card"
  ]) {
    assert.ok(metaContent(html, property), `index.html 缺少 ${property}`);
  }
  assert.equal(metaContent(html, "og:image:width"), "1200");
  assert.equal(metaContent(html, "og:image:height"), "630");

  const imageUrl = metaContent(html, "og:image");
  const imagePath = /^https?:/i.test(imageUrl)
    ? path.join(ROOT, "public", decodeURIComponent(new URL(imageUrl).pathname).replace(/^\/+/, ""))
    : path.resolve(path.join(ROOT, "public"), imageUrl);
  assert.ok(existsSync(imagePath), `og:image 文件不存在：${imageUrl}`);
  assert.deepEqual(pngSize(imagePath), { width: 1200, height: 630 });
  assert.ok(statSync(imagePath).size < 300 * 1024, `分享卡应小于 300KB，当前 ${statSync(imagePath).size}B`);
});

test("siteUrl 非空时 og:image / og:url / canonical 使用绝对地址；为空保持相对且不输出 canonical", () => {
  const empty = applySiteMeta(html, "");
  assert.equal(metaContent(empty, "og:image"), "assets/og-cover.png");
  assert.doesNotMatch(empty, /property=["']og:url["']/i);
  assert.doesNotMatch(empty, /rel=["']canonical["']/i);

  const filled = applySiteMeta(html, "https://example.com/see/");
  assert.equal(metaContent(filled, "og:image"), "https://example.com/see/assets/og-cover.png");
  assert.equal(metaContent(filled, "og:url"), "https://example.com/see/");
  assert.match(filled, /<link rel="canonical" href="https:\/\/example\.com\/see\/">/i);
});

test("public/index.html 与独立版的 og:url / canonical / og:image 跟随 siteUrl", () => {
  const siteUrl = String(config.siteUrl ?? "").trim();
  const sources = [html];
  if (existsSync(DIST_PATH)) sources.push(readFileSync(DIST_PATH, "utf8"));

  if (!siteUrl) {
    for (const source of sources) {
      assert.doesNotMatch(source, /property=["']og:url["']/i);
      assert.doesNotMatch(source, /rel=["']canonical["']/i);
      assert.equal(metaContent(source, "og:image"), "assets/og-cover.png");
    }
    return;
  }

  const absoluteImage = new URL("assets/og-cover.png", siteUrl).href;
  for (const source of sources) {
    assert.equal(metaContent(source, "og:url"), siteUrl);
    assert.equal(metaContent(source, "og:image"), absoluteImage);
    assert.match(source, new RegExp(`<link rel="canonical" href="${siteUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}">`, "i"));
  }
});