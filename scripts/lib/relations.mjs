/* Evidence records for text-similarity links between indexed stations. */

import { evidenceFor, stationText, tokenize } from "./intelligence.mjs";

export const RELATIONS_SCHEMA_VERSION = 1;
export const RELATION_ALGORITHM = "tfidf-text-v1";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function relationStations(input) {
  if (Array.isArray(input)) return input;
  if (isPlainObject(input) && Array.isArray(input.stations)) return input.stations;
  return [];
}

function stableNumber(value) {
  return Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
}

function stableStringify(value) {
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  if (isPlainObject(value)) {
    return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + stableStringify(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function termFrequency(tokens) {
  const counts = new Map();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  const total = tokens.length || 1;
  return new Map([...counts].map(([token, count]) => [token, count / total]));
}

function cosineSimilarity(left, right) {
  let dot = 0;
  let leftLength = 0;
  let rightLength = 0;
  for (const [token, value] of left) {
    leftLength += value * value;
    dot += value * (right.get(token) ?? 0);
  }
  for (const value of right.values()) rightLength += value * value;
  if (leftLength === 0 || rightLength === 0) return 0;
  return dot / Math.sqrt(leftLength * rightLength);
}

function buildVectors(stations) {
  const documents = stations.map((station) => tokenize(stationText(station)));
  const documentFrequency = new Map();
  for (const tokens of documents) {
    for (const token of new Set(tokens)) documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
  }
  const documentCount = Math.max(1, stations.length);
  return documents.map((tokens) => {
    const tf = termFrequency(tokens);
    return new Map([...tf].map(([token, value]) => [
      token, value * Math.log((documentCount + 1) / ((documentFrequency.get(token) ?? 0) + 1)) + 1
    ]));
  });
}

function relationKey(entry) {
  return `${entry.kind}:${entry.fromTopicId}:${entry.toTopicId}`;
}

function chooseSharedTerms(left, right, limit = 8) {
  const leftTerms = new Set(tokenize(stationText(left)));
  const rightTerms = new Set(tokenize(stationText(right)));
  const shared = [...leftTerms].filter((term) => rightTerms.has(term));
  // Prefer bigrams and longer Latin tokens over single CJK characters so that
  // evidence is easier for a reviewer to read. The exact matched token list is
  // still algorithmic output; it is not an assertion of author intent.
  return shared
    .sort((a, b) => {
      const lengthRank = Number(b.length > 1) - Number(a.length > 1);
      return lengthRank || b.length - a.length || a.localeCompare(b, "zh-Hans");
    })
    .slice(0, limit);
}

function evidenceForPair(left, right, sharedTerms) {
  const toEvidence = (station, item) => ({
    url: station.url,
    topicId: station.topicId,
    field: item.field,
    text: item.text,
    contentHash: stableHash(item.text)
  });
  return {
    evidenceA: evidenceFor(left, sharedTerms).slice(0, 3).map((item) => toEvidence(left, item)),
    evidenceB: evidenceFor(right, sharedTerms).slice(0, 3).map((item) => toEvidence(right, item))
  };
}

function stableHash(value) {
  let hash = 2166136261;
  for (const char of String(value)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * Build a reviewable relation snapshot from station similarity suggestions.
 *
 * `stations[].similarity.relatedTopicIds` is directional (each station has up
 * to three suggestions). This file stores one canonical undirected edge for a
 * pair, while retaining `selectedBy` to show which directions selected it.
 */
export function buildRelationEvidence(input, { computedAt } = {}) {
  const stations = relationStations(input);
  const byTopicId = new Map(stations.map((station) => [stableNumber(station?.topicId), station]).filter(([id]) => id !== null));
  const vectors = buildVectors(stations);
  const indexByTopicId = new Map(stations.map((station, index) => [stableNumber(station?.topicId), index]).filter(([id]) => id !== null));
  const selectedBy = new Map();

  for (const station of stations) {
    const fromTopicId = stableNumber(station?.topicId);
    if (fromTopicId === null) continue;
    const related = Array.isArray(station?.similarity?.relatedTopicIds) ? station.similarity.relatedTopicIds : [];
    for (const rawToTopicId of related) {
      const toTopicId = stableNumber(rawToTopicId);
      if (toTopicId === null || toTopicId === fromTopicId || !byTopicId.has(toTopicId)) continue;
      const from = Math.min(fromTopicId, toTopicId);
      const to = Math.max(fromTopicId, toTopicId);
      const key = `${from}:${to}`;
      const directions = selectedBy.get(key) ?? new Set();
      directions.add(fromTopicId);
      selectedBy.set(key, directions);
    }
  }

  const entries = [];
  for (const [pairKey, selectors] of selectedBy.entries()) {
    const [fromTopicId, toTopicId] = pairKey.split(":").map(Number);
    const fromStation = byTopicId.get(fromTopicId);
    const toStation = byTopicId.get(toTopicId);
    if (!fromStation || !toStation) continue;
    const fromIndex = indexByTopicId.get(fromTopicId);
    const toIndex = indexByTopicId.get(toTopicId);
    const score = Math.round(cosineSimilarity(vectors[fromIndex], vectors[toIndex]) * 10000) / 10000;
    const sharedTerms = chooseSharedTerms(fromStation, toStation);
    const pairEvidence = evidenceForPair(fromStation, toStation, sharedTerms);
    const entry = {
      fromTopicId,
      toTopicId,
      kind: "text-similarity",
      relationType: "shared-topic",
      reviewStatus: "candidate",
      method: "tfidf",
      algorithm: RELATION_ALGORITHM,
      score,
      sharedTerms,
      evidenceA: pairEvidence.evidenceA,
      evidenceB: pairEvidence.evidenceB,
      evidence: [...pairEvidence.evidenceA, ...pairEvidence.evidenceB],
      reason: "TF-IDF 发现两篇公开原帖存在共同文本词；尚未完成人工核验",
      sourceUrls: { from: fromStation.url, to: toStation.url },
      selectedBy: [...selectors].sort((a, b) => a - b)
    };
    entries.push(entry);
  }

  entries.sort((left, right) => left.fromTopicId - right.fromTopicId || left.toTopicId - right.toTopicId);
  const snapshotGeneratedAt = isPlainObject(input) && typeof input.generatedAt === "string" ? input.generatedAt : null;
  const generatedAt = typeof computedAt === "string" && computedAt.trim() ? computedAt : snapshotGeneratedAt || new Date().toISOString();
  return {
    schemaVersion: RELATIONS_SCHEMA_VERSION,
    generatedAt,
    snapshotGeneratedAt,
    algorithm: RELATION_ALGORITHM,
    directedCandidates: [...selectedBy.values()].reduce((total, values) => total + values.size, 0),
    entries,
    stats: {
      candidateLinks: [...selectedBy.values()].reduce((total, values) => total + values.size, 0),
      uniqueEdges: entries.length,
      evidenceEdges: entries.filter((entry) => entry.evidence.length >= 2 && entry.sharedTerms.length > 0).length
    }
  };
}

function canonicalizeRelation(entry) {
  if (!isPlainObject(entry)) return null;
  const fromTopicId = stableNumber(entry.fromTopicId);
  const toTopicId = stableNumber(entry.toTopicId);
  if (fromTopicId === null || toTopicId === null || fromTopicId === toTopicId) return null;
  const from = Math.min(fromTopicId, toTopicId);
  const to = Math.max(fromTopicId, toTopicId);
  const result = { ...entry, fromTopicId: from, toTopicId: to };
  if (Array.isArray(result.selectedBy)) result.selectedBy = [...new Set(result.selectedBy.map(Number).filter(Number.isSafeInteger))].sort((a, b) => a - b);
  return result;
}

function relationMap(document) {
  const map = new Map();
  for (const raw of Array.isArray(document?.entries) ? document.entries : []) {
    const entry = canonicalizeRelation(raw);
    if (!entry) continue;
    const key = relationKey(entry);
    if (!map.has(key)) map.set(key, entry);
  }
  return map;
}

/** Return a stable relation-added/removed/changed report. */
export function buildRelationDiff(previousRelations, currentRelations, { now } = {}) {
  const previous = relationMap(previousRelations);
  const current = relationMap(currentRelations);
  const keys = [...new Set([...previous.keys(), ...current.keys()])].sort();
  const entries = [];
  const summary = { added: 0, changed: 0, removed: 0 };
  for (const key of keys) {
    const before = previous.get(key);
    const after = current.get(key);
    if (!before && after) {
      entries.push({ type: "relation-added", relation: after });
      summary.added += 1;
      continue;
    }
    if (before && !after) {
      entries.push({ type: "relation-removed", relation: before });
      summary.removed += 1;
      continue;
    }
    if (stableStringify(before) !== stableStringify(after)) {
      entries.push({ type: "relation-changed", before, after });
      summary.changed += 1;
    }
  }
  return {
    schemaVersion: 1,
    generatedAt: typeof now === "string" && now.trim() ? now : new Date().toISOString(),
    previousGeneratedAt: typeof previousRelations?.generatedAt === "string" ? previousRelations.generatedAt : null,
    currentGeneratedAt: typeof currentRelations?.generatedAt === "string" ? currentRelations.generatedAt : null,
    summary,
    entries
  };
}

export function relationKeyFor(entry) {
  const value = canonicalizeRelation(entry);
  return value ? relationKey(value) : null;
}

