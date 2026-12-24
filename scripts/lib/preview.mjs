import { normalizeForumTopic } from "./normalize.mjs";

export const PREVIEW_SCHEMA_VERSION = 1;
const MAX_PREVIEW_STATIONS = 24;

export function buildPreview({ config, forumTopics = [], currentSnapshot = null, now = new Date().toISOString(), pagesFetched = 0 }) {
  const indexedIds = new Set(
    Array.isArray(currentSnapshot?.stations)
      ? currentSnapshot.stations.map((station) => Number(station?.topicId)).filter(Number.isSafeInteger)
      : []
  );
  const candidates = [];
  const seen = new Set();
  for (const topic of Array.isArray(forumTopics) ? forumTopics : []) {
    if (topic?.pinned === true) continue;
    const station = normalizeForumTopic(topic, { track: config.track, now });
    if (!station || indexedIds.has(station.topicId) || seen.has(station.topicId)) continue;
    seen.add(station.topicId);
    candidates.push({
      ...station,
      previewStatus: "preview",
      previewReason: "已从公开分类页发现，等待下一次成功快照确认后进入正式收录池"
    });
    if (candidates.length >= MAX_PREVIEW_STATIONS) break;
  }
  return {
    schemaVersion: PREVIEW_SCHEMA_VERSION,
    generatedAt: now,
    source: {
      kind: "discourse-json",
      categoryUrl: config.categoryUrl,
      pagesFetched
    },
    stations: candidates
  };
}
