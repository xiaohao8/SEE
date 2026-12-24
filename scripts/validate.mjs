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
  "indexStatus",
  "connectionStatus",
  "track",
  "officialTrack",
  "seeTheme",
  "profilePath",
  "detailAvailable",
  "summary",
  "author",
  "publishedAt",
  "tags",
  "discoveredAt",
  "lastCheckedAt",
  "sourceEvidence",
  "check",
  "connection",
  "patrolFailure",
  "heterogeneous"
]);
const CHECK_KEYS = new Set(["state", "httpStatus", "reason"]);
const PATROL_FAILURE_KEYS = new Set(["state", "httpStatus", "reason"]);
const SOURCE_EVIDENCE_KEYS = new Set(["requestedUrl", "finalUrl", "fetchedAt", "httpStatus", "textSha256"]);
const CONNECTION_KEYS = new Set(["originalUrl", "evidenceUrl", "markerText", "verifiedAt", "siteUrl"]);
const DIAGNOSTIC_ITEM_KEYS = new Set(["topicId", "reason"]);
const DIAGNOSTICS_KEYS = new Set([
  "connectionPending",
  "connectionDowngraded",
  "patrolFailures",
  "skippedIndexEntries",
  "skippedConnectionEntries"
]);
const STATS_KEYS = new Set(["total", "indexed", "connected", "linkOk", "linkBad"]);
const CHECK_STATES = new Set(["ok", "unverified", "unreachable", "timeout", "invalid"]);
const STATION_SOURCES = new Set(["seed", "forum-index", "manual"]);
const STATION_STATUSES = new Set(["indexed", "connected"]);

// 发布口径红线（2026-12-24 首次扩展至 100 站）。只允许在 CLI 层校验，不得侵入 validateSnapshot。
export const RED_LINES = Object.freeze({
  EDGE_COUNT: 246,
  MANUAL_REVIEW: 0,
  CONNECTED: 0,
  STATION_COUNT: 100,
  NOT_STATED_WORD: "未说明"
});

// 站点原帖 URL 域名白名单（只作用于 stations[*].url，不作用于证据链接）。
const STATION_URL_HOSTS = new Set(["forum.trae.cn"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}

function isPositiveInt(value) {
  return Number.isInteger(value) && value > 0;
}

function validateSourceEvidence(value, prefix, add) {
  if (value === undefined || value === null) return;
  if (!isPlainObject(value)) {
    add(`${prefix} 必须为对象或 null`);
    return;
  }
  const extra = unknownKeys(value, SOURCE_EVIDENCE_KEYS);
  if (extra.length > 0) add(`${prefix} 存在未知字段: ${extra.join(",")}`);
  for (const key of ["requestedUrl", "finalUrl"]) {
    if (typeof value[key] !== "string" || !isSafeHttpUrl(value[key])) {
      add(`${prefix}.${key} 必须是合法的 http/https 地址`);
    }
  }
  if (!isIsoDate(value.fetchedAt)) add(`${prefix}.fetchedAt 必须是合法 ISO 时间`);
  if (!Number.isInteger(value.httpStatus) || value.httpStatus < 200 || value.httpStatus > 399) {
    add(`${prefix}.httpStatus 必须是 200-399 的整数`);
  }
  if (typeof value.textSha256 !== "string" || !/^[0-9a-f]{64}$/i.test(value.textSha256)) {
    add(`${prefix}.textSha256 必须是 64 位十六进制 SHA-256`);
  }
}

function unknownKeys(object, allowed) {
  return Object.keys(object).filter((key) => !allowed.has(key));
}

function validateDiagnosticList(diagnostics, name, add) {
  const list = diagnostics[name];
  const ids = new Set();
  // 诊断列表是可选字段：快照未生成该类记录时允许缺省，视为空列表。
  if (list === undefined || list === null) return ids;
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

function snippet(value, max = 20) {
  const chars = Array.from(String(value ?? ""));
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : chars.join("");
}

export function collectNotStatedHits(stations) {
  if (!Array.isArray(stations)) return [];
  const hits = [];
  const seen = new WeakSet();
  const walk = (value, parts) => {
    if (typeof value === "string") {
      if (value.includes(RED_LINES.NOT_STATED_WORD)) {
        hits.push({ path: buildStationPath(parts), value });
      }
      return;
    }
    if (value === null || typeof value !== "object") return;
    if (seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, [...parts, index]));
      return;
    }
    for (const [key, item] of Object.entries(value)) walk(item, [...parts, key]);
  };
  stations.forEach((station, index) => walk(station, [index]));
  const stationIndex = (hit) => Number(hit.path.match(/^stations\[(\d+)\]/)?.[1] ?? 0);
  hits.sort((a, b) => stationIndex(a) - stationIndex(b) || a.path.localeCompare(b.path));
  return hits;
}

