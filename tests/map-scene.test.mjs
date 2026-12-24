import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAP_VIEWS,
  buildMapScene,
  computeMapHighlight,
  computeSearchHitIds,
  normalizeMapInput,
  resolveMapKeyAction
} from "../public/lib/map-scene.js";

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const key of Reflect.ownKeys(value)) deepFreeze(value[key]);
  return Object.freeze(value);
}

function makeFixture() {
  const titles = [
    "学习科研｜智能刷题助手",
    "校园生活｜宿舍拼单工具",
    "社会公益｜旧物循环地图",
    "AI硬件｜桌面陪伴灯",
    "健康同行｜跑步打卡",
    "无赛道前缀作品"
  ];
  const stations = titles.map((title, index) => ({
    topicId: 101 + index,
    seq: index + 1,
    title,
    summary: index === 0 ? "面向期末复习的效率工具" : "普通描述",
    collectionStatus: "indexed",
    check: { state: "ok" }
  }));
  const relations = [
    { fromTopicId: 101, toTopicId: 102, score: 0.9, sharedTerms: ["学习", "工具"] },
    { fromTopicId: 101, toTopicId: 103, score: 0.6, sharedTerms: [] },
    { fromTopicId: 104, toTopicId: 105, score: 0.3, sharedTerms: ["打卡"] },
    { fromTopicId: 101, toTopicId: 101, score: 0.99 },
    { fromTopicId: 99999, toTopicId: 101, score: 0.8 }
  ];
  const labels = {
    archiveStatus: (s) => (s.collectionStatus === "indexed" ? "公开收录" : "其他"),
    connectionStatus: () => "未互链",
    checkText: (s) => (s.check?.state === "ok" ? "可达" : "未巡检")
  };
  return deepFreeze({ stations, relations, labels });
}

test("MAP_VIEWS 为冻结的两视图常量", () => {
  assert.deepEqual([...MAP_VIEWS], ["orbit", "relation"]);
  assert.equal(Object.isFrozen(MAP_VIEWS), true);
});

test("normalizeMapInput：兼容数组与 entries 快照、过滤非法节点、不改入参", () => {
  const { stations, relations } = makeFixture();
  const frozenStations = stations;
  const before = JSON.stringify(stations);
  const a = normalizeMapInput({ view: "relation", stations: frozenStations, relations });
  const b = normalizeMapInput({ view: "bad-view", stations: [...stations, { topicId: "bad" }], relations: { entries: relations } });
  assert.equal(a.view, "relation");
  assert.equal(b.view, "orbit");
  assert.equal(a.relations.length, relations.length);
  assert.equal(b.relations.length, relations.length);
  assert.equal(b.stations.length, stations.length, "非法 topicId 站应被过滤");
  assert.equal(JSON.stringify(stations), before, "入参 stations 不得被修改");
  assert.notEqual(a.stations, stations, "返回新数组而非原数组引用");
  assert.equal(a.compact, false);
  assert.equal(a.usableHeight, 620 - 46);
  const compact = normalizeMapInput({ mapWidth: 375, mapHeight: 600 });
  assert.equal(compact.compact, true);
  assert.equal(compact.mapWidth, 375);
  assert.equal(compact.usableHeight, 600 - 96);
});

test("buildMapScene：关系图场景确定性、深冻结输入可跑、结构与口径诚实", () => {
  const fixture = makeFixture();
  const input = { ...fixture, view: "relation", selectedTopicId: 102, visitedTopicIds: [103], mapWidth: 1200, mapHeight: 620 };
  deepFreeze(input);
  const s1 = buildMapScene(input);
  const s2 = buildMapScene(input);
  assert.deepEqual(s1, s2, "相同输入必须产生完全相同的场景");
  assert.equal(s1.view, "relation");
  assert.equal(s1.nodes.length, fixture.stations.length);
  // 5 条输入边中自环与未知端点各 1 条被 layout 过滤，剩 3 条无向候选边
  assert.equal(s1.stats.relationTotal, 3);
  assert.equal(s1.edges.length, 3);
  const n101 = s1.nodes.find((n) => n.topicId === 101);
  assert.equal(n101.degree, 2);
  const n102 = s1.nodes.find((n) => n.topicId === 102);
  assert.equal(n102.selected, true);
  assert.equal(n102.tipMeta, "NO. 02 · 公开收录 · 未互链 · 可达");
  assert.match(n101.ariaLabel, /2 条文本相似候选边$/);
  assert.equal(s1.nodes.find((n) => n.topicId === 103).visited, true);
  assert.equal(s1.nodes.filter((n) => n.labelExtraClass === "label-representative").length <= 9, true);
  for (const n of s1.nodes) {
    assert.ok(Number.isFinite(n.leftPct) && n.leftPct >= 0 && n.leftPct <= 100);
    assert.ok(Number.isFinite(n.topPct) && n.topPct >= 0 && n.topPct <= 100);
  }
  assert.equal(s1.trackLegend.reduce((sum, chip) => sum + chip.count, 0), fixture.stations.length);
});

