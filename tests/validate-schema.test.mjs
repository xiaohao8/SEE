import test from "node:test";
import assert from "node:assert/strict";
import { buildSnapshot } from "../scripts/lib/snapshot.mjs";
import { FALLBACK_URL } from "../scripts/lib/url.mjs";
import { RED_LINES, validatePublishedData, validateSnapshot } from "../scripts/validate.mjs";

const NOW = "2026-12-23T08:00:00.000Z";
const CONFIG = {
  categoryUrl: "https://forum.trae.cn/c/45-category/45",
  fallbackUrl: FALLBACK_URL,
  track: "校园生活"
};
const SEEDS = [
  {
    seq: 0,
    topicId: 616505,
    title: "社会公益|安家 · 基于AIGC与Three.js及3D建模的居家适老化设计改造工具",
    url: "https://forum.trae.cn/t/topic/616505",
    track: "校园生活"
  }
];

function makeTopic(id) {
  return {
    id,
    slug: "topic",
    title: `作品 ${id}`,
    excerpt: `摘要 ${id}`,
    created_at: "2026-12-01T00:00:00.000Z",
    tags: ["校园生活"]
  };
}

function makeSnapshot() {
  return buildSnapshot({
    config: CONFIG,
    seedStations: SEEDS,
    forumTopics: [makeTopic(616506), makeTopic(616507)],
    connectedEntries: [],
    now: NOW,
    pagesFetched: 2
  });
}

function assertError(result, fragment) {
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((message) => message.includes(fragment)), `未找到错误片段：${fragment}\n实际：${result.errors.join("\n")}`);
}

function makePublishedStations(count = RED_LINES.STATION_COUNT) {
  return {
    stations: Array.from({ length: count }, (_, index) => ({
      topicId: 600000 + index,
      seq: index,
      status: "indexed",
      url: `https://forum.trae.cn/t/topic/${600000 + index}`,
      summary: `公开摘要 ${index}`,
      check: { state: "ok" }
    })),
    stats: { total: count, indexed: count, connected: 0, linkOk: count, linkBad: 0 }
  };
}

function makePublishedRelations(count = RED_LINES.EDGE_COUNT) {
  return {
    stats: { uniqueEdges: count, candidateLinks: count, evidenceEdges: count },
    entries: Array.from({ length: count }, (_, index) => ({
      reviewStatus: "candidate",
      fromTopicId: 600000 + (index % RED_LINES.STATION_COUNT),
      toTopicId: 600000 + ((index + 1) % RED_LINES.STATION_COUNT)
    })),
    generatedAt: "2026-12-23T14:46:43.262Z",
    snapshotGeneratedAt: "2026-12-23T14:46:43.262Z"
  };
}

test("基线：合法 3 站快照通过 validateSnapshot", () => {
  const result = validateSnapshot(makeSnapshot(), { seedTopicId: 616505 });
  assert.equal(result.ok, true, result.errors.join("\n"));
});

test("必填缺失：删除 title → 指出 stations[1].title", () => {
  const snapshot = makeSnapshot();
  delete snapshot.stations[1].title;
  assertError(validateSnapshot(snapshot, { seedTopicId: 616505 }), "stations[1].title 必须是非空字符串");
});

test("类型错误：visibilityScore 为字符串 → 指出字段与期望范围", () => {
  const snapshot = makeSnapshot();
  snapshot.stations[1].visibilityScore = "high";
  assertError(validateSnapshot(snapshot, { seedTopicId: 616505 }), "stations[1].visibilityScore 必须是 0-100 的整数");
});

test("未声明字段：多出 mystery 字段 → 指出未知字段", () => {
  const snapshot = makeSnapshot();
  snapshot.stations[1].mystery = true;
  assertError(validateSnapshot(snapshot, { seedTopicId: 616505 }), "stations[1] 存在未知字段");
});

