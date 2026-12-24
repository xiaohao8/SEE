import { cleanText, normalizeForumTopic, normalizeIsoDate } from "./normalize.mjs";
import { enrichStations } from "./intelligence.mjs";
import { FALLBACK_URL, isSafeHttpUrl, topicIdFromUrl } from "./url.mjs";

export const SCHEMA_VERSION = 1;
export const CHECK_STATES = ["ok", "unverified", "unreachable", "timeout", "invalid"];
export const CONNECTION_STATES = ["connected", "unverified"];

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isIsoDateString(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}

function isValidCheck(check) {
  if (!isPlainObject(check)) return false;
  if (!CHECK_STATES.includes(check.state)) return false;
  if (check.state === "ok") {
    return (
      Number.isInteger(check.httpStatus) &&
      check.httpStatus >= 200 &&
      check.httpStatus <= 399 &&
      check.reason === null
    );
  }
  return (
    typeof check.reason === "string" &&
    check.reason.trim().length > 0 &&
    (check.httpStatus === null || Number.isInteger(check.httpStatus))
  );
}

function unverifiedCheck() {
  return { state: "unverified", httpStatus: null, reason: "尚未巡检" };
}

function emptyDiagnostics() {
  return {
    connectionPending: [],
    connectionDowngraded: [],
    patrolFailures: [],
    skippedIndexEntries: 0,
    skippedConnectionEntries: 0
  };
}

export function computeStats(stations) {
  const stats = { total: stations.length, indexed: 0, connected: 0, linkOk: 0, linkBad: 0 };
  for (const station of stations) {
    if (station.status === "indexed") stats.indexed += 1;
    else if (station.status === "connected") stats.connected += 1;

    const state = station.check?.state;
    if (state === "ok") stats.linkOk += 1;
    else if (state === "unreachable" || state === "timeout" || state === "invalid") stats.linkBad += 1;
  }
  return stats;
}

function normalizeSeedStation(seed, config, now) {
  if (!isPlainObject(seed)) throw new Error("seed-stations.json 缺少有效站点");
  const topicId = Number(seed.topicId);
  if (!Number.isSafeInteger(topicId) || topicId <= 0) throw new Error("seed 站 topicId 非法");
  if (typeof seed.url !== "string" || !isSafeHttpUrl(seed.url) || topicIdFromUrl(seed.url) !== topicId) {
    throw new Error("seed 站 url 非法");
  }
  return {
    id: `topic-${topicId}`,
    topicId,
    title: cleanText(seed.title, 200) || `帖子 ${topicId}`,
    url: seed.url,
    source: "seed",
    status: "indexed",
    indexStatus: "indexed",
    connectionStatus: "unverified",
    officialTrack: typeof seed.officialTrack === "string" && seed.officialTrack.trim() ? cleanText(seed.officialTrack, 40) : (typeof config.officialTrack === "string" && config.officialTrack.trim() ? cleanText(config.officialTrack, 40) : null),
    seeTheme: cleanText(seed.seeTheme, 40) || cleanText(config.seeTheme, 40) || cleanText(seed.track, 40) || "未标注主题",
    track: cleanText(seed.seeTheme, 40) || cleanText(config.seeTheme, 40) || cleanText(seed.track, 40) || "未标注主题",
    profilePath: `./data/profiles/topic-${topicId}.json`,
    detailAvailable: Array.isArray(config.profileTopicIds) && config.profileTopicIds.includes(topicId),
    summary: cleanText(seed.summary ?? "", 120),
    author: null,
    publishedAt: normalizeIsoDate(seed.publishedAt),
    tags: [],
    discoveredAt: now,
    lastCheckedAt: null,
    check: unverifiedCheck(),
    connection: null
  };
}

