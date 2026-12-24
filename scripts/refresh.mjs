import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runCollect } from "./collect.mjs";
import { patrolSnapshot } from "./patrol.mjs";
import { validateSnapshot } from "./validate.mjs";
import { buildDiff, trimDiffForInline } from "./lib/diff.mjs";
import { buildPreview } from "./lib/preview.mjs";
import { collectProfiles } from "./lib/profiles.mjs";
import { buildRelationEvidence } from "./lib/relations.mjs";

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function readOptionalJson(filePath, fallback) {
  try {
    return await readJson(filePath);
  } catch (error) {
    if (error?.code === "ENOENT") return fallback;
    throw error;
  }
}

async function readPrevious(filePath) {
  return readOptionalJson(filePath, null);
}

async function writePublishedBundle({ snapshotPath, snapshot, diffPath, diff, previewPath, preview, historyPath, history, relationsPath, relations, profiles = [], inlineFiles = [] }) {
  await mkdir(path.dirname(snapshotPath), { recursive: true });
  await mkdir(path.dirname(diffPath), { recursive: true });
  await mkdir(path.dirname(previewPath), { recursive: true });
  await mkdir(path.dirname(historyPath), { recursive: true });
  await mkdir(path.dirname(relationsPath), { recursive: true });
  const profileTargets = profiles.map(({ path: filePath, data }) => [filePath, data]);
  for (const [filePath] of profileTargets) await mkdir(path.dirname(filePath), { recursive: true });
  const suffix = "." + process.pid + "." + Date.now() + ".tmp";
  const targets = [
    [snapshotPath, snapshot, false],
    [diffPath, diff, false],
    [previewPath, preview, false],
    [historyPath, history, false],
    [relationsPath, relations, false],
    ...profileTargets.map(([filePath, data]) => [filePath, data, false]),
    ...inlineFiles.map(({ path: filePath, content }) => [filePath, content, true])
  ];
  const temps = targets.map(([filePath]) => filePath + suffix);
  const previous = await Promise.all(targets.map(([filePath]) => readFile(filePath).catch((error) => {
    if (error?.code === "ENOENT") return null;
    throw error;
  })));
  try {
    await Promise.all(targets.map(([filePath, value, raw], index) => writeFile(temps[index], raw ? String(value) : JSON.stringify(value, null, 2) + "\n", "utf8")));
    for (let index = 0; index < targets.length; index += 1) await rename(temps[index], targets[index][0]);
  } catch (error) {
    for (const temp of temps) await unlink(temp).catch(() => {});
    for (let index = 0; index < targets.length; index += 1) {
      if (previous[index] === null) await unlink(targets[index][0]).catch(() => {});
      else await writeFile(targets[index][0], previous[index]);
    }
    throw error;
  }
}

function failureResult(stage, error, snapshot = null) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    ok: false,
    stage,
    snapshot,
    validation: { ok: false, errors: [message] },
    error: message
  };
}

