export function parseRoute(search, knownIds) {
  const params = new URLSearchParams(search || "");
  const raw = params.get("route");
  if (!raw) return [];
  const known = knownIds instanceof Set ? knownIds : new Set(knownIds || []);
  const result = [];
  for (const value of raw.split(",")) {
    const id = Number(value.trim());
    if (!Number.isSafeInteger(id) || id <= 0 || !known.has(id) || result.includes(id)) continue;
    result.push(id);
    if (result.length >= 3) break;
  }
  return result;
}

/** Build a portable route archive from the current snapshot. */
export function buildRouteExport({ route = [], stations = [], snapshotGeneratedAt = null, relations = [], generatedAt = new Date().toISOString() } = {}) {
  const known = new Map((Array.isArray(stations) ? stations : [])
    .filter((station) => Number.isSafeInteger(station?.topicId))
    .map((station) => [station.topicId, station]));
  const topicIds = [];
  for (const raw of Array.isArray(route) ? route : []) {
    const topicId = Number(raw);
    if (!Number.isSafeInteger(topicId) || !known.has(topicId) || topicIds.includes(topicId)) continue;
    topicIds.push(topicId);
    if (topicIds.length >= 3) break;
  }
  const selected = topicIds.map((topicId) => known.get(topicId));
  const selectedSet = new Set(topicIds);
  const relationList = Array.isArray(relations) ? relations.filter((relation) => {
    const from = Number(relation?.fromTopicId ?? relation?.from);
    const to = Number(relation?.toTopicId ?? relation?.to);
    return selectedSet.has(from) && selectedSet.has(to);
  }) : [];
  return {
    schemaVersion: 1,
    kind: "see-route-export",
    generatedAt,
    snapshotGeneratedAt,
    topicIds,
    stations: selected.map((station) => {
      const { url, experienceUrl, demoUrl, experience, ...publicFields } = station;
      return {
        ...publicFields,
        sourceUrl: safePublicUrl(url),
        experienceUrl: safePublicUrl(experienceUrl || demoUrl || experience?.url)
      };
    }),
    relations: relationList,
    disclaimer: "路线是基于一次公开快照生成的个人导出；关系字段只保留已随快照提供的观察证据，不代表作者合作、质量排名或推荐。"
  };
}

function safePublicUrl(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function routeLabel(route, stationById) {
  return route.map((id) => stationById.get(id)?.title || `站点 ${id}`).join(" → ");
}
