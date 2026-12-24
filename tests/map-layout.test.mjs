import test from "node:test";
import assert from "node:assert/strict";
import { layoutIslands } from "../public/lib/map-layout.js";

const stations = [1, 2, 3, 4].map((topicId) => ({ topicId }));
const relations = { entries: [
  { fromTopicId: 1, toTopicId: 2, kind: "text-similarity", algorithm: "tfidf-text-v1", score: 0.6, sharedTerms: ["学习"] },
  { fromTopicId: 2, toTopicId: 3, kind: "text-similarity", algorithm: "tfidf-text-v1", score: 0.4, sharedTerms: ["计划"] },
  { fromTopicId: 999, toTopicId: 4, kind: "text-similarity", score: 1 }
] };

test("map layout is deterministic, uses only valid relation edges, and retains isolated nodes", () => {
  const first = layoutIslands(stations, relations, { width: 800, height: 500, iterations: 60 });
  const second = layoutIslands(stations, relations, { width: 800, height: 500, iterations: 60 });
  assert.deepEqual(first, second);
  assert.equal(first.nodes.length, 4);
  assert.equal(first.edges.length, 2);
  assert.equal(first.nodes.find((node) => node.topicId === 4).degree, 0);
  assert.equal(first.components, 2);
  for (const node of first.nodes) {
    assert.ok(node.x >= 54 && node.x <= 746);
    assert.ok(node.y >= 54 && node.y <= 446);
  }
});

test("empty relation data places every station as an isolated island", () => {
  const result = layoutIslands(stations, [], { iterations: 8 });
  assert.equal(result.nodes.length, 4);
  assert.equal(result.edges.length, 0);
  assert.equal(result.nodes.every((node) => node.degree === 0), true);
  assert.equal(result.components, 4);
});
