import test from "node:test";
import assert from "node:assert/strict";
import { buildDiff, canonicalizeStation, computeDiff, stableStringify } from "../scripts/lib/diff.mjs";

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
    similarity: { relatedTopicIds: [999] },
    visibilityScore: 12,
    ...overrides
  };
}

test("canonical comparison ignores sequence, derived scores and patrol timestamps", () => {
  const left = station(1);
  const right = station(1, {
    seq: 0,
    similarity: { relatedTopicIds: [] },
    visibilityScore: 99,
    discoveredAt: "2026-12-24T01:00:00.000Z",
    lastCheckedAt: "2026-12-24T02:00:00.000Z"
  });
  assert.equal(stableStringify(canonicalizeStation(left)), stableStringify(canonicalizeStation(right)));
});

test("buildDiff records additions, content changes, status changes and removals", () => {
  const previous = { generatedAt: "2026-12-23T01:00:00.000Z", stations: [station(1), station(2), station(4)] };
  const current = {
    generatedAt: "2026-12-24T01:00:00.000Z",
    stations: [
      station(1, { title: "作品 1（更新）" }),
      station(2, { status: "connected", connection: { evidenceUrl: "https://example.com", markerText: "SEE", verifiedAt: "2026-12-24T00:00:00.000Z" } }),
      station(3, { check: { state: "timeout", httpStatus: null, reason: "请求超时" } })
    ]
  };
  const diff = buildDiff({ previousSnapshot: previous, currentSnapshot: current, now: "2026-12-24T02:00:00.000Z" });
  assert.deepEqual(diff.summary, { baseline: 0, added: 1, changed: 1, removed: 1, statusChanged: 1, unknown: 1 });
  assert.equal(diff.entries.find((entry) => entry.topicId === 1).type, "changed");
  assert.equal(diff.entries.find((entry) => entry.topicId === 2).type, "status-changed");
  assert.equal(diff.entries.find((entry) => entry.topicId === 3).type, "added");
  assert.equal(diff.entries.find((entry) => entry.topicId === 3).unknown, true);
  assert.equal(diff.entries.find((entry) => entry.topicId === 2).fields.includes("connection"), true);
  assert.equal(diff.entries.find((entry) => entry.topicId === 4).type, "removed");
  assert.equal(diff.previousGeneratedAt, previous.generatedAt);
  assert.equal(diff.currentGeneratedAt, current.generatedAt);
});

test("computeDiff accepts previous,current order and is stable for equal snapshots", () => {
  const snapshot = { generatedAt: "2026-12-23T01:00:00.000Z", stations: [station(1)] };
  const first = computeDiff(snapshot, snapshot, { now: "2026-12-24T01:00:00.000Z" });
  const second = computeDiff(snapshot, snapshot, { now: "2026-12-24T01:00:00.000Z" });
  assert.deepEqual(first.summary, { baseline: 0, added: 0, changed: 0, removed: 0, statusChanged: 0, unknown: 0 });
  assert.deepEqual(first.entries, []);
  assert.deepEqual(first, second);
});

test("patrolFailure 变化被记录为内容变化", () => {
  const previous = {
    generatedAt: "2026-12-23T01:00:00.000Z",
    stations: [station(1, { patrolFailure: null })]
  };
  const current = {
    generatedAt: "2026-12-24T01:00:00.000Z",
    stations: [station(1, {
      check: { state: "timeout", httpStatus: null, reason: "请求超时" },
      patrolFailure: { state: "timeout", httpStatus: null, reason: "站点请求超时：请求超时（5000ms）" }
    })]
  };
  const diff = buildDiff({ previousSnapshot: previous, currentSnapshot: current, now: "2026-12-24T02:00:00.000Z" });
  const entry = diff.entries.find((item) => item.topicId === 1);
  assert.equal(entry.type, "changed");
  assert.equal(entry.fields.includes("patrolFailure"), true);
  assert.equal(entry.fields.includes("check.state"), true);
  assert.equal(diff.summary.changed, 1);
});

