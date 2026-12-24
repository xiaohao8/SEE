import test from "node:test";
import assert from "node:assert/strict";
import { buildDiff, computeDiff, CONTENT_FIELDS } from "../scripts/lib/diff.mjs";
import { buildRelationDiff, relationKeyFor } from "../scripts/lib/relations.mjs";

const NOW = "2026-12-24T03:00:00.000Z";

function station(topicId, overrides = {}) {
  return {
    id: "topic-" + topicId,
    topicId,
    title: "作品 " + topicId,
    url: "https://forum.trae.cn/t/topic/" + topicId,
    source: "forum-index",
    status: "indexed",
    track: "校园生活",
    summary: "摘要 " + topicId,
    author: null,
    publishedAt: "2026-12-23T00:00:00.000Z",
    tags: [],
    discoveredAt: "2026-12-23T01:00:00.000Z",
    lastCheckedAt: "2026-12-23T02:00:00.000Z",
    check: { state: "ok", httpStatus: 200, reason: null },
    connection: null,
    seq: 99,
    similarity: { relatedTopicIds: [] },
    visibilityScore: 12,
    ...overrides
  };
}

function snapshot(stations) {
  return { generatedAt: "2026-12-23T01:00:00.000Z", stations };
}

function relation(fromTopicId, toTopicId, score, overrides = {}) {
  return { fromTopicId, toTopicId, kind: "text-similarity", score, ...overrides };
}

test("新增站：有效上一版中仅当前存在的站点记为 added，after 已 canonicalize", () => {
  const previous = snapshot([station(1), station(2)]);
  const current = { generatedAt: "2026-12-24T01:00:00.000Z", stations: [station(1), station(2), station(3)] };
  const diff = buildDiff({ previousSnapshot: previous, currentSnapshot: current, now: NOW });
  assert.deepEqual(diff.summary, { baseline: 0, added: 1, changed: 0, removed: 0, statusChanged: 0, unknown: 0 });
  assert.equal(diff.entries.length, 1);
  const entry = diff.entries[0];
  assert.equal(entry.topicId, 3);
  assert.equal(entry.type, "added");
  assert.deepEqual(entry.fields, CONTENT_FIELDS);
  assert.equal("before" in entry, false);
  assert.equal(entry.after.topicId, 3);
  assert.equal(entry.after.seq, undefined);
  assert.equal(entry.after.similarity, undefined);
  assert.equal(entry.after.visibilityScore, undefined);
  assert.equal(entry.after.discoveredAt, undefined);
  assert.equal(entry.after.lastCheckedAt, undefined);
  assert.equal("unknown" in entry, false);
});

test("字段变化：仅 title/summary 变化 → changed 且 fields 精确有序", () => {
  const previous = snapshot([station(1)]);
  const current = snapshot([station(1, { title: "作品 1（更新）", summary: "新摘要" })]);
  const diff = buildDiff({ previousSnapshot: previous, currentSnapshot: current, now: NOW });
  assert.deepEqual(diff.summary, { baseline: 0, added: 0, changed: 1, removed: 0, statusChanged: 0, unknown: 0 });
  const entry = diff.entries.find((item) => item.topicId === 1);
  assert.equal(entry.type, "changed");
  assert.deepEqual(entry.fields, ["title", "summary"]);
  assert.equal(entry.before.title, "作品 1");
  assert.equal(entry.after.title, "作品 1（更新）");
});

test("状态变化：仅 status/connection 变化 → status-changed，changed 计数不增加", () => {
  const previous = snapshot([station(1)]);
  const current = snapshot([
    station(1, {
      status: "connected",
      connection: { evidenceUrl: "https://example.com", markerText: "SEE", verifiedAt: "2026-12-24T00:00:00.000Z" }
    })
  ]);
  const diff = buildDiff({ previousSnapshot: previous, currentSnapshot: current, now: NOW });
  const entry = diff.entries.find((item) => item.topicId === 1);
  assert.equal(entry.type, "status-changed");
  assert.deepEqual(entry.fields, ["status", "connection"]);
  assert.equal(diff.summary.statusChanged, 1);
  assert.equal(diff.summary.changed, 0);
});

test("降级：connected → indexed 记为 downgraded 并带非空说明", () => {
  const connection = { evidenceUrl: "https://example.com", markerText: "SEE", verifiedAt: "2026-12-24T00:00:00.000Z" };
  const previous = snapshot([station(1, { status: "connected", connection })]);
  const current = snapshot([station(1, { status: "indexed", connection: null })]);
  const diff = buildDiff({ previousSnapshot: previous, currentSnapshot: current, now: NOW });
  const entry = diff.entries.find((item) => item.topicId === 1);
  assert.equal(entry.type, "downgraded");
  assert.equal(diff.summary.statusChanged, 1);
  assert.equal(diff.summary.changed, 0);
  assert.ok(typeof entry.reason === "string" && entry.reason.length > 0);
});

