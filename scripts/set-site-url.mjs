import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isSafeHttpUrl } from "./lib/url.mjs";
import { applySiteMeta } from "./lib/site-meta.mjs";

/**
 * 回填 config/site.json 的 siteUrl。
 *
 * 为什么单独做成脚本：siteUrl 是「正式公开访问地址」，只能来自一次真实部署
 * 返回的地址（CI 里由 deploy-pages 的 page_url 提供）。没有真实地址时保持空字符串，
 * 不写占位、不写猜测的域名 —— validate.mjs 允许 siteUrl 为空，但不允许它是假的。
 *
 * 用法：
 *   node scripts/set-site-url.mjs https://example.github.io/SEE/          # 仅在为空时写入
 *   node scripts/set-site-url.mjs https://example.github.io/SEE/ --force   # 覆盖已有值
 *   node scripts/set-site-url.mjs --show
 */

export function normalizeSiteUrl(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  if (!isSafeHttpUrl(raw.trim())) return null;
  const url = new URL(raw.trim());
  // 子路径部署时尾斜杠不能丢：页面里的 ./data/... 相对路径依赖它。
  if (!url.pathname.endsWith("/")) url.pathname = `${url.pathname}/`;
  url.hash = "";
  url.search = "";
  return url.href;
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function main() {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const configPath = path.join(rootDir, "config/site.json");
  const args = process.argv.slice(2);
  const config = await readJson(configPath);

  if (args.includes("--show") || args.length === 0) {
    console.log(`siteUrl = ${JSON.stringify(config.siteUrl ?? "")}`);
    process.exitCode = 0;
    return;
  }

  const raw = args.find((arg) => !arg.startsWith("--"));
  const next = normalizeSiteUrl(raw);
  if (!next) {
    console.error(`不是合法的 http/https 地址：${raw ?? "（缺失）"}`);
    process.exitCode = 2;
    return;
  }
  const current = normalizeSiteUrl(config.siteUrl);
  if (current === next) {
    console.log(`siteUrl 未变化：${next}`);
    return;
  }
  if (current && !args.includes("--force")) {
    console.error(`siteUrl 已是 ${current}，换地址需要显式 --force（避免部署脚本悄悄改写正式地址）`);
    process.exitCode = 3;
    return;
  }
  config.siteUrl = next;
  const tempPath = `${configPath}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  await rename(tempPath, configPath);
  const indexPath = path.join(rootDir, "public/index.html");
  const indexHtml = await readFile(indexPath, "utf8");
  await writeFile(indexPath, applySiteMeta(indexHtml, next), "utf8");
  console.log(`siteUrl 已从 ${JSON.stringify(config.siteUrl === next && current ? current : "")} 写入：${next}`);
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}