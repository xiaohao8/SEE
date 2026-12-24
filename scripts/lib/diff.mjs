/* Stable change reports for published SEE station snapshots. */
import { buildRelationDiff } from "./relations.mjs";

export const DIFF_SCHEMA_VERSION = 1;

/** 页面只消费差异类型、字段名和关系汇总；完整 before/after 证据保留在 diff.json。 */
export function trimDiffForInline(diff) {
  const source = isPlainObject(diff) ? diff : {};
  const entries = Array.isArray(source.entries)
    ? source.entries.map((entry) => ({
        topicId: entry?.topicId,
        type: entry?.type,
        fields: Array.isArray(entry?.fields) ? [...entry.fields] : []
      }))
    : [];
  const relations = isPlainObject(source.relations)
    ? {
        schemaVersion: source.relations.schemaVersion,
        generatedAt: source.relations.generatedAt,
        previousGeneratedAt: source.relations.previousGeneratedAt,
        currentGeneratedAt: source.relations.currentGeneratedAt,
        summary: source.relations.summary || null
      }
    : null;
  return {
    schemaVersion: source.schemaVersion,
    generatedAt: source.generatedAt,
    previousGeneratedAt: source.previousGeneratedAt,
    currentGeneratedAt: source.currentGeneratedAt,
    summary: source.summary || null,
    entries,
    relations
  };
}

const UNKNOWN_CHECK_STATES = new Set(["unverified", "unreachable", "timeout", "invalid"]);
export const CONTENT_FIELDS = ["title", "officialTrack", "seeTheme", "summary", "author", "publishedAt", "tags", "url", "source", "profilePath", "patrolFailure"];
const STATUS_FIELDS = ["status", "check.state", "connection"];

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function clone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

