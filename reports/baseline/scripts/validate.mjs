import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FALLBACK_URL, isSafeHttpUrl, topicIdFromUrl } from "./lib/url.mjs";

const STATION_KEYS = new Set([
  "id",
  "similarity",
  "visibilityScore",
  "seq",
  "topicId",
  "title",
  "url",
  "source",
  "status",
  "track",
  "summary",
  "author",
  "publishedAt",
  "tags",
  "discoveredAt",
  "lastCheckedAt",
  "check",
  "connection"
]);
const CHECK_KEYS = new Set(["state", "httpStatus", "reason"]);
const CONNECTION_KEYS = new Set(["evidenceUrl", "markerText", "verifiedAt"]);
const DIAGNOSTIC_ITEM_KEYS = new Set(["topicId", "reason"]);
const DIAGNOSTICS_KEYS = new Set([
  "connectionPending",
  "connectionDowngraded",
  "skippedIndexEntries",
  "skippedConnectionEntries"
]);
const STATS_KEYS = new Set(["total", "indexed", "connected", "linkOk", "linkBad"]);
const CHECK_STATES = new Set(["ok", "unverified", "unreachable", "timeout", "invalid"]);
const STATION_SOURCES = new Set(["seed", "forum-index", "manual"]);
const STATION_STATUSES = new Set(["indexed", "connected"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoDate(value) {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isPositiveInt(value) {
  return Number.isInteger(value) && value > 0;
}

function unknownKeys(object, allowed) {
  return Object.keys(object).filter((key) => !allowed.has(key));
}

function validateDiagnosticList(diagnostics, name, add) {
  const list = diagnostics[name];
  const ids = new Set();
  if (!Array.isArray(list)) {
    add(`diagnostics.${name} 必须是数组`);
    return ids;
  }
  list.forEach((item, index) => {
    const prefix = `diagnostics.${name}[${index}]`;
    if (!isPlainObject(item)) {
      add(`${prefix} 必须是对象`);
      return;
    }
    const extra = unknownKeys(item, DIAGNOSTIC_ITEM_KEYS);
    if (extra.length > 0) add(`${prefix} 存在未知字段: ${extra.join(",")}`);
    if (!isPositiveInt(item.topicId)) {
      add(`${prefix}.topicId 必须是正整数`);
    } else if (ids.has(item.topicId)) {
      add(`${prefix}.topicId 重复: ${item.topicId}`);
    } else {
      ids.add(item.topicId);
    }
    if (!isNonEmptyString(item.reason)) add(`${prefix}.reason 必须是非空字符串`);
  });
  return ids;
}

export function validateSnapshot(snapshot, { seedTopicId = 616505 } = {}) {
  const errors = [];
  const add = (message) => errors.push(message);

  if (!isPlainObject(snapshot)) {
    return { ok: false, errors: ["快照必须是 JSON 对象"] };
  }

  if (snapshot.schemaVersion !== 1) add("schemaVersion 必须为 1");
  if (!isIsoDate(snapshot.generatedAt)) add("generatedAt 必须是合法 ISO 时间");
  if (snapshot.fallbackUrl !== FALLBACK_URL) add(`fallbackUrl 必须等于 ${FALLBACK_URL}`);
  if (!isNonEmptyString(snapshot.track)) add("track 必须是非空字符串");
  if (typeof snapshot.degraded !== "boolean") add("degraded 必须是布尔值");
  if (snapshot.degraded === true) {
    if (!isNonEmptyString(snapshot.degradedReason)) add("degraded=true 时 degradedReason 必须非空");
  } else if (snapshot.degraded === false) {
    if (snapshot.degradedReason !== null) add("degraded=false 时 degradedReason 必须为 null");
  }

  if (!isPlainObject(snapshot.source)) {
    add("source 必须是对象");
  } else {
    const source = snapshot.source;
    if (source.kind !== "discourse-json") add("source.kind 必须为 discourse-json");
    if (typeof source.categoryUrl !== "string" || !isSafeHttpUrl(source.categoryUrl)) {
      add("source.categoryUrl 必须是合法的 http/https 地址");
    }
    if (!isIsoDate(source.fetchedAt)) add("source.fetchedAt 必须是合法 ISO 时间");
    if (!Number.isInteger(source.pagesFetched) || source.pagesFetched < 0) {
      add("source.pagesFetched 必须是非负整数");
    }
    if (typeof source.ok !== "boolean") {
      add("source.ok 必须是布尔值");
    } else {
      if (source.ok === true && source.error !== null) add("source.ok=true 时 source.error 必须为 null");
      if (source.ok === false && !isNonEmptyString(source.error)) {
        add("source.ok=false 时 source.error 必须非空");
      }
      if (snapshot.degraded === true && source.ok !== false) {
        add("degraded=true 时 source.ok 必须为 false");
      }
      if (source.ok === false && snapshot.degraded !== true) {
        add("source.ok=false 时 degraded 必须为 true");
      }
    }
  }

  const pendingIds = new Set();
  const downgradedIds = new Set();
  if (!isPlainObject(snapshot.diagnostics)) {
    add("diagnostics 必须是对象");
  } else {
    const diagnostics = snapshot.diagnostics;
    const extra = unknownKeys(diagnostics, DIAGNOSTICS_KEYS);
    if (extra.length > 0) add(`diagnostics 存在未知字段: ${extra.join(",")}`);
    const pending = validateDiagnosticList(diagnostics, "connectionPending", add);
    const downgraded = validateDiagnosticList(diagnostics, "connectionDowngraded", add);
    for (const id of pending) pendingIds.add(id);
    for (const id of downgraded) downgradedIds.add(id);
    for (const id of pendingIds) {
      if (downgradedIds.has(id)) {
        add(`topicId ${id} 不能同时出现在 connectionPending 与 connectionDowngraded`);
      }
    }
    if (!Number.isInteger(diagnostics.skippedIndexEntries) || diagnostics.skippedIndexEntries < 0) {
      add("diagnostics.skippedIndexEntries 必须是非负整数");
    }
    if (
      !Number.isInteger(diagnostics.skippedConnectionEntries) ||
      diagnostics.skippedConnectionEntries < 0
    ) {
      add("diagnostics.skippedConnectionEntries 必须是非负整数");
    }
  }

  if (!Array.isArray(snapshot.stations) || snapshot.stations.length === 0) {
    add("stations 必须是非空数组");
    return { ok: errors.length === 0, errors };
  }

  const stations = snapshot.stations;
  const seenIds = new Set();
  const seenTopicIds = new Set();
  const connectedIds = new Set();

  stations.forEach((station, index) => {
    const prefix = `stations[${index}]`;
    if (!isPlainObject(station)) {
      add(`${prefix} 必须是对象`);
      return;
    }

    const extra = unknownKeys(station, STATION_KEYS);
    if (extra.length > 0) {
      add(`${prefix} 存在未知字段（降级原因请写顶层 diagnostics）: ${extra.join(",")}`);
    }

    if (station.seq !== index) add(`${prefix}.seq 必须为 ${index}`);

    if (!isPositiveInt(station.topicId)) {
      add(`${prefix}.topicId 必须是正整数`);
    } else {
      if (station.id !== `topic-${station.topicId}`) add(`${prefix}.id 必须为 topic-${station.topicId}`);
      if (seenTopicIds.has(station.topicId)) add(`${prefix}.topicId 重复: ${station.topicId}`);
      seenTopicIds.add(station.topicId);
    }
    if (typeof station.id === "string") {
      if (seenIds.has(station.id)) add(`${prefix}.id 重复: ${station.id}`);
      seenIds.add(station.id);
    } else {
      add(`${prefix}.id 必须是字符串`);
    }

    if (!isNonEmptyString(station.title)) add(`${prefix}.title 必须是非空字符串`);
    else if (Array.from(station.title).length > 200) add(`${prefix}.title 超过 200 字`);

    if (typeof station.url !== "string" || !isSafeHttpUrl(station.url)) {
      add(`${prefix}.url 必须是合法的 http/https 地址`);
    } else if (station.topicId !== topicIdFromUrl(station.url)) {
      add(`${prefix}.url 与 topicId 不一致`);
    }

    if (!STATION_SOURCES.has(station.source)) add(`${prefix}.source 不合法: ${String(station.source)}`);
    if (!STATION_STATUSES.has(station.status)) add(`${prefix}.status 不合法: ${String(station.status)}`);

    if (index === 0) {
      if (station.source !== "seed") add("stations[0] 必须来自 seed");
      if (station.topicId !== seedTopicId) add(`stations[0].topicId 必须为 ${seedTopicId}`);
    } else if (station.source === "seed") {
      add(`${prefix}: seed 站只能出现在 stations[0]`);
    }

    if (!isNonEmptyString(station.track)) add(`${prefix}.track 必须是非空字符串`);
    if (!Number.isInteger(station.visibilityScore) || station.visibilityScore < 0 || station.visibilityScore > 100) {
      add(`${prefix}.visibilityScore 必须是 0-100 的整数`);
    }
    if (!isPlainObject(station.similarity)) {
      add(`${prefix}.similarity 必须是对象`);
    } else {
      const related = station.similarity.relatedTopicIds;
      if (
        !Array.isArray(related) ||
        related.length > 3 ||
        related.some((topicId) => !isPositiveInt(topicId) || topicId === station.topicId) ||
        new Set(related).size !== related.length ||
        related.some((topicId) => !seenTopicIds.has(topicId) && !stations.some((item) => item?.topicId === topicId))
      ) {
        add(`${prefix}.similarity.relatedTopicIds 必须是已收录且不重复的最多 3 个 topicId`);
      }
    }
    if (typeof station.summary !== "string") add(`${prefix}.summary 必须是字符串`);
    else if (Array.from(station.summary).length > 120) add(`${prefix}.summary 超过 120 字`);
    if (station.author !== null && !isNonEmptyString(station.author)) {
      add(`${prefix}.author 必须为 null 或非空字符串`);
    }
    if (station.publishedAt !== null && !isIsoDate(station.publishedAt)) {
      add(`${prefix}.publishedAt 必须为 null 或合法 ISO 时间`);
    }
    if (
      !Array.isArray(station.tags) ||
      station.tags.some((tag) => !isNonEmptyString(tag)) ||
      new Set(station.tags).size !== station.tags.length
    ) {
      add(`${prefix}.tags 必须是无重复非空字符串数组`);
    }
    if (!isIsoDate(station.discoveredAt)) add(`${prefix}.discoveredAt 必须是合法 ISO 时间`);
    if (station.lastCheckedAt !== null && !isIsoDate(station.lastCheckedAt)) {
      add(`${prefix}.lastCheckedAt 必须为 null 或合法 ISO 时间`);
    }

    if (!isPlainObject(station.check)) {
      add(`${prefix}.check 必须是对象`);
    } else {
      const check = station.check;
      const checkExtra = unknownKeys(check, CHECK_KEYS);
      if (checkExtra.length > 0) add(`${prefix}.check 存在未知字段: ${checkExtra.join(",")}`);
      if (!CHECK_STATES.has(check.state)) {
        add(`${prefix}.check.state 不合法: ${String(check.state)}`);
      } else if (check.state === "ok") {
        if (!Number.isInteger(check.httpStatus) || check.httpStatus < 200 || check.httpStatus > 399) {
          add(`${prefix}.check: ok 状态需要 200-399 的 httpStatus`);
        }
        if (check.reason !== null) add(`${prefix}.check: ok 状态 reason 必须为 null`);
      } else {
        if (!isNonEmptyString(check.reason)) add(`${prefix}.check: ${check.state} 状态必须填写 reason`);
        if (
          check.httpStatus !== null &&
          (!Number.isInteger(check.httpStatus) || check.httpStatus < 100 || check.httpStatus > 599)
        ) {
          add(`${prefix}.check.httpStatus 必须为 null 或 100-599 的整数`);
        }
      }
    }

    if (station.status === "indexed") {
      if (station.connection !== null) {
        add(`${prefix}: indexed 站点的 connection 必须为 null，降级原因请写顶层 diagnostics`);
      }
    } else if (station.status === "connected") {
      if (!isPlainObject(station.connection)) {
        add(`${prefix}: connected 站点必须有 connection 证据对象`);
      } else {
        const connection = station.connection;
        const connectionExtra = unknownKeys(connection, CONNECTION_KEYS);
        if (connectionExtra.length > 0) {
          add(`${prefix}.connection 存在未知字段（不得内嵌降级原因）: ${connectionExtra.join(",")}`);
        }
        if (typeof connection.evidenceUrl !== "string" || !isSafeHttpUrl(connection.evidenceUrl)) {
          add(`${prefix}.connection.evidenceUrl 必须是合法的 http/https 地址`);
        }
        if (!isNonEmptyString(connection.markerText)) {
          add(`${prefix}.connection.markerText 必须是非空字符串`);
        }
        if (!isIsoDate(connection.verifiedAt)) {
          add(`${prefix}.connection.verifiedAt 必须是合法 ISO 时间`);
        }
      }
      if (isPositiveInt(station.topicId)) connectedIds.add(station.topicId);
    }
  });

  for (const id of connectedIds) {
    if (pendingIds.has(id)) add(`topicId ${id} 已 connected 却仍出现在 connectionPending`);
    if (downgradedIds.has(id)) add(`topicId ${id} 已 connected 却仍出现在 connectionDowngraded`);
  }

  const expectedStats = { total: stations.length, indexed: 0, connected: 0, linkOk: 0, linkBad: 0 };
  for (const station of stations) {
    if (!isPlainObject(station)) continue;
    if (station.status === "indexed") expectedStats.indexed += 1;
    if (station.status === "connected") expectedStats.connected += 1;
    const state = station.check?.state;
    if (state === "ok") expectedStats.linkOk += 1;
    else if (state === "unreachable" || state === "timeout" || state === "invalid") {
      expectedStats.linkBad += 1;
    }
  }

  if (!isPlainObject(snapshot.stats)) {
    add("stats 必须是对象");
  } else {
    const statsExtra = unknownKeys(snapshot.stats, STATS_KEYS);
    if (statsExtra.length > 0) add(`stats 存在未知字段: ${statsExtra.join(",")}`);
    for (const key of STATS_KEYS) {
      if (snapshot.stats[key] !== expectedStats[key]) {
        add(`stats.${key} 应为 ${expectedStats[key]}，实际为 ${String(snapshot.stats[key])}`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export async function main({
  rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
} = {}) {
  let snapshot;
  try {
    snapshot = JSON.parse(await readFile(path.join(rootDir, "public/data/stations.json"), "utf8"));
  } catch (error) {
    console.error(`无法读取 public/data/stations.json：${error.message}`);
    return { ok: false, errors: [error.message] };
  }

  let seedTopicId = 616505;
  try {
    const seedDoc = JSON.parse(await readFile(path.join(rootDir, "data/seed-stations.json"), "utf8"));
    const parsed = Number(seedDoc?.stations?.[0]?.topicId);
    if (Number.isSafeInteger(parsed) && parsed > 0) seedTopicId = parsed;
  } catch {
    // 缺少 seed 文件时沿用默认 0 号站 topicId
  }

  const result = validateSnapshot(snapshot, { seedTopicId });
  if (result.ok) {
    console.log(
      `契约校验通过：${snapshot.stations.length} 站（indexed ${snapshot.stats.indexed} / connected ${snapshot.stats.connected}，降级 ${snapshot.degraded ? "是" : "否"}）`
    );
  } else {
    console.error("契约校验失败：");
    for (const error of result.errors) console.error(`- ${error}`);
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
