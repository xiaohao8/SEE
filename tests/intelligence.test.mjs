import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSimilarity,
  buildVisibilityScores,
  calculateVisibilityScore,
  enrichStations,
  buildHeterogeneousRoutes,
  evaluateHeterogeneousRoutes
} from "../scripts/lib/intelligence.mjs";

const stations = [
  {
    topicId: 1,
    title: "校园二手交换平台",
    summary: "让同学交换闲置物品",
    tags: ["校园", "生活"],
    publishedAt: "2026-12-01T00:00:00.000Z"
  },
  {
    topicId: 2,
    title: "校园生活互助站",
    summary: "帮助同学解决生活问题",
    tags: ["校园", "互助"],
    publishedAt: "2026-12-10T00:00:00.000Z"
  },
  {
    topicId: 3,
    title: "城市生态观察",
    summary: "记录自然与环境",
    tags: ["生态"],
    publishedAt: "2026-12-20T00:00:00.000Z"
  },
  {
    topicId: 4,
    title: "无日期作品",
    summary: "",
    tags: [],
    publishedAt: null
  }
];

test("TF-IDF 相关站点最多三个、排除自身并稳定排序", () => {
  const result = buildSimilarity(stations);
  assert.equal(result.length, 4);
  assert.ok(result[0].similarity.relatedTopicIds.includes(2));
  assert.ok(!result[0].similarity.relatedTopicIds.includes(1));
  assert.ok(result.every((station) => station.similarity.relatedTopicIds.length <= 3));
  assert.ok(result.every((station) => !station.similarity.relatedTopicIds.includes(station.topicId)));
  assert.deepEqual(buildSimilarity(stations), buildSimilarity(stations));
});

test("TF-IDF 不编造站点，只输出输入中存在的 topicId", () => {
  const result = buildSimilarity([stations[0], stations[2]]);
  const ids = new Set([1, 3]);
  for (const station of result) {
    for (const topicId of station.similarity.relatedTopicIds) assert.equal(ids.has(topicId), true);
  }
});

test("visibilityScore 只基于公开时间与标题/摘要/标签覆盖度", () => {
  const result = buildVisibilityScores(stations);
  assert.ok(result.every((station) => Number.isInteger(station.visibilityScore)));
  assert.ok(result.every((station) => station.visibilityScore >= 0 && station.visibilityScore <= 100));
  assert.ok(result[0].visibilityScore > result[2].visibilityScore);
  assert.equal(calculateVisibilityScore(stations[3], { newestTime: Date.parse("2026-12-20"), oldestTime: Date.parse("2026-12-01") }), 97);
});

test("enrichStations 同时生成相似度、发现优先级和异构候选字段", () => {
  const result = enrichStations(stations);
  assert.ok(result.every((station) => Array.isArray(station.similarity.relatedTopicIds)));
  assert.ok(result.every((station) => Number.isInteger(station.visibilityScore)));
  assert.ok(result.every((station) => Array.isArray(station.heterogeneous)));
});

test("同题异构只连接不同海域，并保留可回看的文本证据", () => {
  const input = [
    { topicId: 10, track: "校园生活", title: "预约困难的校园服务", summary: "帮助学生预约和排队", tags: [] },
    { topicId: 11, track: "社会公益", title: "预约困难的社区服务", summary: "帮助居民排队和安排时间", tags: [] },
    { topicId: 12, track: "校园生活", title: "校园活动日历", summary: "记录活动时间", tags: [] }
  ];
  const result = buildHeterogeneousRoutes(input, 3);
  const route = result[0].heterogeneous.find((item) => item.topicId === 11);
  assert.ok(route);
  assert.notEqual(route.difference.fromTrack, route.difference.toTrack);
  assert.ok(route.sharedTerms.length >= 2);
  assert.ok(route.evidence.length >= 2);
  assert.equal(result[0].heterogeneous.some((item) => item.topicId === 12), false);
  const metrics = evaluateHeterogeneousRoutes(result);
  assert.equal(metrics.crossTrackRate, 1);
  assert.equal(metrics.evidenceCoverage, 1);
});
