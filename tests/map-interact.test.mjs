import test from "node:test";
import assert from "node:assert/strict";
import {
  adjacentEdgeIds,
  buildAdjacency,
  clearHighlight,
  handleKeyDown,
  neighborsOf,
  tabTopicIds
} from "../public/lib/map-interact.js";

const ringNodes = [
  { topicId: 10, degree: 2, seq: 0, x: 0, y: 0 },
  { topicId: 11, degree: 2, seq: 1, x: 10, y: 0 },
  { topicId: 12, degree: 2, seq: 2, x: 0, y: 10 }
];
const ringEdges = [
  { fromTopicId: 10, toTopicId: 11 },
  { fromTopicId: 11, toTopicId: 12 },
  { fromTopicId: 12, toTopicId: 10 }
];

test("Tab 顺序：degree 降序，同 degree 按 seq 升序，topicId 兜底", () => {
  const nodes = [
    { topicId: 1, degree: 2, seq: 3 },
    { topicId: 2, degree: 5, seq: 1 },
    { topicId: 3, degree: 2, seq: 1 },
    { topicId: 4, degree: 2, seq: 2 }
  ];
  assert.deepEqual(tabTopicIds(nodes), [2, 3, 4, 1]);
});

test("Tab 顺序：不修改入参，连续调用结果一致", () => {
  const nodes = [
    { topicId: 1, degree: 2, seq: 3 },
    { topicId: 2, degree: 5, seq: 1 }
  ];
  const snapshot = JSON.parse(JSON.stringify(nodes));
  assert.deepEqual(tabTopicIds(nodes), [2, 1]);
  assert.deepEqual(tabTopicIds(nodes), [2, 1]);
  assert.deepEqual(nodes, snapshot);
});

test("Tab 顺序：degree 缺失时用邻接表实际度数兜底", () => {
  const nodes = [{ topicId: 1, seq: 0 }, { topicId: 2, seq: 1 }, { topicId: 3, seq: 2 }];
  const edges = [
    { fromTopicId: 1, toTopicId: 2 },
    { fromTopicId: 1, toTopicId: 3 }
  ];
  assert.deepEqual(tabTopicIds(nodes, edges), [1, 2, 3]);
});

test("Tab 顺序：空数据/非数组返回空数组", () => {
  assert.deepEqual(tabTopicIds([]), []);
  assert.deepEqual(tabTopicIds(null), []);
  assert.deepEqual(tabTopicIds(undefined, []), []);
});

test("邻接表：无向对称、去重、忽略自环与非法边、保留孤立点", () => {
  const nodes = [{ topicId: 10 }, { topicId: 11 }, { topicId: 12 }, { topicId: 13 }];
  const edges = [
    { fromTopicId: 10, toTopicId: 11 },
    { from: 11, to: 12 },
    { fromTopicId: 10, toTopicId: 11 },
    { fromTopicId: 10, toTopicId: 10 },
    { fromTopicId: 11, toTopicId: 999 },
    null
  ];
  const adjacency = buildAdjacency(nodes, edges);
  assert.deepEqual([...adjacency.get(10)].sort((a, b) => a - b), [11]);
  assert.deepEqual([...adjacency.get(11)].sort((a, b) => a - b), [10, 12]);
  assert.deepEqual([...adjacency.get(12)].sort((a, b) => a - b), [11]);
  assert.deepEqual([...adjacency.get(13)], []);
  assert.deepEqual(neighborsOf(11, nodes, edges), [10, 12]);
  assert.deepEqual(neighborsOf(13, nodes, edges), []);
});

test("Enter/Space 触发 openStation 恰好一次", () => {
  for (const key of ["Enter", " ", "Spacebar", "Space"]) {
    const calls = [];
    const result = handleKeyDown(
      { key, topicId: 7 },
      { nodes: [], edges: [], openStation: (topicId) => calls.push(topicId) }
    );
    assert.equal(result.handled, true, key);
    assert.equal(result.openTopicId, 7, key);
    assert.deepEqual(calls, [7], key);
  }
});

test("非 Enter/Space 不触发 openStation；缺回调或缺 topicId 安全降级", () => {
  const calls = [];
  const spy = (topicId) => calls.push(topicId);
  for (const key of ["a", "Tab", "ArrowRight", "Escape"]) {
    const result = handleKeyDown({ key, topicId: 7 }, { openStation: spy });
    assert.equal(result.handled, false, key);
  }
  assert.deepEqual(calls, []);
  assert.equal(handleKeyDown({ key: "Enter", topicId: 7 }, {}).handled, false);
  assert.equal(handleKeyDown({ key: "Enter" }, { openStation: spy }).handled, false);
  assert.deepEqual(calls, []);
});

test("方向键：在直接邻居间按偏差角与投影距离选择目标", () => {
  const nodes = [
    { topicId: 1, x: 0, y: 0 },
    { topicId: 2, x: 10, y: 0 },
    { topicId: 3, x: 0, y: -10 },
    { topicId: 4, x: -10, y: 0 },
    { topicId: 5, x: 0, y: 10 },
    { topicId: 6, x: 10, y: 10 }
  ];
  const edges = [2, 3, 4, 5, 6].map((toTopicId) => ({ fromTopicId: 1, toTopicId }));
  const context = { nodes, edges };
  assert.equal(handleKeyDown({ key: "ArrowRight", topicId: 1 }, context).nextTopicId, 2);
  assert.equal(handleKeyDown({ key: "ArrowLeft", topicId: 1 }, context).nextTopicId, 4);
  assert.equal(handleKeyDown({ key: "ArrowUp", topicId: 1 }, context).nextTopicId, 3);
  assert.equal(handleKeyDown({ key: "ArrowDown", topicId: 1 }, context).nextTopicId, 5);
});