test("buildMapScene：轨道图三轨道分配、路线/浏览态与主线容量、业务文案注入", () => {
  const fixture = makeFixture();
  const customLabels = {
    archiveStatus: () => "自定义口径A",
    connectionStatus: () => "自定义口径B",
    checkText: () => "自定义口径C"
  };
  const scene = buildMapScene({
    view: "orbit",
    stations: fixture.stations,
    relations: fixture.relations,
    selectedTopicId: 103,
    visitedTopicIds: [104],
    routeTopicIds: [105],
    demoTopicId: 106,
    mapWidth: 1280,
    mapHeight: 640,
    labels: customLabels
  });
  assert.equal(scene.view, "orbit");
  assert.equal(scene.rings.length, 3);
  assert.equal(scene.gradients.length, 3);
  assert.equal(scene.ticks.length, 90);
  assert.equal(scene.reticles.length, 2);
  assert.equal(scene.stars.length, 179);
  assert.deepEqual(scene.nodes.map((n) => n.orbitIndex), [0, 0, 1, 1, 2, 2]);
  assert.equal(scene.nodes.find((n) => n.topicId === 103).selected, true);
  assert.equal(scene.nodes.find((n) => n.topicId === 104).visited, true);
  assert.equal(scene.nodes.find((n) => n.topicId === 105).inRoute, true);
  assert.equal(scene.nodes.find((n) => n.topicId === 106).isDemo, true);
  assert.equal(scene.nodes.find((n) => n.topicId === 103).labelVisible, true, "选中节点标签为 pinned 优先保留");
  // 与原 relationDegreeMap() 口径一致：原始边计数、仅排除自环、不排除外部未知端点（99999-101 计入 101），
  // 与关系图 layoutIslands 的已知节点去重度数（=2）区分，属于已记录的历史口径差异。
  assert.equal(scene.nodes.find((n) => n.topicId === 101).degree, 3);
  assert.ok(scene.nodes.find((n) => n.topicId === 101).ariaLabel.includes("自定义口径A · 自定义口径B · 自定义口径C"));
  assert.ok(scene.edges.length <= Math.max(110, Math.round(fixture.stations.length * 1.35)));
  assert.equal(scene.stats.mainEdgeCount, scene.edges.length);

  const compactScene = buildMapScene({ view: "orbit", stations: fixture.stations, relations: fixture.relations, mapWidth: 375, mapHeight: 600 });
  assert.equal(compactScene.compact, true);
  assert.equal(compactScene.nodes.some((n) => n.label.text.length > 8), false, "窄屏标签最多 7 字 + 省略号");
  assert.equal(compactScene.nodes.filter((n) => n.labelVisible).length <= 3, true, "窄屏标签数量不超过上限 3");

  const empty = buildMapScene({ view: "orbit", stations: [], mapWidth: 800, mapHeight: 600 });
  assert.equal(empty.isEmpty, true);
  assert.deepEqual(empty.nodes, []);
});

test("computeMapHighlight：一跳邻域对称、去重与清除态", () => {
  const edges = [
    { fromTopicId: 1, toTopicId: 2 },
    { fromTopicId: 2, toTopicId: 3 },
    { fromTopicId: 2, toTopicId: 4 }
  ];
  const hit = computeMapHighlight(2, edges);
  assert.equal(hit.activeTopicId, 2);
  assert.deepEqual(hit.nodeIds, [1, 2, 3, 4]);
  assert.deepEqual(hit.edgeKeys, ["1:2", "2:3", "2:4"]);
  assert.deepEqual(computeMapHighlight(1, edges).nodeIds, [1, 2]);
  assert.deepEqual(computeMapHighlight(null, edges), { activeTopicId: null, nodeIds: [], edgeKeys: [] });
  assert.deepEqual(computeMapHighlight(2, edges, { active: false }), { activeTopicId: null, nodeIds: [], edgeKeys: [] });
});

test("computeSearchHitIds：大小写不敏感、一跳邻居扩散、不读外部边、空词返回空", () => {
  const { stations, relations } = makeFixture();
  // query 命中 101（复习工具），其一跳邻居是 102 与 103
  const hits = computeSearchHitIds(stations, "复习", relations);
  assert.deepEqual(hits, [101, 102, 103]);
  assert.deepEqual(computeSearchHitIds(stations, "   ", relations), []);
  assert.deepEqual(computeSearchHitIds(stations, "复习", []), [101], "未传边时不做邻居扩散");
  assert.deepEqual(computeSearchHitIds(stations, "智能", [{ fromTopicId: 101, toTopicId: 999 }]), [101], "未知端点边不计入扩散");
});

test("resolveMapKeyAction：与线上键盘语义一致", () => {
  assert.deepEqual(resolveMapKeyAction("Enter", 101), { type: "select", topicId: 101 });
  assert.deepEqual(resolveMapKeyAction(" ", 101), { type: "select", topicId: 101 });
  assert.deepEqual(resolveMapKeyAction("Spacebar", 101), { type: "select", topicId: 101 });
  assert.deepEqual(resolveMapKeyAction("Escape", 101), { type: "close-drawer" });
  assert.equal(resolveMapKeyAction("Enter", -1), null);
  assert.equal(resolveMapKeyAction("ArrowRight", 101), null);
});

test("map-scene.js 源码零 DOM/网络全局引用（纯逻辑边界自证）", () => {
  const source = readFileSync(new URL("../public/lib/map-scene.js", import.meta.url), "utf8");
  const banned = ["document", "window", "localStorage", "sessionStorage", "navigator", "fetch", "XMLHttpRequest", "requestAnimationFrame", "location", "history"];
  for (const token of banned) {
    assert.equal(new RegExp(`\\b${token}\\b`).test(source), false, `不应出现全局引用 ${token}`);
  }
});
