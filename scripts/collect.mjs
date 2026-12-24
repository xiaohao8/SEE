import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildDegradedSnapshot, buildSnapshot } from "./lib/snapshot.mjs";
import { validateSnapshot } from "./validate.mjs";

const TIMEOUT_MS = 8000;
const MAX_PAGES = 2;

async function fetchJson(fetchImpl, url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { accept: "application/json" }
    });
    if (!response || !response.ok) {
      throw new Error(`HTTP ${response?.status ?? "无响应"}`);
    }
    try {
      return await response.json();
    } catch {
      throw new Error("响应不是合法 JSON");
    }
  } catch (error) {
    if (error?.name === "AbortError") throw new Error(`请求超时（${timeoutMs}ms）`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchForumTopics({ fetchImpl, categoryUrl, maxPages, timeoutMs }) {
  const baseUrl = categoryUrl.replace(/\.json$/i, "");
  const topics = [];
  let pagesFetched = 0;

  for (let page = 0; page < maxPages; page += 1) {
    const url = page === 0 ? `${baseUrl}.json` : `${baseUrl}.json?page=${page}`;
    const payload = await fetchJson(fetchImpl, url, timeoutMs);
    const topicList = payload?.topic_list;
    const pageTopics = Array.isArray(topicList?.topics) ? topicList.topics : null;
    if (!pageTopics) throw new Error(`分类接口第 ${page} 页缺少 topic_list.topics`);
    if (page === 0 && pageTopics.length === 0) throw new Error("分类页返回空列表");

    topics.push(...pageTopics);
    pagesFetched += 1;

    if (pageTopics.length === 0 || !topicList.more_topics_url) break;
  }

  return { topics, pagesFetched };
}

export async function runCollect({
  config,
  seedStations,
  connectedEntries = [],
  previousSnapshot = null,
  fetchImpl = fetch,
  now = new Date().toISOString(),
  maxPages = MAX_PAGES,
  timeoutMs = TIMEOUT_MS
} = {}) {
  let snapshot;
  let forumTopics = [];
  let pagesFetched = 0;
  const effectiveMaxPages = Number.isInteger(config?.maxPages) && config.maxPages > 0 ? config.maxPages : maxPages;
  try {
    const result = await fetchForumTopics({
      fetchImpl,
      categoryUrl: config.categoryUrl,
      maxPages: effectiveMaxPages,
      timeoutMs
    });
    forumTopics = result.topics;
    pagesFetched = result.pagesFetched;
    snapshot = buildSnapshot({
      config,
      seedStations,
      forumTopics,
      connectedEntries,
      previousSnapshot,
      now,
      pagesFetched
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    snapshot = buildDegradedSnapshot({
      config,
      seedStations,
      connectedEntries,
      previousSnapshot,
      now,
      reason: `采集失败：${reason}`
    });
  }

  const seedTopicId = Number(seedStations?.[0]?.topicId) || 616505;
  const validation = validateSnapshot(snapshot, { seedTopicId });
  return { snapshot, validation, forumTopics, pagesFetched };
}

async function readJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function readPreviousSnapshot(filePath) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch {
    return null;
  }
}

async function fileExists(filePath) {
  try {
    await readFile(filePath);
    return true;
  } catch {
    return false;
  }
}

async function writeJsonAtomic(filePath, data) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await rename(tempPath, filePath);
}

export async function main({
  rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  fetchImpl = fetch
} = {}) {
  const config = await readJsonFile(path.join(rootDir, "config/site.json"));
  const seedDoc = await readJsonFile(path.join(rootDir, "data/seed-stations.json"));

  let connectedDoc = { schemaVersion: 1, entries: [] };
  try {
    connectedDoc = await readJsonFile(path.join(rootDir, "data/connected.json"));
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }

  const outputPath = path.join(rootDir, "public/data/stations.json");
  const previousSnapshot = await readPreviousSnapshot(outputPath);

  const { snapshot, validation } = await runCollect({
    config,
    seedStations: Array.isArray(seedDoc?.stations) ? seedDoc.stations : [],
    connectedEntries: Array.isArray(connectedDoc?.entries) ? connectedDoc.entries : [],
    previousSnapshot,
    fetchImpl
  });

  if (!validation.ok) {
    console.error("契约校验失败，未写入 stations.json：");
    for (const error of validation.errors) console.error(`- ${error}`);
    return { ok: false, snapshot, validation };
  }

  // A degraded snapshot describes a failed scan. It must never replace an
  // existing valid station index, so keep the prior file untouched when one
  // already exists. On a first run with no history, still write the degraded
  // record so the product remains loadable with an explicit failure marker.
  if (snapshot.degraded && (await fileExists(outputPath))) {
    console.warn(
      `采集降级，未写入 stations.json：${snapshot.degradedReason}（保留既有站点池；历史站点不受影响）`
    );
    return { ok: false, snapshot, validation, degraded: true };
  }

  await writeJsonAtomic(outputPath, snapshot);

  if (snapshot.degraded) {
    console.warn(`已写入降级快照：${snapshot.degradedReason}（站点 ${snapshot.stats.total} 个）`);
    return { ok: true, snapshot, validation, degraded: true };
  }
  console.log(
    `已写入快照：${snapshot.stats.total} 站（indexed ${snapshot.stats.indexed} / connected ${snapshot.stats.connected}），跳过索引条目 ${snapshot.diagnostics.skippedIndexEntries}`
  );
  return { ok: true, snapshot, validation };
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  main()
    .then(({ ok }) => {
      process.exitCode = ok ? 0 : 1;
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