function withHistory(station, previousById) {
  const previous = previousById.get(station.topicId);
  if (!previous) return station;
  if (previous.url !== station.url) return station;
  return {
    ...station,
    discoveredAt: isIsoDateString(previous.discoveredAt) ? previous.discoveredAt : station.discoveredAt,
    lastCheckedAt: isIsoDateString(previous.lastCheckedAt) ? previous.lastCheckedAt : null,
    check: isValidCheck(previous.check)
      ? {
          state: previous.check.state,
          httpStatus: previous.check.httpStatus ?? null,
          reason: previous.check.reason ?? null
        }
      : station.check
  };
}

function compareStations(a, b) {
  const aTime = a.publishedAt ? Date.parse(a.publishedAt) : -Infinity;
  const bTime = b.publishedAt ? Date.parse(b.publishedAt) : -Infinity;
  if (aTime !== bTime) return bTime - aTime;
  return a.topicId - b.topicId;
}

function collectPreviousStations(previousSnapshot) {
  const map = new Map();
  if (!isPlainObject(previousSnapshot) || !Array.isArray(previousSnapshot.stations)) return map;
  for (const station of previousSnapshot.stations) {
    if (isPlainObject(station) && Number.isSafeInteger(station.topicId)) {
      map.set(station.topicId, station);
    }
  }
  return map;
}

export function buildSnapshot({
  config,
  seedStations,
  forumTopics = [],
  connectedEntries = [],
  previousSnapshot = null,
  now = new Date().toISOString(),
  pagesFetched = 0
}) {
  if (!isPlainObject(config)) throw new Error("缺少站点配置");
  const seeds = Array.isArray(seedStations) ? seedStations : [];
  if (seeds.length === 0) throw new Error("缺少 0 号示范站 seed 数据");

  const previousById = collectPreviousStations(previousSnapshot);
  const diagnostics = emptyDiagnostics();
  const byTopicId = new Map();

  const orderedSeeds = [...seeds].sort((a, b) => (Number(a?.seq) || 0) - (Number(b?.seq) || 0));
  const seedStation = withHistory(normalizeSeedStation(orderedSeeds[0], config, now), previousById);
  byTopicId.set(seedStation.topicId, seedStation);

  for (const topic of Array.isArray(forumTopics) ? forumTopics : []) {
    if (isPlainObject(topic) && topic.pinned === true) {
      diagnostics.skippedIndexEntries += 1;
      continue;
    }
    const normalized = normalizeForumTopic(topic, { officialTrack: config.officialTrack, seeTheme: config.seeTheme || config.track, track: config.seeTheme || config.track, detailAvailable: Array.isArray(config.profileTopicIds) && config.profileTopicIds.includes(Number(topic.id)), now });
    if (!normalized) {
      diagnostics.skippedIndexEntries += 1;
      continue;
    }
    if (byTopicId.has(normalized.topicId)) continue;
    byTopicId.set(normalized.topicId, withHistory(normalized, previousById));
  }

  const stationLimit = Number(config.stationLimit);
  const hasStationLimit = Number.isInteger(stationLimit) && stationLimit > 0;
  if (hasStationLimit) {
    // 扩展模式保留上一版已发布站点，再用新抓到的帖子补足上限；
    // 未配置 stationLimit 时仍保持“当前分类页决定收录池”的旧行为。
    for (const [topicId, previous] of previousById) {
      if (byTopicId.has(topicId)) continue;
      byTopicId.set(topicId, {
        ...previous,
        profilePath: previous.profilePath || `./data/profiles/topic-${topicId}.json`,
        detailAvailable: Array.isArray(config.profileTopicIds) && config.profileTopicIds.includes(topicId)
      });
    }
  }

  const seenEntries = new Set();
  for (const entry of Array.isArray(connectedEntries) ? connectedEntries : []) {
    const topicId = Number(entry?.topicId);
    if (!isPlainObject(entry) || !Number.isSafeInteger(topicId) || topicId <= 0) {
      diagnostics.skippedConnectionEntries += 1;
      continue;
    }
    if (seenEntries.has(topicId)) continue;
    seenEntries.add(topicId);

    if (!byTopicId.has(topicId)) {
      diagnostics.connectionDowngraded.push({ topicId, reason: "收录池中无此帖子" });
      continue;
    }
    if (typeof entry.evidenceUrl !== "string" || !isSafeHttpUrl(entry.evidenceUrl)) {
      diagnostics.connectionDowngraded.push({ topicId, reason: "证据链接不是合法的 http/https 地址" });
      continue;
    }
    const markerOk = typeof entry.markerText === "string" && entry.markerText.trim().length > 0;
    const backLinkOk = typeof entry.backLink === "string" && isSafeHttpUrl(entry.backLink);
    if (!markerOk || !backLinkOk) {
      diagnostics.connectionDowngraded.push({ topicId, reason: "缺少徽章标记文案或合法回链地址" });
      continue;
    }
    diagnostics.connectionPending.push({ topicId, reason: "等待巡检核验公开徽章证据" });
  }

  const seedFinal = { ...byTopicId.get(seedStation.topicId), seq: 0 };
  const sortedOthers = [...byTopicId.values()]
    .filter((station) => station.topicId !== seedStation.topicId)
    .sort(compareStations);
  let limitedOthers = sortedOthers;
  if (hasStationLimit && sortedOthers.length + 1 > stationLimit) {
    const retained = sortedOthers.filter((station) => previousById.has(station.topicId));
    const fresh = sortedOthers.filter((station) => !previousById.has(station.topicId));
    const retainedLimit = Math.min(retained.length, Math.max(0, stationLimit - 1));
    const kept = retained.slice(0, retainedLimit);
    const freshLimit = Math.max(0, stationLimit - 1 - kept.length);
    limitedOthers = [...kept, ...fresh.slice(0, freshLimit)].sort(compareStations);
  }
  const others = limitedOthers.map((station, index) => ({ ...station, seq: index + 1 }));
  const stations = enrichStations([seedFinal, ...others]);

  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: now,
    fallbackUrl: config.fallbackUrl || FALLBACK_URL,
    officialTrack: typeof config.officialTrack === "string" && config.officialTrack.trim() ? config.officialTrack : null,
    seeTheme: config.seeTheme || config.track || "未标注主题",
    track: config.seeTheme || config.track || "未标注主题",
    source: {
      kind: "discourse-json",
      categoryUrl: config.categoryUrl,
      fetchedAt: now,
      pagesFetched,
      ok: true,
      error: null
    },
    degraded: false,
    degradedReason: null,
    diagnostics,
    stats: computeStats(stations),
    stations
  };
}

