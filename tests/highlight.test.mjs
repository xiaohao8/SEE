import test from "node:test";
import assert from "node:assert/strict";
import { buildAdjacency } from "../public/lib/map-interact.js";
import { highlightNeighborhood } from "../public/lib/highlight.js";

const sorted = (set) => [...set].sort((a, b) => a - b);

function fixture() {
  return new Map([
    [1, new Set([2, 3])],
    [2, new Set([1, 4])],
    [3, new Set([1, 4])],
    [4, new Set([2, 3])]
  ]);
}

test("1 跳：起点与直接邻居高亮，其余节点弱化", () => {
  const result = highlightNeighborhood(1, fixture(), 1);
  assert.ok(result.highlighted instanceof Set);
  assert.ok(result.deemphasized instanceof Set);
  assert.deepEqual(sorted(result.highlighted), [1, 2, 3]);
  assert.deepEqual(sorted(result.deemphasized), [4]);
});

test("2 跳：覆盖二度邻居", () => {
  const result = highlightNeighborhood(1, fixture(), 2);
  assert.deepEqual(sorted(result.highlighted), [1, 2, 3, 4]);
  assert.deepEqual(sorted(result.deemphasized), []);
});

test("默认跳数为 1", () => {
  const result = highlightNeighborhood(1, fixture());
  assert.deepEqual(sorted(result.highlighted), [1, 2, 3]);
  assert.deepEqual(sorted(result.deemphasized), [4]);
});

test("跳数支持 { depth: 2 } 与 { hops: 2 } 两种选项", () => {
  const byDepth = highlightNeighborhood(1, fixture(), { depth: 2 });
  const byHops = highlightNeighborhood(1, fixture(), { hops: 2 });
  assert.deepEqual(sorted(byDepth.highlighted), [1, 2, 3, 4]);
  assert.deepEqual(sorted(byHops.highlighted), [1, 2, 3, 4]);
});

test("链式图严格限制跳数，不向更远层扩散", () => {
  const chain = { 1: [2], 2: [1, 3], 3: [2, 4], 4: [3, 5], 5: [4] };
  const one = highlightNeighborhood(1, chain, 1);
  const two = highlightNeighborhood(1, chain, 2);
  assert.deepEqual(sorted(one.highlighted), [1, 2]);
  assert.deepEqual(sorted(two.highlighted), [1, 2, 3]);
  assert.deepEqual(sorted(two.deemphasized), [4, 5]);
});

test("未知 id 返回两个空集且不抛异常", () => {
  for (const id of [99, 0, -1, "abc", null, undefined]) {
    let result;
    assert.doesNotThrow(() => {
      result = highlightNeighborhood(id, fixture());
    });
    assert.equal(result.highlighted.size, 0);
    assert.equal(result.deemphasized.size, 0);
  }
});

test("孤立节点自身高亮，其余已知节点全部弱化", () => {
  const graph = new Map([
    [1, new Set([2])],
    [2, new Set([1])],
    [5, new Set()]
  ]);
  const result = highlightNeighborhood(5, graph, 2);
  assert.deepEqual(sorted(result.highlighted), [5]);
  assert.deepEqual(sorted(result.deemphasized), [1, 2]);
});

test("自环被忽略，不会重复计数或反向扩散", () => {
  const graph = {
    1: [1, 1, 2, 2],
    2: [2, 1, 1]
  };
  const result = highlightNeighborhood(1, graph, 2);
  assert.deepEqual(sorted(result.highlighted), [1, 2]);
  assert.equal(result.highlighted.size, 2);
  assert.deepEqual(sorted(result.deemphasized), []);
});

test("重复边由 Set 去重，弱化列表不重复", () => {
  const graph = {
    1: [2, 2, 2, 3, 3],
    2: [1, 1],
    3: [1, 1],
    4: [4, 4]
  };
  const result = highlightNeighborhood(1, graph, 1);
  assert.deepEqual(sorted(result.highlighted), [1, 2, 3]);
  assert.deepEqual(sorted(result.deemphasized), [4]);
});

