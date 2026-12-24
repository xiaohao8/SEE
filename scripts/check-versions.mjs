#!/usr/bin/env node
// 静态资源版本号自检：index.html 里的 ?v= 必须等于文件内容 sha1 前 8 位。
// 用法：
//   node scripts/check-versions.mjs        # 只检查，不一致则非 0 退出
//   node scripts/check-versions.mjs --fix  # 不一致时自动改写 index.html
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";

const DEFAULT_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export const CHECKED_ASSETS = Object.freeze([
  { file: "styles.css", label: "styles.css" },
  { file: "app.js", label: "app.js" }
]);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function sha1Prefix(content) {
  return createHash("sha1").update(content).digest("hex").slice(0, 8);
}

export function assetHash(rootDir, file) {
  return sha1Prefix(readFileSync(path.join(rootDir, "public", file)));
}

function versionPattern(file) {
  return new RegExp(`${escapeRegExp(file)}\\?v=([0-9a-zA-Z]+)`, "g");
}

export function verifyVersionRefs({ rootDir = DEFAULT_ROOT, html = null, assets = CHECKED_ASSETS } = {}) {
  const htmlText = html ?? readFileSync(path.join(rootDir, "public", "index.html"), "utf8");
  const problems = [];
  const hashes = {};
  for (const asset of assets) {
    const hash = assetHash(rootDir, asset.file);
    hashes[asset.file] = hash;
    const matches = [...htmlText.matchAll(versionPattern(asset.file))];
    if (!matches.length) {
      problems.push(`${asset.label}：index.html 里没找到 ?v= 引用，应添加 ?v=${hash}`);
      continue;
    }
    for (const match of matches) {
      if (match[1] !== hash) {
        problems.push(`${asset.label}：当前 ?v=${match[1]}，应为 ?v=${hash}（内容 SHA-1 前 8 位）`);
      }
    }
  }
  return { ok: problems.length === 0, problems, hashes };
}

export function applyVersionFixes(html, hashes, assets = CHECKED_ASSETS) {
  let next = html;
  for (const asset of assets) {
    next = next.replace(versionPattern(asset.file), `${asset.file}?v=${hashes[asset.file]}`);
  }
  return next;
}

export function main({ rootDir = DEFAULT_ROOT, fix = false } = {}) {
  const htmlPath = path.join(rootDir, "public", "index.html");
  const html = readFileSync(htmlPath, "utf8");
  const report = verifyVersionRefs({ rootDir, html });
  if (report.ok) {
    console.log("版本号自检通过：styles.css / app.js 的 ?v= 与内容哈希一致");
    return { ...report, fixed: false };
  }
  if (fix) {
    writeFileSync(htmlPath, applyVersionFixes(html, report.hashes), "utf8");
    console.log("已自动改写 index.html：");
    for (const problem of report.problems) console.log(`  - ${problem}`);
    return { ...report, fixed: true };
  }
  console.error("版本号自检失败（重新跑 scripts/check-versions.mjs --fix 可自动修）：");
  for (const problem of report.problems) console.error(`  - ${problem}`);
  return { ...report, fixed: false };
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isCli) {
  const report = main({ fix: process.argv.includes("--fix") });
  process.exitCode = report.ok || report.fixed ? 0 : 1;
}
