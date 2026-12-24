import test from "node:test";
import assert from "node:assert/strict";
import { buildAdjacency } from "../public/lib/map-interact.js";
import { computeGraphStats } from "../public/lib/graph-stats.js";

const degreeEntries = (stats) => [...stats.degrees.entries()];
const emptyDistribution = { "0": 0, "1-2": 0, "3-5": 0, "6+": 0 };

test("空图：所有统计为零且不抛异常", () => {
  for (const input of [null, undefined, new Map(), {}, []]) {
    const stats = computeGraphStats(input);
    assert.equal(stats.nodeCount, 0);
    assert.equal(stats.edgeCount, 0);
    assert.deepEqual(degreeEntries(stats), []);
    assert.deepEqual(stats.distribution, emptyDistribution);
    assert.deepEqual(stats.components, { count: 0, largest: 0 });
    assert.deepEqual(stats.isolated, []);
    assert.equal(stats.averageDegree, 0);
  }
});

test("单点：度数为 0，本身就是一个连通分量和孤立点", () => {
  const stats = computeGraphStats(new Map([[7, new Set()]]));
  assert.equal(stats.nodeCount, 1);
  assert.equal(stats.edgeCount, 0);
  assert.deepEqual(degreeEntries(stats), [[7, 0]]);
  assert.deepEqual(stats.distribution, { "0": 1, "1-2": 0, "3-5": 0, "6+": 0 });
  assert.deepEqual(stats.components, { count: 1, largest: 1 });
  assert.deepEqual(stats.isolated, [7]);
  assert.equal(stats.averageDegree, 0);
});

test("自环：单点自环不增加度数，仍视为孤立点", () => {
  const stats = computeGraphStats({ 7: [7, 7] });
  assert.deepEqual(degreeEntries(stats), [[7, 0]]);
  assert.deepEqual(stats.distribution, { "0": 1, "1-2": 0, "3-5": 0, "6+": 0 });
  assert.deepEqual(stats.isolated, [7]);
});

test("两点一条边：度数为 1，单一分量", () => {
  const stats = computeGraphStats(new Map([[1, new Set([2])], [2, new Set([1])]]));
  assert.equal(stats.edgeCount, 1);
  assert.deepEqual(degreeEntries(stats), [[1, 1], [2, 1]]);
  assert.deepEqual(stats.distribution, { "0": 0, "1-2": 2, "3-5": 0, "6+": 0 });
  assert.deepEqual(stats.components, { count: 1, largest: 2 });
  assert.deepEqual(stats.isolated, []);
  assert.equal(stats.averageDegree, 1);
});

test("星型（4 叶）：中心度 4 落在 3-5 桶，叶子落在 1-2 桶", () => {
  const stats = computeGraphStats({ 10: [1, 2, 3, 4], 1: [10], 2: [10], 3: [10], 4: [10] });
  assert.equal(stats.nodeCount, 5);
  assert.equal(stats.edgeCount, 4);
  assert.equal(stats.degrees.get(10), 4);
  assert.equal(stats.degrees.get(1), 1);
  assert.deepEqual(stats.distribution, { "0": 0, "1-2": 4, "3-5": 1, "6+": 0 });
  assert.deepEqual(stats.components, { count: 1, largest: 5 });
  assert.deepEqual(stats.isolated, []);
  assert.equal(stats.averageDegree, 1.6);
});

test("星型（6 叶）：中心度 6 进入 6+ 桶，平均度数保留两位", () => {
  const graph = { 10: [1, 2, 3, 4, 5, 6] };
  for (const leaf of [1, 2, 3, 4, 5, 6]) graph[leaf] = [10];
  const stats = computeGraphStats(graph);
  assert.equal(stats.nodeCount, 7);
  assert.equal(stats.edgeCount, 6);
  assert.equal(stats.degrees.get(10), 6);
  assert.deepEqual(stats.distribution, { "0": 0, "1-2": 6, "3-5": 0, "6+": 1 });
  assert.deepEqual(stats.components, { count: 1, largest: 7 });
  assert.equal(stats.averageDegree, 1.71);
});

test("链式 1-2-3-4：两端度 1，中间度 2", () => {
  const stats = computeGraphStats({ 1: [2], 2: [1, 3], 3: [2, 4], 4: [3] });
  assert.equal(stats.edgeCount, 3);
  assert.deepEqual(degreeEntries(stats), [[1, 1], [2, 2], [3, 2], [4, 1]]);
  assert.deepEqual(stats.distribution, { "0": 0, "1-2": 4, "3-5": 0, "6+": 0 });
  assert.deepEqual(stats.components, { count: 1, largest: 4 });
  assert.deepEqual(stats.isolated, []);
  assert.equal(stats.averageDegree, 1.5);
});