function buildStationPath(parts) {
  let output = "stations";
  for (const part of parts) {
    output += typeof part === "number" ? `[${part}]` : `.${part}`;
  }
  return output;
}

export function validatePublishedData({ stations, relations, diff = null } = {}) {
  const errors = [];
  const info = [];
  const add = (message) => errors.push(message);

  if (!isPlainObject(relations)) {
    add(`relations 数据不可用：无法校验候选边数量（期望 ${RED_LINES.EDGE_COUNT}）`);
  } else {
    const stats = relations.stats;
    const statsKeys = ["uniqueEdges", "candidateLinks", "evidenceEdges"];
    if (!isPlainObject(stats) || statsKeys.some((key) => !Number.isInteger(stats[key]) || stats[key] < 0)) {
      add(`relations.stats 必须是对象且 uniqueEdges/candidateLinks/evidenceEdges 为非负整数，实际为 ${String(stats)}`);
    } else if (stats.uniqueEdges !== RED_LINES.EDGE_COUNT) {
      add(`候选边数量必须为 ${RED_LINES.EDGE_COUNT}（relations.stats.uniqueEdges），实际为 ${stats.uniqueEdges}`);
    }
    if (!Array.isArray(relations.entries)) {
      add(`候选关系条目数必须为 ${RED_LINES.EDGE_COUNT}（relations.entries.length），实际为非数组`);
    } else if (relations.entries.length !== RED_LINES.EDGE_COUNT) {
      add(`候选关系条目数必须为 ${RED_LINES.EDGE_COUNT}（relations.entries.length），实际为 ${relations.entries.length}`);
    }
  }

  if (!Array.isArray(relations?.entries)) {
    if (isPlainObject(relations)) {
      add(`人工核验候选边必须为 ${RED_LINES.MANUAL_REVIEW}（relations.entries 中 reviewStatus !== "candidate" 的条数），实际为无法统计（entries 非数组）`);
    }
  } else {
    let reviewed = 0;
    let firstHit = null;
    relations.entries.forEach((entry, index) => {
      const status = entry?.reviewStatus;
      if (status !== "candidate") {
        reviewed += 1;
        if (!firstHit) firstHit = { index, value: status };
      }
    });
    if (reviewed !== RED_LINES.MANUAL_REVIEW) {
      const detail = firstHit ? `（首个命中：entries[${firstHit.index}].reviewStatus = ${JSON.stringify(firstHit.value)}）` : "";
      add(`人工核验候选边必须为 ${RED_LINES.MANUAL_REVIEW}（relations.entries 中 reviewStatus !== "candidate" 的条数），实际为 ${reviewed}${detail}`);
    }
  }

  const stationList = Array.isArray(stations?.stations) ? stations.stations : null;
  if (!stationList) {
    add(`状态为 connected 的站记录必须为 ${RED_LINES.CONNECTED}（stations[*].status === "connected"），实际为无法统计（stations 非数组）`);
  } else {
    const connectedStations = stationList.filter((station) => station?.status === "connected").length;
    if (connectedStations !== RED_LINES.CONNECTED) {
      add(`状态为 connected 的站记录必须为 ${RED_LINES.CONNECTED}（stations[*].status === "connected"），实际为 ${connectedStations}`);
    }
  }
  if (!isPlainObject(stations?.stats)) {
    add(`connected 必须为 ${RED_LINES.CONNECTED}（stations.stats.connected），实际为无法读取 stats`);
  } else if (stations.stats.connected !== RED_LINES.CONNECTED) {
    add(`connected 必须为 ${RED_LINES.CONNECTED}（stations.stats.connected），实际为 ${stations.stats.connected}`);
  }

  if (!stationList) {
    add(`站点数必须为 ${RED_LINES.STATION_COUNT}（stations.stations.length），实际为无法统计（stations 非数组）`);
  } else if (stationList.length !== RED_LINES.STATION_COUNT) {
    add(`站点数必须为 ${RED_LINES.STATION_COUNT}（stations.stations.length），实际为 ${stationList.length}`);
  }
  if (!isPlainObject(stations?.stats)) {
    add(`站点总数必须为 ${RED_LINES.STATION_COUNT}（stations.stats.total），实际为无法读取 stats`);
  } else if (stations.stats.total !== RED_LINES.STATION_COUNT) {
    add(`站点总数必须为 ${RED_LINES.STATION_COUNT}（stations.stats.total），实际为 ${stations.stats.total}`);
  }

  if (stationList) {
    const stationIds = new Set(stationList.map((station) => Number(station?.topicId)).filter(Number.isSafeInteger));
    if (Array.isArray(relations?.entries)) {
      relations.entries.forEach((entry, index) => {
        for (const side of ["fromTopicId", "toTopicId"]) {
          const value = Number(entry?.[side]);
          if (!Number.isSafeInteger(value) || !stationIds.has(value)) {
            add(`relations.entries[${index}].${side} 不存在于站点集合（期望站点 topicId 之一，实际为 ${String(entry?.[side])}）`);
          }
        }
      });
    }
    stationList.forEach((station, index) => {
      if (typeof station?.url !== "string" || !isSafeHttpUrl(station.url)) return;
      const host = new URL(station.url).host;
      if (!STATION_URL_HOSTS.has(host)) {
        add(`stations[${index}].url 域名不在白名单（期望 ${[...STATION_URL_HOSTS].join("/")}，实际 ${host}）`);
      }
    });
  }

  for (const hit of collectNotStatedHits(stationList || [])) {
    add(`站记录禁止出现「${RED_LINES.NOT_STATED_WORD}」：${hit.path} 命中（值：${snippet(hit.value)}）`);
  }

  if (isPlainObject(relations)) {
    for (const field of ["generatedAt", "snapshotGeneratedAt"]) {
      if (!isIsoDate(relations[field])) {
        add(`快照时间格式非法（relations.${field}），实际为 ${JSON.stringify(relations[field] ?? null)}`);
      }
    }
  }
  if (diff === null || diff === undefined) {
    info.push("diff.json 未找到，跳过 diff 时间校验");
  } else {
    for (const field of ["generatedAt", "currentGeneratedAt", "previousGeneratedAt"]) {
      if (diff[field] !== undefined && diff[field] !== null && !isIsoDate(diff[field])) {
        add(`快照时间格式非法（diff.${field}），实际为 ${JSON.stringify(diff[field])}`);
      }
    }
  }

  return { ok: errors.length === 0, errors, info };
}