test("单向登记的邻接表按无向图补齐反向边", () => {
  const graph = { 1: [2], 2: [], 3: [] };
  const result = highlightNeighborhood(2, graph, 1);
  assert.deepEqual(sorted(result.highlighted), [1, 2]);
  assert.deepEqual(sorted(result.deemphasized), [3]);
});

test("Map 与普通对象两种邻接表结果一致", () => {
  const fromMap = highlightNeighborhood(2, fixture(), 2);
  const fromObject = highlightNeighborhood(2, { 1: [2, 3], 2: [1, 4], 3: [1, 4], 4: [2, 3] }, 2);
  assert.deepEqual(sorted(fromMap.highlighted), sorted(fromObject.highlighted));
  assert.deepEqual(sorted(fromMap.deemphasized), sorted(fromObject.deemphasized));
});

test("兼容 [id, neighbors] 数组对邻接表", () => {
  const result = highlightNeighborhood(1, [[1, [2, 2]], [2, [1, 3]], [3, [2]]], 2);
  assert.deepEqual(sorted(result.highlighted), [1, 2, 3]);
  assert.deepEqual(sorted(result.deemphasized), []);
});

test("非法跳数回退为默认 1 跳", () => {
  for (const option of [0, 3, -1, "x", { depth: 0 }, { hops: 3 }]) {
    const result = highlightNeighborhood(1, fixture(), option);
    assert.deepEqual(sorted(result.highlighted), [1, 2, 3]);
  }
});

test("与 buildAdjacency 输出的邻接表直接兼容", () => {
  const nodes = [{ topicId: 1 }, { topicId: 2 }, { topicId: 3 }, { topicId: 4 }];
  const edges = [
    { fromTopicId: 1, toTopicId: 2 },
    { fromTopicId: 2, toTopicId: 1 },
    { fromTopicId: 1, toTopicId: 2 },
    { fromTopicId: 2, toTopicId: 2 },
    { fromTopicId: 2, toTopicId: 3 },
    { fromTopicId: 3, toTopicId: 4 },
    { fromTopicId: 999, toTopicId: 4 }
  ];
  const result = highlightNeighborhood(1, buildAdjacency(nodes, edges), 2);
  assert.deepEqual(sorted(result.highlighted), [1, 2, 3]);
  assert.deepEqual(sorted(result.deemphasized), [4]);
});

test("不修改传入的 Map / Set 邻接表", () => {
  const graph = new Map([
    [1, new Set([2, 2])],
    [2, new Set([1, 1])]
  ]);
  const before = [...graph.entries()].map(([id, neighbors]) => [id, [...neighbors].sort()]);
  highlightNeighborhood(1, graph, 2);
  const after = [...graph.entries()].map(([id, neighbors]) => [id, [...neighbors].sort()]);
  assert.deepEqual(after, before);
});

test("非法邻接表不抛异常，按未知 id 返回空集", () => {
  for (const adjacency of [null, undefined, [], "not-a-graph", 42, new Set()]) {
    let result;
    assert.doesNotThrow(() => {
      result = highlightNeighborhood(1, adjacency);
    });
    assert.equal(result.highlighted.size, 0);
    assert.equal(result.deemphasized.size, 0);
  }
});

test("高亮与弱化互不相交，并集覆盖全部已知节点", () => {
  const graph = new Map([
    [1, new Set([2])],
    [2, new Set([1])],
    [3, new Set()],
    [4, new Set()]
  ]);
  const result = highlightNeighborhood(1, graph, 1);
  const union = [...result.highlighted, ...result.deemphasized].sort((a, b) => a - b);
  assert.deepEqual(union, [1, 2, 3, 4]);
  assert.equal([...result.highlighted].some((id) => result.deemphasized.has(id)), false);
});