test("方向键：环状邻接（A-B-C-A）单步跳转且目标必为邻居", () => {
  const context = { nodes: ringNodes, edges: ringEdges };
  const right = handleKeyDown({ key: "ArrowRight", topicId: 10 }, context);
  assert.deepEqual(right, { handled: true, openTopicId: null, nextTopicId: 11 });
  const down = handleKeyDown({ key: "ArrowDown", topicId: 10 }, context);
  assert.deepEqual(down, { handled: true, openTopicId: null, nextTopicId: 12 });
  const back = handleKeyDown({ key: "ArrowLeft", topicId: 11 }, context);
  assert.equal(back.nextTopicId, 10);
  const neighbors = new Set(neighborsOf(10, ringNodes, ringEdges));
  assert.ok(neighbors.has(right.nextTopicId));
  assert.ok(neighbors.has(down.nextTopicId));
});

test("方向键：孤立点/无方向候选保持不移动，不抛", () => {
  const isolated = [{ topicId: 20, x: 0, y: 0 }];
  const isolatedResult = handleKeyDown({ key: "ArrowRight", topicId: 20 }, { nodes: isolated, edges: [] });
  assert.deepEqual(isolatedResult, { handled: false, openTopicId: null, nextTopicId: null });

  const nodes = [{ topicId: 30, x: 0, y: 0 }, { topicId: 31, x: -10, y: 0 }];
  const edges = [{ fromTopicId: 30, toTopicId: 31 }];
  const opposite = handleKeyDown({ key: "ArrowRight", topicId: 30 }, { nodes, edges });
  assert.deepEqual(opposite, { handled: false, openTopicId: null, nextTopicId: null });
});

test("方向键：坐标缺失的邻居跳过；全部缺失时保持不动", () => {
  const nodes = [{ topicId: 40, x: 0, y: 0 }, { topicId: 41 }];
  const edges = [{ fromTopicId: 40, toTopicId: 41 }];
  assert.equal(handleKeyDown({ key: "ArrowRight", topicId: 40 }, { nodes, edges }).handled, false);
});

test("方向键：非方向键不产生跳转", () => {
  const context = { nodes: ringNodes, edges: ringEdges };
  for (const key of ["a", "Tab", "Enter", " "]) {
    const result = handleKeyDown({ key, topicId: 10 }, { ...context, openStation: () => {} });
    assert.equal(result.nextTopicId, null, key);
  }
});

test("hover：返回相邻边 id 列表，去重且稳定排序", () => {
  const edges = [
    { fromTopicId: 1, toTopicId: 2 },
    { fromTopicId: 1, toTopicId: 3 },
    { fromTopicId: 2, toTopicId: 3 },
    { fromTopicId: 1, toTopicId: 2 }
  ];
  assert.deepEqual(adjacentEdgeIds(1, edges), ["1:2", "1:3"]);
  assert.deepEqual(adjacentEdgeIds(3, edges), ["1:3", "2:3"]);
  assert.deepEqual(adjacentEdgeIds(99, edges), []);
});

test("hover：自定义 edge id 保留，孤立点与空数据返回空数组", () => {
  const edges = [{ id: "edge-a", fromTopicId: 1, toTopicId: 2 }];
  assert.deepEqual(adjacentEdgeIds(1, edges), ["edge-a"]);
  assert.deepEqual(adjacentEdgeIds(1, []), []);
  assert.deepEqual(adjacentEdgeIds(1, null), []);
  assert.deepEqual(adjacentEdgeIds(null, edges), []);
});

test("点空白：返回全新空高亮状态，幂等且不改入参", () => {
  const context = { activeTopicId: 2, nodeIds: [2, 3], edgeIds: ["2:3"] };
  const snapshot = JSON.parse(JSON.stringify(context));
  const first = clearHighlight(context);
  assert.deepEqual(first, { activeTopicId: null, nodeIds: [], edgeIds: [] });
  assert.notEqual(first, clearHighlight(context));
  assert.deepEqual(clearHighlight(context), first);
  assert.deepEqual(context, snapshot);
  assert.deepEqual(clearHighlight(null), { activeTopicId: null, nodeIds: [], edgeIds: [] });
});

test("空数据不崩：所有导出对空输入返回安全默认", () => {
  const emptyContext = { nodes: [], edges: [] };
  assert.deepEqual(tabTopicIds([], []), []);
  assert.deepEqual(neighborsOf(1, [], []), []);
  assert.deepEqual(adjacentEdgeIds(1, []), []);
  assert.deepEqual(handleKeyDown({ key: "ArrowUp", topicId: 1 }, emptyContext), {
    handled: false,
    openTopicId: null,
    nextTopicId: null
  });
  assert.equal(buildAdjacency(null, null).size, 0);
});