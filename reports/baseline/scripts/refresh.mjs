import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runCollect } from "./collect.mjs";
import { patrolSnapshot } from "./patrol.mjs";
import { validateSnapshot } from "./validate.mjs";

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

async function writeAtomic(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(tempPath, filePath);
}

export async function runRefresh({
  rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  fetchImpl = fetch,
  now = new Date().toISOString(),
  patrolOptions = {}
} = {}) {
  const config = await readJson(path.join(rootDir, "config/site.json"));
  const seedDoc = await readJson(path.join(rootDir, "data/seed-stations.json"));
  const connectedDoc = await readOptionalJson(path.join(rootDir, "data/connected.json"), {
    schemaVersion: 1,
    entries: []
  });
  const outputPath = path.join(rootDir, "public/data/stations.json");
  const previousSnapshot = await readPrevious(outputPath);
  const seedStations = Array.isArray(seedDoc?.stations) ? seedDoc.stations : [];
  const connectedEntries = Array.isArray(connectedDoc?.entries) ? connectedDoc.entries : [];

  const collection = await runCollect({
    config,
    seedStations,
    connectedEntries,
    previousSnapshot,
    fetchImpl,
    now
  });
  const patrolled = await patrolSnapshot({
    snapshot: collection.snapshot,
    connectedEntries,
    fetchImpl,
    now,
    ...patrolOptions
  });
  const validation = validateSnapshot(patrolled, {
    seedTopicId: Number(seedStations?.[0]?.topicId) || 616505
  });
  if (!validation.ok) {
    return { ok: false, stage: "validate", snapshot: patrolled, validation };
  }

  await writeAtomic(outputPath, patrolled);
  return { ok: true, stage: "complete", snapshot: patrolled, validation };
}

export async function main(options = {}) {
  const result = await runRefresh(options);
  if (!result.ok) {
    console.error(`refresh 失败（${result.stage}）：`);
    for (const error of result.validation.errors) console.error(`- ${error}`);
    return result;
  }
  console.log(
    `refresh 完成：${result.snapshot.stats.total} 站，ok ${result.snapshot.stats.linkOk}，失败 ${result.snapshot.stats.linkBad}，indexed ${result.snapshot.stats.indexed}，connected ${result.snapshot.stats.connected}`
  );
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
