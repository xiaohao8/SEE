#!/usr/bin/env node
// 同源扩站：保留上一版站点，从公开赛区较新分页补足目标数量。
// 只更新 config 与扩展计划；正式快照仍由 scripts/refresh.mjs 原子发布。
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runCollect } from "./collect.mjs";
import { buildSnapshot } from "./lib/snapshot.mjs";

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function writeJsonAtomic(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.tmp`;
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temp, filePath);
}

export async function planExpansion({
  rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  target = 100,
  pages = 4,
  fetchImpl = fetch,
  now = new Date().toISOString(),
  write = true
} = {}) {
  if (!Number.isInteger(target) || target < 2) throw new Error("target 必须是 ≥2 的整数");
  if (!Number.isInteger(pages) || pages < 1) throw new Error("pages 必须是正整数");
  const configPath = path.join(rootDir, "config/site.json");
  const snapshotPath = path.join(rootDir, "public/data/stations.json");
  const config = await readJson(configPath);
  const previousSnapshot = await readJson(snapshotPath);
  const seedDoc = await readJson(path.join(rootDir, "data/seed-stations.json"));
  const seedStations = Array.isArray(seedDoc?.stations) ? seedDoc.stations : [];
  const previousTotal = Array.isArray(previousSnapshot?.stations) ? previousSnapshot.stations.length : 0;
  if (previousTotal >= target) return { ok: true, unchanged: true, previousTotal, targetTotal: previousTotal, added: [] };

  const collected = await runCollect({
    config: { ...config, maxPages: pages, stationLimit: undefined },
    seedStations,
    previousSnapshot,
    fetchImpl,
    now,
    maxPages: pages
  });
  if (collected.snapshot?.degraded) throw new Error(collected.snapshot.degradedReason || "采集降级");
  const expanded = buildSnapshot({
    config: { ...config, stationLimit: target, maxPages: pages },
    seedStations,
    forumTopics: collected.forumTopics,
    previousSnapshot,
    now,
    pagesFetched: collected.pagesFetched
  });
  const previousIds = new Set(previousSnapshot.stations.map((station) => Number(station.topicId)));
  const added = expanded.stations
    .filter((station) => !previousIds.has(Number(station.topicId)))
    .map((station) => ({
      topicId: station.topicId,
      title: station.title,
      url: station.url,
      publishedAt: station.publishedAt
    }));
  if (expanded.stations.length > target) throw new Error(`扩展结果 ${expanded.stations.length} 超过目标 ${target}`);
  const nextConfig = {
    ...config,
    maxPages: pages,
    stationLimit: target,
    profileTopicIds: expanded.stations.map((station) => station.topicId)
  };
  const plan = {
    schemaVersion: 1,
    generatedAt: now,
    sourceCategoryUrl: config.categoryUrl,
    previousTotal,
    targetTotal: expanded.stations.length,
    pagesFetched: collected.pagesFetched,
    added
  };
  if (write) {
    await writeJsonAtomic(configPath, nextConfig);
    await writeJsonAtomic(path.join(rootDir, "data/expansion-plan.json"), plan);
  }
  return { ok: true, unchanged: false, previousTotal, targetTotal: expanded.stations.length, added, plan, config: nextConfig };
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  const args = process.argv.slice(2);
  const valueAfter = (flag, fallback) => {
    const index = args.indexOf(flag);
    return index >= 0 ? Number(args[index + 1]) : fallback;
  };
  planExpansion({
    target: valueAfter("--target", 100),
    pages: valueAfter("--pages", 4),
    write: !args.includes("--dry")
  })
    .then((result) => {
      console.log(`扩展计划：${result.previousTotal} → ${result.targetTotal} 站，新增 ${result.added.length} 站`);
      for (const station of result.added) console.log(`+ ${station.topicId} ${station.title}`);
      if (args.includes("--dry")) console.log("dry-run：未写配置或计划文件");
      else console.log("已更新 config/site.json 与 data/expansion-plan.json；下一步运行 npm run refresh");
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}