import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cleanText, decodeHtmlEntities, normalizeIsoDate } from "./lib/normalize.mjs";
import { isSafeHttpUrl } from "./lib/url.mjs";

/**
 * 逐站抓取原帖首帖，写出 public/data/profiles/topic-<id>.json。
 *
 * 与 scripts/lib/profiles.mjs 的区别：
 *  - 走 Discourse 的 /t/topic/<id>.json（首帖 cooked），而不是整页 HTML，
 *    正文里不会再混进页头、页脚、Discourse 提示和 session id 噪声。
 *  - 重跑时保留已有的抽取字段（problem / audience / interaction / technology /
 *    barrier / boundary / extraction），抓取只刷新 content / media / contentHash，不覆盖人工核验结果。
 *
 * 用法：
 *   node scripts/collect-profiles.mjs                # 抓 config.profileTopicIds 里的站（为空则全部）
 *   node scripts/collect-profiles.mjs --ids 616505,617107
 *   node scripts/collect-profiles.mjs --dry          # 只报告将写多少份，不落盘
 */

export const PROFILE_SCHEMA_VERSION = 1;
export const EXTRACTED_FIELD_KEYS = ["problem", "audience", "interaction", "technology", "barrier", "boundary"];

const TIMEOUT_MS = 15000;
const DEFAULT_DELAY_MS = 350;
const TEXT_LIMIT = 12000;

function hashContent(value) {
  return createHash("sha256").update(value).digest("hex");
}

function firstPost(page) {
  const posts = page?.post_stream?.posts;
  if (!Array.isArray(posts) || posts.length === 0) return null;
  // posts[0] 是首帖；只读首帖，不把回帖内容混进档案。
  return posts[0];
}

function classifyLinks(links) {
  const images = links.filter((url) => /\.(?:png|jpe?g|gif|webp|svg)(?:\?|$)/i.test(url));
  const videos = links.filter((url) => /\.(?:mp4|webm|mov)(?:\?|$)|bilibili\.com|youtube\.com/i.test(url));
  const experienceLinks = links.filter((url) => {
    if (images.includes(url) || videos.includes(url)) return false;
    try {
      const hostname = new URL(url).hostname;
      return !hostname.endsWith("forum.trae.cn") && !/trae-forum-cdn|discourse\.org|my\.feishu\.cn|pan\.baidu\.com/i.test(url);
    } catch { return false; }
  });
  return { images, videos, experienceLinks };
}

function linksFromCooked(cooked) {
  const values = [];
  const pattern = /(?:href|src)\s*=\s*["']([^"']+)["']/gi;
  for (const match of String(cooked).matchAll(pattern)) {
    const value = decodeHtmlEntities(match[1]).trim();
    if (isSafeHttpUrl(value)) values.push(value);
  }
  return [...new Set(values)];
}

/** 把首帖 cooked HTML 解析成档案主体。纯函数，方便测试。 */
export function parseFirstPost({ station, page, collectedAt, previous = null }) {
  const post = firstPost(page);
  if (!post) throw new Error("接口返回里没有首帖（post_stream.posts 为空）");
  const cooked = String(post.cooked || "");
  let text = cleanText(cooked, TEXT_LIMIT);
  if (!text) throw new Error("首帖正文为空（可能已被作者删除）");

  const allLinks = linksFromCooked(cooked);
  const media = classifyLinks(allLinks);
  const contentHash = hashContent(`${text}\n${JSON.stringify(media)}`);
  const changed = previous?.contentHash !== contentHash;

  const data = {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    topicId: station.topicId,
    sourceUrl: station.url,
    sourceUpdatedAt: normalizeIsoDate(page?.last_posted_at || page?.created_at || post.updated_at || null),
    collectedAt,
    contentHash,
    previousVersion: changed && previous?.collectedAt ? previous.collectedAt : null,
    collectionStatus: "ok",
    author: cleanText(page?.details?.created_by?.username || post.username || "", 120) || null,
    mediaStatus: {
      images: media.images.length,
      videos: media.videos.length,
      experienceLinks: media.experienceLinks.length,
      sourceLinks: allLinks.length
    },
    content: {
      text,
      excerpt: cleanText(text, 320),
      title: cleanText(page?.title || station.title, 200),
      postUrl: station.url
    },
    media,
    source: {
      url: station.url,
      collectedAt,
      method: "public-json-first-post"
    }
  };

  // 抓取只刷新原文；已抽取的字段原样搬过去，不丢、不改。
  for (const key of EXTRACTED_FIELD_KEYS) {
    if (typeof previous?.[key] === "string" && previous[key].trim()) data[key] = previous[key];
  }
  if (previous?.extraction && typeof previous.extraction === "object") data.extraction = previous.extraction;
  return data;
}