export async function runRefresh({
  rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  fetchImpl = fetch,
  now = new Date().toISOString(),
  patrolOptions = {}
} = {}) {
  const outputPath = path.join(rootDir, "public/data/stations.json");
  const diffPath = path.join(rootDir, "public/data/diff.json");
  const previewPath = path.join(rootDir, "public/data/preview.json");
  const historyPath = path.join(rootDir, "public/data/patrol-history.json");
  const relationsPath = path.join(rootDir, "public/data/relations.json");
  const stationsInlinePath = path.join(rootDir, "public/data/stations-inline.js");
  const diffInlinePath = path.join(rootDir, "public/data/diff-inline.js");
  const bootstrapPath = path.join(rootDir, "public/data/stations-bootstrap.js");
  let previousSnapshot = null;
  let previousHistory = null;
  let previousRelations = null;
  try {
    previousSnapshot = await readPrevious(outputPath);
    previousHistory = await readOptionalJson(historyPath, null);
    previousRelations = await readOptionalJson(relationsPath, null);
  } catch (error) {
    return failureResult("load-previous", error);
  }

  let config;
  let seedDoc;
  let connectedDoc;
  try {
    config = await readJson(path.join(rootDir, "config/site.json"));
    seedDoc = await readJson(path.join(rootDir, "data/seed-stations.json"));
    connectedDoc = await readOptionalJson(path.join(rootDir, "data/connected.json"), {
      schemaVersion: 1,
      entries: []
    });
  } catch (error) {
    return failureResult("load", error, previousSnapshot);
  }

  const seedStations = Array.isArray(seedDoc?.stations) ? seedDoc.stations : [];
  const connectedEntries = Array.isArray(connectedDoc?.entries) ? connectedDoc.entries : [];

  let collection;
  try {
    collection = await runCollect({
      config,
      seedStations,
      connectedEntries,
      previousSnapshot,
      fetchImpl,
      now
    });
  } catch (error) {
    return failureResult("collect", error, previousSnapshot);
  }
  if (!collection?.snapshot) {
    return failureResult("collect", new Error("采集阶段未返回快照"), previousSnapshot);
  }
  if (!collection.validation?.ok) {
    return {
      ok: false,
      stage: "collect-validate",
      snapshot: collection.snapshot,
      validation: collection.validation,
      error: "采集快照契约校验失败"
    };
  }
  // A degraded collection describes a failed scan. It must not replace the
  // last valid station index or its corresponding diff report.
  if (collection.snapshot.degraded || collection.snapshot.source?.ok === false) {
    return failureResult(
      "collect",
      new Error(collection.snapshot.degradedReason || collection.snapshot.source?.error || "采集降级"),
      collection.snapshot
    );
  }

  let patrolled;
  try {
    patrolled = await patrolSnapshot({
      snapshot: collection.snapshot,
      connectedEntries,
      config,
      fetchImpl,
      now,
      ...patrolOptions
    });
  } catch (error) {
    return failureResult("patrol", error, collection.snapshot);
  }

  const validation = validateSnapshot(patrolled, {
    seedTopicId: Number(seedStations?.[0]?.topicId) || 616505,
    siteUrl: config.siteUrl
  });
  if (!validation.ok) {
    return { ok: false, stage: "validate", snapshot: patrolled, validation };
  }

  const relations = buildRelationEvidence(patrolled, { computedAt: now });
  const diff = buildDiff({ previousSnapshot, currentSnapshot: patrolled, previousRelations, currentRelations: relations, now });
  const preview = buildPreview({
    config,
    forumTopics: collection.forumTopics,
    currentSnapshot: patrolled,
    now,
    pagesFetched: collection.pagesFetched
  });
  const profiles = await collectProfiles({
    stations: patrolled.stations,
    topics: collection.forumTopics,
    profileTopicIds: Array.isArray(config.profileTopicIds) ? config.profileTopicIds : [],
    fetchImpl,
    collectedAt: now,
    profileDir: path.join(rootDir, "public/data/profiles")
  });
  const profileByTopicId = new Map(profiles.map(({ data }) => [data.topicId, data]));
  patrolled.stations = patrolled.stations.map((station) => {
    const profile = profileByTopicId.get(station.topicId);
    return {
      ...station,
      profilePath: "./data/profiles/topic-" + station.topicId + ".json",
      ...(profile?.author ? { author: profile.author } : {})
    };
  });
  const previousEntries = Array.isArray(previousHistory?.entries) ? previousHistory.entries : [];
  const history = {
    schemaVersion: 1,
    generatedAt: now,
    entries: [...previousEntries, {
      generatedAt: now,
      snapshotGeneratedAt: patrolled.generatedAt,
      total: patrolled.stats.total,
      indexed: patrolled.stats.indexed,
        connected: patrolled.stats.connected,
        linkOk: patrolled.stats.linkOk,
        linkBad: patrolled.stats.linkBad,
        patrolFailures: Array.isArray(patrolled.diagnostics?.patrolFailures)
          ? patrolled.diagnostics.patrolFailures.length
          : 0,
        stations: patrolled.stations.map((station) => ({
        topicId: station.topicId,
        check: station.check.state,
        connection: station.connectionStatus || (station.status === "connected" ? "connected" : "unverified")
      }))
    }].slice(-30)
  };
  const inlineFiles = [
    { path: stationsInlinePath, content: "window.SEE_INLINE_SNAPSHOT = " + JSON.stringify(patrolled, null, 2) + ";\n" },
    { path: diffInlinePath, content: "window.SEE_INLINE_DIFF = " + JSON.stringify(trimDiffForInline(diff), null, 2) + ";\n" },
    { path: bootstrapPath, content: "window.__SEE_BOOTSTRAP__=" + JSON.stringify(patrolled, null, 2) + ";\n" }
  ];
  try {
    await writePublishedBundle({
      snapshotPath: outputPath,
      snapshot: patrolled,
      diffPath,
      diff,
      previewPath,
      preview,
      historyPath,
      history,
      relationsPath,
      relations,
      profiles,
      inlineFiles
    });
  } catch (error) {
    return failureResult("write", error, patrolled);
  }
  return { ok: true, stage: "complete", snapshot: patrolled, validation, diff, relations };
}

export async function main(options = {}) {
  const result = await runRefresh(options);
  if (!result.ok) {
    console.error("refresh 失败（" + result.stage + "）：");
    for (const error of result.validation?.errors ?? [result.error ?? "未知错误"]) console.error("- " + error);
    return result;
  }
    console.log(
      "refresh 完成：" + result.snapshot.stats.total + " 站，ok " + result.snapshot.stats.linkOk + "，失败 " + result.snapshot.stats.linkBad + "，indexed " + result.snapshot.stats.indexed + "，connected " + result.snapshot.stats.connected
    );
    if (Array.isArray(result.snapshot.diagnostics?.patrolFailures) && result.snapshot.diagnostics.patrolFailures.length > 0) {
      console.warn("refresh 巡检失败站点 " + result.snapshot.diagnostics.patrolFailures.length + " 个，失败记录已写入快照；已发布快照仍保留完整站点。");
    }
    return result;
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