export function stableStringify(value) {
  if (Array.isArray(value)) return "[" + value.map((item) => stableStringify(item)).join(",") + "]";
  if (isPlainObject(value)) {
    return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + stableStringify(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function canonicalizeStation(station) {
  if (!isPlainObject(station)) return null;
  const result = clone(station) || {};
  delete result.seq;
  delete result.similarity;
  delete result.visibilityScore;
  delete result.discoveredAt;
  delete result.lastCheckedAt;
  if (isPlainObject(result.connection)) delete result.connection.verifiedAt;
  return result;
}

function stationId(station) {
  const value = Number(station && station.topicId);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function stationMap(snapshot) {
  const map = new Map();
  const stations = Array.isArray(snapshot && snapshot.stations) ? snapshot.stations : [];
  for (const station of stations) {
    const topicId = stationId(station);
    if (topicId !== null && !map.has(topicId)) map.set(topicId, station);
  }
  return map;
}

function valueForField(station, field) {
  if (!station) return undefined;
  if (field.indexOf(".") < 0) return station[field];
  return field.split(".").reduce((value, key) => (value == null ? undefined : value[key]), station);
}

function valueForComparison(station, field) {
  const value = valueForField(station, field);
  if (field !== "connection" || !isPlainObject(value)) return value;
  const connection = clone(value) || {};
  delete connection.verifiedAt;
  return connection;
}

function equalValue(left, right) {
  return stableStringify(left) === stableStringify(right);
}

function changedFields(previous, current, fields) {
  return fields.filter((field) => !equalValue(valueForComparison(previous, field), valueForComparison(current, field)));
}

function unknownReason(station) {
  const state = station && station.check && station.check.state;
  if (!UNKNOWN_CHECK_STATES.has(state)) return null;
  return (station.check && station.check.reason) || "当前巡检状态为 " + state;
}

function makeEntry({ topicId, type, fields = [], before, after, reason, unknown = false }) {
  const entry = { topicId, type, fields: Array.from(new Set(fields)) };
  if (before !== undefined) entry.before = canonicalizeStation(before);
  if (after !== undefined) entry.after = canonicalizeStation(after);
  if (reason) entry.reason = reason;
  if (unknown) entry.unknown = true;
  return entry;
}

export function buildDiff(first = {}, second = null, third = {}) {
  let currentSnapshot;
  let previousSnapshot;
  let options;
  if (isPlainObject(first) && ("currentSnapshot" in first || "previousSnapshot" in first)) {
    currentSnapshot = first.currentSnapshot || null;
    previousSnapshot = first.previousSnapshot || null;
    options = { ...first };
    delete options.currentSnapshot;
    delete options.previousSnapshot;
  } else {
    currentSnapshot = first;
    previousSnapshot = second;
    options = isPlainObject(third) ? third : {};
  }
  const now = typeof options.now === "string" && options.now.trim() ? options.now : new Date().toISOString();
  const previousById = stationMap(previousSnapshot);
  const currentById = stationMap(currentSnapshot);
  const allIds = Array.from(new Set([...previousById.keys(), ...currentById.keys()])).sort((a, b) => a - b);
  const entries = [];
  const summary = { baseline: 0, added: 0, changed: 0, removed: 0, statusChanged: 0, unknown: 0 };
  const isBaseline = previousSnapshot === null || !Array.isArray(previousSnapshot?.stations);

  for (const topicId of allIds) {
    const previous = previousById.get(topicId);
    const current = currentById.get(topicId);
    if (!previous && current) {
      const reason = unknownReason(current);
      entries.push(makeEntry({ topicId, type: isBaseline ? "baseline" : "added", fields: CONTENT_FIELDS, after: current, reason: reason || undefined, unknown: Boolean(reason) }));
      if (isBaseline) summary.baseline += 1;
      else summary.added += 1;
      if (reason) summary.unknown += 1;
      continue;
    }
    if (previous && !current) {
      entries.push(makeEntry({ topicId, type: "removed", fields: CONTENT_FIELDS, before: previous, reason: "本次成功快照中未发现该帖子" }));
      summary.removed += 1;
      continue;
    }
    const content = changedFields(previous, current, CONTENT_FIELDS);
    const status = changedFields(previous, current, STATUS_FIELDS);
    const reason = unknownReason(current);
    const previousReason = unknownReason(previous);
    const unknownTransition = Boolean(reason && (!previousReason || previous.check?.state !== current.check?.state));
    const fields = content.concat(status);
    if (content.length > 0) summary.changed += 1;
    if (status.length > 0) summary.statusChanged += 1;
    if (unknownTransition) summary.unknown += 1;
    if (fields.length === 0 && !unknownTransition) continue;
    let type = "changed";
    if (previous.status === "connected" && current.status === "indexed") type = "downgraded";
    else if (content.length === 0 && status.length > 0) type = "status-changed";
    else if (content.length === 0 && status.length === 0 && unknownTransition) type = "unknown";
    entries.push(makeEntry({
      topicId,
      type,
      fields,
      before: previous,
      after: current,
      reason: previous.status === "connected" && current.status === "indexed"
        ? "双向链接证据在本轮未重新核验，已退回单向公开收录；不影响作品继续出现在地图上"
        : unknownTransition ? reason : undefined,
      unknown: unknownTransition
    }));
  }

  const previousGeneratedAt = typeof (previousSnapshot && previousSnapshot.generatedAt) === "string" ? previousSnapshot.generatedAt : null;
  const currentGeneratedAt = typeof (currentSnapshot && currentSnapshot.generatedAt) === "string" ? currentSnapshot.generatedAt : null;
  const result = {
    schemaVersion: DIFF_SCHEMA_VERSION,
    generatedAt: now,
    previousGeneratedAt,
    currentGeneratedAt,
    summary,
    entries,
    source: {
      previousSnapshot: previousGeneratedAt,
      currentSnapshot: currentGeneratedAt,
      previousGeneratedAt,
      currentGeneratedAt
    }
  };
  if (options.previousRelations || options.currentRelations) {
    result.relations = buildRelationDiff(options.previousRelations || null, options.currentRelations || null, { now });
  }
  return result;
}

export function computeDiff(previousSnapshot, currentSnapshot, options = {}) {
  return buildDiff({ previousSnapshot, currentSnapshot, ...options });
}

export function diffSnapshots(previousSnapshot, currentSnapshot, options = {}) {
  return computeDiff(previousSnapshot, currentSnapshot, options);
}