export function validateSnapshot(snapshot, { seedTopicId = 616505, siteUrl, config } = {}) {
  const errors = [];
  const add = (message) => errors.push(message);
  const configuredSiteUrl = siteUrl !== undefined ? siteUrl : config?.siteUrl;
  const strictSiteUrlMode = siteUrl !== undefined || config !== undefined;
  const normalizedSiteUrl = strictSiteUrlMode && isSafeHttpUrl(configuredSiteUrl) ? new URL(configuredSiteUrl).href : null;
  if (strictSiteUrlMode && configuredSiteUrl !== "" && normalizedSiteUrl === null) {
    add("siteUrl 必须为空或合法的 http/https 地址");
  }

  if (!isPlainObject(snapshot)) {
    return { ok: false, errors: ["快照必须是 JSON 对象"] };
  }

  if (snapshot.schemaVersion !== 1) add("schemaVersion 必须为 1");
  if (!isIsoDate(snapshot.generatedAt)) add("generatedAt 必须是合法 ISO 时间");
  if (snapshot.fallbackUrl !== FALLBACK_URL) add(`fallbackUrl 必须等于 ${FALLBACK_URL}`);
  if (!isNonEmptyString(snapshot.track)) add("track 必须是非空字符串");
  if (snapshot.officialTrack !== null && !isNonEmptyString(snapshot.officialTrack)) add("officialTrack 必须为 null 或非空字符串");
  if (!isNonEmptyString(snapshot.seeTheme)) add("seeTheme 必须是非空字符串");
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
    validateDiagnosticList(diagnostics, "patrolFailures", add);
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
    if (station.indexStatus !== undefined && station.indexStatus !== "indexed") add(`${prefix}.indexStatus 必须为 indexed`);
    if (station.officialTrack !== undefined && station.officialTrack !== null && !isNonEmptyString(station.officialTrack)) add(`${prefix}.officialTrack 必须为 null 或非空字符串`);
    if (station.seeTheme !== undefined && !isNonEmptyString(station.seeTheme)) add(`${prefix}.seeTheme 必须是非空字符串`);
    if (station.profilePath !== undefined && !isNonEmptyString(station.profilePath)) add(`${prefix}.profilePath 必须是非空字符串`);
    if (station.detailAvailable !== undefined && typeof station.detailAvailable !== "boolean") add(`${prefix}.detailAvailable 必须是布尔值`);
    if (station.connectionStatus !== undefined && !new Set(["connected", "unverified"]).has(station.connectionStatus)) add(`${prefix}.connectionStatus 不合法: ${String(station.connectionStatus)}`);
    if (station.status === "connected" && station.connectionStatus !== undefined && station.connectionStatus !== "connected") add(`${prefix}.status 与 connectionStatus 不一致`);
    if (station.status === "indexed" && station.connectionStatus !== undefined && station.connectionStatus !== "unverified") add(`${prefix}.status 与 connectionStatus 不一致`);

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
    if (!Array.isArray(station.heterogeneous) || station.heterogeneous.length > 3) {
      add(`${prefix}.heterogeneous 必须是最多 3 项的数组`);
    } else {
      for (const [routeIndex, route] of station.heterogeneous.entries()) {
        const routePrefix = `${prefix}.heterogeneous[${routeIndex}]`;
        if (!isPositiveInt(route?.topicId) || route.topicId === station.topicId) add(`${routePrefix}.topicId 非法`);
        if (!Number.isFinite(route?.score) || route.score <= 0 || route.score > 1) add(`${routePrefix}.score 必须在 0 和 1 之间`);
        if (!Array.isArray(route?.sharedTerms) || route.sharedTerms.length < 2) add(`${routePrefix}.sharedTerms 至少需要 2 个可观察词`);
        if (!Array.isArray(route?.evidence) || route.evidence.length < 2) add(`${routePrefix}.evidence 至少需要两条文本证据`);
        if (!isPlainObject(route?.difference) || !isNonEmptyString(route.difference.fromTrack) || !isNonEmptyString(route.difference.toTrack) || route.difference.fromTrack === route.difference.toTrack) add(`${routePrefix}.difference 必须说明不同海域`);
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
    validateSourceEvidence(station.sourceEvidence, `${prefix}.sourceEvidence`, add);
    if (isPlainObject(station.sourceEvidence)) {
      if (station.sourceEvidence.requestedUrl !== station.url) {
        add(`${prefix}.sourceEvidence.requestedUrl 必须等于 station.url`);
      }
      if (station.sourceEvidence.fetchedAt !== station.lastCheckedAt) {
        add(`${prefix}.sourceEvidence.fetchedAt 必须等于 lastCheckedAt`);
      }
      if (station.check?.state !== "ok" || station.sourceEvidence.httpStatus !== station.check?.httpStatus) {
        add(`${prefix}.sourceEvidence 只能对应同次成功的 HTTP 巡检`);
      }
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

    if (station.patrolFailure !== undefined && station.patrolFailure !== null) {
      if (!isPlainObject(station.patrolFailure)) {
        add(`${prefix}.patrolFailure 必须是对象或 null`);
      } else {
        const failureExtra = unknownKeys(station.patrolFailure, PATROL_FAILURE_KEYS);
        if (failureExtra.length > 0) add(`${prefix}.patrolFailure 存在未知字段: ${failureExtra.join(",")}`);
        if (!["unreachable", "timeout", "invalid"].includes(station.patrolFailure.state)) {
          add(`${prefix}.patrolFailure.state 只能是 unreachable、timeout 或 invalid`);
        }
        if (!isNonEmptyString(station.patrolFailure.reason)) {
          add(`${prefix}.patrolFailure.reason 必须是非空字符串`);
        }
        const failureStatus = station.patrolFailure.httpStatus;
        if (failureStatus !== null && (!Number.isInteger(failureStatus) || failureStatus < 100 || failureStatus > 599)) {
          add(`${prefix}.patrolFailure.httpStatus 必须为 null 或 100-599 的整数`);
        }
      }
    }
    // 字段缺省（undefined）等同于「无失败记录」，只有显式对象才与 ok 冲突。
    if (station.check?.state === "ok" && station.patrolFailure != null) {
      add(`${prefix}.patrolFailure 不能与 check.state=ok 同时存在`);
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
        if (connection.originalUrl !== undefined) {
          if (typeof connection.originalUrl !== "string" || !isSafeHttpUrl(connection.originalUrl)) {
            add(`${prefix}.connection.originalUrl 必须是合法的 http/https 地址`);
          } else if (connection.originalUrl !== station.url) {
            add(`${prefix}.connection.originalUrl 必须等于 station.url`);
          }
        }
        if (connection.siteUrl !== undefined && !isSafeHttpUrl(connection.siteUrl)) {
          add(`${prefix}.connection.siteUrl 必须是合法的 http/https 地址`);
        }
        if (strictSiteUrlMode) {
          if (!normalizedSiteUrl) add(`${prefix}: 未配置合法 siteUrl 时不能标记为 connected`);
          else if (connection.siteUrl !== normalizedSiteUrl) add(`${prefix}.connection.siteUrl 必须等于 config.siteUrl`);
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
    return { ok: false, errors: [error.message], info: [] };
  }

  const readErrors = [];
  let relations = null;
  try {
    relations = JSON.parse(await readFile(path.join(rootDir, "public/data/relations.json"), "utf8"));
  } catch (error) {
    readErrors.push(`无法读取 public/data/relations.json：${error.message}`);
  }

  let diff = null;
  try {
    diff = JSON.parse(await readFile(path.join(rootDir, "public/data/diff.json"), "utf8"));
  } catch {
    diff = null;
  }

  let seedTopicId = 616505;
  try {
    const seedDoc = JSON.parse(await readFile(path.join(rootDir, "data/seed-stations.json"), "utf8"));
    const parsed = Number(seedDoc?.stations?.[0]?.topicId);
    if (Number.isSafeInteger(parsed) && parsed > 0) seedTopicId = parsed;
  } catch {
    // 缺少 seed 文件时沿用默认 0 号站 topicId
  }

  let siteUrl;
  try {
    const configDoc = JSON.parse(await readFile(path.join(rootDir, "config/site.json"), "utf8"));
    siteUrl = configDoc?.siteUrl;
  } catch {
    // 缺少站点配置时沿用宽松校验，保留可用性
  }

  const snapshotResult = validateSnapshot(snapshot, { seedTopicId, siteUrl });
  const publishedResult = validatePublishedData({ stations: snapshot, relations, diff });
  const errors = [...readErrors, ...snapshotResult.errors, ...publishedResult.errors];
  const info = [...publishedResult.info];
  const ok = errors.length === 0;

  if (ok) {
    console.log(
      `契约校验通过：${snapshot.stations.length} 站（indexed ${snapshot.stats.indexed} / connected ${snapshot.stats.connected}，降级 ${snapshot.degraded ? "是" : "否"}）`
    );
  } else {
    console.error("契约校验失败：");
    for (const error of errors) console.error(`- ${error}`);
  }
  return { ok, errors, info };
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
