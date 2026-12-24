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

const EVIDENCE_STOP_PHRASES = ["截图", "屏幕", "标题", "正文", "图片", "视频", "链接", "地址", "时间", "作者", "评论", "回复", "阅读"];

/**
 * 正文里的高频汉字片段：只取 3–5 字、在本篇反复出现（>=4 次）的片段。
 * 单字和双字在这里故意不要——它们几乎全是「的、了、我们、可以」和跨词切碎的双字。
 */
export function extractEvidenceTerms(text, { min = 3, max = 5 } = {}) {
  const cleaned = String(text ?? "").replace(
    /TRAE|大学生创造力大赛|个人参赛|个人介绍|项目名称|项目简介|赛道[一二三四五六]?|体验地址|更新时间|版权所有|回复|点赞/g,
    " "
  );
  const chars = [...cleaned].filter((char) => /[\u4e00-\u9fa5]/.test(char)).join("");
  const counts = new Map();
  for (let size = min; size <= max; size += 1) {
    for (let index = 0; index + size <= chars.length; index += 1) {
      const gram = chars.slice(index, index + size);
      counts.set(gram, (counts.get(gram) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * 为每篇正文挑出「能代表它」的词：本篇高频 + 全库只出现在少数几篇里。
 * 目的很朴素：两个作品连线时，给出的共同词要能让人一眼看懂，而不是「础信」「1.」。
 */
export function buildEvidenceVocabulary(texts, { minCount = 3, maxDocRatio = 0.1 } = {}) {
  const perDocument = new Map();
  for (const [topicId, text] of texts) perDocument.set(Number(topicId), extractEvidenceTerms(text));
  const documentFrequency = new Map();
  for (const counts of perDocument.values()) {
    for (const term of counts.keys()) documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
  }
  const ceiling = Math.max(3, Math.round(perDocument.size * maxDocRatio));
  const vocabulary = new Map();
  for (const [topicId, counts] of perDocument) {
    const candidates = [...counts.entries()]
      .filter(([term, count]) => count >= minCount && (documentFrequency.get(term) ?? 0) >= 2 && (documentFrequency.get(term) ?? 0) <= ceiling)
      .sort(
        (left, right) =>
          (documentFrequency.get(left[0]) ?? 0) - (documentFrequency.get(right[0]) ?? 0) ||
          right[0].length - left[0].length ||
          right[1] - left[1] ||
          left[0].localeCompare(right[0], "zh-Hans")
      );
    const chosen = [];
    for (const [term] of candidates) {
      if (EVIDENCE_STOP_PHRASES.some((stop) => term.includes(stop))) continue;
      if (chosen.some((keep) => keep.includes(term) || term.includes(keep))) continue;
      chosen.push(term);
      if (chosen.length >= 16) break;
    }
    vocabulary.set(topicId, chosen);
  }
  return vocabulary;
}

function sharedEvidenceTerms(left, right, limit) {
  if (!left || !right) return [];
  const rightSet = new Set(right);
  return left
    .filter((term) => rightSet.has(term))
    .sort((a, b) => b.length - a.length || a.localeCompare(b, "zh-Hans"))
    .slice(0, limit);
}

function chooseSharedTerms(left, right, limit = 8, context = null) {
  const leftTerms = context?.sets?.get(left.topicId) ?? new Set(tokenize(stationText(left)));
  const rightTerms = context?.sets?.get(right.topicId) ?? new Set(tokenize(stationText(right)));
  const shared = [...leftTerms].filter((term) => rightTerms.has(term));
  // Prefer bigrams and longer Latin tokens over single CJK characters so that
  // evidence is easier for a reviewer to read. The exact matched token list is
  // still algorithmic output; it is not an assertion of author intent.
  const ranked = shared
    .sort((a, b) => {
      const lengthRank = Number(b.length > 1) - Number(a.length > 1);
      return lengthRank || b.length - a.length || a.localeCompare(b, "zh-Hans");
    });

  // 「1.」「trae」「础信」这类词几乎每篇原帖都有（论坛固定用语、编号、被切碎的双字），
  // 拿它们当证据等于没有证据。这里按文档频率把它们筛掉，只留真正能分辨作品的说法。
  const total = context?.documentCount || 0;
  if (!context || !total) return ranked.slice(0, limit);
  const informative = ranked
    .filter((term) => {
      if (term.length < 2) return false;
      if (/^\d+[.、,，]?$/.test(term)) return false;
      const df = context.documentFrequency.get(term) ?? 0;
      return df / total <= 0.5;
    })
    .sort((a, b) => {
      const leftDf = context.documentFrequency.get(a) ?? 0;
      const rightDf = context.documentFrequency.get(b) ?? 0;
      return leftDf - rightDf || b.length - a.length || a.localeCompare(b, "zh-Hans");
    });
  return (informative.length >= 2 ? informative : ranked).slice(0, limit);
}

function bodySnippet(text, term, radius = 46) {
  const source = String(text ?? "").replace(/\s+/g, " ");
  const index = source.indexOf(term);
  if (index < 0) return "";
  const start = Math.max(0, index - radius);
  const end = Math.min(source.length, index + term.length + radius);
  return `${start > 0 ? "…" : ""}${source.slice(start, end)}${end < source.length ? "…" : ""}`;
}

function evidenceForPair(left, right, sharedTerms, bodyTexts = null) {
  const toEvidence = (station, item) => ({
    url: station.url,
    topicId: station.topicId,
    field: item.field,
    text: item.text,
    contentHash: stableHash(item.text)
  });
  const evidenceA = evidenceFor(left, sharedTerms).slice(0, 3).map((item) => toEvidence(left, item));
  const evidenceB = evidenceFor(right, sharedTerms).slice(0, 3).map((item) => toEvidence(right, item));
  // 证据词来自正文时，标题/摘要里当然找不到它；这里从正文里截一句带这个词的原文当证据，
  // 保证「有共同词」的边一定能点开看到出处。
  if (bodyTexts && sharedTerms.length) {
    for (const side of [{ station: left, target: evidenceA }, { station: right, target: evidenceB }]) {
      if (side.target.length) continue;
      const body = bodyTexts.get(side.station.topicId);
      if (!body) continue;
      const term = sharedTerms.find((item) => body.includes(item));
      if (!term) continue;
      side.target.push(toEvidence(side.station, { field: "content", text: bodySnippet(body, term) }));
    }
  }
  return { evidenceA, evidenceB };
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
export function buildRelationEvidence(input, { computedAt, bodyTexts } = {}) {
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
  const termSets = new Map();
  const documentFrequency = new Map();
  for (const station of stations) {
    const id = stableNumber(station?.topicId);
    if (id === null) continue;
    const set = new Set(tokenize(stationText(station)));
    termSets.set(id, set);
    for (const term of set) documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
  }
  const termContext = { sets: termSets, documentFrequency, documentCount: termSets.size };
  const vocabulary = bodyTexts && bodyTexts.size ? buildEvidenceVocabulary(bodyTexts) : null;
  for (const [pairKey, selectors] of selectedBy.entries()) {
    const [fromTopicId, toTopicId] = pairKey.split(":").map(Number);
    const fromStation = byTopicId.get(fromTopicId);
    const toStation = byTopicId.get(toTopicId);
    if (!fromStation || !toStation) continue;
    const fromIndex = indexByTopicId.get(fromTopicId);
    const toIndex = indexByTopicId.get(toTopicId);
    const score = Math.round(cosineSimilarity(vectors[fromIndex], vectors[toIndex]) * 10000) / 10000;
    const sharedTerms = vocabulary
      ? sharedEvidenceTerms(vocabulary.get(fromTopicId), vocabulary.get(toTopicId), 6)
      : chooseSharedTerms(fromStation, toStation, 8, termContext);
    const pairEvidence = evidenceForPair(fromStation, toStation, sharedTerms, bodyTexts);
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

