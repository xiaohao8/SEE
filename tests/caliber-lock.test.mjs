import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { layoutIslands } from "../public/lib/map-layout.js";

/**
 * SEE 发布口径锁：以下常量全部对应当前 59 站快照在页面上的可见数字，
 * 任何数据或口径漂移都会让本文件立即失败。
 *
 * 页面数字映射：
 * - 站点总数：首屏 #hero-total「59」、#connection-copy「已登图 indexed 59」、
 *   数据屏「公开作品 / indexed」卡片「59」。
 * - 巡检可达：#hero-pages「59 / 59」、#connection-copy「可达 59/59」、
 *   数据屏「巡检可达 / linkOk」卡片「59 / 59」。
 * - 候选边：#connection-copy「候选边 147」、数据屏「候选关系 / edges」卡片「147」、
 *   关系视图说明「147 条边」。
 * - 人工核验：#connection-copy「人工核验 0」、数据屏候选关系卡片注释「人工核验 0 条」。
 * - 双向航线：#hero-connected「0」、#connection-copy「双向航线 connected 0」、
 *   数据屏「双向航线 / connected」卡片「0」。
 * - 布局节点：关系视图节点容器 aria-label「作品节点，共 59 站」、轨道视图说明「59 站」。
 * - 平均度数：关系视图每个节点 aria-label 的「N 条文本相似候选边」求和后除以 59，
 *   即 2 × 147 ÷ 59 ≈ 4.9831（若页面展示两位小数应为 4.98）。
 */
const EXPECTED_STATIONS = 59; // #hero-total「59」
const EXPECTED_LINK_OK = 59; // #hero-pages「59 / 59」
const EXPECTED_CANDIDATE_EDGES = 147; // #connection-copy「候选边 147」
const EXPECTED_MANUAL_REVIEW = 0; // #connection-copy「人工核验 0」
const EXPECTED_CONNECTED = 0; // #hero-connected「0」
const EXPECTED_LAYOUT_NODES = 59; // 关系视图 aria-label「作品节点，共 59 站」
const EXPECTED_AVERAGE_DEGREE = 4.983050847457627; // 2 × 147 ÷ 59

async function loadJson(relativePath) {
  return JSON.parse(await readFile(new URL("../" + relativePath, import.meta.url), "utf8"));
}

const snapshot = await loadJson("public/data/stations.json");
const relations = await loadJson("public/data/relations.json");
const layout = layoutIslands(snapshot.stations, relations);

test("口径锁：站点总数 59，巡检可达 59 / 59", () => {
  assert.equal(snapshot.stations.length, EXPECTED_STATIONS);
  assert.equal(snapshot.stats.total, EXPECTED_STATIONS);
  assert.equal(snapshot.stats.indexed, EXPECTED_STATIONS);
  assert.equal(snapshot.stats.linkOk, EXPECTED_LINK_OK);
  assert.equal(snapshot.stats.linkBad, 0);
  assert.equal(snapshot.stats.linkOk + snapshot.stats.linkBad, snapshot.stats.total);
  const okStations = snapshot.stations.filter((station) => station.check?.state === "ok").length;
  assert.equal(okStations, EXPECTED_LINK_OK);
});

test("口径锁：候选边 147 条", () => {
  assert.equal(relations.stats.uniqueEdges, EXPECTED_CANDIDATE_EDGES);
  assert.equal(relations.stats.evidenceEdges, EXPECTED_CANDIDATE_EDGES);
  assert.equal(relations.entries.length, EXPECTED_CANDIDATE_EDGES);
});

test("口径锁：人工核验 0 条（全部仍为 candidate）", () => {
  const verified = relations.entries.filter(
    (entry) => entry && entry.reviewStatus && entry.reviewStatus !== "candidate"
  ).length;
  assert.equal(verified, EXPECTED_MANUAL_REVIEW);
  assert.equal(relations.entries.every((entry) => entry?.reviewStatus === "candidate"), true);
});

test("口径锁：双向航线 connected 0", () => {
  assert.equal(snapshot.stats.connected, EXPECTED_CONNECTED);
  assert.equal(snapshot.stations.filter((station) => station.status === "connected").length, EXPECTED_CONNECTED);
  assert.equal(
    snapshot.stations.filter((station) => station.connectionStatus === "connected").length,
    EXPECTED_CONNECTED
  );
  assert.equal(snapshot.stations.filter((station) => station.connection !== null).length, EXPECTED_CONNECTED);
});

test("口径锁：布局节点 59 个，布局边与候选边一致", () => {
  assert.equal(layout.nodes.length, EXPECTED_LAYOUT_NODES);
  assert.equal(layout.edges.length, EXPECTED_CANDIDATE_EDGES);
  assert.equal(new Set(layout.nodes.map((node) => node.topicId)).size, EXPECTED_LAYOUT_NODES);
  assert.equal(layout.nodes.every((node) => Number.isSafeInteger(node.topicId)), true);
  assert.equal(layout.nodes.every((node) => Number.isInteger(node.degree) && node.degree >= 0), true);
});

test("口径锁：平均度数 4.9831（2 × 147 ÷ 59）", () => {
  const totalDegree = layout.nodes.reduce((sum, node) => sum + node.degree, 0);
  const averageDegree = totalDegree / layout.nodes.length;
  assert.equal(totalDegree, EXPECTED_CANDIDATE_EDGES * 2);
  assert.equal(averageDegree, EXPECTED_AVERAGE_DEGREE);
  assert.equal(averageDegree.toFixed(4), "4.9831");
});