test("两个连通分量：返回分量个数与最大分量大小", () => {
  const stats = computeGraphStats({
    1: [2],
    2: [1],
    3: [4, 5],
    4: [3, 5],
    5: [3, 4]
  });
  assert.equal(stats.nodeCount, 5);
  assert.equal(stats.edgeCount, 4);
  assert.deepEqual(degreeEntries(stats), [[1, 1], [2, 1], [3, 2], [4, 2], [5, 2]]);
  assert.deepEqual(stats.components, { count: 2, largest: 3 });
  assert.deepEqual(stats.isolated, []);
  assert.equal(stats.averageDegree, 1.6);
});

test("自环 + 重复边 + 孤立点混合：自环与重复边都不计入度数", () => {
  const stats = computeGraphStats({ 1: [2, 2, 1], 2: [1, 1, 2], 3: [3] });
  assert.equal(stats.edgeCount, 1);
  assert.deepEqual(degreeEntries(stats), [[1, 1], [2, 1], [3, 0]]);
  assert.deepEqual(stats.distribution, { "0": 1, "1-2": 2, "3-5": 0, "6+": 0 });
  assert.deepEqual(stats.components, { count: 2, largest: 2 });
  assert.deepEqual(stats.isolated, [3]);
  assert.equal(stats.averageDegree, 0.67);
});

test("单向登记的邻接表按无向图补齐，孤立点仍保留", () => {
  const stats = computeGraphStats({ 1: [2], 2: [], 3: [] });
  assert.equal(stats.edgeCount, 1);
  assert.deepEqual(degreeEntries(stats), [[1, 1], [2, 1], [3, 0]]);
  assert.deepEqual(stats.components, { count: 2, largest: 2 });
  assert.deepEqual(stats.isolated, [3]);
});

test("重复邻居去重：同一条边只计一次", () => {
  const stats = computeGraphStats({ 1: [2, 2, 2], 2: [1, 1, 1] });
  assert.equal(stats.edgeCount, 1);
  assert.deepEqual(degreeEntries(stats), [[1, 1], [2, 1]]);
  assert.deepEqual(stats.distribution, { "0": 0, "1-2": 2, "3-5": 0, "6+": 0 });
});

test("非法邻接表与非法节点被忽略，不抛异常", () => {
  for (const input of [null, undefined, "not-a-graph", 42, new Set()]) {
    assert.doesNotThrow(() => computeGraphStats(input));
    assert.equal(computeGraphStats(input).nodeCount, 0);
  }
  const stats = computeGraphStats({ abc: [2], 3: [null, 4] });
  assert.equal(stats.nodeCount, 2);
  assert.equal(stats.edgeCount, 1);
  assert.deepEqual(degreeEntries(stats), [[3, 1], [4, 1]]);
  assert.deepEqual(stats.components, { count: 1, largest: 2 });
});

test("节点 id 与孤立点输出按升序稳定排序", () => {
  const stats = computeGraphStats({ 9: [], 2: [3], 3: [2] });
  assert.deepEqual(degreeEntries(stats), [[2, 1], [3, 1], [9, 0]]);
  assert.deepEqual(stats.isolated, [9]);
  assert.deepEqual(stats.components, { count: 2, largest: 2 });
});

test("平均度数四舍五入到两位小数", () => {
  const stats = computeGraphStats({ 1: [2], 2: [1, 3], 3: [2] });
  assert.equal(stats.nodeCount, 3);
  assert.equal(stats.averageDegree, 1.33);
});

test("与 buildAdjacency 输出的邻接表直接兼容", () => {
  const nodes = [{ topicId: 1 }, { topicId: 2 }, { topicId: 3 }, { topicId: 4 }];
  const edges = [
    { fromTopicId: 1, toTopicId: 2 },
    { fromTopicId: 2, toTopicId: 1 },
    { fromTopicId: 1, toTopicId: 2 },
    { fromTopicId: 2, toTopicId: 2 },
    { fromTopicId: 2, toTopicId: 3 },
    { fromTopicId: 3, toTopicId: 4 }
  ];
  const stats = computeGraphStats(buildAdjacency(nodes, edges));
  assert.equal(stats.nodeCount, 4);
  assert.equal(stats.edgeCount, 3);
  assert.deepEqual(degreeEntries(stats), [[1, 1], [2, 2], [3, 2], [4, 1]]);
  assert.deepEqual(stats.components, { count: 1, largest: 4 });
  assert.equal(stats.averageDegree, 1.5);
});

test("纯函数：不修改传入的邻接表", () => {
  const graph = new Map([
    [1, new Set([2, 2])],
    [2, new Set([1, 1])]
  ]);
  const before = [...graph.entries()].map(([id, neighbors]) => [id, [...neighbors].sort()]);
  computeGraphStats(graph);
  const after = [...graph.entries()].map(([id, neighbors]) => [id, [...neighbors].sort()]);
  assert.deepEqual(after, before);
});