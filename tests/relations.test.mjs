import test from "node:test";
import assert from "node:assert/strict";
import { buildRelationDiff, buildRelationEvidence } from "../scripts/lib/relations.mjs";

function station(topicId, title, summary, relatedTopicIds = []) {
  return {
    topicId,
    title,
    summary,
    tags: [],
    url: `https://forum.trae.cn/t/topic/${topicId}`,
    similarity: { relatedTopicIds }
  };
}

test("buildRelationEvidence records algorithm, shared terms, evidence, and source URLs", () => {
  const document = {
    generatedAt: "2026-12-23T01:00:00.000Z",
    stations: [
      station(1, "校园计划工作台", "学习计划便签任务安排", [2]),
      station(2, "校园学习计划工具", "学习任务工作台帮助计划管理", [])
    ]
  };
  const relations = buildRelationEvidence(document, { computedAt: "2026-12-24T01:00:00.000Z" });
  assert.equal(relations.generatedAt, "2026-12-24T01:00:00.000Z");
  assert.equal(relations.snapshotGeneratedAt, document.generatedAt);
  assert.equal(relations.algorithm, "tfidf-text-v1");
  assert.equal(relations.entries.length, 1);
  const edge = relations.entries[0];
  assert.equal(edge.kind, "text-similarity");
  assert.equal(edge.fromTopicId, 1);
  assert.equal(edge.toTopicId, 2);
  assert.ok(edge.sharedTerms.length > 0);
  assert.ok(edge.evidence.some((item) => item.topicId === 1));
  assert.ok(edge.evidence.some((item) => item.topicId === 2));
  assert.deepEqual(edge.sourceUrls, {
    from: "https://forum.trae.cn/t/topic/1",
    to: "https://forum.trae.cn/t/topic/2"
  });
  assert.deepEqual(edge.selectedBy, [1]);
});

test("buildRelationDiff reports add, change, and remove", () => {
  const base = {
    generatedAt: "2026-12-23T01:00:00.000Z",
    entries: [
      { fromTopicId: 1, toTopicId: 2, kind: "text-similarity", algorithm: "v1", score: 0.3, selectedBy: [1] },
      { fromTopicId: 2, toTopicId: 3, kind: "text-similarity", algorithm: "v1", score: 0.4, selectedBy: [2] }
    ]
  };
  const current = {
    generatedAt: "2026-12-24T01:00:00.000Z",
    entries: [
      { fromTopicId: 1, toTopicId: 2, kind: "text-similarity", algorithm: "v2", score: 0.31, selectedBy: [1, 2] },
      { fromTopicId: 1, toTopicId: 4, kind: "text-similarity", algorithm: "v1", score: 0.2, selectedBy: [4] }
    ]
  };
  const diff = buildRelationDiff(base, current, { now: "2026-12-24T02:00:00.000Z" });
  assert.deepEqual(diff.summary, { added: 1, changed: 1, removed: 1 });
  assert.deepEqual(diff.entries.map((entry) => entry.type), [
    "relation-changed",
    "relation-added",
    "relation-removed"
  ]);
});