export function buildDegradedSnapshot({
  config,
  seedStations,
  connectedEntries = [],
  previousSnapshot = null,
  now = new Date().toISOString(),
  reason
}) {
  const normalizedReason =
    typeof reason === "string" && reason.trim().length > 0 ? reason.trim() : "采集失败";

  const hasPrevious =
    isPlainObject(previousSnapshot) &&
    Array.isArray(previousSnapshot.stations) &&
    previousSnapshot.stations.length > 0;

  if (hasPrevious) {
    const stations = enrichStations(previousSnapshot.stations.map((station) => ({
      ...station,
      status: "indexed",
      indexStatus: "indexed",
      connectionStatus: "unverified",
      connection: null
    })));
    return {
      ...previousSnapshot,
      schemaVersion: SCHEMA_VERSION,
      generatedAt: now,
      fallbackUrl: config.fallbackUrl || FALLBACK_URL,
      track: config.track,
      source: {
        kind: "discourse-json",
        categoryUrl: config.categoryUrl,
        fetchedAt: now,
        pagesFetched: 0,
        ok: false,
        error: normalizedReason
      },
      degraded: true,
      degradedReason: normalizedReason,
      stats: computeStats(stations),
      stations
    };
  }

  const seedOnly = buildSnapshot({
    config,
    seedStations,
    forumTopics: [],
    connectedEntries,
    previousSnapshot: null,
    now,
    pagesFetched: 0
  });
  return {
    ...seedOnly,
    source: { ...seedOnly.source, pagesFetched: 0, ok: false, error: normalizedReason },
    degraded: true,
    degradedReason: normalizedReason
  };
}