test("移除站：仅上一版存在的站点记为 removed，字段与原因精确", () => {
  const previous = snapshot([station(1), station(2), station(3)]);
  const current = snapshot([station(1), station(2)]);
  const diff = buildDiff({ previousSnapshot: previous, currentSnapshot: current, now: NOW });
  assert.deepEqual(diff.summary, { baseline: 0, added: 0, changed: 0, removed: 1, statusChanged: 0, unknown: 0 });
  const entry = diff.entries.find((item) => item.topicId === 3);
  assert.equal(entry.type, "removed");
  assert.deepEqual(entry.fields, CONTENT_FIELDS);
  assert.equal(entry.reason, "本次成功快照中未发现该帖子");
  assert.equal("after" in entry, false);
  assert.equal(entry.before.topicId, 3);
});

test("关系新增/变化/移除：summary 与条目类型顺序精确", () => {
  const previousRelations = {
    entries: [relation(1, 2, 0.3), relation(2, 3, 0.4)]
  };
  const currentRelations = {
    entries: [relation(1, 2, 0.31), relation(1, 4, 0.2)]
  };
  const diff = buildDiff({
    previousSnapshot: snapshot([station(1)]),
    currentSnapshot: snapshot([station(1)]),
    previousRelations,
    currentRelations,
    now: NOW
  });
  assert.deepEqual(diff.relations.summary, { added: 1, changed: 1, removed: 1 });
  assert.deepEqual(diff.relations.entries.map((entry) => entry.type), [
    "relation-changed",
    "relation-added",
    "relation-removed"
  ]);
  const added = diff.relations.entries.find((entry) => entry.type === "relation-added");
  assert.equal(added.relation.fromTopicId, 1);
  assert.equal(added.relation.toTopicId, 4);
  const removed = diff.relations.entries.find((entry) => entry.type === "relation-removed");
  assert.equal(removed.relation.fromTopicId, 2);
  assert.equal(removed.relation.toTopicId, 3);
  const changed = diff.relations.entries.find((entry) => entry.type === "relation-changed");
  assert.equal(changed.after.score, 0.31);
});

test("关系键规则：无向标准化、自环/非法丢弃、同键取首个", () => {
  assert.equal(relationKeyFor(relation(2, 1, 0.3)), "text-similarity:1:2");
  assert.equal(relationKeyFor(relation(5, 5, 0.3)), null);
  assert.equal(relationKeyFor(null), null);
  const previousRelations = {
    entries: [relation(2, 1, 0.3), relation(1, 2, 0.9)]
  };
  const currentRelations = { entries: [relation(1, 2, 0.3)] };
  const diff = buildRelationDiff(previousRelations, currentRelations, { now: NOW });
  assert.deepEqual(diff.summary, { added: 0, changed: 0, removed: 0 });
  assert.deepEqual(diff.entries, []);
});

test("空快照：两侧 stations 为空 → 零差异且不含 relations 键", () => {
  const diff = computeDiff({ generatedAt: "2026-12-23T01:00:00.000Z", stations: [] }, { generatedAt: "2026-12-24T01:00:00.000Z", stations: [] }, { now: NOW });
  assert.deepEqual(diff.summary, { baseline: 0, added: 0, changed: 0, removed: 0, statusChanged: 0, unknown: 0 });
  assert.deepEqual(diff.entries, []);
  assert.equal("relations" in diff, false);
});

test("单边数据：previous=null → 全部 baseline，不等于新增", () => {
  const current = snapshot([station(1), station(2)]);
  const diff = buildDiff({ previousSnapshot: null, currentSnapshot: current, now: NOW });
  assert.equal(diff.entries.length, 2);
  assert.ok(diff.entries.every((entry) => entry.type === "baseline"));
  assert.equal(diff.summary.baseline, 2);
  assert.equal(diff.summary.added, 0);
});

test("单边数据：previous={stations:[]} → 全部 added，证明空数组与无快照语义不同", () => {
  const previous = { generatedAt: "2026-12-23T01:00:00.000Z", stations: [] };
  const current = snapshot([station(1), station(2)]);
  const diff = buildDiff({ previousSnapshot: previous, currentSnapshot: current, now: NOW });
  assert.equal(diff.entries.length, 2);
  assert.ok(diff.entries.every((entry) => entry.type === "added"));
  assert.equal(diff.summary.added, 2);
  assert.equal(diff.summary.baseline, 0);
});

test("单边数据：current={stations:[]} → 全部 removed 且原因固定", () => {
  const previous = snapshot([station(1), station(2)]);
  const current = { generatedAt: "2026-12-24T01:00:00.000Z", stations: [] };
  const diff = buildDiff({ previousSnapshot: previous, currentSnapshot: current, now: NOW });
  assert.equal(diff.entries.length, 2);
  assert.ok(diff.entries.every((entry) => entry.type === "removed"));
  assert.ok(diff.entries.every((entry) => entry.reason === "本次成功快照中未发现该帖子"));
  assert.equal(diff.summary.removed, 2);
});

test("relations 字段存在性：未提供关系不出现，提供任一关系则出现", () => {
  const previous = snapshot([station(1)]);
  const current = snapshot([station(1)]);
  assert.equal("relations" in buildDiff({ previousSnapshot: previous, currentSnapshot: current, now: NOW }), false);
  const withEmpty = buildDiff({
    previousSnapshot: previous,
    currentSnapshot: current,
    previousRelations: { entries: [] },
    now: NOW
  });
  assert.equal("relations" in withEmpty, true);
  assert.ok(withEmpty.relations.summary && typeof withEmpty.relations.summary === "object");
});