test("topicId 唯一：重复 topicId → 指出重复", () => {
  const snapshot = makeSnapshot();
  snapshot.stations[2].topicId = snapshot.stations[1].topicId;
  snapshot.stations[2].id = `topic-${snapshot.stations[1].topicId}`;
  assertError(validateSnapshot(snapshot, { seedTopicId: 616505 }), "topicId 重复");
});

test("seq 唯一/顺序：seq 错位 → 指出期望序号与实际", () => {
  const snapshot = makeSnapshot();
  snapshot.stations[1].seq = 0;
  assertError(validateSnapshot(snapshot, { seedTopicId: 616505 }), "stations[1].seq 必须为 1");
});

test("url 协议：非 http(s) 地址被拒绝", () => {
  const snapshot = makeSnapshot();
  snapshot.stations[1].url = "javascript:alert(1)";
  assertError(validateSnapshot(snapshot, { seedTopicId: 616505 }), "stations[1].url 必须是合法的 http/https 地址");
});

test("快照时间：非 ISO 时间被拒绝", () => {
  const snapshot = makeSnapshot();
  snapshot.generatedAt = "2026-12-23 08:00:00";
  assertError(validateSnapshot(snapshot, { seedTopicId: 616505 }), "generatedAt 必须是合法 ISO 时间");
});

test("空数据：null 与空对象返回可读错误且不抛", () => {
  const nullResult = validateSnapshot(null);
  assert.equal(nullResult.ok, false);
  assert.deepEqual(nullResult.errors, ["快照必须是 JSON 对象"]);
  const emptyResult = validateSnapshot({});
  assert.equal(emptyResult.ok, false);
  assert.ok(emptyResult.errors.length > 0);
});

test(`发布口径基线：${RED_LINES.STATION_COUNT} 站 / ${RED_LINES.EDGE_COUNT} 边 / 0 人工核验 / 0 connected 通过`, () => {
  const result = validatePublishedData({
    stations: makePublishedStations(),
    relations: makePublishedRelations(),
    diff: null
  });
  assert.equal(result.ok, true, result.errors.join("\n"));
});

test("url 域名白名单：非 forum.trae.cn 站点 URL 被拒绝并给出期望/实际", () => {
  const stations = makePublishedStations();
  stations.stations[2].url = "https://evil.example/t/topic/600002";
  const result = validatePublishedData({ stations, relations: makePublishedRelations(), diff: null });
  assertError(result, "stations[2].url 域名不在白名单（期望 forum.trae.cn，实际 evil.example）");
});

test("relations 端点：from/to 必须存在于站点集合", () => {
  const relations = makePublishedRelations();
  relations.entries[5].toTopicId = 999999;
  const result = validatePublishedData({ stations: makePublishedStations(), relations, diff: null });
  assertError(result, "relations.entries[5].toTopicId 不存在于站点集合（期望站点 topicId 之一，实际为 999999）");
});

test("候选边一致性：uniqueEdges 少 1 时失败", () => {
  const relations = makePublishedRelations();
  relations.stats.uniqueEdges = RED_LINES.EDGE_COUNT - 1;
  const result = validatePublishedData({ stations: makePublishedStations(), relations, diff: null });
  assertError(result, `候选边数量必须为 ${RED_LINES.EDGE_COUNT}（relations.stats.uniqueEdges），实际为 ${RED_LINES.EDGE_COUNT - 1}`);
});

test("人工核验一致性：存在 reviewed 条目时失败并给首个命中", () => {
  const relations = makePublishedRelations();
  relations.entries[0].reviewStatus = "reviewed";
  const result = validatePublishedData({ stations: makePublishedStations(), relations, diff: null });
  assertError(result, "人工核验候选边必须为 0");
});

test("relations 快照时间：非 ISO 时失败", () => {
  const relations = makePublishedRelations();
  relations.generatedAt = "2026-12-23 14:46:43";
  const result = validatePublishedData({ stations: makePublishedStations(), relations, diff: null });
  assertError(result, "快照时间格式非法（relations.generatedAt）");
});