export function failedProfile({ station, collectedAt, previous = null, reason }) {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    topicId: station.topicId,
    sourceUrl: station.url,
    sourceUpdatedAt: null,
    collectedAt,
    contentHash: previous?.contentHash || null,
    previousVersion: previous?.collectedAt || null,
    collectionStatus: "unreachable",
    author: previous?.author || null,
    collectionError: cleanText(String(reason || "未知原因"), 300),
    mediaStatus: { images: 0, videos: 0, experienceLinks: 0, sourceLinks: 0 },
    content: {
      text: previous?.content?.text || "",
      excerpt: previous?.content?.excerpt || "",
      title: station.title,
      postUrl: station.url
    },
    media: previous?.media || { images: [], videos: [], experienceLinks: [] },
    source: { url: station.url, collectedAt, method: "public-json-first-post" }
  };
}

async function readJson(filePath) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

async function writeJsonAtomic(filePath, data) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await rename(tempPath, filePath);
}

async function fetchJson(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: "application/json" }
    });
    if (!response?.ok) throw new Error(`HTTP ${response?.status ?? "无响应"}`);
    return await response.json();
  } catch (error) {
    if (error?.name === "AbortError") throw new Error(`请求超时（${timeoutMs}ms）`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function topicJsonUrl(station) {
  const id = Number(station.topicId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`topicId 非法：${station.topicId}`);
  return `https://forum.trae.cn/t/topic/${id}.json`;
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export async function main({
  rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  fetchImpl = fetch,
  ids = null,
  dryRun = false,
  now = new Date().toISOString(),
  delayMs = DEFAULT_DELAY_MS
} = {}) {
  const config = await readJson(path.join(rootDir, "config/site.json"));
  const snapshot = await readJson(path.join(rootDir, "public/data/stations.json"));
  const stations = Array.isArray(snapshot?.stations) ? snapshot.stations : [];
  if (stations.length === 0) throw new Error("public/data/stations.json 里没有站点，先跑 npm run collect");

  const configIds = Array.isArray(config?.profileTopicIds) ? config.profileTopicIds.map(Number) : [];
  const wanted = ids?.length ? new Set(ids.map(Number)) : configIds.length ? new Set(configIds) : null;
  const targets = wanted ? stations.filter((station) => wanted.has(Number(station.topicId))) : stations;
  const profileDir = path.join(rootDir, "public/data/profiles");

  const results = [];
  for (const station of targets) {
    const filePath = path.join(profileDir, `topic-${station.topicId}.json`);
    const previous = await readJson(filePath);
    try {
      const page = await fetchJson(topicJsonUrl(station), TIMEOUT_MS);
      const data = parseFirstPost({ station, page, collectedAt: now, previous });
      if (!dryRun) await writeJsonAtomic(filePath, data);
      results.push({ topicId: station.topicId, status: "ok", chars: data.content.text.length, previous: Boolean(previous) });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      results.push({ topicId: station.topicId, status: "failed", reason });
      // 抓不到就保留旧文件（如果有），绝不写一份空档案冒充成功。
      if (!previous && !dryRun) await writeJsonAtomic(filePath, failedProfile({ station, collectedAt: now, reason }));
    }
    if (delayMs > 0) await sleep(delayMs);
  }

  const ok = results.filter((row) => row.status === "ok").length;
  const failed = results.filter((row) => row.status === "failed");
  console.log(`档案采集：成功 ${ok} / 目标 ${results.length}${dryRun ? "（dry-run，未写盘）" : ""}`);
  if (failed.length) {
    console.error(`失败 ${failed.length} 站：`);
    for (const row of failed) console.error(`- ${row.topicId}: ${row.reason}`);
  }
  return { ok, total: results.length, results, failed };
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  const args = process.argv.slice(2);
  const idsIndex = args.indexOf("--ids");
  const ids = idsIndex >= 0 ? String(args[idsIndex + 1] || "").split(",").map((value) => Number(value.trim())).filter(Boolean) : null;
  main({ ids, dryRun: args.includes("--dry") })
    .then(({ failed }) => { process.exitCode = failed.length ? 1 : 0; })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}